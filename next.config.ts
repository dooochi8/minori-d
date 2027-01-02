import type { NextConfig } from "next";
import { SHARED_HEADERS } from "./lib/deck/share-headers";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.html": { condition: { query: "?raw" }, type: "text" },
    },
  },
  async headers() {
    const shared = Object.entries(SHARED_HEADERS).map(([key, value]) => ({ key, value }));
    return [
      { source: "/s/:path*", headers: shared },
      { source: "/api/s/:path*", headers: shared },
    ];
  },
};

export default nextConfig;
