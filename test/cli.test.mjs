import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";
import test from "node:test";
import { fileURLToPath, URL } from "node:url";

const cliPath = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const packageJson = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
);

function runCli(...args) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: "utf8" });
}

test("prints help and exits successfully", () => {
  const result = runCli("--help");

  assert.equal(result.status, 0);
  assert.match(result.stdout, /Usage: openapi-doc/);
  assert.equal(result.stderr, "");
});

test("shows help when invoked without a command", () => {
  const result = runCli();

  assert.equal(result.status, 0);
  assert.match(result.stdout, /validate/);
  assert.match(result.stdout, /build/);
});

test("prints the package version and exits successfully", () => {
  const result = runCli("--version");

  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${packageJson.version}\n`);
  assert.equal(result.stderr, "");
});

test("rejects unknown commands with a usage hint", () => {
  const result = runCli("not-a-command");

  assert.equal(result.status, 2);
  assert.match(result.stderr, /Unknown command/);
  assert.match(result.stderr, /openapi-doc --help/);
});
