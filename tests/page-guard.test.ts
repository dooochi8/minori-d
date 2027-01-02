import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const WITHOUT_LOGIN = ["app/login/page.tsx", "app/s/[token]/page.tsx"];

describe("ページの入口", () => {
  const pages = globSync("app/**/page.tsx").sort();

  it("ログインなしで開けるページは、ログイン画面と共有のページだけ", () => {
    const open = pages.filter((page) => !/await requireUser\(/.test(readFileSync(page, "utf8")));
    expect(open).toEqual(WITHOUT_LOGIN);
  });

  it("ログインの確認を待つ前に、画面を送り始めない", () => {
    const streaming = [...pages, ...globSync("app/**/{layout,loading}.tsx")].filter(
      (file) => file.endsWith("loading.tsx") || /<Suspense/.test(readFileSync(file, "utf8")),
    );
    expect(streaming).toEqual([]);
  });
});
