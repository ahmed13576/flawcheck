import type { EvaluationResults } from "@/lib/ingest/session";

type VerdictCounts = Pick<EvaluationResults["summary"], "accept" | "reCheck" | "fail">;

function CountRow({ label, counts }: { label: string; counts: VerdictCounts }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span className="font-medium">{label}</span>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
        <span data-verdict="accept" className="whitespace-nowrap text-green-400">{counts.accept.toLocaleString("en-US")} ACCEPT</span>
        <span data-verdict="re_check" className="whitespace-nowrap text-amber-400">{counts.reCheck.toLocaleString("en-US")} RE-CHECK</span>
        <span data-verdict="reject" className="whitespace-nowrap text-red-400">{counts.fail.toLocaleString("en-US")} FAIL</span>
      </div>
    </div>
  );
}

export function SummaryStrip({ summary, points, componentsKnown }: {
  summary: EvaluationResults["summary"];
  points: VerdictCounts;
  componentsKnown: boolean;
}) {
  const totalPoints = points.accept + points.reCheck + points.fail;
  return (
    <section aria-label="Computed inspection totals" className="rounded-xl border border-border bg-card px-4 py-3 text-sm tabular-nums shadow-sm lg:sticky top-[var(--folio-header-height,0px)] z-40">
      <div className="flex flex-wrap justify-between gap-x-3 text-xs text-muted-foreground">
        <span>Read-only evaluation results</span>
        <span>{componentsKnown
          ? `${summary.locations.toLocaleString("en-US")} ${summary.locations === 1 ? "component" : "components"}`
          : "Component count unavailable"}</span>
      </div>
      <CountRow label={`${summary.total.toLocaleString("en-US")} ${summary.total === 1 ? "reading" : "readings"}`} counts={summary} />
      <div className="border-t border-border">
        <CountRow label={`${totalPoints.toLocaleString("en-US")} inspection ${totalPoints === 1 ? "point (CML)" : "points (CMLs)"}`} counts={points} />
        <p className="text-xs text-muted-foreground">Each point counts once, using its lowest recorded thickness and applicable quality flags.</p>
      </div>
    </section>
  );
}
