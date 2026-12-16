import "server-only";
import { parseFragment, serializeOuter } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import type { Slide } from "./types";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];

function isElement(node: Node): node is Element {
  return "tagName" in node;
}

function classList(el: Element): string[] {
  const value = el.attrs.find((a) => a.name === "class")?.value ?? "";
  return value.split(/\s+/).filter(Boolean);
}

function attr(el: Element, name: string): string | undefined {
  return el.attrs.find((a) => a.name === name)?.value;
}

function textContent(node: Node): string {
  if (node.nodeName === "#text") return (node as DefaultTreeAdapterMap["textNode"]).value;
  if (!("childNodes" in node)) return "";
  return node.childNodes.map(textContent).join("");
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 文書の順で最初の見出し（h1・h2・.dd-title）を探す */
function findFirstHeading(node: Node): Element | null {
  if (!("childNodes" in node)) return null;
  for (const child of node.childNodes) {
    if (!isElement(child)) continue;
    if (child.tagName === "h1" || child.tagName === "h2" || classList(child).includes("dd-title")) {
      return child;
    }
    const found = findFirstHeading(child);
    if (found) return found;
  }
  return null;
}

/** 台本の文字と改行を取り出す。br は改行に、ほかの空白はそのまま（ソースの改行やインデントは詰める） */
function notesText(aside: Element): string {
  const parts: string[] = [];
  for (const child of aside.childNodes) {
    if (isElement(child) && child.tagName === "br") parts.push("\n");
    else parts.push(textContent(child).replace(/\s+/g, " "));
  }
  return parts
    .join("")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}

/**
 * 同梱の（信頼できる）HTML の断片を、ページごとに分ける。
 * Step 1 は同梱のサンプルだけを読むので、ここでは許可リストの検査をしない。
 * 人がアップした HTML の検査は Step 4 で、表示とは別に足す。
 */
export function splitDeck(source: string): Slide[] {
  const fragment = parseFragment(source);
  const slides: Slide[] = [];

  for (const node of fragment.childNodes) {
    if (!isElement(node) || node.tagName !== "section" || !classList(node).includes("dd-page")) {
      continue;
    }
    const index = slides.length + 1;

    // 目次の名前と本文を取り出す前に、台本を取り除く（4-4）
    const asideIndex = node.childNodes.findIndex(
      (c) => isElement(c) && c.tagName === "aside" && classList(c).includes("dd-notes"),
    );
    let notes: string | null = null;
    if (asideIndex >= 0) {
      notes = notesText(node.childNodes[asideIndex] as Element) || null;
      node.childNodes.splice(asideIndex, 1);
    }

    const dataTitle = collapse(attr(node, "data-title") ?? "");
    const heading = findFirstHeading(node);
    const headingText = heading ? collapse(textContent(heading)) : "";
    const title = dataTitle || headingText || `ページ ${index}`;

    slides.push({ index, title, html: serializeOuter(node), notes });
  }

  return slides;
}
