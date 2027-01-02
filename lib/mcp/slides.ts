import "server-only";
import { parseFragment } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import { slideHeading, slideName } from "@/lib/canvas/frame";
import type { SlideDoc } from "@/lib/canvas/schema";
import { getCanvasSlides } from "@/lib/canvas/store";
import { getSlide, type DeckOutline } from "@/lib/deck/store";

const MAX_CHARS = 60_000;
const IMAGE = "[画像]";
const BLOCKS = new Set(["h1", "h2", "p", "li", "tr", "div", "br"]);

type Node = DefaultTreeAdapterMap["node"];

function plainText(node: Node): string {
  if ("value" in node) return node.value;
  if (node.nodeName === "img") return IMAGE;
  if (!("childNodes" in node)) return "";
  const text = node.childNodes.map(plainText).join(node.nodeName === "tr" ? " | " : "");
  return BLOCKS.has(node.nodeName) ? `${text}\n` : text;
}

const textOfHtml = (html: string) =>
  plainText(parseFragment(html)).split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");

const forReading = (doc: SlideDoc, index: number) => ({
  index,
  heading: slideName(slideHeading(doc), index),
  ...doc,
  els: doc.els.map((el) => (el.t === "image" ? { ...el, src: IMAGE } : el)),
});

async function load(ownerId: string, deck: DeckOutline, indexes: number[]) {
  if (deck.kind === "canvas") {
    const slides = await getCanvasSlides(ownerId, deck.id, indexes);
    return slides.map(({ index, doc }) => forReading(doc, index));
  }
  const slides = await Promise.all(indexes.map((index) => getSlide(ownerId, deck.id, index)));
  return slides.flatMap((slide) =>
    slide ? [{ index: slide.index, heading: slide.title, text: textOfHtml(slide.html), notes: slide.notes ?? "" }] : [],
  );
}

export async function readForAi(ownerId: string, deck: DeckOutline, indexes: number[]) {
  const loaded = await load(ownerId, deck, indexes);
  let used = 0;
  const slides = [];
  const notReturned = [];
  for (const slide of loaded) {
    used += JSON.stringify(slide).length;
    if (used > MAX_CHARS) notReturned.push({ index: slide.index, heading: slide.heading });
    else slides.push(slide);
  }
  return { slides, notReturned };
}
