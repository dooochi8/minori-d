import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const RETIRED = [/\bnpm (?:run|ci|test)\b/u, /\beslint\b/iu, /docs\/issues\.md/u, /Issue手順/u, /Issue・PR/u, /マージは本人/u, /本人にマージ/u, /\bRefs #N\b/u, /\bCloses #N\b/u];
const history = /^docs\/(?:step\d-check\.md|third-party\/)/u;
const docs = readdirSync(path.join(root, "docs"), { recursive: true })
  .map((name) => path.posix.join("docs", name.split(path.sep).join("/")))
  .filter((name) => name.endsWith(".md") && !history.test(name));
const guides = ["AGENTS.md", "README.md", ".github/PULL_REQUEST_TEMPLATE.md", ".agents/skills/github-workflow/SKILL.md", ".agents/skills/verify/SKILL.md", ".agents/skills/prd-to-issues/SKILL.md", ".agents/skills/poteto-mode/SKILL.md", ".agents/skills/poteto-mode/references/runtime.md"];

const retired = (text) => RETIRED.flatMap((term) => text.match(term)?.[0] ?? []);

test("手順書に、やめた運用（npm・ESLint・GitHub Issues・本人のマージ）の言葉が残っていない", () => {
  const left = [...guides, ...docs].flatMap((file) => retired(readFileSync(path.join(root, file), "utf8")).map((term) => `${file}: ${term}`));
  assert.deepEqual(left, []);
});

test("やめた運用の言葉は見つかる", () => {
  assert.deepEqual(retired("Issue・PR・CI を GitHub で扱い、マージは本人が行う。npm run lint"), ["npm run", "Issue・PR", "マージは本人"]);
});
