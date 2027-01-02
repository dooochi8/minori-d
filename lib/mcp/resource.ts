const ORIGIN = new URL(process.env.BETTER_AUTH_URL || "http://localhost:3000").origin;

export const MCP_URL = `${ORIGIN}/api/mcp`;
export const READ_SCOPE = "decks:read";
export const RESOURCE_METADATA_URL = `${ORIGIN}/.well-known/oauth-protected-resource/api/mcp`;
