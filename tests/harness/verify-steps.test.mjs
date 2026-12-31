import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PRE_PUSH_CHECKS } from "../../scripts/pre-push.mjs";

const read = (file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const { scripts } = JSON.parse(read("package.json"));
const steps = (command) => command.split(" && ").flatMap((step) => (step === "pnpm test" ? steps(scripts.test) : [step]));
const verify = steps(scripts.verify);

test("CI は pnpm verify と同じ検査を、同じ順で回す", () => {
  const ci = [...read(".github/workflows/ci.yml").matchAll(/^\s+run: (pnpm (?!install).+)$/gmu)].map(([, command]) => command);
  assert.deepEqual(ci, verify);
});

test("push 前の検査は pnpm verify に含まれる", () => {
  const missing = PRE_PUSH_CHECKS.map((command) => command.join(" ")).filter((command) => !verify.includes(command));
  assert.deepEqual(missing, []);
});
