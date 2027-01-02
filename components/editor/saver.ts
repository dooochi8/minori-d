import type { SlideDoc, Theme } from "@/lib/canvas/schema";
import { ApiError, createDeck, loadHead, putDeck, type DeckPatch } from "./deck-api";

export type Snapshot = { title: string; theme: Theme; slides: SlideDoc[] };
export type SaveState =
  | { kind: "saved" }
  | { kind: "dirty" }
  | { kind: "saving" }
  /** 通信などの失敗。もう一度保存できる */
  | { kind: "failed"; message: string; gone?: true }
  /** ほかの画面で直された。上書きはしない */
  | { kind: "conflict" };

type OnChange = (state: SaveState, saved: Snapshot) => void;

class Conflict extends Error {}

const CHUNK_CHARS = 1_200_000;
const titleOf = (s: Snapshot) => s.title.trim() || "無題の資料";

/** 変わったスライドを、1 回に送れる大きさに分ける */
export function chunk(slides: SlideDoc[], max = CHUNK_CHARS): SlideDoc[][] {
  let current: SlideDoc[] = [];
  const chunks = [current];
  let size = 0;
  for (const s of slides) {
    const n = JSON.stringify(s).length;
    if (size + n > max && current.length) {
      current = [];
      chunks.push(current);
      size = 0;
    }
    current.push(s);
    size += n;
  }
  return chunks;
}

/**
 * 資料の保存。サーバーにあるはずの中身（saved）を、送り終えるたびに進めて、いまの中身との違いだけを送る。
 * 返事が届かなかったときは、保存されたかどうかが分からない。保存ごとの id をサーバーに残し、次に送る前に読んで確かめる。
 */
export class Saver {
  /** 食い違いが見つかったあとは、もう送らない */
  stopped = false;
  private running: Promise<unknown> | null = null;
  /** 返事が届かなかった保存と、それが届いていたときの中身。どれも同じ版に向けて送ったので、届くのは 1 つまで */
  private unsure: { saveId: string; after: Snapshot }[] = [];
  private copy: { title: string; saver: Saver } | null = null;

  constructor(
    readonly id: string,
    public saved: Snapshot,
    private rev: number,
    private readonly onChange: OnChange = () => {},
  ) {}

  /** まだ保存できていない直しがあるか */
  needsSave(now: Snapshot): boolean {
    return now !== this.saved || this.unsure.length > 0;
  }

  /** latest が返す中身まで保存する。全部保存できたら true */
  async flush(latest: () => Snapshot): Promise<boolean> {
    while (this.running) await this.running;
    if (this.stopped) return false;
    const target = latest();
    if (!this.needsSave(target)) {
      this.onChange({ kind: "saved" }, this.saved);
      return true;
    }
    this.onChange({ kind: "saving" }, this.saved);
    const work = this.sendAll(target).then(
      (): SaveState => ({ kind: "saved" }),
      (e): SaveState => {
        if (e instanceof Conflict) return { kind: "conflict" };
        const known = e instanceof ApiError && e.status < 500 && e.message;
        const gone = e instanceof ApiError && e.status === 404;
        return { kind: "failed", message: known || "通信に失敗しました。", ...(gone && { gone }) };
      },
    );
    this.running = work;
    const state = await work;
    this.running = null;
    if (state.kind === "conflict") this.stopped = true;
    this.onChange(state, this.saved);
    return state.kind === "saved";
  }

  static async create(title: string, theme: Theme, onChange?: OnChange): Promise<Saver> {
    const id = await createDeck(title);
    // できたばかりの資料は、はじめの型と 1 枚を持つ。型は写しと比べて必ず送り、はじめの 1 枚は並びから外して消す
    return new Saver(id, { title, theme: { ...theme }, slides: [] }, 0, onChange);
  }

  /** この画面の中身を、別の資料として残す。途中で失敗しても、次は同じ資料に続きから送る */
  async saveAsCopy(target: Snapshot): Promise<string> {
    if (!this.copy || this.copy.saver.stopped) {
      const title = `${target.title}（この画面の直し）`.slice(0, 200);
      this.copy = { title, saver: await Saver.create(title, target.theme) };
    }
    const { title, saver } = this.copy;
    if (!(await saver.flush(() => ({ ...target, title })))) throw new Error("別の資料として残せませんでした。もう一度お試しください。");
    this.saved = target;
    this.unsure = [];
    return saver.id;
  }

  private async sendAll(target: Snapshot): Promise<void> {
    if (this.unsure.length) await this.settle();
    // 型は画像を含んで大きいことがあるので、スライドとは別に送る
    if (target.theme !== this.saved.theme && !(await this.send({ theme: target.theme, slides: [] }, { ...this.saved, theme: target.theme }))) {
      return this.sendAll(target);
    }
    const before = new Map(this.saved.slides.map((s) => [s.id, s]));
    // 送る直しがなくても、並びと名前は必ず 1 回送る。遅れて届いた古い保存は、版が進んでいるので断られる
    const chunks = chunk(target.slides.filter((s) => before.get(s.id) !== s));
    for (const [i, slides] of chunks.entries()) {
      const last = i === chunks.length - 1;
      const sent = new Map(slides.map((s) => [s.id, s]));
      const kept = this.saved.slides.map((s) => sent.get(s.id) ?? s);
      const done = last
        ? await this.send({ slides, order: target.slides.map((s) => s.id), title: titleOf(target) }, target)
        : await this.send({ slides }, { ...this.saved, slides: [...kept, ...slides.filter((s) => !before.has(s.id))] });
      if (!done) return this.sendAll(target);
    }
  }

  /** 1 回送る。届いたら、サーバーの中身は after になる。前に送った分があとから届いていて、違いを取り直すときは false */
  private async send(patch: Omit<DeckPatch, "rev" | "saveId">, after: Snapshot): Promise<boolean> {
    const saveId = crypto.randomUUID();
    try {
      this.rev = await putDeck(this.id, { rev: this.rev, saveId, ...patch });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : null;
      if (status === 409 && (await this.settle())) return false;
      // ほかの 400 番台は、サーバーが断って何も書いていない
      if (status === null || status >= 500) this.unsure.push({ saveId, after });
      throw e;
    }
    this.saved = after;
    this.unsure = [];
    return true;
  }

  /** 返事が届かなかった保存が、届いていたかを確かめる。ほかの画面の保存で版が進んでいたら、食い違い */
  private async settle(): Promise<boolean> {
    const head = await loadHead(this.id);
    const arrived = this.unsure.find((u) => u.saveId === head.saveId);
    if (arrived) {
      this.saved = arrived.after;
      this.rev = head.rev;
      this.unsure = [];
    } else if (head.rev !== this.rev) throw new Conflict();
    return !!arrived;
  }
}
