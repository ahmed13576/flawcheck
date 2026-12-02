import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { matchingRules } from "./scan-secrets.mjs";

test("recognizes project credential formats without returning their values", () => {
  const samples = ["ghp_" + "a".repeat(36), "github_pat_" + "a".repeat(50), "tvly-" + "a".repeat(32)];
  for (const value of samples) {
    const rules = matchingRules(value);
    assert.equal(rules.length, 1);
    assert.ok(!JSON.stringify(rules).includes(value));
  }
});
test("scans uncommitted files and removed history while redacting matches", () => {
  const dir = mkdtempSync(join(tmpdir(), "flawcheck-secret-scan-"));
  const scanner = resolve("scripts/scan-secrets.mjs");
  const git = (...args) => {
    const result = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0);
  };
  try {
    git("init");
    const historical = "ghp_" + "a".repeat(36);
    writeFileSync(join(dir, "history.txt"), historical);
    git("add", "history.txt"); git("commit", "-m", "fixture");
    writeFileSync(join(dir, "history.txt"), "removed");
    git("add", "history.txt"); git("commit", "-m", "remove fixture");
    const current = "tvly-" + "b".repeat(32);
    writeFileSync(join(dir, "untracked.txt"), current);
    const result = spawnSync(process.execPath, [scanner], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.ok(report.findings.some(item => item.commit === "working-tree" && item.file === "untracked.txt"));
    assert.ok(report.findings.some(item => item.commit !== "working-tree" && item.file === "history.txt"));
    assert.ok(!result.stdout.includes(historical));
    assert.ok(!result.stdout.includes(current));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
