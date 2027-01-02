import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import nextConfig from "../next.config";

it("Cloudflare でまだ動かない Next.js の機能を使わない", () => {
  expect(nextConfig.cacheComponents ?? false).toBe(false);
  expect(["proxy.ts", "middleware.ts"].filter((file) => existsSync(file))).toEqual([]);
});
