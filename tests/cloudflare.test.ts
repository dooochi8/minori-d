import { existsSync, globSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import nextConfig from "../next.config";

it("Cloudflare でまだ動かない Next.js の機能を使わない", () => {
  expect(nextConfig.cacheComponents ?? false).toBe(false);
  expect(["proxy.ts", "middleware.ts"].filter((file) => existsSync(file))).toEqual([]);
});

it("Worker にないファイルを、実行時に読まない", () => {
  const reading = globSync("{app,lib,components}/**/*.{ts,tsx}").filter((file) =>
    /from "(?:node:)?fs(?:\/promises)?"/.test(readFileSync(file, "utf8")),
  );
  expect(reading).toEqual([]);
});
