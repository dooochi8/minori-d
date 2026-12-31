import type { SlideDoc, Theme } from "@/lib/canvas/schema";
import { ApiError, createDeck, loadDeck, putDeck, type DeckPatch } from "./deck-api";

export type Snapshot = { title: string; theme: Theme; slides: SlideDoc[] };
export type SaveState =
  | { kind: "saved" }
  | { kind: "dirty" }
  | { kind: "saving" }
  /** 通信などの失敗。もう一度保存できる */
  | { kind: "failed"; message: string }
  /** ほかの画面で直された。上書きはしない */
  | { kind: "conflict" };

class Conflict extends Error {}

const CHUNK_CHARS = 1_200_000;
const titleOf = (s: Snapshot) => s.title.trim() || "無題の資料";

/** 変わったスライドを、1 回に送れる大きさに分ける */
export function chunk(slides: SlideDoc[], max = CHUNK_CHARS): SlideDoc[][] {
  const chunks: SlideDoc[][] = [[]];
  let size = 0;
  for (const s of slides) {
    const n = JSON.stringify(s).length;
    if (size + n > max && chunks.at(-1)!.length) {
      chunks.push([]);
      size = 0;
    }
    chunks.at(-1)!.push(s);
    size += n;
  }
  return chunks;
}

/** 項目の並びと、値のない項目を気にせずに比べる（サーバーは形を確かめるときに、項目を並べ直す） */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((k) => same(x[k], y[k]));
}

/**
 * 資料の保存。サーバーにあるはずの中身（saved）を、送り終えるたびに進めて、いまの中身との違いだけを送る。
 * 返事が届かなかったときは、保存されたかどうかが分からない。次に送る前にサーバーを読み、どちらだったかを確かめる。
 */
export class Saver {
  /** 食い違いが見つかったあとは、もう送らない */
  stopped = false;
  private running: Promise<unknown> | null = null;
  /** 返事が届かなかった保存が、届いていたときの中身 */
  private unsure: { after: Snapshot; ordered: boolean } | null = null;
  private copy: { id: string; title: string; saver: Saver } | null = null;

  constructor(
    private readonly id: string,
    public saved: Snapshot,
    private rev: number,
    private readonly onChange: (state: SaveState, saved: Snapshot) => void = () => {},
  ) {}

  /** まだ保存できていない直しがあるか */
  needsSave(now: Snapshot): boolean {
    return now !== this.saved || this.unsure !== null;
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
        return { kind: "failed", message: known || "通信に失敗しました。" };
      },
    );
    this.running = work;
    const state = await work;
    this.running = null;
    if (state.kind === "conflict") this.stopped = true;
    this.onChange(state, this.saved);
    return state.kind === "saved";
  }

  /** この画面の中身を、別の資料として残す。途中で失敗しても、次は同じ資料に続きから送る */
  async saveAsCopy(target: Snapshot): Promise<string> {
    if (!this.copy) {
      const title = `${target.title}（この画面の直し）`.slice(0, 200);
      const id = await createDeck(title);
      // できたばかりの資料は、はじめの型と 1 枚を持つ。型は写しと比べて必ず送り、はじめの 1 枚は並びから外して消す
      this.copy = { id, title, saver: new Saver(id, { title, theme: { ...target.theme }, slides: [] }, 0) };
    }
    const { id, title, saver } = this.copy;
    if (!(await saver.flush(() => ({ ...target, title })))) throw new Error("別の資料として残せませんでした。もう一度お試しください。");
    this.saved = target;
    this.unsure = null;
    return id;
  }

  private async sendAll(target: Snapshot): Promise<void> {
    await this.settle();
    // 型は画像を含んで大きいことがあるので、スライドとは別に送る
    if (target.theme !== this.saved.theme) await this.send({ theme: target.theme, slides: [] }, { ...this.saved, theme: target.theme });
    if (target === this.saved) return;
    const before = new Map(this.saved.slides.map((s) => [s.id, s]));
    const chunks = chunk(target.slides.filter((s) => before.get(s.id) !== s));
    for (const [i, slides] of chunks.entries()) {
      if (i === chunks.length - 1) {
        await this.send({ slides, order: target.slides.map((s) => s.id), title: titleOf(target) }, target);
      } else {
        const sent = new Map(slides.map((s) => [s.id, s]));
        const kept = this.saved.slides.map((s) => sent.get(s.id) ?? s);
        await this.send({ slides }, { ...this.saved, slides: [...kept, ...slides.filter((s) => !before.has(s.id))] });
      }
    }
  }

  /** 1 回送る。届いたら、サーバーの中身は after になる */
  private async send(patch: Omit<DeckPatch, "rev">, after: Snapshot): Promise<void> {
    try {
      this.rev = await putDeck(this.id, { rev: this.rev, ...patch });
      this.saved = after;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : null;
      // 400 番台は、サーバーが断って何も書いていない。409 だけは、自分の保存が先に届いていたせいかもしれない
      if (status !== null && status < 500 && status !== 409) throw e;
      this.unsure = { after, ordered: !!patch.order };
      if (status !== 409) throw e;
      await this.settle();
      if (this.saved !== after) throw new Conflict();
    }
  }

  /** 返事が届かなかった保存が、届いていたかを確かめる */
  private async settle(): Promise<void> {
    if (!this.unsure) return;
    const { after, ordered } = this.unsure;
    const server = await loadDeck(this.id);
    if (server.rev !== this.rev) {
      // 版は 1 回の保存で 1 つ進む。ちょうど 1 つ進み、送った中身がそのまま入っていれば、自分の保存が届いていた
      const found = new Map(server.slides.map((s) => [s.id, s]));
      const arrived =
        server.rev === this.rev + 1 &&
        server.title === titleOf(after) &&
        same(after.theme, server.theme) &&
        after.slides.every((s) => same(s, found.get(s.id))) &&
        (!ordered || same(after.slides.map((s) => s.id), server.slides.map((s) => s.id)));
      if (!arrived) throw new Conflict();
      this.saved = after;
      this.rev = server.rev;
    }
    this.unsure = null;
  }
}
