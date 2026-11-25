import { useMemo, useState } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { DumbbellItem } from "@/lib/analytics/folio";
import { formatFixed } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";

type DumbbellFilter = "critical" | "non-accept" | "wall-loss";

export function Spread03Dumbbell({
  items,
  tNominalMm,
  onSelectCml,
}: {
  items: DumbbellItem[];
  tNominalMm: number;
  onSelectCml: (cmlId: string) => void;
}) {
  const [filter, setFilter] = useState<DumbbellFilter>("critical");
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();

  const visibleItems = useMemo(() => {
    if (filter === "non-accept") {
      const nonAcc = items.filter((i) => i.disposition !== "accept");
      return nonAcc.length > 0 ? nonAcc : items.slice(0, 8);
    }
    if (filter === "wall-loss") {
      return [...items].sort((a, b) => a.wallChangeMm - b.wallChangeMm);
    }
    return items;
  }, [items, filter]);

  const minVal = useMemo(() => {
    if (visibleItems.length === 0) return 0;
    const raw = Math.min(
      ...visibleItems.flatMap((d) => [d.baselineMm, d.latestMm, d.tRequiredMm]),
    );
    return Math.max(0, Math.floor(raw - 1));
  }, [visibleItems]);

  const maxVal = useMemo(() => {
    if (visibleItems.length === 0) return Math.max(10, tNominalMm + 1);
    const raw = Math.max(
      tNominalMm,
      ...visibleItems.flatMap((d) => [d.baselineMm, d.latestMm, d.tRequiredMm]),
    );
    return Math.ceil(raw + 0.5);
  }, [visibleItems, tNominalMm]);

  const rowH = 28;
  const pad = { top: 28, right: 32, bottom: 32, left: 112 };
  const width = 640;
  const height = pad.top + pad.bottom + Math.max(1, visibleItems.length) * rowH;
  const plotW = width - pad.left - pad.right;
  const span = Math.max(0.5, maxVal - minVal);
  const scaleX = (v: number) => pad.left + ((v - minVal) / span) * plotW;

  return (
    <section
      id="spread-03"
      className="spread spread--spined"
      aria-labelledby="spread-03-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 03 · BASELINE TO LATEST WALL-LOSS GAP</p>
            <h2 id="spread-03-title" className="headline-h2">
              Baseline versus latest measured wall.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Each dumbbell traces the thickness shift at one critical CML from its earliest
              surveyed campaign to the latest reading against its required minimum limit.
            </p>
            <div className="body-single mt-4">
              <p>
                Filled dark dots indicate baseline survey thickness; accented dots show the most
                recent reading. Vertical dashed ticks mark each location’s governing{" "}
                <span className="font-mono">t-required</span> boundary, while the outer rule marks{" "}
                <span className="font-mono">t-nominal ({formatFixed(tNominalMm, 2)} mm)</span>.
              </p>
            </div>
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">Critical CML Gap Comparison</span>
              <div className="seg-group" role="group" aria-label="Filter wall-loss dumbbell">
                {(
                  [
                    ["critical", "Lowest Min"],
                    ["wall-loss", "Largest Loss"],
                    ["non-accept", "Non-Accept"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className="seg-btn"
                    aria-pressed={filter === id}
                    onClick={() => setFilter(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="w-full"
              role="img"
              aria-label="Dumbbell chart comparing baseline and latest thickness across critical CMLs"
            >
              {/* t-nominal reference line */}
              <line
                x1={scaleX(tNominalMm)}
                y1={pad.top - 10}
                x2={scaleX(tNominalMm)}
                y2={height - pad.bottom}
                stroke="var(--rule)"
                strokeDasharray="4 4"
              />
              <text
                x={scaleX(tNominalMm)}
                y={pad.top - 14}
                textAnchor="middle"
                className="svg-micro"
              >
                {`t-nom ${formatFixed(tNominalMm, 1)}`}
              </text>

              {visibleItems.map((item, idx) => {
                const y = pad.top + idx * rowH + rowH / 2;
                const xBase = scaleX(item.baselineMm);
                const xLatest = scaleX(item.latestMm);
                const xReq = scaleX(item.tRequiredMm);
                const accent =
                  item.disposition === "reject"
                    ? "var(--vermilion)"
                    : item.disposition === "re_check"
                      ? "var(--magenta)"
                      : "var(--violet)";
                return (
                  <g
                    key={item.cmlId}
                    className="cursor-pointer"
                    onClick={() => onSelectCml(item.cmlId)}
                    onMouseEnter={(e) =>
                      showTooltip(
                        {
                          category: `${item.cmlId} · ${verdictLabel(item.disposition)}`,
                          value: `${formatFixed(item.baselineMm, 2)} → ${formatFixed(item.latestMm, 2)} mm`,
                          subtitle: `Δ ${item.wallChangeMm >= 0 ? "+" : ""}${formatFixed(item.wallChangeMm, 2)} mm · t-req ${formatFixed(item.tRequiredMm, 2)} mm`,
                        },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                    onMouseLeave={hideTooltip}
                  >
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={width - pad.right}
                      y2={y}
                      stroke="var(--rule)"
                      strokeOpacity="0.45"
                    />
                    <text x="0" y={y + 4} className="svg-label">
                      {item.cmlId}
                    </text>
                    {/* t-required marker */}
                    <line
                      x1={xReq}
                      y1={y - 7}
                      x2={xReq}
                      y2={y + 7}
                      stroke="var(--vermilion-ink)"
                      strokeWidth="2"
                    />
                    {/* Connector */}
                    <line
                      x1={xBase}
                      y1={y}
                      x2={xLatest}
                      y2={y}
                      stroke={accent}
                      strokeWidth="3"
                    />
                    <circle cx={xBase} cy={y} r="4.5" fill="var(--ink)" />
                    <circle cx={xLatest} cy={y} r="5.5" fill={accent} stroke="var(--paper)" strokeWidth="1.5" />
                  </g>
                );
              })}

              {/* X-axis ticks */}
              {[minVal, (minVal + maxVal) / 2, maxVal].map((tick) => (
                <text
                  key={tick}
                  x={scaleX(tick)}
                  y={height - 8}
                  textAnchor="middle"
                  className="svg-micro"
                >
                  {`${tick.toFixed(1)} mm`}
                </text>
              ))}
            </svg>

            <FolioFigureCaption
              figureNumber="03"
              title="Baseline vs latest thickness gap and retirement threshold"
              sourceNote="Click any CML row to highlight matching records in the detailed table."
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">CML ID</th>
                    <th scope="col" className="is-num">Baseline (mm)</th>
                    <th scope="col" className="is-num">Latest (mm)</th>
                    <th scope="col" className="is-num">t-required (mm)</th>
                    <th scope="col" className="is-num">Change (mm)</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => (
                    <tr key={item.cmlId}>
                      <td className="font-mono break-words">
                        <button type="button" className="underline" onClick={() => onSelectCml(item.cmlId)}>
                          {item.cmlId}
                        </button>
                      </td>
                      <td className="is-num">{formatFixed(item.baselineMm, 2)}</td>
                      <td className="is-num">{formatFixed(item.latestMm, 2)}</td>
                      <td className="is-num">{formatFixed(item.tRequiredMm, 2)}</td>
                      <td className="is-num">{formatFixed(item.wallChangeMm, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </FolioFigureCaption>
          </div>
        </div>
      </div>
    </section>
  );
}
