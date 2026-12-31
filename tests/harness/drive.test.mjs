import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const driveScript = fileURLToPath(new URL("../../scripts/drive.mjs", import.meta.url));
const recordPid = (name) => `require("node:fs").writeFileSync(require("node:path").join(process.env.PIDS, "${name}"), String(process.pid));`;
const server = `${recordPid("server")}
console.log("server says hello");
require("node:http").createServer((_, response) => response.end("ok")).listen(Number(process.argv.at(-1)));`;

function project(t, checkScript) {
  const root = mkdtempSync(path.join(tmpdir(), "drive-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const put = (file, content) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  };
  put("package.json", "{}");
  put("bin/pnpm", "#!/bin/sh\nexit 0\n");
  chmodSync(path.join(root, "bin/pnpm"), 0o755);
  put("node_modules/next/dist/bin/next", server);
  put("node_modules/drizzle-kit/bin.cjs", "");
  put("scripts/dev-session.mjs", "");
  put("scripts/check-step1.cjs", checkScript);
  mkdirSync(path.join(root, "tmp"));
  mkdirSync(path.join(root, "pids"));
  copyFileSync(driveScript, path.join(root, "scripts/drive.mjs"));
  const env = { ...process.env, PATH: `${path.join(root, "bin")}:${process.env.PATH}`, TMPDIR: path.join(root, "tmp"), PIDS: path.join(root, "pids") };
  const child = spawn(process.execPath, [path.join(root, "scripts/drive.mjs"), "step1"], { env, stdio: "ignore" });
  const exit = new Promise((resolve) => child.once("exit", resolve));
  return { root, child, exit };
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

test("途中で止めると、サーバー・確認スクリプト・一時ファイルを残さない", { timeout: 30_000 }, async (t) => {
  const { root, child, exit } = project(t, `${recordPid("check")} setInterval(() => {}, 1000);`);
  const pidFile = (name) => path.join(root, "pids", name);
  while (!existsSync(pidFile("check")) || readFileSync(pidFile("check"), "utf8") === "") await wait(50);
  const pids = ["server", "check"].map((name) => Number(readFileSync(pidFile(name), "utf8")));
  t.after(() => pids.filter(alive).forEach((pid) => process.kill(pid)));
  assert.ok(pids.every(alive));
  child.kill("SIGTERM");
  assert.equal(await exit, 143);
  await wait(200);
  assert.deepEqual(pids.filter(alive), []);
  assert.deepEqual(readdirSync(path.join(root, "tmp")), []);
});

test("失敗した確認は不合格にし、サーバーの記録を残す", { timeout: 30_000 }, async (t) => {
  const { root, exit } = project(t, 'console.log("PASS 1つ目\\nFAIL 2つ目"); process.exitCode = 1;');
  assert.equal(await exit, 1);
  const [run] = readdirSync(path.join(root, ".artifacts/drive"));
  assert.match(readFileSync(path.join(root, ".artifacts/drive", run, "step1/server.log"), "utf8"), /server says hello/u);
});

test("確認が1つも出なければ不合格にする", { timeout: 30_000 }, async (t) => {
  const { exit } = project(t, "");
  assert.equal(await exit, 1);
});
