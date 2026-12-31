import { CANVAS_CSS, CANVAS_OPEN } from "@/lib/canvas/css";
import { DECK_CSS } from "./deck-css";

/**
 * iframe の srcdoc に入れる文書を作る。
 * head のいちばん先頭に CSP の meta を置き、そのあとに信頼できる共通の CSS を埋め込む（要件定義 6 章）。
 * - 画像は data: だけ、CSS はこの文書の中の style だけ、ほかの読み込みは全部止める
 * - iframe 側の sandbox には権限を足さないので、スクリプトはそもそも動かない
 */
export const SLIDE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";

const PRINT_CSS = "html{-webkit-print-color-adjust:exact;print-color-adjust:exact}";
const FRAME_CSS = "html,body{margin:0;padding:0;width:1280px;height:720px;overflow:hidden}";

/** 取り込んだ HTML（section.dd-page）と、画面で作ったスライド（section.cv）では、使う CSS が違う */
export function buildSlideSrcDoc(sectionHtml: string, options: { animate?: boolean } = {}): string {
  return (
    "<!DOCTYPE html><html lang=\"ja\"><head>" +
    `<meta http-equiv="Content-Security-Policy" content="${SLIDE_CSP}">` +
    "<meta charset=\"utf-8\">" +
    `<style>${PRINT_CSS}${sectionHtml.startsWith(CANVAS_OPEN) ? FRAME_CSS + CANVAS_CSS : DECK_CSS}</style>` +
    "</head>" +
    (options.animate ? "<body class=\"dd-animate\">" : "<body>") +
    sectionHtml +
    "</body></html>"
  );
}
