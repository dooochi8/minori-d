import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { allowedEmails, db, sessionFor } from "./session.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");
const base = process.env.BASE_URL || "http://localhost:3000";
const shots = process.argv[2];
const results = [];
const ok = (name, passed, extra = "") => results.push(`${passed ? "PASS" : "FAIL"} ${name} ${extra}`);

const callback = createServer((_request, response) => response.end("ok"));
await new Promise((resolve) => callback.listen(0, "127.0.0.1", resolve));
const redirectUri = `http://127.0.0.1:${callback.address().port}/callback`;
const clientId = "drive-client";
async function register(resource) {
  const now = Date.now();
  await db.execute({
    sql: "insert into oauth_client (id, client_id, name, redirect_uris, token_endpoint_auth_method, application_type, grant_types, response_types, created_at, updated_at) values (?, ?, ?, ?, 'none', 'native', ?, ?, ?, ?)",
    args: [randomUUID(), clientId, "ためしのアプリ", JSON.stringify(["http://127.0.0.1/callback"]), JSON.stringify(["authorization_code", "refresh_token"]), JSON.stringify(["code"]), now, now],
  });
  await db.execute({
    sql: "insert into oauth_client_resource (id, client_id, resource_id, created_at) values (?, ?, ?, ?)",
    args: [randomUUID(), clientId, resource, now],
  });
}

const verifier = randomBytes(32).toString("base64url");
const authorize = `${base}/api/auth/oauth2/authorize?${new URLSearchParams({
  response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: "decks:read offline_access", state: "drive",
  resource: `${base}/api/mcp`, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
})}`;
const token = async (params) => {
  const response = await fetch(`${base}/api/auth/oauth2/token`, { method: "POST", body: new URLSearchParams({ client_id: clientId, resource: `${base}/api/mcp`, ...params }) });
  return { status: response.status, body: await response.json() };
};
const mcp = async (access, method, params = {}) => {
  const response = await fetch(`${base}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(access ? { authorization: `Bearer ${access}` } : {}) },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return { status: response.status, challenge: response.headers.get("www-authenticate") ?? "", body: JSON.parse(data ? data.slice(6) : text) };
};
const tool = async (access, name, args = {}) => JSON.parse((await mcp(access, "tools/call", { name, arguments: args })).body.result.content[0].text);

const browser = await chromium.launch();
try {
  const refused = await mcp(null, "tools/list");
  const metadataUrl = /resource_metadata="([^"]+)"/.exec(refused.challenge)?.[1];
  const resource = metadataUrl ? await (await fetch(metadataUrl)).json() : {};
  ok("つなぐ前は 401 で、許可の仕組みの場所を返す", refused.status === 401 && resource.resource === `${base}/api/mcp`, refused.challenge);
  const issuer = new URL(resource.authorization_servers[0]);
  const server = await (await fetch(`${base}/.well-known/oauth-authorization-server${issuer.pathname}`)).json();
  ok("相手の情報を URL で受け取れると知らせる", server.client_id_metadata_document_supported === true);

  await register(resource.resource);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(authorize);
  ok("ログインしていなければ、ログイン画面に回る", new URL(visitor.url()).pathname === "/login" && (await visitor.locator("main").innerText()).includes("AI から資料を読めるように"));
  const [signIn] = await Promise.all([
    visitor.waitForRequest((request) => request.url().endsWith("/api/auth/sign-in/social")),
    visitor.getByRole("button", { name: "Google でログイン" }).click(),
  ]);
  ok("ログインのあとに許可へ戻れるよう、つなぐ情報を引き継ぐ", String(signIn.postDataJSON().oauth_query).includes(`client_id=${clientId}`));
  await visitor.context().close();

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await context.addCookies([{ name: "better-auth.session_token", value: (await sessionFor(allowedEmails[0])).cookie, url: base }]);
  const page = await context.newPage();
  const made = await context.request.post(`${base}/api/canvas`, { headers: { origin: base }, data: { title: "つなぐ資料", templateId: "builtin-minori", layouts: ["cover", "cards"] } });
  const { id } = await made.json();

  await page.goto(authorize);
  const consent = await page.locator("main").innerText();
  ok("許可の画面に、相手の名前と行き先が出る", consent.includes("ためしのアプリ に資料を見せますか？") && consent.includes(new URL(redirectUri).host));
  await page.screenshot({ path: `${shots}/consent.png` });
  await page.getByRole("button", { name: "許可する", exact: true }).click();
  await page.waitForURL(`${redirectUri}**`);
  const back = new URL(page.url());
  ok("許可すると、相手に戻る", back.searchParams.get("state") === "drive" && back.searchParams.get("iss") === issuer.href, back.searchParams.get("iss") ?? "");
  const issued = await token({ grant_type: "authorization_code", code: back.searchParams.get("code"), redirect_uri: redirectUri, code_verifier: verifier });
  ok("鍵を受け取れる", issued.status === 200 && Boolean(issued.body.refresh_token), String(issued.status));
  const access = issued.body.access_token;

  const hello = await mcp(access, "initialize", { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "drive", version: "1" } });
  ok("古い版の作法でつながる", hello.body.result?.protocolVersion === "2025-11-25");
  const { decks } = await tool(access, "list_decks");
  ok("資料の一覧を読める", decks.length === 1 && decks[0].deck_id === id, JSON.stringify(decks));
  const read = await tool(access, "read_slides", { deck_id: id, slides: [1, 2] });
  ok("スライドの部品を読める", read.slides.length === 2 && read.slides[1].els.length > 5);
  const guide = await tool(access, "get_guide");
  ok("型と動きの一覧を読める", guide.motion.kinds.length === 28 && guide.templates.length > 0);

  await page.goto(`${base}/connections`);
  ok("つないだ相手が画面に出る", (await page.getByTestId("connections").innerText()).includes("ためしのアプリ"));
  ok("登録する URL が出る", (await page.getByTestId("mcp-url").innerText()) === `${base}/api/mcp`);
  await page.screenshot({ path: `${shots}/connections.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok("スマホの幅でも横にはみ出さない", overflow <= 0, String(overflow));
  const covered = await page.getByRole("navigation", { name: "メニュー" }).evaluate((nav) => {
    const box = nav.getBoundingClientRect();
    return [...nav.parentElement.children].some((other) => {
      const o = other.getBoundingClientRect();
      return other !== nav && o.left < box.right && box.left < o.right && o.top < box.bottom && box.top < o.bottom;
    });
  });
  ok("スマホの幅でも、メニューがロゴやアカウントに重ならない", !covered);
  await page.screenshot({ path: `${shots}/connections-phone.png`, fullPage: true });
  await page.getByRole("button", { name: "ためしのアプリ の接続を切る" }).click();
  await page.getByText("まだ何もつながっていません。").waitFor();
  const after = await mcp(access, "tools/list");
  ok("接続を切ると、すぐ読めなくなる", after.status === 401 && after.challenge.includes("invalid_token"), String(after.status));
  const renewed = await token({ grant_type: "refresh_token", refresh_token: issued.body.refresh_token });
  ok("切ったあとは、更新の鍵も使えない", renewed.body.error === "invalid_grant", JSON.stringify(renewed.body));
} finally {
  await browser.close();
  callback.close();
  console.log(results.join("\n"));
}
if (results.some((line) => line.startsWith("FAIL"))) process.exitCode = 1;
