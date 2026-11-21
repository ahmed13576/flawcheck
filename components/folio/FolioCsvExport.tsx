"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";

const EXPORT_TIMEOUT_MS = 30_000;
const EXPORT_ERROR = "Could not export CSV. Please retry; your evaluation is still available.";
type ExportJob = { controller: AbortController; timer: ReturnType<typeof setTimeout> | null; settled: boolean };

/** The Results action uses the existing canonical report endpoint and payload.
 * Own its lifecycle here so late responses and repeated clicks cannot download
 * a stale file after a timeout, retry or departure from Results. */
export function FolioCsvExport({ getSnapshot, evaluatedAt }: {
  getSnapshot: () => ReportSnapshot | null;
  evaluatedAt: string | null;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const jobRef = useRef<ExportJob | null>(null);

  useEffect(() => () => {
    const job = jobRef.current;
    if (!job) return;
    job.settled = true;
    if (job.timer !== null) clearTimeout(job.timer);
    job.controller.abort();
    jobRef.current = null;
  }, []);

  const download = async () => {
    if (jobRef.current) return;
    const snapshot = getSnapshot();
    if (!snapshot) {
      setError("This evaluation is unavailable for export. Run the evaluation again, then retry.");
      return;
    }
    const job: ExportJob = { controller: new AbortController(), timer: null, settled: false };
    jobRef.current = job;
    setError(null);
    setPending(true);
    const finish = (message: string | null = null) => {
      if (job.settled) return;
      job.settled = true;
      if (job.timer !== null) clearTimeout(job.timer);
      if (jobRef.current !== job) return;
      jobRef.current = null;
      setPending(false);
      setError(message);
    };
    job.timer = setTimeout(() => {
      finish(EXPORT_ERROR);
      job.controller.abort();
    }, EXPORT_TIMEOUT_MS);
    try {
      const response = await fetch("/api/report/csv", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot }), signal: job.controller.signal,
      });
      if (job.settled) return;
      if (!response.ok) throw new Error("CSV response unavailable");
      const blob = await response.blob();
      if (job.settled) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      try {
        anchor.href = url;
        anchor.download = `flawcheck-canonical-${(evaluatedAt ?? new Date().toISOString()).slice(0, 10)}.csv`;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        URL.revokeObjectURL(url);
      }
      finish();
    } catch {
      finish(EXPORT_ERROR);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button type="button" disabled={pending} aria-busy={pending} onClick={download} className="folio-btn-secondary">
        <Download className="size-4" aria-hidden="true" />
        <span>{pending ? "Exporting CSV…" : error ? "Retry CSV export" : "Download Canonical CSV"}</span>
      </button>
      {error && <p role="alert" className="max-w-sm text-sm text-destructive">{error}</p>}
    </div>
  );
}
