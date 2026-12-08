import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

// No downloads or application calls. Supply preinstalled tools via environment.
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const modelDir = path.join(repo, "verification/formal/tla");
const scratch = path.join(repo, "scratch/phase23-tla");
const java = process.env.TLA_JAVA ?? path.join(repo, "scratch/phase23-tools/jdk-21.0.13.1+2-jre/bin/java.exe");
const jar = process.env.TLA2TOOLS_JAR ?? path.join(repo, "scratch/phase23-tools/tla2tools.jar");
for (const tool of [java, jar]) {
  if (!existsSync(tool)) throw new Error(`Missing tool: ${tool}. See README.md; no automatic downloads.`);
}
mkdirSync(scratch, { recursive: true });

const checks = [
  ["EvaluationOwnership", "OwnershipCurrent", null],
  ["EvaluationOwnership", "OwnershipProposedOff", null],
  ["EvaluationOwnership", "OwnershipStaleMutation", "NoStalePublication"],
  ["EvaluationOwnership", "OwnershipDuplicateMutation", "NoDuplicateExtraction"],
  ["NarrativeQueue", "QueueAtomicBaseline", null],
  ["NarrativeQueue", "QueueCurrentCapacity", null],
  ["NarrativeQueue", "QueueCurrent", "NoDuplicateRequests"],
  ["NarrativeQueue", "QueueCapMutation", "WithinCap"],
  ["NarrativeQueue", "QueueDuplicateMutation", "NoDuplicateRequests"],
];
const results = [];
for (const [model, config, expectedViolation] of checks) {
  const metadata = path.join(scratch, config);
  mkdirSync(metadata, { recursive: true });
  const args = ["-Xmx512m", "-XX:+UseSerialGC", "-cp", jar, "tlc2.TLC", "-workers", "1",
    "-metadir", metadata, "-config", `${config}.cfg`, `${model}.tla`];
  const started = Date.now();
  const run = spawnSync(java, args, { cwd: modelDir, timeout: 60_000, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}${run.error ? `\n${run.error.stack}\n` : ""}`;
  writeFileSync(path.join(scratch, `${config}.log`), output);
  const violation = output.match(/Invariant (\w+) is violated/);
  const completed = output.includes("Model checking completed. No error has been found.");
  const accepted = !run.error && !run.signal && (expectedViolation
    ? run.status === 12 && violation?.[1] === expectedViolation && output.includes("The behavior up to this point is:")
    : run.status === 0 && completed);
  const states = output.match(/([\d,]+) states generated, ([\d,]+) distinct states found, ([\d,]+) states left on queue/);
  const result = { config, model, expectedViolation, accepted, exitCode: run.status,
    signal: run.signal, elapsedMs: Date.now() - started,
    violatedInvariant: violation?.[1] ?? null, completed,
    states: states ? { generated: states[1], distinct: states[2], queued: states[3] } : null,
    log: path.relative(repo, path.join(scratch, `${config}.log`)).replaceAll("\\", "/") };
  results.push(result);
  console.log(`${accepted ? "PASS" : "FAIL"} ${config}: ${violation?.[1] ?? (completed ? "no violation" : "incomplete/error")} (${result.elapsedMs}ms)`);
}
writeFileSync(path.join(scratch, "results.json"), JSON.stringify({ runAt: new Date().toISOString(), java, jar,
  heap: "512 MiB maximum", workers: 1, timeoutMsPerCheck: 60_000, results }, null, 2) + "\n");
if (results.some((result) => !result.accepted)) process.exitCode = 1;
