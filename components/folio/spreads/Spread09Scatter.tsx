import { useMemo, useState } from "react";
import { FolioChartTablePages } from "@/components/folio/FolioChartTablePages";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { OlsRegressionResult, ScatterPoint } from "@/lib/analytics/folio";
import { formatFixed } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";

export function Spread09Scatter({
  points,
  regression,
  selectedCmlId,
  onSelectCml,
}: {
  points: ScatterPoint[];
  regression: OlsRegressionResult | null;
  selectedCmlId: string | null;
  onSelectCml: (cmlId: string) => void;
}) {
  const [showTrendline, setShowTrendline] = useState(true);
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();

  const bounds = useMemo(() => {
    if (points.length === 0) {
      return { xMin: 0, xMax: 25, yMin: 0, yMax: 1 };
    }
    const xs = points.map((p) => p.xThicknessMm);
    const ys = points.map((p) => p.yRateMmYr);
    const xMin = Math.floor(Math.min(...xs) - 0.5);
    const xMax = Math.ceil(Math.max(...xs) + 0.5);
    const yMin = 0;
    const yMax = Math.max(0.1, Number((Math.max(...ys) * 1.15).toFixed(3)));
    return { xMin, xMax: Math.max(xMin + 1, xMax), yMin, yMax };
  }, [points]);

  const width = 660;
  const height = 340;
  const pad = { top: 24, right: 28, bottom: 44, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const scaleX = (x: number) =>
    pad.left + ((x - bounds.xMin) / Math.max(0.1, bounds.xMax - bounds.xMin)) * plotW;
  const scaleY = (y: number) =>
    pad.top + plotH - ((y - bounds.yMin) / Math.max(0.01, bounds.yMax - bounds.yMin)) * plotH;

  const dotColor = (d: ScatterPoint["disposition"]) => {
    if (d === "reject") return "var(--vermilion)";
    if (d === "re_check") return "var(--magenta)";
    return "var(--violet)";
  };

  return (
    <section
      id="spread-09"
      className="spread spread--spined"
      aria-labelledby="spread-09-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 09 · THICKNESS VS CORROSION VELOCITY</p>
            <h2 id="spread-09-title" className="headline-h2">
              Corrosion rate correlation across CMLs.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Maps historical minimum wall thickness against effective governing corrosion rate
              (<span className="font-mono">mm/yr</span>) to surface localized thinning acceleration.
            </p>
            {regression ? (
              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--rule)] pt-4 text-xs">
                <div>
                  <dt className="micro-upper">OLS Slope</dt>
                  <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                    {regression.slope.toFixed(4)} (mm/yr)/mm
                  </dd>
                </div>
                <div>
                  <dt className="micro-upper">Fit Coefficient R²</dt>
                  <dd className="mt-1 font-mono text-sm font-medium text-[var(--ink)]">
                    {regression.r2.toFixed(3)}
                  </dd>
                </div>
              </dl>
            ) : null}
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">{points.length} Plotted CMLs</span>
              <label className="check-control">
                <input
                  type="checkbox"
                  checked={showTrendline}
                  onChange={(e) => setShowTrendline(e.target.checked)}
                />
                <span>Show OLS regression line</span>
              </label>
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full"
              role="img"
              aria-label="Scatter plot of historical minimum wall thickness vs governing corrosion rate"
            >
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const yVal = bounds.yMin + (bounds.yMax - bounds.yMin) * t;
                const yPx = scaleY(yVal);
                return (
                  <g key={t}>
                    <line
                      x1={pad.left}
                      y1={yPx}
                      x2={width - pad.right}
                      y2={yPx}
                      stroke="var(--rule)"
                      strokeOpacity="0.45"
                    />
                    <text x={pad.left - 8} y={yPx + 4} textAnchor="end" className="svg-micro">
                      {yVal.toFixed(2)}
                    </text>
                  </g>
                );
              })}

              {/* Regression line */}
              {showTrendline && regression ? (
                <line
                  x1={scaleX(regression.xMin)}
                  y1={scaleY(Math.max(bounds.yMin, Math.min(bounds.yMax, regression.yStart)))}
                  x2={scaleX(regression.xMax)}
                  y2={scaleY(Math.max(bounds.yMin, Math.min(bounds.yMax, regression.yEnd)))}
                  stroke="var(--ink)"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
              ) : null}

              {/* Scatter circles */}
              {points.map((pt) => {
                const selected = selectedCmlId === pt.cmlId;
                return (
                  <circle
                    key={pt.cmlId}
                    cx={scaleX(pt.xThicknessMm)}
                    cy={scaleY(pt.yRateMmYr)}
                    r={selected ? 7 : 5}
                    fill={dotColor(pt.disposition)}
                    stroke={selected ? "var(--ink)" : "var(--paper)"}
                    strokeWidth={selected ? 2.2 : 1.2}
                    className="cursor-pointer"
                    onClick={() => onSelectCml(pt.cmlId)}
                    onMouseEnter={(e) =>
                      showTooltip(
                        {
                          category: `${pt.cmlId} · ${verdictLabel(pt.disposition)}`,
                          value: `${formatFixed(pt.yRateMmYr, 3)} mm/yr`,
                          subtitle: `Hist. Min: ${formatFixed(pt.xThicknessMm, 2)} mm · RL: ${pt.remainingLifeYears !== null ? `${formatFixed(pt.remainingLifeYears, 1)} yr` : "—"}`,
                        },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                    onMouseLeave={hideTooltip}
                  />
                );
              })}

              {/* Axes */}
              <line
                x1={pad.left}
                y1={height - pad.bottom}
                x2={width - pad.right}
                y2={height - pad.bottom}
                stroke="var(--ink)"
              />
              <line
                x1={pad.left}
                y1={pad.top}
                x2={pad.left}
                y2={height - pad.bottom}
                stroke="var(--ink)"
              />

              {[bounds.xMin, (bounds.xMin + bounds.xMax) / 2, bounds.xMax].map((xVal, i) => (
                <text
                  key={i}
                  x={scaleX(xVal)}
                  y={height - 16}
                  textAnchor="middle"
                  className="svg-micro"
                >
                  {`${xVal.toFixed(1)} mm`}
                </text>
              ))}
              <text x={width / 2} y={height - 2} textAnchor="middle" className="svg-micro">
                Historical Minimum Thickness (mm)
              </text>
            </svg>

            <FolioFigureCaption
              figureNumber="09"
              title="CML minimum thickness vs governing corrosion rate scatter with OLS trendline"
              sourceNote="Select a point or its data table button to open its readings in Spread 10."
            >
              {points.length > 0 && (
                <FolioChartTablePages count={points.length}>
                  {(start, end) => (
                    <table className="data-table" aria-label="Scatter plot readings by CML">
                      <thead>
                        <tr>
                          <th scope="col">CML</th>
                          <th scope="col">Minimum (mm)</th>
                          <th scope="col">Rate (mm/yr)</th>
                          <th scope="col">Remaining life (years)</th>
                          <th scope="col">Verdict</th>
                        </tr>
                      </thead>
                      <tbody>
                        {points.slice(start, end).map((point) => (
                          <tr key={point.cmlId}>
                            <td>
                              <button className="underline" type="button" onClick={() => onSelectCml(point.cmlId)}>
                                {point.cmlId}
                              </button>
                            </td>
                            <td>{formatFixed(point.xThicknessMm, 2)}</td>
                            <td>{formatFixed(point.yRateMmYr, 3)}</td>
                            <td>{point.remainingLifeYears === null ? "—" : formatFixed(point.remainingLifeYears, 1)}</td>
                            <td>{verdictLabel(point.disposition)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </FolioChartTablePages>
              )}
            </FolioFigureCaption>
          </div>
        </div>
      </div>
    </section>
  );
}
