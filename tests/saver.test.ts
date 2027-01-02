import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { DeckPatch } from "@/components/editor/deck-api";
import { Saver, type SaveState, type Snapshot } from "@/components/editor/saver";
import { buildSlide } from "@/lib/canvas/layouts";
import { BUILTIN_THEMES, DEFAULT_THEME } from "@/lib/canvas/themes";
import type { SlideDoc } from "@/lib/canvas/schema";

vi.mock("server-only", () => ({}));
vi.stubEnv("DATABASE_URL", `file:${join(mkdtempSync(join(tmpdir(), "minori-")), "test.db")}`);

const store = await import("@/lib/canvas/store");
const { listDecks } = await import("@/lib/deck/store");
const { db } = await import("@/lib/db");
const { user } = await import("@/lib/db/schema-auth");

/** 保存 1 回ごとの通信の具合。lost は「届いたが返事がない」、down は「届かない」、late は「返事がなく、あとから届く」 */
let line: ("ok" | "lost" | "down" | "late")[] = [];
/** 「late」で止めてある保存。呼ぶと、いま届く */
let late: (() => Promise<unknown>)[] = [];
let puts: DeckPatch[] = [];

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
/** 本物の保存の処理につないだ、通信の代わり */
async function server(url: string, init?: RequestInit): Promise<Response> {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  const [, , , id, slides] = pathname.split("/");
  if (init?.method === "POST") return answer(201, { id: await store.createCanvasDeck("me", JSON.parse(String(init.body)).title, DEFAULT_THEME, [buildSlide("blank", DEFAULT_THEME)]) });
  if (init?.method !== "PUT") return answer(200, slides ? await store.getCanvasPage("me", id, Number(searchParams.get("from"))) : await store.getCanvasHead("me", id));
  const state = line.shift() ?? "ok";
  if (state === "down") throw new TypeError("fetch failed");
  const patch = JSON.parse(String(init.body)) as DeckPatch;
  if (state === "late") {
    late.push(() => store.saveCanvasDeck("me", id, patch));
    throw new TypeError("fetch failed");
  }
  puts.push(patch);
  const result = await store.saveCanvasDeck("me", id, patch);
  if (state === "lost") throw new TypeError("fetch failed");
  if (result.ok) return answer(200, { rev: result.rev });
  if (result.reason === "not-found") return answer(404, { error: "資料が見つかりません" });
  return result.reason === "conflict" ? answer(409, { error: "ほかの画面で直されています" }) : answer(422, { error: result.reason });
}

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const now = new Date();
  await db.insert(user).values({ id: "me", name: "me", email: "me@example.com", emailVerified: true, createdAt: now, updatedAt: now });
});
beforeEach(() => {
  line = [];
  late = [];
  puts = [];
  vi.stubGlobal("fetch", server);
});

const read = async (id: string): Promise<Snapshot> => {
  const head = await store.getCanvasHead("me", id);
  const page = await store.getCanvasPage("me", id, 0);
  if (!head || !page) throw new Error("資料が読めない");
  return { title: head.title, theme: head.theme, slides: page.slides };
};
const count = async () => (await listDecks("me", false)).length;
const plain = (s: Snapshot) => JSON.parse(JSON.stringify(s));
async function open() {
  const id = await store.createCanvasDeck("me", "資料", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME), buildSlide("cards", DEFAULT_THEME)]);
  const states: SaveState[] = [];
  const base = await read(id);
  return { id, base, states, saver: new Saver(id, base, 0, (s) => states.push(s)) };
}
const withNotes = (s: Snapshot, notes: string): Snapshot => ({ ...s, slides: s.slides.map((d, i) => (i ? d : { ...d, notes })) });
/** 分けて送る大きさになる、重いスライド */
const heavy = (notes: string): SlideDoc => ({
  ...buildSlide("blank", DEFAULT_THEME),
  notes,
  els: [{ id: "i", t: "image", src: `data:image/png;base64,${"A".repeat(1_000_000)}`, x: 0, y: 0, w: 10, h: 10 }],
});

test("変わったスライドだけを送る", async () => {
  const { id, base, saver } = await open();
  const next = withNotes(base, "話すこと");
  expect(await saver.flush(() => next)).toBe(true);
  expect(puts.map((p) => p.slides.map((s) => s.id))).toEqual([[base.slides[0].id]]);
  expect(await read(id)).toEqual(next);
  expect(saver.needsSave(next)).toBe(false);
});

test("保存している間に元に戻しても、次の保存で元の中身に戻る", async () => {
  const { id, base, saver } = await open();
  await saver.flush(() => withNotes(base, "途中"));
  expect(saver.needsSave(base)).toBe(true);
  await saver.flush(() => base);
  expect(await read(id)).toEqual(base);
});

test("分けて送る途中で失敗してから元に戻すと、サーバーも元に戻る", async () => {
  const { id, base, states, saver } = await open();
  line = ["ok", "down"];
  const next: Snapshot = { ...base, slides: [...base.slides, heavy("1"), heavy("2")] };
  expect(await saver.flush(() => next)).toBe(false);
  expect(states.at(-1)?.kind).toBe("failed");
  expect((await read(id)).slides).toHaveLength(3);
  expect(await saver.flush(() => base)).toBe(true);
  expect(states.at(-1)?.kind).toBe("saved");
  expect(await read(id)).toEqual(base);
});

test("分けて送る途中で失敗しても、続きから送って全部そろう", async () => {
  const { id, base, saver } = await open();
  line = ["ok", "ok", "down"];
  const next: Snapshot = { title: "直した", theme: BUILTIN_THEMES[1].theme, slides: [heavy("1"), ...base.slides, heavy("2")] };
  expect(await saver.flush(() => next)).toBe(false);
  puts = [];
  expect(await saver.flush(() => next)).toBe(true);
  expect(puts).toHaveLength(1);
  expect(await read(id)).toEqual(plain(next));
});

test("届いたのに返事だけがなかった保存を、ほかの画面の直しと取り違えない", async () => {
  const { id, base, states, saver } = await open();
  line = ["lost"];
  const next = withNotes(base, "届いている");
  expect(await saver.flush(() => next)).toBe(false);
  expect(saver.needsSave(next)).toBe(true);
  const after = withNotes(base, "そのあとの直し");
  expect(await saver.flush(() => after)).toBe(true);
  expect(states.some((s) => s.kind === "conflict")).toBe(false);
  expect(await read(id)).toEqual(after);
});

test("返事がなかったあとに元に戻しても、サーバーに直しが残らない", async () => {
  const { id, base, saver } = await open();
  line = ["lost"];
  await saver.flush(() => withNotes(base, "届いている"));
  expect(await saver.flush(() => base)).toBe(true);
  expect(await read(id)).toEqual(base);
});

test("ほかの画面で直されていたら、上書きせずに止まる。返事がなかったあとでも同じ", async () => {
  for (const state of ["ok", "down", "lost"] as const) {
    const { id, base, states, saver } = await open();
    if (state !== "ok") {
      line = [state];
      await saver.flush(() => withNotes(base, "この画面"));
    }
    const rev = (await store.getCanvasHead("me", id))?.rev ?? -1;
    await store.saveCanvasDeck("me", id, { rev, title: "ほかの画面", slides: [] });
    expect(await saver.flush(() => withNotes(base, "この画面 2"))).toBe(false);
    expect(states.at(-1)?.kind).toBe("conflict");
    expect(saver.stopped).toBe(true);
    expect((await read(id)).title).toBe("ほかの画面");
  }
});

test("型だけの保存が届かず、ほかの画面がスライドを足していたら、消さずに止まる", async () => {
  const { id, base, states, saver } = await open();
  line = ["down"];
  await saver.flush(() => ({ ...base, theme: { ...base.theme } }));
  const added = buildSlide("table", DEFAULT_THEME);
  await store.saveCanvasDeck("me", id, { rev: 0, saveId: "other", slides: [added], order: [...base.slides.map((s) => s.id), added.id] });
  expect(await saver.flush(() => withNotes(base, "この画面"))).toBe(false);
  expect(states.at(-1)?.kind).toBe("conflict");
  expect((await read(id)).slides).toHaveLength(3);
});

test("あきらめた保存があとから届いても、元に戻した中身のまま。間に合って届いたときは、続きから直せる", async () => {
  const slow = await open();
  line = ["late"];
  await slow.saver.flush(() => withNotes(slow.base, "あきらめた直し"));
  expect(await slow.saver.flush(() => slow.base)).toBe(true);
  expect(await late[0]()).toEqual({ ok: false, reason: "conflict" });
  expect(await read(slow.id)).toEqual(slow.base);

  const quick = await open();
  late = [];
  line = ["late"];
  await quick.saver.flush(() => withNotes(quick.base, "あきらめた直し"));
  const send = globalThis.fetch;
  // 確かめたあと、次の保存の直前に届く
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") await late.shift()?.();
    return send(url, init);
  });
  const next = withNotes(quick.base, "次の直し");
  expect(await quick.saver.flush(() => next)).toBe(true);
  expect(quick.states.some((s) => s.kind === "conflict")).toBe(false);
  expect(await read(quick.id)).toEqual(next);
});

test("並べ替えだけが届かなかったときは、届いたことにしない", async () => {
  const { id, base, saver } = await open();
  line = ["down"];
  const next = { ...base, slides: base.slides.toReversed() };
  await saver.flush(() => next);
  expect(await saver.flush(() => next)).toBe(true);
  expect(await read(id)).toEqual(next);
});

test("断られた保存は、直せば続けられる", async () => {
  const { id, base, states, saver } = await open();
  const many: Snapshot = { ...base, slides: Array.from({ length: 101 }, () => buildSlide("blank", DEFAULT_THEME)) };
  expect(await saver.flush(() => many)).toBe(false);
  expect(states.at(-1)).toEqual({ kind: "failed", message: "too-many" });
  expect(await saver.flush(() => base)).toBe(true);
  expect(states.at(-1)?.kind).toBe("saved");
  expect(await read(id)).toEqual(base);
});

test("別の資料に残すのが途中で失敗しても、やり直すと同じ資料に全部そろう", async () => {
  const { base, saver } = await open();
  const now: Snapshot = { ...base, theme: BUILTIN_THEMES[1].theme, slides: [...base.slides, heavy("1"), heavy("2")] };
  const before = await count();
  line = ["ok", "ok", "down"];
  await expect(saver.saveAsCopy(now)).rejects.toThrow("別の資料として残せませんでした");
  const id = await saver.saveAsCopy(now);
  expect(await count()).toBe(before + 1);
  expect(await read(id)).toEqual({ ...plain(now), title: "資料（この画面の直し）" });
});

test("資料がなくなっていたら、そのことが分かる", async () => {
  const { base } = await open();
  const states: SaveState[] = [];
  const gone = new Saver("no-such-deck", base, 0, (s) => states.push(s));
  expect(await gone.flush(() => withNotes(base, "直し"))).toBe(false);
  expect(states.at(-1)).toEqual({ kind: "failed", message: "資料が見つかりません", gone: true });
});
