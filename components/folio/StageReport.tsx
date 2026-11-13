import { useEffect, useState } from "react";
import { ReportDocument } from "@/components/report/report-document";
import { useWizard } from "@/components/wizard/wizard-context";
import { readReportAudit, type ReportAudit } from "@/lib/report/audit";
import {
  buildReportSnapshot,
  readReportSignOff,
  readReportSnapshot,
  withSignOff,
  writeReportSignOff,
  writeReportSnapshot,
  type ReportSignOff,
  type ReportSnapshot,
} from "@/lib/report/session-snapshot";

export function StageReport({
  onBackToResults,
}: {
  onBackToResults: () => void;
}) {
  const { state } = useWizard();
  const [snapshot] = useState<ReportSnapshot | null>(() => {
    return (
      readReportSnapshot() ??
      buildReportSnapshot(state, state.ui.evaluatedAt)
    );
  });
  const [audit] = useState<ReportAudit | null>(() => readReportAudit());
  const [signOff, setSignOff] = useState<ReportSignOff | null>(() =>
    readReportSignOff(),
  );
  const [pdfPending, setPdfPending] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [csvPending, setCsvPending] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [codeEditionSources, setCodeEditionSources] = useState<
    Array<{ title: string; url: string }> | null
  >(null);

  useEffect(() => {
    // The snapshot is seeded during render; only persist a missing one so a
    // signed copy is never replaced by an unsigned rebuild.
    if (readReportSnapshot()) return;
    const built = buildReportSnapshot(state, state.ui.evaluatedAt);
    if (built) writeReportSnapshot(built);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ui.evaluatedAt, state.results]);

  const designCode = snapshot?.metadata.designCode ?? null;
  const evaluatedAt = snapshot?.evaluatedAt ?? null;

  useEffect(() => {
    if (!designCode || !evaluatedAt) return;
    let disposed = false;
    fetch(
      `/api/tavily?designCode=${encodeURIComponent(designCode)}&evaluatedAt=${encodeURIComponent(evaluatedAt)}`,
    )
      .then((res) => (res.ok ? (res.json() as Promise<unknown>) : null))
      .then((json) => {
        if (disposed || !json || typeof json !== "object") return;
        const results = (json as { results?: Array<{ title: string; url: string }> }).results;
        if (results && results.length > 0) setCodeEditionSources(results);
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
    };
  }, [designCode, evaluatedAt]);

  const changeSignOff = (next: ReportSignOff) => {
    setSignOff(next);
    writeReportSignOff(next);
    if (snapshot) {
      writeReportSnapshot(withSignOff(snapshot, next));
    }
  };

  const downloadPdf = async () => {
    if (!snapshot || !signOff) return;
    setPdfPending(true);
    setPdfError(null);
    try {
      const signed = withSignOff(snapshot, signOff);
      const res = await fetch("/api/report/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot: signed, audit }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setPdfError(json.error ?? `PDF generation failed (${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `flawcheck-report-${snapshot.evaluatedAt.slice(0, 10)}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setPdfError(e instanceof Error ? e.message : String(e));
    } finally {
      setPdfPending(false);
    }
  };

  const downloadCsv = async () => {
    if (!snapshot || !signOff) return;
    setCsvPending(true);
    setCsvError(null);
    try {
      const signed = withSignOff(snapshot, signOff);
      const res = await fetch("/api/report/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot: signed, audit }),
      });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setCsvError(json.error ?? `CSV generation failed (${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `flawcheck-register-${snapshot.evaluatedAt.slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setCsvError(e instanceof Error ? e.message : String(e));
    } finally {
      setCsvPending(false);
    }
  };

  const printReport = () => {
    if (snapshot && signOff) writeReportSnapshot(withSignOff(snapshot, signOff));
    window.print();
  };

  if (!snapshot) {
    return (
      <section className="spread spread--hero" aria-label="Stage 04 — Report">
        <div className="spread-container">
          <h1 tabIndex={-1} data-screen-heading className="headline-h2">
            No report snapshot ready.
          </h1>
          <p className="lede mt-3">
            Run an inspection evaluation first to generate the signed report package.
          </p>
          <button type="button" onClick={onBackToResults} className="folio-btn-primary mt-6">
            Return to Results
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Stage 04 — Report"
      className="spread spread--hero print:p-0"
    >
      <div className="spread-container print:max-w-none print:p-0">
        <div className="mb-6 border-b border-[var(--ink)] pb-4 print:hidden">
          <p className="kicker">STAGE 04 OF 04 · INSPECTOR SIGN-OFF, CRYPTOGRAPHIC SEAL &amp; EXPORT</p>
          <h1 tabIndex={-1} data-screen-heading className="headline-h2" style={{ maxWidth: "28ch" }}>
            Inspection report preview.
          </h1>
        </div>

        <ReportDocument
          snapshot={snapshot}
          signOff={signOff}
          onSignOffChange={changeSignOff}
          audit={audit}
          codeEditionSources={codeEditionSources}
          onDownloadPdf={downloadPdf}
          onDownloadCsv={downloadCsv}
          onPrint={printReport}
          pdfPending={pdfPending}
          pdfError={pdfError}
          csvPending={csvPending}
          csvError={csvError}
          variant="preview"
          onBack={onBackToResults}
        />
      </div>
    </section>
  );
}
