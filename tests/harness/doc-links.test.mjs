import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const pinned = path.join("docs", "third-party");
const docs = readdirSync(path.join(root, "docs"), { recursive: true })
  .map((name) => path.join("docs", name))
  .filter((name) => name.endsWith(".md") && !name.startsWith(pinned));
const skills = readdirSync(path.join(root, ".agents/skills")).map((name) => path.join(".agents/skills", name, "SKILL.md"));

function brokenLinks(file, text) {
  return [...text.matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)(?:#[^)\s]*)?\)/gu)]
    .map(([, target]) => target)
    .filter((target) => !existsSync(path.resolve(root, path.dirname(file), target)))
    .map((target) => `${file}: ${target}`);
}

test("手順書とスキルの相対リンクは、実在するファイルを指す", () => {
  const broken = ["AGENTS.md", "README.md", ".agents/skills/poteto-mode/references/runtime.md", ...docs, ...skills].flatMap((file) => brokenLinks(file, readFileSync(path.join(root, file), "utf8")));
  assert.deepEqual(broken, []);
});

test("存在しないファイルへのリンクは見つかる", () => {
  assert.deepEqual(brokenLinks("docs/github.md", "[a](linear.md) [b](harness/README.md#x) [c](https://example.com/x.md)"), ["docs/github.md: harness/README.md"]);
});
