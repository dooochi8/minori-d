import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, expect, test, vi } from "vitest";
import { buildSlide } from "@/lib/canvas/layouts";
import { DEFAULT_THEME } from "@/lib/canvas/themes";

vi.mock("server-only", () => ({}));
vi.stubEnv("DATABASE_URL", `file:${join(mkdtempSync(join(tmpdir(), "minori-")), "test.db")}`);

const store = await import("@/lib/canvas/store");
const { readOutline, readSlide } = await import("@/lib/deck/content");
const { db } = await import("@/lib/db");
const { user } = await import("@/lib/db/schema-auth");

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const now = new Date();
  for (const id of ["me", "other"]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: now, updatedAt: now });
});

/** 名前・型と、全部のスライド */
async function read(id: string, maxBytes?: number) {
  const head = await store.getCanvasHead("me", id);
  if (!head) throw new Error("資料が読めない");
  const slides = [];
  let pages = 0;
  for (let from: number | null = 0; from !== null; pages++) {
    const page = await store.getCanvasPage("me", id, from, maxBytes);
    if (!page) throw new Error("スライドが読めない");
    slides.push(...page.slides);
    from = page.next;
  }
  return { ...head, pages, slides };
}
const make = () => store.createCanvasDeck("me", "資料", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME), buildSlide("cards", DEFAULT_THEME)]);

test("直したスライドだけを送って、並べ替え・削除もできる", async () => {
  const id = await make();
  const { slides } = await read(id);
  const added = buildSlide("table", DEFAULT_THEME);
  const res = await store.saveCanvasDeck("me", id, { rev: 0, title: "新しい名前", slides: [added], order: [added.id, slides[0].id] });
  expect(res).toMatchObject({ ok: true, rev: 1 });
  const after = await read(id);
  expect(after.title).toBe("新しい名前");
  expect(after.slides.map((s) => s.id)).toEqual([added.id, slides[0].id]);
});

test("スライドが多くても、1 回の保存で DB に送る回数は増えない", async () => {
  const id = await make();
  const slides = Array.from({ length: 100 }, () => buildSlide("cards", DEFAULT_THEME));
  const open = db.$client.transaction.bind(db.$client);
  let sent = 0;
  const spy = vi.spyOn(db.$client, "transaction").mockImplementation(async () => {
    const tx = await open("write");
    const execute = tx.execute.bind(tx);
    tx.execute = (statement) => {
      sent++;
      return execute(statement);
    };
    return tx;
  });
  const res = await store.saveCanvasDeck("me", id, { rev: 0, slides, order: slides.map((s) => s.id) });
  spy.mockRestore();
  expect(res).toMatchObject({ ok: true });
  expect(sent).toBeGreaterThan(0);
  expect(sent).toBeLessThan(15);
  expect((await read(id)).slides).toEqual(slides);

  const [first, second] = slides;
  const fixed = [{ ...first, notes: "直した" }, second];
  await store.saveCanvasDeck("me", id, { rev: 1, slides: fixed });
  expect((await read(id)).slides.slice(0, 2)).toEqual(fixed);
});

test("古い画面からの保存は断り、中身は変わらない", async () => {
  const id = await make();
  await store.saveCanvasDeck("me", id, { rev: 0, title: "先に保存", slides: [] });
  expect(await store.saveCanvasDeck("me", id, { rev: 0, title: "あとから", slides: [] })).toEqual({ ok: false, reason: "conflict" });
  expect((await read(id)).title).toBe("先に保存");
});

test("同じ保存が 2 回届いても、1 回だけ書いて同じ版を返す", async () => {
  const id = await make();
  const patch = { rev: 0, saveId: "a", title: "1 回", slides: [] };
  expect(await store.saveCanvasDeck("me", id, patch)).toEqual({ ok: true, rev: 1 });
  expect(await store.saveCanvasDeck("me", id, patch)).toEqual({ ok: true, rev: 1 });
  expect(await store.saveCanvasDeck("me", id, { ...patch, saveId: "b" })).toEqual({ ok: false, reason: "conflict" });
});

test("並びに知らないスライドがあれば、全部取り消す", async () => {
  const id = await make();
  const before = await read(id);
  expect(await store.saveCanvasDeck("me", id, { rev: 0, title: "だめ", slides: [], order: ["nothing"] })).toMatchObject({ ok: false });
  expect(await read(id)).toEqual(before);
});

test("大きい資料は、何回かに分けて全部読める", async () => {
  const id = await make();
  const whole = await read(id);
  const split = await read(id, 10);
  expect([whole.pages, split.pages]).toEqual([1, 2]);
  expect(split.slides).toEqual(whole.slides);
});

test("文字のないスライドの名前は、並べ替えたあとの番号になる", async () => {
  const id = await make();
  const { slides } = await read(id);
  const empty = { ...buildSlide("blank", DEFAULT_THEME), els: [] };
  await store.saveCanvasDeck("me", id, { rev: 0, slides: [empty], order: [slides[0].id, slides[1].id, empty.id] });
  expect((await readOutline(id, "canvas")).at(-1)).toEqual({ index: 3, title: "ページ 3" });
  await store.saveCanvasDeck("me", id, { rev: 1, slides: [], order: [slides[0].id, empty.id, slides[1].id] });
  expect((await readSlide(id, "canvas", 2))?.title).toBe("ページ 2");
});

test("100 枚の資料でも、入れ替えを何回かに分けて送れる。最後に 100 枚を超えていたら断る", async () => {
  const many = Array.from({ length: 100 }, () => buildSlide("blank", DEFAULT_THEME));
  const id = await store.createCanvasDeck("me", "100 枚", DEFAULT_THEME, many);
  const extra = buildSlide("cover", DEFAULT_THEME);
  expect(await store.saveCanvasDeck("me", id, { rev: 0, slides: [extra] })).toMatchObject({ ok: true });
  const ids = many.map((s) => s.id);
  expect(await store.saveCanvasDeck("me", id, { rev: 1, slides: [], order: [...ids, extra.id] })).toEqual({ ok: false, reason: "too-many" });
  expect(await store.saveCanvasDeck("me", id, { rev: 1, slides: [], order: [...ids.slice(1), extra.id] })).toMatchObject({ ok: true });
});

test("ほかの人の資料と型には触れない", async () => {
  const id = await make();
  expect(await store.getCanvasHead("other", id)).toBeNull();
  expect(await store.getCanvasPage("other", id, 0)).toBeNull();
  expect(await store.saveCanvasDeck("other", id, { rev: 0, title: "x", slides: [] })).toEqual({ ok: false, reason: "not-found" });
  const t = await store.createTemplate("me", { ...DEFAULT_THEME, name: "うちの型" });
  expect(await store.getTemplateTheme("other", t)).toBeNull();
  expect(await store.updateTemplate("other", t, DEFAULT_THEME)).toBe(false);
  expect(await store.deleteTemplate("other", t)).toBe(false);
  expect((await store.listTemplates("me"))[0]).toMatchObject({ id: t, name: "うちの型", builtin: false });
  expect((await store.listTemplates("other")).every((x) => x.builtin)).toBe(true);
  expect(await store.deleteTemplate("me", t)).toBe(true);
});
