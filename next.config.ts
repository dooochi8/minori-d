import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    // 共有のページ（ログイン不要）：キャッシュさせない・リファラーを出さない・検索に載せない
    const shared = [
      { key: "Cache-Control", value: "no-store" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ];
    return [
      { source: "/s/:path*", headers: shared },
      { source: "/api/s/:path*", headers: shared },
    ];
  },
};

export default nextConfig;
