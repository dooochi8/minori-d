import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { beforeAll, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.stubEnv("DATABASE_URL", `file:${join(mkdtempSync(join(tmpdir(), "minori-")), "test.db")}`);

const { db } = await import("@/lib/db");
const { user } = await import("@/lib/db/schema-auth");
const { deck, shareLink } = await import("@/lib/db/schema");
const store = await import("@/lib/deck/store");
const share = await import("@/lib/deck/share");

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const now = new Date();
  for (const id of ["me", "other"]) {
    await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: now, updatedAt: now });
  }
});

const make = () =>
  store.createDeck("me", "資料", [
    { index: 1, title: "表紙", html: '<section class="dd-page"><h1>表紙</h1></section>', notes: "秘密の台本" },
    { index: 2, title: "二枚目", html: '<section class="dd-page"><h2>二枚目</h2></section>', notes: null },
  ]);
const shared = async () => {
  const id = await make();
  const link = await share.createShareLink("me", id);
  if (!link) throw new Error("リンクを作れない");
  return { id, token: link.token };
};

test("有効なリンクで資料が見え、台本はどこにも入らない", async () => {
  const { id, token } = await shared();
  const outline = await share.getSharedDeck(token);
  expect(outline).toEqual({ deckId: id, title: "資料", slides: [{ index: 1, title: "表紙" }, { index: 2, title: "二枚目" }] });
  const slide = await share.getSharedSlide(token, 1);
  expect(slide?.html).toContain("表紙");
  expect(JSON.stringify([outline, slide])).not.toContain("秘密の台本");
  expect(await share.getSharedSlide(token, 3)).toBeNull();
});

test("DB にはトークンそのものを残さない", async () => {
  const { id, token } = await shared();
  const rows = await db.select().from(shareLink).where(eq(shareLink.deckId, id));
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toContain(token);
});

test("期限が切れたリンクは開けず、共有していない扱いになる", async () => {
  const { id, token } = await shared();
  await db.update(shareLink).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(shareLink.deckId, id));
  expect(await share.getSharedDeck(token)).toBeNull();
  expect(await share.getShareStatus("me", id)).toEqual({ active: false, expiresAt: null });
});

test("作り直すと古いリンクは無効になり、新しいリンクだけが開く", async () => {
  const { id, token } = await shared();
  const next = await share.createShareLink("me", id);
  expect(await share.getSharedDeck(token)).toBeNull();
  expect(await share.getSharedDeck(next?.token ?? "")).not.toBeNull();
});

test("自分だけに戻すと、本文も目次も開けない", async () => {
  const { id, token } = await shared();
  expect(await share.revokeShareLinks("me", id)).toBe(true);
  expect(await share.getSharedDeck(token)).toBeNull();
  expect(await share.getSharedSlide(token, 1)).toBeNull();
});

test("公開範囲が自分だけなら、有効なリンクが残っていても開けない", async () => {
  const { id, token } = await shared();
  await db.update(deck).set({ visibility: "private" }).where(eq(deck.id, id));
  expect(await share.getSharedDeck(token)).toBeNull();
});

test("アーカイブすると開けず、戻しても古いリンクは生き返らない", async () => {
  const { id, token } = await shared();
  expect(await store.setArchived("me", id, true)).toBe(true);
  expect(await share.getSharedDeck(token)).toBeNull();
  expect(await share.createShareLink("me", id)).toBeNull();
  expect(await store.setArchived("me", id, false)).toBe(true);
  expect(await share.getSharedDeck(token)).toBeNull();
});

test("形の違うトークンは開けない", async () => {
  for (const token of ["", "%", "%E0%A4%A", "x".repeat(43), "x".repeat(44)]) expect(await share.getSharedDeck(token)).toBeNull();
});

test("ほかの人の資料は、読むこともアーカイブも共有もできない", async () => {
  const { id, token } = await shared();
  expect(await store.getDeckOutline("other", id)).toBeNull();
  expect(await store.getSlide("other", id, 1)).toBeNull();
  expect(await store.setArchived("other", id, true)).toBe(false);
  expect(await share.getShareStatus("other", id)).toBeNull();
  expect(await share.createShareLink("other", id)).toBeNull();
  expect(await share.revokeShareLinks("other", id)).toBe(false);
  expect((await store.listDecks("other", false)).map((d) => d.id)).not.toContain(id);
  expect(await share.getSharedDeck(token)).not.toBeNull();
  expect((await store.getSlide("me", id, 1))?.notes).toBe("秘密の台本");
});

test("資料の ID の日付は日本時間", async () => {
  vi.useFakeTimers({ now: new Date("2026-12-31T23:30:00Z"), toFake: ["Date"] });
  try {
    expect(await make()).toMatch(/^20270101-/);
  } finally {
    vi.useRealTimers();
  }
});
