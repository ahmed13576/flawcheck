"use client";

import { buildCurrentReportSnapshot } from "@/lib/wizard/report-snapshot";

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ReportPreview } from "@/components/report/report-preview";
import { readSavedEvaluationForReport } from "@/components/wizard/wizard-context";
import {
  reconcileReportSnapshot,
  readReportSnapshot,
} from "@/lib/report/session-snapshot";

const subscribeNoop = () => () => {};
const hydratedSnapshot = () => true;
const serverSnapshot = () => false;

function readPreview() {
  const snapshot = readReportSnapshot();
  if (!snapshot) return null;
  const wizard = readSavedEvaluationForReport();
  const current = wizard && buildCurrentReportSnapshot(wizard);
  const matching = reconcileReportSnapshot(snapshot, current);
  return { snapshot: matching ?? snapshot, exportEnabled: matching !== null };
}

/** A saved report can still be read after the source session becomes unavailable. */
export default function ReportPage() {
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeNoop, hydratedSnapshot, serverSnapshot);
  const preview = useMemo(() => hydrated ? readPreview() : null, [hydrated]);

  useEffect(() => {
    if (hydrated && !preview) router.replace("/");
  }, [hydrated, preview, router]);

  if (!preview) return null;
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 print:max-w-none print:p-0">
      <ReportPreview
        snapshot={preview.snapshot}
        exportEnabled={preview.exportEnabled}
        onBack={() => router.push("/")}
      />
    </main>
  );
}
