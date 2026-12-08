import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const lean = process.argv[2];
if (!lean) throw new Error("Pass the path to the portable lean executable");
const source = "verification/formal/lean/VerdictBands.lean";
const scratch = "scratch/phase23-lean";
mkdirSync(scratch, { recursive: true });
const run = (path, name) => {
  const result = spawnSync(lean, [resolve(path)], { encoding: "utf8", timeout: 60_000 });
  writeFileSync(`${scratch}/${name}.log`, (result.stdout ?? "") + (result.stderr ?? ""));
  return result;
};
const good = run(source, "proof");
if (good.status !== 0) throw new Error("Proof check failed; inspect scratch/phase23-lean/proof.log");
const mutant = `${scratch}/StrictUpper.lean`;
writeFileSync(mutant, readFileSync(source, "utf8").replace("actual <= upper then", "actual < upper then"));
const bad = run(mutant, "strict-upper-counterexample");
const proofRejected = bad.status === 1 && !bad.signal && !bad.error &&
  (bad.stdout ?? "").includes("error: unsolved goals");
if (!proofRejected) throw new Error("Mutation did not produce an ordinary Lean proof failure");
console.log(JSON.stringify({ proofExit: good.status, mutantExit: bad.status, source }));
