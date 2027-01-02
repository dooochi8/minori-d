#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = fileURLToPath(new URL("..", import.meta.url));
const nextBin = path.join(root, "node_modules/next/dist/bin/next");
const drizzleBin = path.join(root, "node_modules/drizzle-kit/bin.cjs");
const openNextBin = path.join(root, "node_modules/@opennextjs/cloudflare/dist/cli/index.js");
const wranglerBin = path.join(root, "node_modules/wrangler/bin/wrangler.js");
const sqldBin = process.env.SQLD_PATH || "sqld";
const CONCURRENCY = 3;
const SCENARIO_TIMEOUT_MS = 240_000;
const SERVER_TIMEOUT_MS = 30_000;

const SCENARIOS = {
  step1: { script: "check-step1.cjs", entry: "/deck/sample" },
  step2: { script: "check-step2.cjs", entry: "/deck/sample" },
  step3: { script: "check-step3.mjs", entry: "/" },
  step4: { script: "check-step4.mjs", entry: "/" },
  step5: { script: "check-step5.mjs", entry: "/" },
  editor: { script: "check-editor.mjs", entry: "" },
  templates: { script: "check-templates.mjs", entry: "" },
  export: { script: "check-export.mjs", entry: "" },
  motion: { script: "check-motion.mjs", entry: "" },
  scenes: { script: "check-scenes.mjs", entry: "" },
};

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

async function waitForServer(url, server) {
  const deadline = Date.now() + SERVER_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) throw new Error("サーバーが起動の途中で終わった");
    const response = await fetch(url).catch(() => null);
    if (response?.status === 200) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`サーバーが ${SERVER_TIMEOUT_MS / 1000} 秒で応答しない`);
}

function stop(server) {
  if (server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => {
    server.once("exit", resolve);
    server.kill("SIGTERM");
  });
}

const EXIT_CODES = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
const controller = new AbortController();
const { signal } = controller;
for (const [name, code] of Object.entries(EXIT_CODES)) {
  process.on(name, () => {
    process.exitCode = code;
    controller.abort();
  });
}

const RUNTIMES = {
  node: {
    buildSteps: [["pnpm", ["build"]]],
    async openDatabase(work) {
      return `file:${path.join(work, "drive.db")}`;
    },
    appArgs: ({ port }) => [nextBin, "start", "-p", String(port)],
  },
  cloudflare: {
    buildSteps: [
      [process.execPath, [openNextBin, "build"]],
      [process.execPath, [openNextBin, "populateCache", "local"]],
    ],
    async openDatabase(work, serve) {
      const address = `127.0.0.1:${await freePort()}`;
      await serve(sqldBin, ["--no-welcome", "--db-path", path.join(work, "sqld"), "--http-listen-addr", address], `http://${address}/health`);
      return `http://${address}`;
    },
    appArgs: ({ port, work, settings }) => [
      wranglerBin, "dev", "--port", String(port), "--inspector-port", "0", "--persist-to", path.join(work, "wrangler"),
      ...Object.entries(settings).flatMap(([key, value]) => ["--var", `${key}:${value}`]),
    ],
  },
};

async function build({ buildSteps }) {
  const work = mkdtempSync(path.join(tmpdir(), "minori-drive-build-"));
  const env = { ...process.env, DATABASE_URL: `file:${path.join(work, "build.db")}`, DATABASE_AUTH_TOKEN: "" };
  try {
    for (const [command, args] of buildSteps) {
      await new Promise((resolve, reject) => {
        const child = spawn(command, args, { cwd: root, env, stdio: "inherit", signal });
        child.once("error", reject);
        child.once("exit", (code) => (code === 0 ? resolve() : reject(new Error(`build が失敗した（終了コード ${code}）`))));
      });
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

async function drive(name, evidence, runtime) {
  const { script, entry } = SCENARIOS[name];
  const shots = path.join(evidence, name);
  mkdirSync(shots, { recursive: true });
  const work = mkdtempSync(path.join(tmpdir(), `minori-drive-${name}-`));
  const started = Date.now();
  const servers = [];
  let log = "";
  let serverLog = "";
  let passed = false;
  try {
    const serve = async (command, args, url, env = process.env) => {
      const server = spawn(command, args, { cwd: root, env, stdio: ["ignore", "pipe", "pipe"], signal });
      servers.unshift(server);
      server.on("error", (error) => (serverLog += `${error.message}\n`));
      for (const stream of [server.stdout, server.stderr]) stream.on("data", (chunk) => (serverLog += chunk));
      await waitForServer(url, server);
    };
    const port = await freePort();
    const origin = `http://localhost:${port}`;
    const settings = {
      BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
      BETTER_AUTH_URL: origin,
      GOOGLE_CLIENT_ID: "drive",
      GOOGLE_CLIENT_SECRET: "drive",
      ALLOWED_EMAILS: "drive@example.com,other@example.com",
      DATABASE_URL: await runtime.openDatabase(work, serve),
      DATABASE_AUTH_TOKEN: "",
    };
    const env = { ...process.env, ...settings, BASE_URL: `${origin}${entry}`, SHOTS_DIR: shots };
    const options = { cwd: root, env, maxBuffer: 32 * 1024 * 1024, signal };
    await run(process.execPath, [drizzleBin, "migrate"], options);
    await serve(process.execPath, runtime.appArgs({ port, work, settings }), `${origin}/login`, env);
    const { stdout: cookie } = await run(process.execPath, ["scripts/dev-session.mjs"], options);
    const result = await run(process.execPath, [path.join("scripts", script), shots], {
      ...options,
      env: { ...env, SESSION_COOKIE: cookie.trim() },
      timeout: SCENARIO_TIMEOUT_MS,
    });
    log = result.stdout + result.stderr;
    passed = /^(?:PASS|ok) /mu.test(log) && !/^FAIL /mu.test(log);
  } catch (error) {
    log = `${error.stdout ?? ""}${error.stderr ?? ""}${error.message}\n`;
  } finally {
    for (const server of servers) await stop(server);
    rmSync(work, { recursive: true, force: true });
  }
  writeFileSync(path.join(shots, "log.txt"), log);
  writeFileSync(path.join(shots, "server.log"), serverLog);
  const checks = log.split("\n").filter((line) => /^(?:PASS|ok) /u.test(line)).length;
  return { name, passed, checks, seconds: ((Date.now() - started) / 1000).toFixed(1), log };
}

const args = process.argv.slice(2);
const runtime = args.includes("--cloudflare") ? RUNTIMES.cloudflare : RUNTIMES.node;
const names = args.filter((arg) => arg !== "--cloudflare");
const unknown = names.filter((name) => !Object.hasOwn(SCENARIOS, name));
if (runtime === RUNTIMES.cloudflare) {
  await run(sqldBin, ["--version"]).catch(() => {
    console.error("sqld（libSQL のサーバー）が見つからない。SQLD_PATH に場所を入れる（docs/development.md）");
    process.exit(2);
  });
}
if (unknown.length > 0) {
  console.error(`知らないシナリオ: ${unknown.join(", ")}（使えるもの: ${Object.keys(SCENARIOS).join(", ")}）`);
  process.exit(2);
}
await build(runtime).catch((error) => {
  if (signal.aborted) process.exit();
  throw error;
});

const queue = names.length > 0 ? [...new Set(names)] : Object.keys(SCENARIOS);
const evidence = path.join(root, ".artifacts/drive", new Date().toISOString().replace(/[:.]/gu, "-"));
const results = [];
async function worker() {
  for (let name = queue.shift(); name !== undefined && !signal.aborted; name = queue.shift()) {
    const result = await drive(name, evidence, runtime);
    results.push(result);
    console.log(`${result.passed ? "PASS" : "FAIL"} ${name}（${result.checks} 項目、${result.seconds} 秒）`);
    if (!result.passed) console.log(`${result.log}サーバーの記録: ${path.relative(root, path.join(evidence, name, "server.log"))}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const rows = results.map(({ name, passed, checks, seconds }) => `| ${name} | ${passed ? "合格" : "失敗"} | ${checks} | ${seconds} |`);
writeFileSync(path.join(evidence, "summary.md"), `| シナリオ | 結果 | 項目 | 秒 |\n|---|---|---|---|\n${rows.join("\n")}\n`);
console.log(`証跡: ${path.relative(root, evidence)}`);
if (!signal.aborted) process.exitCode = results.every((result) => result.passed) ? 0 : 1;
