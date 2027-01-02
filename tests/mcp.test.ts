import { createHash, createHmac, randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { buildSlide } from "@/lib/canvas/layouts";
import { MAX_ELEMENTS, type SlideDoc } from "@/lib/canvas/schema";
import { DEFAULT_THEME } from "@/lib/canvas/themes";

const ORIGIN = "https://space.example.com";
const SECRET = "test-secret-test-secret-test-secret";
const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";

vi.mock("server-only", () => ({}));
vi.stubEnv("DATABASE_URL", `file:${join(mkdtempSync(join(tmpdir(), "minori-")), "test.db")}`);
vi.stubEnv("BETTER_AUTH_URL", ORIGIN);
vi.stubEnv("BETTER_AUTH_SECRET", SECRET);
vi.stubEnv("ALLOWED_EMAILS", "me@example.com,other@example.com");

const fetched = vi.fn(async (input: string | URL | Request): Promise<Response> => {
  const url = String(input instanceof Request ? input.url : input);
  const document = {
    client_id: url,
    client_name: "Claude",
    client_uri: "https://claude.ai",
    redirect_uris: [CALLBACK],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
  return Response.json(document);
});
vi.stubGlobal("fetch", fetched);

const { auth } = await import("@/lib/auth");
const { db } = await import("@/lib/db");
const { session, user } = await import("@/lib/db/schema-auth");
const { createCanvasDeck } = await import("@/lib/canvas/store");
const { createDeck, setArchived } = await import("@/lib/deck/store");
const { disconnect, listConnections } = await import("@/lib/mcp/access");
const { fetchFromClientHost } = await import("@/lib/mcp/clients");
const route = await import("@/app/api/mcp/route");

beforeAll(async () => {
  await migrate(db as never, { migrationsFolder: "drizzle" });
  const now = new Date();
  for (const id of ["me", "other"]) {
    await db.insert(user).values({ id, name: id, email: `${id}@example.com`, emailVerified: true, createdAt: now, updatedAt: now });
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.stubEnv("ALLOWED_EMAILS", "me@example.com,other@example.com");
});

async function login(userId: string): Promise<string> {
  const token = randomBytes(16).toString("hex");
  const now = new Date();
  await db.insert(session).values({ id: token, token, userId, createdAt: now, updatedAt: now, expiresAt: new Date(now.getTime() + 86_400_000) });
  const signature = createHmac("sha256", SECRET).update(token).digest("base64");
  return `__Secure-better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

const verifier = randomBytes(32).toString("base64url");
const authorizeUrl = (changes: Record<string, string> = {}) =>
  `${ORIGIN}/api/auth/oauth2/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: CLAUDE,
    redirect_uri: CALLBACK,
    scope: "decks:read offline_access",
    state: "state-1",
    resource: `${ORIGIN}/api/mcp`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    ...changes,
  })}`;
const open = async (url: string, cookie: string) => {
  const response = await auth.handler(new Request(url, { headers: { cookie, accept: "text/html" } }));
  return new URL(response.headers.get("location") ?? "about:blank", ORIGIN);
};
const answer = async (consentPage: URL, cookie: string, accept: boolean) => {
  const response = await auth.handler(new Request(`${ORIGIN}/api/auth/oauth2/consent`, {
    method: "POST",
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ accept, oauth_query: consentPage.search.slice(1) }),
  }));
  return { status: response.status, body: await response.json() };
};
const tokenRequest = async (params: Record<string, string>) => {
  const response = await auth.handler(new Request(`${ORIGIN}/api/auth/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLAUDE, resource: `${ORIGIN}/api/mcp`, ...params }),
  }));
  return { status: response.status, body: await response.json() };
};
async function connect(userId: string) {
  const cookie = await login(userId);
  let page = await open(authorizeUrl(), cookie);
  if (page.pathname === "/oauth/consent") page = new URL((await answer(page, cookie, true)).body.url);
  const { body } = await tokenRequest({
    grant_type: "authorization_code",
    code: page.searchParams.get("code") ?? "",
    redirect_uri: CALLBACK,
    code_verifier: verifier,
  });
  return { access: String(body.access_token), refresh: String(body.refresh_token) };
}

const post = (body: object, token?: string) =>
  route.POST(new Request(`${ORIGIN}/api/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
  }));
async function message(response: Response) {
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(data ? data.slice(6) : text);
}
async function call(token: string, name: string, args: object = {}) {
  const { result } = await message(await post({ method: "tools/call", params: { name, arguments: args } }, token));
  const text: string = result.content[0].text;
  return { failed: result.isError === true, text, data: result.isError ? null : JSON.parse(text) };
}

test("つなぐ前は、ログインの仕組みの場所を添えて断る", async () => {
  const response = await post({ method: "tools/list" });
  expect(response.status).toBe(401);
  const challenge = response.headers.get("www-authenticate") ?? "";
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(challenge)?.[1] ?? "";
  const resource = await (await auth.handler(new Request(metadataUrl))).json();
  expect(resource).toMatchObject({ resource: `${ORIGIN}/api/mcp`, scopes_supported: ["decks:read"] });
  const [issuer] = resource.authorization_servers;
  const server = await (await auth.handler(new Request(`${ORIGIN}/.well-known/oauth-authorization-server${new URL(issuer).pathname}`))).json();
  expect(server).toMatchObject({
    issuer,
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    code_challenge_methods_supported: ["S256"],
  });
  expect(server.token_endpoint_auth_methods_supported).toContain("none");
  expect(server.registration_endpoint).toBeUndefined();
});

test("ログインと許可を経て、古い版の作法でも道具を使える", async () => {
  const { access } = await connect("me");
  const hello = await message(await post({
    method: "initialize",
    params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  }, access));
  expect(hello.result).toMatchObject({ protocolVersion: "2025-11-25", serverInfo: { name: "minori-space" } });
  expect(hello.result.instructions.length).toBeLessThanOrEqual(512);
  const { result } = await message(await post({ method: "tools/list" }, access));
  expect(result.tools.map((tool: { name: string }) => tool.name)).toEqual(["list_decks", "read_slides", "get_guide"]);
  for (const tool of result.tools) expect(tool.annotations.readOnlyHint).toBe(true);
});

test("許可しないと、鍵は渡らない", async () => {
  const cookie = await login("other");
  const page = await open(authorizeUrl(), cookie);
  expect(page.pathname).toBe("/oauth/consent");
  const back = new URL((await answer(page, cookie, false)).body.url);
  expect(back.searchParams.get("error")).toBe("access_denied");
  expect(back.searchParams.get("code")).toBeNull();
  expect(await listConnections("other")).toEqual([]);
});

test("許可の画面の中身を書き換えると、許可できない", async () => {
  const cookie = await login("other");
  const page = await open(authorizeUrl(), cookie);
  page.searchParams.set("redirect_uri", "https://evil.example.com/");
  expect((await answer(page, cookie, true)).status).toBe(400);
});

test("一覧にない相手からはつなげず、相手の情報も読みに行かない", async () => {
  fetched.mockClear();
  const url = authorizeUrl({ client_id: "https://evil.example.com/client.json" });
  const response = await auth.handler(new Request(url, { headers: { cookie: await login("other"), accept: "text/html" } }));
  expect(response.status).toBe(400);
  expect((await response.json()).error).toBe("invalid_client");
  expect(fetched).not.toHaveBeenCalled();
});

test("登録と違う戻り先には、何も渡さない", async () => {
  const page = await open(authorizeUrl({ redirect_uri: "https://evil.example.com/" }), await login("other"));
  expect(page.origin + page.pathname).toBe(`${ORIGIN}/login`);
  expect(page.searchParams.get("error")).toBe("invalid_redirect");
});

test("自分の資料だけが見える。アーカイブした資料は見えない", async () => {
  const mine = await createCanvasDeck("me", "自分の提案", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME)]);
  const old = await createCanvasDeck("me", "古い提案", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME)]);
  await setArchived("me", old, true);
  const others = await createCanvasDeck("other", "人の提案", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME)]);
  const { access } = await connect("me");
  const { data } = await call(access, "list_decks", { title_contains: "提案" });
  expect(data.decks.map((deck: { deck_id: string }) => deck.deck_id)).toEqual([mine]);
  for (const id of [others, old]) {
    expect(await call(access, "read_slides", { deck_id: id })).toMatchObject({ failed: true });
    expect(await call(access, "read_slides", { deck_id: id, slides: [1] })).toMatchObject({ failed: true });
  }
});

test("目次を見てから、要るスライドの部品・動き・台本を読める。画像の中身は返さない", async () => {
  const picture: SlideDoc = {
    id: "s1", master: "content", notes: "ここで間をとる",
    els: [
      { id: "a", t: "text", role: "title", s: "写真", x: 80, y: 60, w: 800, h: 80, fs: 40, c: "ink", an: { k: "up", d: 0, t: 0.7 } },
      { id: "b", t: "image", src: "data:image/png;base64,AAAA", alt: "店の前", x: 80, y: 200, w: 400, h: 300 },
    ],
  };
  const id = await createCanvasDeck("me", "写真の資料", DEFAULT_THEME, [buildSlide("cover", DEFAULT_THEME), picture]);
  const { access } = await connect("me");
  const outline = await call(access, "read_slides", { deck_id: id });
  expect(outline.data.outline).toEqual([{ index: 1, title: "資料のタイトル" }, { index: 2, title: "写真" }]);
  const { text, data } = await call(access, "read_slides", { deck_id: id, slides: [2] });
  expect(data.slides).toMatchObject([{ index: 2, heading: "写真", notes: "ここで間をとる", els: [{ an: { k: "up" } }, { src: "[画像]", alt: "店の前" }] }]);
  expect(text).not.toContain("base64");
  expect(await call(access, "read_slides", { deck_id: id, slides: [3] })).toMatchObject({ failed: true });
});

test("取り込んだ HTML の資料は、文章だけを返す", async () => {
  const html = '<section class="dd-page"><h1>はじめに</h1><ul><li>一つ目</li><li>二つ目</li></ul><table><tbody><tr><td>費用</td><td>小さい</td></tr></tbody></table></section>';
  const id = await createDeck("me", "取り込み", [{ index: 1, title: "はじめに", html, notes: null }]);
  const { access } = await connect("me");
  const { data } = await call(access, "read_slides", { deck_id: id, slides: [1] });
  expect(data.slides).toEqual([{ index: 1, heading: "はじめに", text: "はじめに\n一つ目\n二つ目\n費用 | 小さい", notes: "" }]);
});

test("長いスライドは、読める分だけを返して残りを知らせる", async () => {
  const long = (id: string): SlideDoc => ({
    id, master: "content", notes: "",
    els: Array.from({ length: MAX_ELEMENTS }, (_, i) => ({ id: `e${i}`, t: "text", s: "あ".repeat(100), x: 0, y: 0, w: 100, h: 20, fs: 12, c: "ink" })),
  });
  const id = await createCanvasDeck("me", "長い資料", DEFAULT_THEME, [long("s1"), long("s2")]);
  const { access } = await connect("me");
  const { text, data } = await call(access, "read_slides", { deck_id: id, slides: [1, 2] });
  expect(data.slides.map((slide: { index: number }) => slide.index)).toEqual([1]);
  expect(data.not_returned.map((slide: { index: number }) => slide.index)).toEqual([2]);
  expect(text.length).toBeLessThan(70_000);
});

test("型・ひな形・動きの一覧を返す", async () => {
  const { access } = await connect("me");
  const { data } = await call(access, "get_guide");
  expect(data.motion.kinds).toHaveLength(28);
  expect(data.templates.length).toBeGreaterThan(0);
});

test("接続を切ると、渡した鍵はすぐ使えなくなる。つなぎ直しても古い鍵は戻らない", async () => {
  const first = await connect("me");
  await connect("other");
  expect((await post({ method: "tools/list" }, first.access)).status).toBe(200);
  await disconnect("me", CLAUDE);
  expect(await listConnections("me")).toEqual([]);
  expect(await listConnections("other")).toMatchObject([{ name: "Claude" }]);
  const refused = await post({ method: "tools/list" }, first.access);
  expect(refused.status).toBe(401);
  expect(refused.headers.get("www-authenticate")).toContain('error="invalid_token"');
  expect((await tokenRequest({ grant_type: "refresh_token", refresh_token: first.refresh })).body.error).toBe("invalid_grant");

  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 2000 });
  const second = await connect("me");
  expect((await post({ method: "tools/list" }, second.access)).status).toBe(200);
  expect((await post({ method: "tools/list" }, first.access)).status).toBe(401);
  await disconnect("me", CLAUDE);
});

test("更新の鍵で、つなぎ直さずに続けられる", async () => {
  const { refresh } = await connect("me");
  const { body } = await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh });
  expect((await post({ method: "tools/list" }, body.access_token)).status).toBe(200);
});

test("許可リストから外すか、メールの確認が消えると、つないだままでも読めない", async () => {
  const { access } = await connect("me");
  vi.stubEnv("ALLOWED_EMAILS", "other@example.com");
  expect((await post({ method: "tools/list" }, access)).status).toBe(401);
  vi.stubEnv("ALLOWED_EMAILS", "me@example.com");
  await db.update(user).set({ emailVerified: false }).where(eq(user.id, "me"));
  expect((await post({ method: "tools/list" }, access)).status).toBe(401);
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, "me"));
});

test("使わない入口は閉じている", async () => {
  const cookie = await login("me");
  for (const path of ["token", "oauth2/register", "oauth2/create-client", "oauth2/introspect", "oauth2/userinfo"]) {
    for (const method of ["GET", "POST"]) {
      const response = await auth.handler(new Request(`${ORIGIN}/api/auth/${path}`, {
        method,
        headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
        ...(method === "POST" ? { body: "{}" } : {}),
      }));
      expect([path, method, response.status]).toEqual([path, method, 404]);
    }
  }
});

test("つなぐ相手の情報は、決めた場所からだけ読む", async () => {
  fetched.mockClear();
  for (const url of ["https://evil.example.com/a", "http://claude.ai/a", "https://claude.ai:8443/a", "https://claude.ai.evil.example.com/a"]) {
    await expect(fetchFromClientHost(url)).rejects.toThrow();
  }
  expect(fetched).not.toHaveBeenCalled();
});
