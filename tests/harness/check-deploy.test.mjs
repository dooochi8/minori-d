import assert from "node:assert/strict";
import { test } from "node:test";
import { deployProblems } from "../../scripts/check-deploy.mjs";

const ready = { envFiles: [], changes: "", head: "a", main: "a" };

test("main の最新で、手元の鍵のファイルがなければ公開できる", () => {
  assert.deepEqual(deployProblems(ready), []);
});

test("鍵のファイル、未コミットの変更、main でないコミットは、それぞれ止める", () => {
  assert.equal(deployProblems({ ...ready, envFiles: [".env.local"] }).length, 1);
  assert.equal(deployProblems({ ...ready, changes: " M a.ts" }).length, 1);
  assert.equal(deployProblems({ ...ready, head: "b" }).length, 1);
});
