import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { WaffleAndFlagsData } from "@/lib/analytics/folio";
import { formatResultCount } from "@/lib/wizard/format";

export function Spread08WaffleFlags({ data }: { data: WaffleAndFlagsData }) {
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();

  const { nonAcceptPct, maxFlagCount } = data;

  const cellColor = (kind: "nominal" | "recheck" | "fail") => {
    if (kind === "fail") return "var(--vermilion)";
    if (kind === "recheck") return "var(--magenta)";
    return "var(--violet)";
  };

  return (
    <section
      id="spread-08"
      className="spread spread--spined"
      aria-labelledby="spread-08-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 08 · CML DISPOSITION AT A GLANCE</p>
            <h2 id="spread-08-title" className="headline-h2">
              Share of locations demanding action.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              The chart covers <span className="num font-medium">{data.totalCmls}</span> monitored {data.totalCmls === 1 ? "CML" : "CMLs"}.
              The share marked FAIL or RE-CHECK is <span className="num font-medium">{nonAcceptPct}%</span>,
              based on the lowest recorded thickness and applicable quality flags.
            </p>

            <div className="waffle-stage">
              <svg
                viewBox="0 0 220 220"
                className="w-full max-w-[260px]"
                role="img"
                aria-label="10 by 10 waffle chart of CML dispositions"
              >
                {data.cells.map((kind, idx) => {
                  const row = Math.floor(idx / 10);
                  const col = idx % 10;
                  const seg = data.segments.find((s) => s.id === kind);
                  return (
                    <rect
                      key={idx}
                      x={col * 22}
                      y={row * 22}
                      width="18"
                      height="18"
                      fill={cellColor(kind)}
                      onMouseEnter={(e) =>
                        seg &&
                        showTooltip(
                          {
                            category: seg.label,
                            value: `${formatResultCount(seg.count, "CML")} (${seg.pct.toFixed(1)}%)`,
                            subtitle: `${seg.cellsCount} of 100 percentile squares`,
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
              </svg>

              <div className="waffle-rot-frame" aria-hidden="true">
                <svg className="waffle-numeral" viewBox="0 0 120 240" focusable="false">
                  <text transform="translate(94 230) rotate(-90)" textLength="220" lengthAdjust="spacingAndGlyphs">
                    {nonAcceptPct}%
                  </text>
                </svg>
              </div>
            </div>

            <ul className="mt-4 flex flex-col gap-1.5 text-xs text-[var(--ink-2)]">
              {data.segments.map((seg) => (
                <li key={seg.id} className="flex items-center justify-between border-b border-[var(--rule)] py-1">
                  <span className="inline-flex items-center gap-2">
                    <span className="inline-block h-2.5 w-2.5" style={{ backgroundColor: cellColor(seg.id) }} />
                    <span>{seg.label}</span>
                  </span>
                  <span className="font-mono num text-[var(--ink)]">
                    {seg.count} ({seg.pct.toFixed(1)}%)
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">Data-Quality &amp; Immediate Flags</span>
              <span className="mono-meta num">
                {formatResultCount(data.totalReadings, "reading")} scanned
              </span>
            </div>

            <svg
              viewBox="0 0 600 310"
              className="w-full"
              role="img"
              aria-label="Horizontal bar chart of reading-level data quality flags"
            >
              {data.flags.map((item, idx) => {
                const y = 20 + idx * 40;
                const barMax = 290;
                const w = item.count > 0 ? Math.max(4, (item.count / maxFlagCount) * barMax) : 0;
                const fill =
                  item.severity === "critical"
                    ? "var(--vermilion)"
                    : item.severity === "warning"
                      ? "var(--magenta)"
                      : "var(--violet)";
                return (
                  <g
                    key={item.flag}
                    onMouseEnter={(e) =>
                      showTooltip(
                        {
                          category: item.label,
                          value: formatResultCount(item.count, "reading"),
                          subtitle: `${item.pct.toFixed(1)}% of register`,
                        },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                    onMouseLeave={hideTooltip}
                  >
                    <text x="0" y={y + 16} className="svg-label">
                      {item.label}
                    </text>
                    <rect x="235" y={y + 2} width={barMax} height="18" fill="var(--neutral-data)" opacity="0.45" />
                    {w > 0 ? <rect x="235" y={y + 2} width={w} height="18" fill={fill} /> : null}
                    <text x="595" y={y + 16} textAnchor="end" className="svg-micro num">
                      {item.count.toLocaleString("en-US")}
                    </text>
                  </g>
                );
              })}
            </svg>

            <FolioFigureCaption
              figureNumber="08"
              title="10×10 CML disposition waffle and deterministic flag incidence"
              sourceNote="Quality flags follow MAD outlier, deadband, and interval heuristics from lib/calc."
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Quality / Alert Flag</th>
                    <th scope="col" className="is-num">Count</th>
                    <th scope="col" className="is-num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data.flags.map((f) => (
                    <tr key={f.flag}>
                      <td>{f.label}</td>
                      <td className="is-num">{f.count.toLocaleString("en-US")}</td>
                      <td className="is-num">{f.pct.toFixed(1)}%</td>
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
