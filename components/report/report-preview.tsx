"use client";

import { useEffect, useRef, useState } from "react";
import { ReportDocument } from "@/components/report/report-document";
import { readReportAudit } from "@/lib/report/audit";
import { isSignOffComplete, withSignOff, writeReportSnapshot, type ReportSignOff, type ReportSnapshot } from "@/lib/report/session-snapshot";
import { PDF_UNSUPPORTED_CHARACTERS_CODE, PDF_UNSUPPORTED_CHARACTERS_MESSAGE } from "@/lib/report/pdf-export-error";

// The PDF route can render for 60 seconds. Allow time for the response to arrive.
const EXPORT_TIMEOUT_MS = { csv: 30_000, pdf: 65_000 };

function useReportDownload(kind: "pdf" | "csv") {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => {
    active.current?.abort();
    active.current = null;
  }, []);

  async function download(snapshot: ReportSnapshot) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setError(null);
    setPending(true);
    const timer = setTimeout(() => controller.abort(), EXPORT_TIMEOUT_MS[kind]);
    try {
      const storedAudit = readReportAudit();
      const audit = storedAudit?.evaluatedAt === snapshot.evaluatedAt ? storedAudit : null;
      const response = await fetch("/api/report/" + kind, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot, audit }),
        signal: controller.signal,
      });
      if (!response.ok) {
        if (kind === "pdf" && response.status === 422) {
          const detail: unknown = await response.json().catch(() => null);
          if (detail && typeof detail === "object" && "code" in detail && detail.code === PDF_UNSUPPORTED_CHARACTERS_CODE) {
            if (active.current === controller) setError(PDF_UNSUPPORTED_CHARACTERS_MESSAGE);
            return;
          }
        }
        throw new Error("Report download failed");
      }
      const blob = await response.blob();
      controller.signal.throwIfAborted();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      try {
        const name = kind === "pdf" ? "report" : "register";
        anchor.href = url;
        anchor.download = "flawcheck-" + name + "-" + snapshot.evaluatedAt.slice(0, 10) + "." + kind;
        document.body.appendChild(anchor);
        anchor.click();
      } finally {
        anchor.remove();
        URL.revokeObjectURL(url);
      }
    } catch {
      if (active.current === controller) {
        setError("Could not download the " + kind.toUpperCase() + ". Please retry.");
      }
    } finally {
      clearTimeout(timer);
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return { download, pending, error };
}

export function ReportPreview({ snapshot, exportEnabled, onBack, focusHeading }: {
  snapshot: ReportSnapshot;
  exportEnabled: boolean;
  onBack: () => void;
  focusHeading?: boolean;
}) {
  const [signOff, setSignOff] = useState(snapshot.signOff ?? null);
  const [sources, setSources] = useState<Array<{ title: string; url: string }> | null>(null);
  const pdf = useReportDownload("pdf");
  const csv = useReportDownload("csv");
  const storedAudit = readReportAudit();
  const audit = storedAudit?.evaluatedAt === snapshot.evaluatedAt ? storedAudit : null;
  const { evaluatedAt, metadata: { designCode } } = snapshot;

  useEffect(() => {
    if (!exportEnabled || !designCode) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ designCode, evaluatedAt });
    fetch("/api/tavily?" + query, { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted && Array.isArray(data?.results) && data.results.length) {
          setSources(data.results);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [designCode, evaluatedAt, exportEnabled]);

  const changeSignOff = (next: ReportSignOff) => {
    if (!exportEnabled) return;
    setSignOff(next);
    writeReportSnapshot(withSignOff(snapshot, next));
  };

  const download = (action: typeof pdf) => {
    if (exportEnabled && signOff && isSignOffComplete(signOff)) {
      void action.download(withSignOff(snapshot, signOff));
    }
  };

  return (
    <ReportDocument
      snapshot={snapshot}
      signOff={signOff}
      onSignOffChange={changeSignOff}
      audit={audit}
      codeEditionSources={sources}
      onDownloadPdf={() => download(pdf)}
      onDownloadCsv={() => download(csv)}
      onPrint={() => { if (exportEnabled) window.print(); }}
      pdfPending={pdf.pending}
      pdfError={pdf.error}
      csvPending={csv.pending}
      csvError={csv.error}
      exportEnabled={exportEnabled}
      focusHeading={focusHeading}
      onBack={onBack}
    />
  );
}
