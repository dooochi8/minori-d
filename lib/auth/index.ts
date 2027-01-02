import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { jwt } from "better-auth/plugins";
import { cimd } from "@better-auth/cimd";
import { mcp } from "@better-auth/mcp";
import { db, schema } from "@/lib/db";
import { fetchFromClientHost, isKnownClient } from "@/lib/mcp/clients";
import { MCP_URL, READ_SCOPE } from "@/lib/mcp/resource";
import { isAllowed } from "./allowlist";

const notAllowed = () =>
  new APIError("FORBIDDEN", { code: "NOT_ALLOWED", message: "このアカウントでは入れません" });

const UNUSED_PATHS = [
  "/token",
  "/oauth2/register",
  "/oauth2/create-client",
  "/oauth2/update-client",
  "/oauth2/delete-client",
  "/oauth2/client/rotate-secret",
  "/oauth2/introspect",
  "/oauth2/userinfo",
  "/oauth2/end-session",
  "/oauth2/update-consent",
  "/oauth2/delete-consent",
];

export const auth = betterAuth({
  appName: "minori space",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID ?? "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      prompt: "select_account",
    },
  },
  // 失敗したら自前のログイン画面に戻し、?error=… で理由を出す
  onAPIError: { errorURL: "/login" },
  databaseHooks: {
    user: {
      create: {
        // 許可リストにない・確認されていないメールのユーザーは作らない
        before: async (u) => {
          if (!isAllowed(u.email, u.emailVerified)) throw notAllowed();
        },
      },
    },
    session: {
      create: {
        // 既にいるユーザーでも、いまの許可リストにないならセッションを作らない
        before: async (s, ctx) => {
          const u = await ctx?.context.internalAdapter.findUserById(s.userId);
          if (!u || !isAllowed(u.email, u.emailVerified)) throw notAllowed();
        },
      },
    },
  },
  disabledPaths: UNUSED_PATHS,
  plugins: [
    jwt({ disableSettingJwtHeader: true }),
    mcp({
      resource: MCP_URL,
      scopes: [READ_SCOPE, "offline_access"],
      grantTypes: ["authorization_code", "refresh_token"],
      loginPage: "/login",
      consentPage: "/oauth/consent",
    }),
    cimd({
      metadataProfile: "mcp-2026-07-28",
      metadataStaleIfError: "6h",
      isMetadataDocumentUrlAllowed: isKnownClient,
      fetchClientMetadataResource: fetchFromClientHost,
    }),
    nextCookies(),
  ],
});
