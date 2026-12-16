import { defineConfig } from "drizzle-kit";

// 手元と Vercel（Turso）に同じマイグレーションを当てる
//   npm run db:generate  … スキーマからマイグレーションを作る
//   npm run db:migrate   … DATABASE_URL の DB に当てる（未設定なら file:./local.db）
export default defineConfig({
  schema: ["./lib/db/schema-auth.ts", "./lib/db/schema.ts"],
  out: "./drizzle",
  dialect: "turso",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "file:./local.db",
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
  },
});
