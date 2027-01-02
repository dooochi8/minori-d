import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { db, schema } from "@/lib/db";
import { isAllowed } from "./allowlist";

const notAllowed = () =>
  new APIError("FORBIDDEN", { code: "NOT_ALLOWED", message: "このアカウントでは入れません" });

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
  advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
  plugins: [nextCookies()],
});
