import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { auth } from "@/lib/auth";
import { ownerOfToken } from "@/lib/mcp/access";
import { MCP_URL, READ_SCOPE, RESOURCE_METADATA_URL } from "@/lib/mcp/resource";
import { createMinoriServer } from "@/lib/mcp/server";

const MAX_BODY_BYTES = 256 * 1024;

const disconnected = () =>
  Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message: "接続が切られています。つなぎ直してください。" }, id: null },
    {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer error="invalid_token", error_description="The connection was revoked", resource_metadata="${RESOURCE_METADATA_URL}", scope="${READ_SCOPE}"`,
      },
    },
  );

const handler = requireMcpAuth(
  auth,
  async (request, claims) => {
    const ownerId = await ownerOfToken(claims);
    if (!ownerId) return disconnected();
    return createMcpHandler(() => createMinoriServer(ownerId), { maxRequestBodySize: MAX_BODY_BYTES }).fetch(request);
  },
  { resource: MCP_URL, requiredScopes: [READ_SCOPE] },
);

export const GET = handler;
export const POST = handler;
export const DELETE = handler;
