"use client";

import { useEffect, useState } from "react";

const STATUS_TIMEOUT_MS = 5_000;
interface CapabilityStatus {
  llmMode: "live" | "fallback";
  reasoningModel: string;
  extractionModel: string;
  tavilyEnabled: boolean;
}
type Status = { kind: "checking" } | { kind: "unavailable" } | { kind: "ready"; data: CapabilityStatus };

function validStatus(value: unknown): value is CapabilityStatus {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (item.llmMode === "live" || item.llmMode === "fallback") &&
    typeof item.reasoningModel === "string" && typeof item.extractionModel === "string" &&
    typeof item.tavilyEnabled === "boolean";
}

/** Mounted only while the native Control Panel is open. A new opening checks
 * afresh; timeout, close and retry cannot apply an obsolete response. */
export function FolioRuntimeStatus() {
  const [status, setStatus] = useState<Status>({ kind: "checking" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let disposed = false;
    let settled = false;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (disposed || settled) return;
      settled = true;
      setStatus({ kind: "unavailable" });
      controller.abort();
    }, STATUS_TIMEOUT_MS);
    fetch("/api/capabilities", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Status unavailable");
        const data: unknown = await response.json();
        if (!validStatus(data)) throw new Error("Invalid status response");
        if (disposed || settled) return;
        settled = true;
        clearTimeout(timer);
        setStatus({ kind: "ready", data });
      })
      .catch(() => {
        if (disposed || settled) return;
        settled = true;
        clearTimeout(timer);
        setStatus({ kind: "unavailable" });
      });
    return () => {
      disposed = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const data = status.kind === "ready" ? status.data : null;
  const unavailable = status.kind === "unavailable";
  const modeLabel = unavailable ? "Status unavailable; evaluation still works" : data
    ? data.llmMode === "live" ? "Live (Nebius Token Factory)" : "Deterministic fallback"
    : "Checking…";

  return (
    <>
      <dl className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-[var(--ink-2)]">
        <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
          <dt>Inference mode</dt>
          <dd className="font-mono font-medium text-[var(--ink)]"><span role="status">{modeLabel}</span></dd>
        </div>
        <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
          <dt>Reasoning model</dt>
          <dd className="truncate font-mono text-[var(--ink)]" title={data?.reasoningModel}>
            {unavailable ? "Not reported" : data?.reasoningModel ?? "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
          <dt>Extraction model</dt>
          <dd className="truncate font-mono text-[var(--ink)]" title={data?.extractionModel}>
            {unavailable ? "Not reported" : data?.extractionModel ?? "—"}
          </dd>
        </div>
        <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
          <dt>Tavily lookup</dt>
          <dd className="font-mono text-[var(--ink)]">
            {unavailable ? "Degraded / optional" : data ? data.tavilyEnabled ? "Enabled (server env)" : "Degraded / optional" : "—"}
          </dd>
        </div>
      </dl>
      {unavailable && <button type="button" className="folio-btn-secondary mt-3" aria-label="Check status again"
        onClick={() => { setStatus({ kind: "checking" }); setAttempt(value => value + 1); }}>Check status again</button>}
    </>
  );
}
