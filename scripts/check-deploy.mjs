#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

const EMBEDDED_ENV_FILES = [".env", ".env.local", ".env.production", ".env.production.local"];

export function deployProblems({ envFiles, changes, head, main }) {
  const problems = envFiles.map((file) => `${file} がある。値が Worker のコードに入るので、公開用のクローンには置かない`);
  if (changes) problems.push("コミットしていない変更がある");
  if (head !== main) problems.push("origin/main の最新ではない");
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  git("fetch", "--quiet", "origin", "main");
  const problems = deployProblems({
    envFiles: EMBEDDED_ENV_FILES.filter((file) => existsSync(file)),
    changes: git("status", "--porcelain"),
    head: git("rev-parse", "HEAD"),
    main: git("rev-parse", "FETCH_HEAD"),
  });
  for (const problem of problems) console.error(`公開を止めた: ${problem}`);
  if (problems.length > 0) process.exitCode = 1;
}
