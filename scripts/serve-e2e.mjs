import { spawn } from "node:child_process";

// Explicit overrides also take precedence over Next's .env.local loading.
// Never inherit credentials or model routing into this local test service.
const env = {
  ...process.env,
  NODE_ENV: "production",
  FLAWCHECK_DISABLE_LLM: "1",
  FLAWCHECK_CLIENT_IP_HEADER: "x-test-client",
  NEBIUS_API_KEY: "",
  NEBIUS_MODEL_REASONING: "",
  NEBIUS_MODEL_EXTRACTION: "",
  TAVILY_API_KEY: "",
};
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3337"], { env, stdio: "inherit" });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
child.on("error", error => { console.error(error); process.exitCode = 1; });
child.on("exit", code => { process.exitCode = code ?? 1; });
