import { CANVAS_CSS } from "@/lib/canvas/css";

let sheet: CSSStyleSheet | undefined;
function canvasSheet(): CSSStyleSheet {
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(CANVAS_CSS);
  }
  return sheet;
}

export function canvasLayer(host: HTMLElement): HTMLElement {
  const root = host.shadowRoot ?? host.attachShadow({ mode: "open" });
  const drawn = root.firstElementChild;
  if (drawn instanceof HTMLElement) return drawn;
  root.adoptedStyleSheets = [canvasSheet()];
  const layer = document.createElement("div");
  root.append(layer);
  return layer;
}

export function paint(layer: HTMLElement, html: string, moving: boolean) {
  layer.className = moving ? "dd-animate" : "cv-edit";
  layer.innerHTML = html;
}
