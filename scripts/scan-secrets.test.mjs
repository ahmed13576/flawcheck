import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, rmdirSync, rmSync, symlinkSync, unlinkSync } from "node:fs";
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
    const sensitivePath = "ghp_" + "c".repeat(36) + ".txt";
    writeFileSync(join(dir, sensitivePath), current);
    git("add", sensitivePath); git("commit", "-m", "redacted filename");
    const redacted = spawnSync(process.execPath, [scanner], { cwd: dir, encoding: "utf8" });
    assert.equal(redacted.status, 1);
    assert.ok(!redacted.stdout.includes(sensitivePath));
    const matches = JSON.parse(redacted.stdout).findings.filter(item => item.file === "[redacted path]");
    assert.ok(matches.some(item => item.commit === "working-tree"));
    assert.ok(matches.some(item => item.commit !== "working-tree"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("scans link text without following linked directories or previously indexed children", () => {
  const root = mkdtempSync(join(tmpdir(), "flawcheck-link-scan-"));
  const repo = join(root, "repo");
  const target = join(root, "target");
  const scanner = resolve("scripts/scan-secrets.mjs");
  const linked = join(repo, "linked");
  try {
    mkdirSync(repo);
    mkdirSync(target);
    mkdirSync(linked);
    writeFileSync(join(linked, "entry.txt"), "indexed fixture");
    assert.equal(spawnSync("git", ["init"], { cwd: repo }).status, 0);
    assert.equal(spawnSync("git", ["add", "linked/entry.txt"], { cwd: repo }).status, 0);
    unlinkSync(join(linked, "entry.txt"));
    rmdirSync(linked);
    writeFileSync(join(target, "entry.txt"), "ghp_" + "d".repeat(36));
    symlinkSync(target, linked, process.platform === "win32" ? "junction" : "dir");
    const clean = spawnSync(process.execPath, [scanner], { cwd: repo, encoding: "utf8" });
    assert.equal(clean.status, 0);
    assert.deepEqual(JSON.parse(clean.stdout).findings, []);

    const sensitiveTarget = join(root, "tvly-" + "e".repeat(32));
    mkdirSync(sensitiveTarget);
    unlinkSync(linked);
    symlinkSync(sensitiveTarget, linked, process.platform === "win32" ? "junction" : "dir");
    const flagged = spawnSync(process.execPath, [scanner], { cwd: repo, encoding: "utf8" });
    assert.equal(flagged.status, 1);
    assert.ok(JSON.parse(flagged.stdout).findings.some(item => item.file === "linked" && item.rule === "tavily-token"));
    assert.ok(!flagged.stdout.includes(sensitiveTarget));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("scans raw history without invoking configured text conversion helpers", () => {
  const dir = mkdtempSync(join(tmpdir(), "flawcheck-textconv-scan-"));
  const scanner = resolve("scripts/scan-secrets.mjs");
  const git = (...args) => {
    const result = spawnSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0);
  };
  try {
    git("init");
    writeFileSync(join(dir, ".gitattributes"), "history.txt diff=fixture\n");
    writeFileSync(join(dir, "textconv-fixture.cjs"),
      'require("node:fs").writeFileSync("textconv-ran", "invoked"); process.stdout.write("sanitized\\n");\n');
    // Git executes textconv through its shell, including on Windows.
    const quote = value => "'" + value.replaceAll("'", "'\\''") + "'";
    git("config", "diff.fixture.textconv", `${quote(process.execPath.replaceAll("\\", "/"))} textconv-fixture.cjs`);
    const historical = "ghp_" + "f".repeat(36);
    writeFileSync(join(dir, "history.txt"), historical);
    git("add", ".gitattributes", "history.txt");
    git("commit", "-m", "synthetic historical credential");
    writeFileSync(join(dir, "history.txt"), "removed\n");
    git("add", "history.txt");
    git("commit", "-m", "remove synthetic credential");

    const result = spawnSync(process.execPath, [scanner], { cwd: dir, encoding: "utf8" });
    assert.equal(existsSync(join(dir, "textconv-ran")), false, "Secret scanning must never invoke textconv helpers");
    assert.equal(result.status, 1);
    assert.ok(JSON.parse(result.stdout).findings.some(item => item.commit !== "working-tree" && item.file === "history.txt" && item.rule === "github-token"));
    assert.ok(!result.stdout.includes(historical));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
