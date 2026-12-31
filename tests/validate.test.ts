import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateDeckHtml } from "@/lib/deck/validate";
import { MAX_FILE_BYTES, MAX_SLIDES } from "@/lib/deck/limits";
import { safeNextPath } from "@/lib/auth/next-path";

const read = (f: string) => readFileSync(`samples/${f}`, "utf8");
const page = (body: string, attrs = "") => `<section class="dd-page"${attrs}>${body}</section>`;

describe("正しいサンプル", () => {
  it("5 枚に分かれ、目次の名前と台本が取れる", () => {
    const r = validateDeckHtml(read("valid.html"));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.slides.map((s) => s.title)).toEqual(["minori space とは", "見出しだけのページ", "ページ 3", "表と浮き出し", "最後のページ"]);
    expect(r.slides[0].notes?.split("\n")).toHaveLength(2);
    expect(r.slides[1].notes).toBeNull();
    // 台本は本文から外れる
    for (const s of r.slides) expect(s.html).not.toContain("<aside");
  });
});

describe("不正サンプル", () => {
  // 1 ページずつ別のファイルにしても、それぞれ表の理由で断られる
  const expected = [
    "タグ script", "属性 onclick", "タグ iframe", "タグ object", "タグ embed", "タグ form", "タグ input",
    "タグ button", "タグ a ", "タグ svg", "タグ link", "タグ meta", "タグ base", "タグ style", "属性 style",
    "属性 id", "属性 href", "タグ video", "クラス evil", "クラス dd-page は section だけ",
    "属性 data-title は section.dd-page だけ", "section.dd-page の中に section.dd-page",
    "aside.dd-notes は 1 ページに 0 か 1 個", "aside.dd-notes の中は文字と br だけ",
    "外部・相対の URL", "外部・相対の URL", "外部・相対の URL", "外部・相対の URL",
    "PNG・JPEG・WebP だけ", "中身が PNG ではない",
  ];
  const sections = read("invalid.html").split(/(?=<section class="dd-page" data-title="断る例)/).filter((s) => s.trim());

  it("30 例ある", () => expect(sections).toHaveLength(expected.length));

  sections.forEach((html, i) => {
    it(`断る例 ${i + 1} は、そのページだけの理由で断られる`, () => {
      const r = validateDeckHtml(html);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.errors).toHaveLength(1);
      expect(r.errors[0].page).toBe(1);
      expect(r.errors[0].reason + " ").toContain(expected[i]);
    });
  });

  it("ファイル全体でも断られ、途中のページの理由も全部返す", () => {
    const r = validateDeckHtml(read("invalid.html"));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(new Set(r.errors.filter((e) => e.page > 0).map((e) => e.page)).size).toBe(30);
  });

  it.each([
    ["invalid-toplevel-text.html", "ページの外に文字"],
    ["invalid-toplevel-element.html", "ページの外に div"],
    ["invalid-empty.html", "1 つもない"],
  ])("%s は %s で断られる", (f, reason) => {
    const r = validateDeckHtml(read(f));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].reason).toContain(reason);
  });
});

describe("上限", () => {
  it(`${MAX_SLIDES} 枚はよく、${MAX_SLIDES + 1} 枚は断る`, () => {
    expect(validateDeckHtml(Array.from({ length: MAX_SLIDES }, () => page("<h2>x</h2>")).join("\n")).ok).toBe(true);
    const r = validateDeckHtml(Array.from({ length: MAX_SLIDES + 1 }, () => page("<h2>x</h2>")).join("\n"));
    expect(r.ok).toBe(false);
  });

  it("1 MiB ちょうどはよく、1 バイト超えは断る（日本語の UTF-8 で数える）", () => {
    const shell = page("<p></p>");
    const fill = (bytes: number) => "あ".repeat(Math.floor(bytes / 3)) + "a".repeat(bytes % 3);
    const exact = page(`<p>${fill(MAX_FILE_BYTES - Buffer.byteLength(shell))}</p>`);
    expect(Buffer.byteLength(exact)).toBe(MAX_FILE_BYTES);
    expect(validateDeckHtml(exact).ok).toBe(true);
    const over = page(`<p>${fill(MAX_FILE_BYTES - Buffer.byteLength(shell) + 1)}</p>`);
    expect(validateDeckHtml(over).ok).toBe(false);
  });

  it("0 枚は断る", () => expect(validateDeckHtml("   ").ok).toBe(false));
});

describe("そのほかの断る例", () => {
  it.each([
    ["html の外枠", "<html><body>" + page("<h2>x</h2>") + "</body></html>"],
    ["template", page("<template><script>x</script></template>")],
    ["大文字の SCRIPT", page("<SCRIPT>x</SCRIPT>")],
    ["data: の SVG 画像", page('<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">')],
    ["javascript: の src", page('<img src="javascript:alert(1)">')],
    ["台本を入れ子の中に", page('<div><aside class="dd-notes">x</aside></div>')],
    ["section に別のクラス", '<section class="dd-page dd-dark"><h2>x</h2></section>'],
    ["section に id", page("<h2>x</h2>", ' id="a"')],
  ])("%s", (_, html) => expect(validateDeckHtml(html).ok).toBe(false));

  it("文章の中の URL の文字はよい", () => {
    expect(validateDeckHtml(page("<p>https://example.com/ を見てください</p>")).ok).toBe(true);
  });
  it("コメントは取り除いて通す", () => {
    const r = validateDeckHtml(page("<!-- メモ --><h2>x</h2>"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.slides[0].html).not.toContain("メモ");
  });
});

describe("ログインのあとの戻り先", () => {
  it.each([
    [null, "/"],
    ["/", "/"],
    ["/deck/20261216-ab12", "/deck/20261216-ab12"],
    ["/deck/20261216-ab12/edit", "/deck/20261216-ab12/edit"],
    ["/templates", "/templates"],
    ["/templates/../settings", "/"],
    ["https://evil.example.com/", "/"],
    ["//evil.example.com", "/"],
    ["/\\evil.example.com", "/"],
    ["javascript:alert(1)", "/"],
    ["/settings", "/"],
    ["/deck/../settings", "/"],
  ])("%s → %s", (next, want) => expect(safeNextPath(next)).toBe(want));
});

describe("書いたものを黙って変えない", () => {
  it("台本と目次の全角の空白は残し、HTML の改行や連続した空白だけをまとめる", () => {
    const r = validateDeckHtml(page("<h1>第1章　概要</h1><aside class=\"dd-notes\">\n  　一段落目です。<br>　山田　太郎  です。\n</aside>"));
    expect(r).toMatchObject({ ok: true, slides: [{ title: "第1章　概要", notes: "　一段落目です。\n　山田　太郎 です。" }] });
  });

  it.each([
    ["表の外の td", '<tr onclick="x"><td style="x">消える</td></tr>', "tr・td"],
    ["表の外の caption", "<caption>消える</caption>", "caption"],
    ["frame", '<frame src="https://example.com">', "frame"],
  ])("%s は、消さずに断る", (_name, body, tag) => {
    const r = validateDeckHtml(page(`<h2>x</h2>${body}`));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.reason).join()).toContain(tag);
  });

  it("tbody を書かない表と、閉じ忘れのない入れ子はそのまま通る", () => {
    expect(validateDeckHtml(page("<table><tr><td>1</td></tr></table><p><em>a<strong>b</strong></em></p>")).ok).toBe(true);
  });

  it("入れ子が深すぎるときは、理由をつけて断る", () => {
    const nest = (n: number) => page("<div>".repeat(n) + "x" + "</div>".repeat(n));
    expect(validateDeckHtml(nest(50)).ok).toBe(true);
    const r = validateDeckHtml(nest(20000));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0].reason).toContain("入れ子");
  });
});
