import { ARROW_HEAD, CELL, LINE_HEIGHT, LIST, MARK_STRENGTH, PAGE_NUMBER, SAID } from "./metrics";
import { MOTION_CSS } from "./motion";

/** 画面で作ったスライドの HTML の書き出し。取り込んだ HTML（section.dd-page）と見分けるのに使う */
export const CANVAS_OPEN = '<section class="cv"';

/** 画面で作るスライド（section.cv）の CSS。発表の iframe と、編集画面の shadow DOM の両方に入れる */
export const CANVAS_CSS = `
.cv,.cv *,.cv *::before,.cv *::after{box-sizing:border-box}
.cv{--mark:color-mix(in srgb,var(--t-accent2) ${MARK_STRENGTH}%,transparent);position:relative;width:1280px;height:720px;overflow:hidden;display:block;background:var(--t-bg);color:var(--t-ink);font-family:var(--f-body);line-height:${LINE_HEIGHT.body};text-align:left}
.cv .back{position:absolute;inset:0;width:1280px;height:720px;object-fit:cover;display:block}
.cv .el{position:absolute}
.cv .el>div{width:100%;height:100%}
.cv .tx{display:flex;flex-direction:column;white-space:pre-wrap;overflow-wrap:anywhere;line-break:strict}
.cv .tx.middle{justify-content:center}.cv .tx.bottom{justify-content:flex-end}
.cv .tx.center{text-align:center}.cv .tx.right{text-align:right}
.cv .tx.bold{font-weight:700}
.cv .tx.big{line-height:${LINE_HEIGHT.big}}
.cv .tx.heading{font-family:var(--f-heading)}
.cv .tx em{font-style:normal;font-weight:700;color:var(--t-accent)}
.cv .tx.onfill em{color:inherit;text-decoration:underline;text-decoration-thickness:.08em;text-underline-offset:.18em}
.cv .tx .li{position:relative;padding-left:${LIST.indent}em}
.cv .tx .li+.li{margin-top:${LIST.gap}em}
.cv .tx .li::before{content:"";position:absolute;left:.12em;top:.56em;width:.38em;height:.38em;border-radius:50%;background:var(--t-accent)}
.cv .shape.said{padding:${SAID.y}px ${SAID.x}px}
.cv .shape.shadow{box-shadow:0 2px 6px rgb(0 0 0/7%),0 12px 28px rgb(0 0 0/9%)}
.cv .shape.arrow{clip-path:polygon(0 0,calc(100% - ${ARROW_HEAD}px) 0,100% 50%,calc(100% - ${ARROW_HEAD}px) 100%,0 100%)}
.cv .shape.arrow.said{padding-right:${SAID.beforeArrowHead}px}
.cv .im{overflow:hidden}
.cv .im img{display:block;width:100%;height:100%;object-fit:cover}
.cv .im.contain img{object-fit:contain}
.cv svg{display:block;width:100%;height:100%;overflow:visible}
.cv svg text{font-family:var(--f-body)}
.cv .stroke{stroke-dasharray:100}
.cv table{font:inherit;color:inherit;width:100%;height:100%;border-collapse:separate;border-spacing:0;table-layout:fixed}
.cv th,.cv td{padding:${CELL.y}em ${CELL.x}em;text-align:left;vertical-align:middle;border-bottom:1px solid var(--t-line);overflow-wrap:anywhere;font-weight:400}
.cv th{background:var(--t-accent);color:var(--t-onAccent);font-weight:700;border-bottom:0}
.cv th:first-child{border-radius:12px 0 0 0}.cv th:last-child{border-radius:0 12px 0 0}
.cv td:first-child{font-weight:700}
.cv .ch{position:relative}
.cv .hl{background:linear-gradient(transparent 62%,var(--mark) 62%,var(--mark) 94%,transparent 94%) no-repeat 0 0/100% 100%}
.cv .m-mark em{color:inherit}
.cv .reel{position:relative;display:inline-block;overflow:clip;white-space:nowrap}
.cv .reel>.size{visibility:hidden}
.cv .strip{position:absolute;left:0;right:0;top:0;transform:translateY(calc(-100% + 1lh));text-align:right}
.cv .strip>span{display:block;height:1lh}
.cv .bar{transform-origin:50% 100%;transform-box:fill-box}
.cv .bar.across{transform-origin:0 50%}
.cv .no{position:absolute;right:${PAGE_NUMBER.right}px;bottom:${PAGE_NUMBER.bottom}px;font-size:${PAGE_NUMBER.fs}px;color:var(--t-muted);font-variant-numeric:tabular-nums}
${MOTION_CSS}
`;
