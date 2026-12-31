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
const { db } = await import("@/lib/db");
const { user } = await import("@/lib/db/schema-auth");

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const now = new Date();
  for (const id of ["me", "other"]) await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: now, updatedAt: now });
});

const make = () => store.createCanvasDeck("me", "資料", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME), buildSlide("cards", DEFAULT_THEME)]);
const read = async (id: string) => {
  const deck = await store.getCanvasDeck("me", id);
  if (!deck) throw new Error("資料が読めない");
  return deck;
};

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

test("古い画面からの保存は断り、中身は変わらない", async () => {
  const id = await make();
  await store.saveCanvasDeck("me", id, { rev: 0, title: "先に保存", slides: [] });
  expect(await store.saveCanvasDeck("me", id, { rev: 0, title: "あとから", slides: [] })).toEqual({ ok: false, reason: "conflict" });
  expect((await read(id)).title).toBe("先に保存");
});

test("並びに知らないスライドがあれば、全部取り消す", async () => {
  const id = await make();
  const before = await read(id);
  expect(await store.saveCanvasDeck("me", id, { rev: 0, title: "だめ", slides: [], order: ["nothing"] })).toMatchObject({ ok: false });
  expect(await store.getCanvasDeck("me", id)).toEqual(before);
});

test("ほかの人の資料と型には触れない", async () => {
  const id = await make();
  expect(await store.getCanvasDeck("other", id)).toBeNull();
  expect(await store.saveCanvasDeck("other", id, { rev: 0, title: "x", slides: [] })).toEqual({ ok: false, reason: "not-found" });
  const t = await store.createTemplate("me", { ...DEFAULT_THEME, name: "うちの型" });
  expect(await store.getTemplateTheme("other", t)).toBeNull();
  expect(await store.updateTemplate("other", t, DEFAULT_THEME)).toBe(false);
  expect(await store.deleteTemplate("other", t)).toBe(false);
  expect((await store.listTemplates("me"))[0]).toMatchObject({ id: t, name: "うちの型", builtin: false });
  expect((await store.listTemplates("other")).every((x) => x.builtin)).toBe(true);
  expect(await store.deleteTemplate("me", t)).toBe(true);
});
