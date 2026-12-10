import { spawn, spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const rules = [
  ["private-key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ["github-token", /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ["aws-access-key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["fine-grained-github-token", /\bgithub_pat_[A-Za-z0-9_]{40,}\b/],
  ["tavily-token", /\btvly-[A-Za-z0-9_-]{20,}\b/],
  ["provider-key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/],
];
export function matchingRules(line) {
  return rules.filter(([, pattern]) => pattern.test(line)).map(([name]) => name);
}

function displayPath(file) {
  return matchingRules(file).length ? "[redacted path]" : file;
}

function readWorktreeEntry(file, scanned) {
  // The index can still list a child after its directory was replaced by a link.
  // Inspect each component before opening it; Git stores the link text itself.
  let entry = "";
  for (const part of file.split("/")) {
    if (!part) continue;
    entry = entry ? `${entry}/${part}` : part;
    if (scanned.has(entry)) return null;
    const stat = lstatSync(entry);
    if (stat.isDirectory()) continue;
    if (stat.isSymbolicLink()) {
      scanned.add(entry);
      return { file: entry, contents: readlinkSync(entry, { encoding: "buffer" }) };
    }
    if (stat.isFile() && entry === file) {
      scanned.add(entry);
      return { file, contents: readFileSync(entry) };
    }
    return null;
  }
  return null;
}

export async function scanHistory() {
  const findings = [];
  const files = spawnSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { encoding: "utf8" });
  if (files.status !== 0) throw new Error("Cannot enumerate source files");
  const scanned = new Set();
  for (const file of files.stdout.split("\0").filter(Boolean)) {
    let entry;
    try { entry = readWorktreeEntry(file, scanned); } catch (error) {
      if (error.code === "ENOENT") continue;
      throw new Error("Cannot read source file");
    }
    if (!entry || entry.contents.includes(0)) continue;
    for (const rule of matchingRules(entry.contents.toString("utf8"))) findings.push({ commit: "working-tree", file: displayPath(entry.file), rule });
  }
  const child = spawn("git", ["log", "--all", "--format=COMMIT %H", "--patch", "--diff-merges=separate", "--no-ext-diff", "--no-textconv", "--no-color"], { stdio: ["ignore", "pipe", "pipe"] });
  let commit = "unknown";
  let file = "unknown";
  const finished = new Promise((resolve, reject) => {
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve() : reject(new Error("Git history scan failed")));
  });
  child.stderr.resume();
  for await (const line of createInterface({ input: child.stdout, crlfDelay: Infinity })) {
    if (line.startsWith("COMMIT ")) commit = line.slice(7);
    if (line.startsWith("+++ b/")) file = line.slice(6);
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    for (const rule of matchingRules(line)) findings.push({ commit, file: displayPath(file), rule });
  }
  await finished;
  // Contents and matched values are deliberately absent from scan output.
  console.log(JSON.stringify({ scope: "working tree and all local Git refs, including merge patches", findings }, null, 2));
  return findings.length === 0;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  scanHistory().then(ok => { process.exitCode = ok ? 0 : 1; }).catch(() => {
    console.error("Secret scan could not complete");
    process.exitCode = 1;
  });
}
