import { readFileSync } from "node:fs";
import { readPptx } from "@/lib/brand/pptx";
import type { Theme } from "@/lib/canvas/schema";

const LOGO = "data:image/png;base64,iVBORw0KGgo=";

export const companyTheme = async (): Promise<Theme> =>
  (await readPptx(new Uint8Array(readFileSync("tests/fixtures/sample-brand.pptx")), async () => ({ src: LOGO, w: 200, h: 100 }), "架空の会社.pptx")).theme;
