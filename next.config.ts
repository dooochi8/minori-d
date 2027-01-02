import type { NextConfig } from "next";
import { SHARED_HEADERS } from "./lib/deck/share-headers";

const SECURITY_HEADERS = {
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
};

const entries = (headers: Record<string, string>) => Object.entries(headers).map(([key, value]) => ({ key, value }));

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.html": { condition: { query: "?raw" }, type: "text" },
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: entries(SECURITY_HEADERS) },
      { source: "/s/:path*", headers: entries(SHARED_HEADERS) },
      { source: "/api/s/:path*", headers: entries(SHARED_HEADERS) },
    ];
  },
};

export default nextConfig;
