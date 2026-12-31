// PDF を読むときに使う辞書（日本語の文字コード・標準の書体・画像の展開）を、public/pdfjs に写す。dev と build の前に動く
import { cpSync, rmSync } from "node:fs";

const from = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const to = new URL("../public/pdfjs/", import.meta.url);
rmSync(to, { recursive: true, force: true });
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(new URL(`${dir}/`, from), new URL(`${dir}/`, to), { recursive: true });
