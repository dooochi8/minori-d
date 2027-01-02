import "server-only";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as authSchema from "./schema-auth";
import * as appSchema from "./schema";

/**
 * 手元はファイルの DB（file:./local.db）、Cloudflare では Turso の DB。環境変数で切り替える。
 */
const client = createClient({
  url: process.env.DATABASE_URL ?? "file:./local.db",
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  concurrency: Number.POSITIVE_INFINITY,
});

export const schema = { ...authSchema, ...appSchema };
export const db = drizzle(client, { schema });
