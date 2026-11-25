import { useState } from "react";
import { FolioChartTablePages } from "@/components/folio/FolioChartTablePages";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { CampaignTrendPackage } from "@/lib/analytics/folio";
import { formatFixed } from "@/lib/wizard/format";

export function Spread05Timeline({
  trendPackage,
}: {
  trendPackage: CampaignTrendPackage;
}) {
  const { geometry, milestones, governingCmlId, tRequiredMm, crGoverningMmYr } = trendPackage;
  const [activeIdx, setActiveIdx] = useState(
    milestones.length > 0 ? milestones.length - 1 : 0,
  );
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();

  const activeMilestone = milestones[activeIdx] ?? null;

  return (
    <section
      id="spread-05"
      className="spread spread--spined"
      aria-labelledby="spread-05-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 05 · GOVERNING TRAJECTORY &amp; CAMPAIGN TIMELINE</p>
            <h2 id="spread-05-title" className="headline-h2">
              Wall-loss curve and survey milestones.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Historical measurements and forward linear projection for governing CML{" "}
              <span className="font-mono">{governingCmlId || "—"}</span> with gauge-uncertainty
              envelope and <span className="font-mono">t-required</span> intercept.
            </p>
            <div className="mt-5 flex flex-col gap-3 border-t border-[var(--rule)] pt-4">
              <div className="flex items-center justify-between">
                <span className="micro-upper">Survey Campaign Explorer</span>
                {activeMilestone ? (
                  <span className="mono-meta num">{activeMilestone.dateKey}</span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {milestones.map((m, idx) => (
                  <button
                    key={m.dateKey}
                    type="button"
                    className="seg-btn"
                    aria-pressed={idx === activeIdx}
                    onClick={() => setActiveIdx(idx)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {activeMilestone ? (
                <dl className="mt-2 grid grid-cols-2 gap-3 border border-[var(--rule)] bg-[var(--paper-raised)] p-4 text-xs">
                  <div>
                    <dt className="micro-upper">Campaign Period</dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                      {activeMilestone.dateKey}
                    </dd>
                  </div>
                  <div>
                    <dt className="micro-upper">Readings Logged</dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                      {activeMilestone.readingCount.toLocaleString("en-US")}
                    </dd>
                  </div>
                  <div>
                    <dt className="micro-upper">Mean / Min Thickness</dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                      {formatFixed(activeMilestone.meanThicknessMm, 2)} /{" "}
                      {formatFixed(activeMilestone.minThicknessMm, 2)} mm
                    </dd>
                  </div>
                  <div>
                    <dt className="micro-upper">Non-Accept / Fail</dt>
                    <dd className="mt-1 font-mono text-sm font-medium text-[var(--vermilion-ink)]">
                      {activeMilestone.nonAcceptCount} ({activeMilestone.failCount} FAIL)
                    </dd>
                  </div>
                </dl>
              ) : null}
            </div>
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">
                Governing CML: {governingCmlId} · t-req {formatFixed(tRequiredMm, 2)} mm
              </span>
              <span className="mono-meta">
                CR gov: {crGoverningMmYr !== null ? `${formatFixed(crGoverningMmYr, 3)} mm/yr` : "—"}
              </span>
            </div>

            {geometry.dataPoints.length > 0 ? (
              <svg
                viewBox={`0 0 ${geometry.width} ${geometry.height}`}
                className="w-full"
                role="img"
                aria-label={`Thickness trend curve for ${governingCmlId}`}
              >
                {/* Gauge uncertainty envelope */}
                {geometry.uncertaintyPath ? (
                  <path
                    d={geometry.uncertaintyPath}
                    fill="var(--violet-100)"
                    opacity="0.7"
                  />
                ) : null}

                {/* t-required threshold line */}
                <line
                  x1={geometry.padding.left}
                  y1={geometry.tRequiredY}
                  x2={geometry.width - geometry.padding.right}
                  y2={geometry.tRequiredY}
                  stroke="var(--vermilion)"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <text
                  x={geometry.width - geometry.padding.right}
                  y={geometry.tRequiredY - 6}
                  textAnchor="end"
                  className="svg-micro"
                  style={{ fill: "var(--vermilion-ink)" }}
                >
                  {`t-required ${formatFixed(tRequiredMm, 2)} mm`}
                </text>

                {/* Historical polyline */}
                <path
                  d={geometry.historyPath}
                  fill="none"
                  stroke="var(--violet)"
                  strokeWidth="2.5"
                />

                {/* Forward degradation projection */}
                <path
                  d={geometry.trajectoryPath}
                  fill="none"
                  stroke={geometry.anomalyPath ? "var(--magenta)" : "var(--vermilion)"}
                  strokeWidth="2"
                  strokeDasharray="6 4"
                />

                {/* Intercept marker */}
                {geometry.interceptPoint ? (
                  <g>
                    <circle
                      cx={geometry.interceptPoint.x}
                      cy={geometry.interceptPoint.y}
                      r="5.5"
                      fill="var(--vermilion)"
                      stroke="var(--paper)"
                      strokeWidth="1.5"
                    />
                    <text
                      x={geometry.interceptPoint.x}
                      y={geometry.interceptPoint.y + 16}
                      textAnchor="middle"
                      className="svg-micro"
                      style={{ fill: "var(--vermilion-ink)" }}
                    >
                      {`t-req intercept (${geometry.interceptPoint.date})`}
                    </text>
                  </g>
                ) : null}

                {/* Historical measurement points */}
                {geometry.dataPoints.map((pt, idx) => (
                  <circle
                    key={`${pt.date}-${idx}`}
                    cx={pt.x}
                    cy={pt.y}
                    r="4.5"
                    fill="var(--ink)"
                    stroke="var(--paper)"
                    strokeWidth="1.5"
                    className="cursor-pointer"
                    onMouseEnter={(e) =>
                      showTooltip(
                        {
                          category: `${governingCmlId} · Survey`,
                          value: `${formatFixed(pt.thicknessMm, 2)} mm`,
                          subtitle: `Date: ${pt.date.slice(0, 10)}`,
                        },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                    onMouseLeave={hideTooltip}
                  />
                ))}

                {/* Axes */}
                <line
                  x1={geometry.padding.left}
                  y1={geometry.height - geometry.padding.bottom}
                  x2={geometry.width - geometry.padding.right}
                  y2={geometry.height - geometry.padding.bottom}
                  stroke="var(--ink)"
                />
                <line
                  x1={geometry.padding.left}
                  y1={geometry.padding.top}
                  x2={geometry.padding.left}
                  y2={geometry.height - geometry.padding.bottom}
                  stroke="var(--ink)"
                />

                {geometry.xTicks.map((t, i) => (
                  <text key={i} x={t.x} y={t.y} textAnchor="middle" className="svg-micro">
                    {t.label}
                  </text>
                ))}
                {geometry.yTicks.map((t, i) => (
                  <text key={i} x={t.x} y={t.y + 4} textAnchor="end" className="svg-micro">
                    {t.label}
                  </text>
                ))}
              </svg>
            ) : (
              <p className="text-sm text-[var(--ink-2)]">Insufficient dated history to plot trend.</p>
            )}

            <FolioFigureCaption
              figureNumber="05"
              title="Governing CML wall-loss trajectory via shared analytics geometry"
              sourceNote={crGoverningMmYr === null ? "No validated corrosion rate is available; history is shown without a future projection." : "Projection projects 10 years beyond the final survey using the validated governing rate."}
            >
              {geometry.dataPoints.length > 0 && (
                <>
                  {geometry.interceptPoint && (
                    <p>Projected date at required thickness: {geometry.interceptPoint.date}.</p>
                  )}
                  <FolioChartTablePages count={geometry.dataPoints.length}>
                    {(start, end) => (
                      <table className="data-table" aria-label="Dated readings for the governing CML">
                        <thead><tr><th scope="col">Survey date</th><th scope="col">Thickness (mm)</th></tr></thead>
                        <tbody>
                          {geometry.dataPoints.slice(start, end).map((point, index) => (
                            <tr key={start + index}>
                              <td>{point.date.slice(0, 10)}</td>
                              <td>{formatFixed(point.thicknessMm, 2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </FolioChartTablePages>
                </>
              )}
            </FolioFigureCaption>
          </div>
        </div>
      </div>
    </section>
  );
}
