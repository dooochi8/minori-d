/** 共有のページと API（ログイン不要）：キャッシュさせない・リファラーを出さない・検索に載せない */
export const SHARED_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
