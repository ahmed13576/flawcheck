import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

mkdirSync("scratch/verification", { recursive: true });
let blocked = false;
for (const productionOnly of [false, true]) {
  const args = ["audit", "--json", "--fetch-timeout=15000", "--fetch-retries=1", ...(productionOnly ? ["--omit=dev"] : [])];
  const result = spawnSync(process.execPath, [process.env.npm_execpath, ...args], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024, timeout: 60_000 });
  let audit;
  try { audit = JSON.parse(result.stdout); } catch {
    console.error("Dependency audit did not return a report");
    process.exitCode = 1;
    break;
  }
  if (audit.error || !audit.metadata?.vulnerabilities) {
    console.error("Dependency audit unavailable");
    process.exitCode = 1;
    break;
  }
  const report = {
    scope: productionOnly ? "production" : "all",
    counts: audit.metadata.vulnerabilities,
    advisories: Object.entries(audit.vulnerabilities ?? {}).map(([name, item]) => ({
      name, severity: item.severity, range: item.range, fixAvailable: item.fixAvailable,
      sources: item.via.filter(source => typeof source === "object").map(source => ({ id: source.source, title: source.title, url: source.url })),
    })),
  };
  writeFileSync(`scratch/verification/audit-${report.scope}.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ scope: report.scope, counts: report.counts }));
  blocked ||= report.advisories.length > 0;
}
if (blocked) process.exitCode = 1;
