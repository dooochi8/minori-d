const CLIENTS = [
  { id: "https://claude.ai/oauth/mcp-oauth-client-metadata", name: "Claude" },
  { id: "https://claude.ai/oauth/claude-code-client-metadata", name: "Claude Code" },
  { id: "https://chatgpt.com/oauth/client.json", name: "ChatGPT" },
  { id: "https://chatgpt.com/oauth/codex/client.json", name: "Codex" },
];
const CLIENT_HOSTS = new Set(CLIENTS.map((client) => new URL(client.id).hostname));

export const isKnownClient = (clientId: string) => CLIENTS.some((client) => client.id === clientId);

export const clientName = (clientId: string, registered: string | null) =>
  CLIENTS.find((client) => client.id === clientId)?.name ?? registered ?? "名前のないアプリ";

export async function fetchFromClientHost(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== "https:" || url.port !== "" || !CLIENT_HOSTS.has(url.hostname)) throw new Error("つなぐ相手の一覧にない場所は読まない");
  return fetch(url, { headers: init?.headers, signal: init?.signal, redirect: "manual", cache: "no-store" });
}
