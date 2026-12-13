import { useMemo, useState } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { FolioHeroMetrics, UnitMatrixEntry } from "@/lib/analytics/folio";
import { formatFixed, formatResultCount } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";
import { DemoBanner } from "@/components/wizard/demo-banner";
import { ASSESSMENT_SCOPE_COPY, FROZEN_FULL_BENCHMARK_COPY } from "@/lib/report/content";

type MatrixGroupMode = "all" | "disposition" | "tank" | "flags";

const MATRIX_PAGE_SIZE = 40;

function UnitMatrixTable({ entries, groupLabel }: { entries: UnitMatrixEntry[]; groupLabel: string }) {
  const [page, setPage] = useState(0);
  const lastPage = Math.max(0, Math.ceil(entries.length / MATRIX_PAGE_SIZE) - 1);
  const currentPage = Math.min(page, lastPage);
  const start = currentPage * MATRIX_PAGE_SIZE;
  const end = Math.min(entries.length, start + MATRIX_PAGE_SIZE);

  return (
    <>
      <table className="data-table" aria-label="CML matrix data">
        <thead>
          <tr>
            <th scope="col">CML ID</th>
            <th scope="col">{groupLabel}</th>
            <th scope="col" className="is-num">Hist. Min (mm)</th>
            <th scope="col" className="is-num">t-req (mm)</th>
            <th scope="col" className="is-num">CR gov. (mm/yr)</th>
            <th scope="col">Disposition</th>
          </tr>
        </thead>
        <tbody>
          {entries.slice(start, end).map((item) => (
            <tr key={item.cmlId}>
              <td className="font-mono break-words">{item.cmlId}</td>
              <td>{item.tank}</td>
              <td className="is-num">{formatFixed(item.historicalMinimumMm, 2)}</td>
              <td className="is-num">{formatFixed(item.tRequiredMm, 2)}</td>
              <td className="is-num">{formatFixed(item.governingRateMmYr, 3)}</td>
              <td>{verdictLabel(item.disposition)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span role="status" className="mono-meta">
          Showing {entries.length ? start + 1 : 0}–{end} of {formatResultCount(entries.length, "CML")}
        </span>
        <button
          type="button"
          className="fig-table-btn disabled:opacity-50"
          disabled={currentPage === 0}
          onClick={() => setPage(currentPage - 1)}
        >
          Previous CML page
        </button>
        <button
          type="button"
          className="fig-table-btn disabled:opacity-50"
          disabled={currentPage >= lastPage}
          onClick={() => setPage(currentPage + 1)}
        >
          Next CML page
        </button>
      </div>
    </>
  );
}

export function Spread01Overview({
  metrics,
  componentsKnown,
  entries,
  sourceFilename,
  demoScope,
  selectedCmlId,
  onSelectCml,
}: {
  metrics: FolioHeroMetrics;
  componentsKnown: boolean;
  entries: UnitMatrixEntry[];
  sourceFilename: string;
  demoScope: "subset" | "full" | null;
  selectedCmlId: string | null;
  onSelectCml: (cmlId: string | null) => void;
}) {
  const [groupBy, setGroupBy] = useState<MatrixGroupMode>("disposition");
  const identityLabel = componentsKnown ? "Component" : "ID";
  const { showTooltip, moveTooltip, hideTooltip, announce } = useFolioTooltip();

  const grouped = useMemo(() => {
    const groups = new Map<string, UnitMatrixEntry[]>();
    for (const item of entries) {
      let key = "All Monitored CMLs";
      if (groupBy === "disposition") {
        key =
          item.disposition === "reject"
            ? "Fail (Below t-required)"
            : item.disposition === "re_check"
              ? "Re-check / Guardband"
              : "Accept";
      } else if (groupBy === "tank") {
        key = item.tank;
      } else if (groupBy === "flags") {
        key = item.hasFlags ? "Quality / Immediate Flags Active" : "Clean History (No Flags)";
      }
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }
    return [...groups.entries()];
  }, [entries, groupBy]);

  const fillFor = (disposition: UnitMatrixEntry["disposition"]) => {
    if (disposition === "reject") return "var(--vermilion)";
    if (disposition === "re_check") return "var(--magenta)";
    return "var(--violet)";
  };

  return (
    <section
      id="spread-01"
      className="spread spread--hero spread--spined"
      aria-labelledby="spread-01-title"
    >
      <div className="spread-container">
        {demoScope ? <DemoBanner scope={demoScope} /> : null}
        {demoScope === "full" && <p role="note" className="mb-4 border-2 border-[var(--vermilion-ink)] p-4 text-sm">{FROZEN_FULL_BENCHMARK_COPY}</p>}
        <p className="mb-4 border border-[var(--rule)] p-3 text-sm">{ASSESSMENT_SCOPE_COPY}</p>

        <div className="spread-grid">
          <div className="hero-masthead">
            <span className="logotype logotype--hero">
              <span className="logotype-brand">FlawCheck</span>
              <span className="logotype-rule" aria-hidden="true" />
              <span className="logotype-title">Inspection Analytics Folio</span>
              <span className="logotype-year num">01</span>
            </span>
            <span className="mono-meta">
              Source: {sourceFilename || "Evaluated register"} · {metrics.cmlCount} {metrics.cmlCount === 1 ? "CML" : "CMLs"}
              {componentsKnown ? ` across ${metrics.locationsCount} ${metrics.locationsCount === 1 ? "component" : "components"}` : " · Component count unavailable"}
            </span>
          </div>

          <div className="hero-left">
            <p className="kicker">SPREAD 01 · EXECUTIVE SUMMARY &amp; CML UNIT MATRIX</p>
            <h1 id="spread-01-title" tabIndex={-1} data-screen-heading className="headline-display">
              Your inspection findings at a glance.
            </h1>
            <p className="lede">
              Deterministic ASME B31.3, API 570, and API 574 evaluation across{" "}
              <span className="num font-medium">{metrics.totalReadings.toLocaleString("en-US")}</span>{" "}
              ultrasonic thickness {metrics.totalReadings === 1 ? "reading" : "readings"}. Select a square to find that inspection point in the register.
            </p>
            <div className="body-cols">
              <p>
                Of {metrics.cmlCount.toLocaleString("en-US")} inspection {metrics.cmlCount === 1 ? "point" : "points"},{" "}
                <strong className="num">{metrics.pointCounts.accept.toLocaleString("en-US")}</strong> passed,{" "}
                <strong className="num">{metrics.pointCounts.reCheck.toLocaleString("en-US")}</strong> needed a re-check and{" "}
                <strong className="num">{metrics.pointCounts.fail.toLocaleString("en-US")}</strong> failed.
              </p>
              <p>
                Governing critical location:{" "}
                <strong className="font-mono text-[var(--ink)]">{metrics.governingCmlId}</strong> at
                minimum historical wall{" "}
                <strong className="num text-[var(--ink)]">
                  {formatFixed(metrics.minObservedMm, 2)} mm
                </strong>
                .
              </p>
            </div>
          </div>

          <div className="hero-right">
            <div className="controls-row">
              <span className="micro-upper">Unit Matrix · 1 square = 1 CML ({entries.length})</span>
              <div className="seg-group" role="group" aria-label="Group CML matrix by">
                {(
                  [
                    ["disposition", "Disposition"],
                    ["tank", identityLabel],
                    ["flags", "Flags"],
                    ["all", "All"],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    className="seg-btn"
                    aria-pressed={groupBy === mode}
                    onClick={() => setGroupBy(mode)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-4 border-t border-[var(--rule)] pt-4">
              {grouped.map(([groupLabel, items]) => (
                <div key={groupLabel} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-medium text-[var(--ink)]">{groupLabel}</span>
                    <span className="mono-meta num">{formatResultCount(items.length, "CML")}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={groupLabel}>
                    {items.map((item) => {
                      const selected = selectedCmlId === item.cmlId;
                      const rate = item.governingRateMmYr === null ? "unavailable" : `${formatFixed(item.governingRateMmYr, 3)} mm/yr`;
                      return (
                        <button
                          key={item.cmlId}
                          type="button"
                          onClick={() => {
                            const next = selected ? null : item.cmlId;
                            onSelectCml(next);
                            announce(
                              next
                                ? `Selected ${item.cmlId}, minimum ${formatFixed(item.historicalMinimumMm, 2)} mm, ${verdictLabel(item.disposition)}`
                                : `Cleared CML selection`,
                            );
                          }}
                          onMouseEnter={(e) =>
                            showTooltip(
                              {
                                category: `${item.tank} · ${verdictLabel(item.disposition)}`,
                                value: `${item.cmlId} (${formatFixed(item.historicalMinimumMm, 2)} mm)`,
                                subtitle: `t-req ${formatFixed(item.tRequiredMm, 2)} mm · CR ${rate}`,
                              },
                              e.clientX,
                              e.clientY,
                            )
                          }
                          onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                          onMouseLeave={hideTooltip}
                          onFocus={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            showTooltip(
                              {
                                category: `${item.tank} · ${verdictLabel(item.disposition)}`,
                                value: `${item.cmlId} (${formatFixed(item.historicalMinimumMm, 2)} mm)`,
                                subtitle: `t-req ${formatFixed(item.tRequiredMm, 2)} mm · CR ${rate}`,
                              },
                              rect.left,
                              rect.bottom,
                            );
                          }}
                          onBlur={hideTooltip}
                          aria-label={`${item.cmlId}: ${verdictLabel(item.disposition)}, min ${formatFixed(item.historicalMinimumMm, 2)} mm`}
                          aria-pressed={selected}
                          className={`h-5 w-5 border transition-transform ${
                            selected
                              ? "scale-110 border-[var(--ink)] outline-2 outline-[var(--ink)] outline-offset-1"
                              : "border-transparent hover:scale-110 hover:border-[var(--ink)]"
                          }`}
                          style={{ backgroundColor: fillFor(item.disposition) }}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-4 border-t border-[var(--rule)] pt-3 text-xs text-[var(--ink-2)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3" style={{ backgroundColor: "var(--violet)" }} />
                Accept
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3" style={{ backgroundColor: "var(--magenta)" }} />
                Re-check / Guardband
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-3 w-3" style={{ backgroundColor: "var(--vermilion)" }} />
                Fail (Below t-req)
              </span>
            </div>

            <FolioFigureCaption
              figureNumber="01"
              title="CML disposition unit matrix (historical minimum per location)"
              sourceNote="Grouped by API 570 / ASME B31.3 disposition with active quality-flag escalation."
            >
              <UnitMatrixTable entries={entries} groupLabel={identityLabel} />
            </FolioFigureCaption>
          </div>

          <div className="hero-kpi-strip" role="region" aria-label="Inspection summary KPIs">
            <div className="kpi-cell">
              <span className="kpi-num num">{metrics.totalReadings.toLocaleString("en-US")}</span>
              <span className="kpi-cap">Total Ultrasonic Readings Evaluated</span>
              <span className="kpi-delta">
                {metrics.acceptPct.toFixed(1)}% accepted ({metrics.acceptCount.toLocaleString("en-US")} ACCEPT)
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-num num">{metrics.reCheckCount.toLocaleString("en-US")}</span>
              <span className="kpi-cap">Readings Requiring Re-check</span>
              <span className="kpi-delta">Guardband or data-quality review</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-num num" style={{ color: metrics.failCount > 0 ? "var(--vermilion-ink)" : "var(--ink)" }}>
                {metrics.failCount.toLocaleString("en-US")}
              </span>
              <span className="kpi-cap">Fail Readings Below t-required</span>
              <span className="kpi-delta">Min wall {formatFixed(metrics.minObservedMm, 2)} mm</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-num num">
                {metrics.earliestNextInspectionDate ?? "Not scheduled"}
              </span>
              <span className="kpi-cap">Earliest Dated Next Inspection</span>
              <span className="kpi-delta">
                Max CR {metrics.maxCrMmYr !== null ? `${formatFixed(metrics.maxCrMmYr, 3)} mm/yr` : "—"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
