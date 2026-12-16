/**
 * 取り込む HTML を、要件定義 4-4 の約束（許可リスト）で検査し、ページに分ける。
 * 許可にないものは全部断る。1 ページでも外れていれば資料として確定しない。
 * 表示とは分けて、サーバーで使う（Step 4 の取り込み、Step 6 の MCP）。
 */
import { parseFragment, serializeOuter } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_SLIDES } from "./limits";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type ParentNode = DefaultTreeAdapterMap["parentNode"];

export type ValidSlide = { index: number; title: string; html: string; notes: string | null };
export type ValidationError = {
  /** 1 から数えたページ番号。ファイル全体のことなら 0 */
  page: number;
  reason: string;
};
export type ValidationResult =
  | { ok: true; slides: ValidSlide[] }
  | { ok: false; errors: ValidationError[] };

/** 本文で使ってよいタグ */
const BODY_TAGS = new Set([
  "h1", "h2", "p", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td",
  "div", "span", "em", "strong", "br", "img",
]);

/** 本文の要素に付けてよいクラス（アプリの共通 CSS のクラスだけ） */
const BODY_CLASSES = new Set([
  "dd-title", "dd-eyebrow", "dd-lead", "dd-card", "dd-pale", "dd-dark", "dd-num", "dd-tag", "dd-small",
  "dd-row", "dd-col", "dd-grid-2", "dd-grid-3", "dd-grid-4", "dd-list", "dd-in",
  "dd-d1", "dd-d2", "dd-d3", "dd-d4", "dd-d5", "dd-d6",
]);

const IMAGE_TYPES: Record<string, (b: Buffer) => boolean> = {
  png: (b) => b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpeg: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
};

const isElement = (n: Node): n is Element => "tagName" in n;
const isText = (n: Node): n is DefaultTreeAdapterMap["textNode"] => n.nodeName === "#text";
const isComment = (n: Node) => n.nodeName === "#comment";

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}
function classList(el: Element): string[] {
  return (attr(el, "class") ?? "").split(/\s+/).filter(Boolean);
}
function textContent(node: Node): string {
  if (isText(node)) return node.value;
  if (!("childNodes" in node)) return "";
  return node.childNodes.map(textContent).join("");
}
const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** コメントを取り除く（保存しない） */
function stripComments(node: ParentNode) {
  node.childNodes = node.childNodes.filter((c) => !isComment(c));
  for (const c of node.childNodes) if ("childNodes" in c) stripComments(c as ParentNode);
}

function checkImage(src: string | undefined): string | null {
  if (!src) return "img に src がない";
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]*)$/i.exec(src.trim());
  if (!m) {
    if (/^data:/i.test(src.trim())) return "画像の形式は data: の PNG・JPEG・WebP だけ";
    return "img の src は data: の PNG・JPEG・WebP だけ（外部・相対の URL は使えない）";
  }
  const kind = m[1].toLowerCase();
  const b64 = m[2].replace(/\s+/g, "");
  if (b64.length % 4 !== 0 || /=[^=]/.test(b64)) return "画像の Base64 が壊れている";
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length > MAX_IMAGE_BYTES) return "画像 1 枚が 1 MiB を超えている";
  if (!IMAGE_TYPES[kind](bytes)) return `data:image/${kind} だが中身が ${kind.toUpperCase()} ではない`;
  return null;
}

/** ページの中の要素を、許可リストで検査する */
function checkTree(node: ParentNode, errors: Set<string>, ctx: { notes: number }, isPageRoot: boolean) {
  for (const child of node.childNodes) {
    if (!isElement(child)) continue;
    const tag = child.tagName;

    if (tag === "section") {
      errors.add(classList(child).includes("dd-page") ? "section.dd-page の中に section.dd-page は入れられない" : "タグ section は dd-page のときだけ");
      continue;
    }

    if (tag === "aside") {
      const classes = classList(child);
      if (!(classes.length === 1 && classes[0] === "dd-notes")) {
        errors.add("タグ aside は dd-notes のときだけ");
        continue;
      }
      if (!isPageRoot) {
        errors.add("aside.dd-notes は section.dd-page の直下にだけ置ける");
        continue;
      }
      ctx.notes += 1;
      if (ctx.notes > 1) errors.add("aside.dd-notes は 1 ページに 0 か 1 個");
      for (const a of child.attrs) if (a.name !== "class") errors.add(`属性 ${a.name} は使えない`);
      for (const c of child.childNodes) {
        if (isText(c) || (isElement(c) && c.tagName === "br" && c.attrs.length === 0)) continue;
        errors.add("aside.dd-notes の中は文字と br だけ");
        break;
      }
      continue;
    }

    if (!BODY_TAGS.has(tag)) {
      errors.add(`タグ ${tag} は使えない`);
      continue;
    }

    for (const a of child.attrs) {
      if (a.name === "class") {
        for (const c of a.value.split(/\s+/).filter(Boolean)) {
          if (c === "dd-page") errors.add("クラス dd-page は section だけ");
          else if (c === "dd-notes") errors.add("クラス dd-notes は aside だけ");
          else if (!BODY_CLASSES.has(c)) errors.add(`クラス ${c} は使えない`);
        }
      } else if (tag === "img" && (a.name === "src" || a.name === "alt")) {
        // src は下で検査する
      } else if (a.name === "data-title") {
        errors.add("属性 data-title は section.dd-page だけ");
      } else {
        errors.add(`属性 ${a.name} は使えない`);
      }
    }
    if (tag === "img") {
      const problem = checkImage(attr(child, "src"));
      if (problem) errors.add(problem);
    }
    checkTree(child, errors, ctx, false);
  }
}

function findFirstHeading(node: Node): Element | null {
  if (!("childNodes" in node)) return null;
  for (const child of node.childNodes) {
    if (!isElement(child)) continue;
    if (child.tagName === "h1" || child.tagName === "h2" || classList(child).includes("dd-title")) return child;
    const found = findFirstHeading(child);
    if (found) return found;
  }
  return null;
}

function notesText(aside: Element): string {
  const parts: string[] = [];
  for (const child of aside.childNodes) {
    if (isElement(child) && child.tagName === "br") parts.push("\n");
    else parts.push(textContent(child).replace(/\s+/g, " "));
  }
  return parts
    .join("")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .trim();
}

export function utf8Bytes(s: string): number {
  return Buffer.byteLength(s, "utf8");
}

export function validateDeckHtml(source: string): ValidationResult {
  const fileErrors: ValidationError[] = [];
  if (utf8Bytes(source) > MAX_FILE_BYTES) {
    return { ok: false, errors: [{ page: 0, reason: "ファイルが 1 MiB を超えている" }] };
  }
  // 断片として解くと、html・head・body のタグは黙って消えるので、先に断る
  if (/<\s*(!doctype|html|head|body|frameset)\b/i.test(source)) {
    fileErrors.push({ page: 0, reason: "html・head・body の外枠は書かない（section.dd-page だけを並べる）" });
  }

  const tokenErrors: string[] = [];
  const fragment = parseFragment(source, {
    onParseError: (e) => tokenErrors.push(`${e.code}（${e.startLine} 行目）`),
  });
  if (tokenErrors.length > 0) {
    fileErrors.push({ page: 0, reason: `HTML の書き方に誤りがある：${tokenErrors.slice(0, 3).join("、")}` });
  }
  stripComments(fragment);

  const sections: Element[] = [];
  for (const node of fragment.childNodes) {
    if (isText(node)) {
      if (node.value.trim() !== "") fileErrors.push({ page: 0, reason: "ページの外に文字がある（いちばん外側には section.dd-page だけ）" });
      continue;
    }
    if (isElement(node) && node.tagName === "section" && classList(node).includes("dd-page")) {
      sections.push(node);
      continue;
    }
    const name = isElement(node) ? node.tagName : node.nodeName;
    fileErrors.push({ page: 0, reason: `ページの外に ${name} がある（いちばん外側には section.dd-page だけ）` });
  }

  if (sections.length === 0) fileErrors.push({ page: 0, reason: "section.dd-page が 1 つもない" });
  if (sections.length > MAX_SLIDES) fileErrors.push({ page: 0, reason: `${MAX_SLIDES} 枚を超えている（${sections.length} 枚）` });

  const pageErrors: ValidationError[] = [];
  const slides: ValidSlide[] = [];
  sections.forEach((section, i) => {
    const index = i + 1;
    const errors = new Set<string>();
    const classes = classList(section);
    if (!(classes.length === 1 && classes[0] === "dd-page")) errors.add("section に付けてよいクラスは dd-page だけ");
    for (const a of section.attrs) {
      if (a.name !== "class" && a.name !== "data-title") errors.add(`属性 ${a.name} は使えない`);
    }
    checkTree(section, errors, { notes: 0 }, true);
    for (const reason of errors) pageErrors.push({ page: index, reason });
    if (errors.size > 0) return;

    // 目次の名前と本文を取り出す前に、台本を取り除く
    const asideIndex = section.childNodes.findIndex(
      (c) => isElement(c) && c.tagName === "aside",
    );
    let notes: string | null = null;
    if (asideIndex >= 0) {
      notes = notesText(section.childNodes[asideIndex] as Element) || null;
      section.childNodes.splice(asideIndex, 1);
    }
    const dataTitle = collapse(attr(section, "data-title") ?? "");
    const heading = findFirstHeading(section);
    const title = dataTitle || (heading ? collapse(textContent(heading)) : "") || `ページ ${index}`;
    slides.push({ index, title, html: serializeOuter(section), notes });
  });

  const errors = [...fileErrors, ...pageErrors];
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, slides };
}

/** 「3 ページ目：script」の形にする */
export function formatError(e: ValidationError): string {
  return e.page === 0 ? `ファイル全体：${e.reason}` : `${e.page} ページ目：${e.reason}`;
}
