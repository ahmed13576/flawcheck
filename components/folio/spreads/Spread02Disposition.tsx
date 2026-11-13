import { useMemo, useState } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { TankSummaryRow } from "@/lib/folio/adapters";
import { formatFixed } from "@/lib/wizard/format";

type SortCol = "tank" | "total" | "acceptPct" | "fail" | "minThicknessMm";

export function Spread02Disposition({
  rows,
  totalSummary,
}: {
  rows: TankSummaryRow[];
  totalSummary: { total: number; accept: number; reCheck: number; fail: number };
}) {
  const [sortCol, setSortCol] = useState<SortCol>("fail");
  const [sortAsc, setSortAsc] = useState(false);
  const { showTooltip, moveTooltip, hideTooltip } = useFolioTooltip();

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let diff = 0;
      if (sortCol === "tank") diff = a.tank.localeCompare(b.tank);
      else diff = a[sortCol] - b[sortCol];
      return sortAsc ? diff : -diff;
    });
    return copy;
  }, [rows, sortCol, sortAsc]);

  const toggleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortAsc((prev) => !prev);
    } else {
      setSortCol(col);
      setSortAsc(col === "tank" || col === "minThicknessMm");
    }
  };

  const total = Math.max(1, totalSummary.total);
  const acceptPct = (totalSummary.accept / total) * 100;
  const recheckPct = (totalSummary.reCheck / total) * 100;
  const failPct = (totalSummary.fail / total) * 100;

  return (
    <section
      id="spread-02"
      className="spread spread--spined"
      aria-labelledby="spread-02-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 02 · DISPOSITION MIX &amp; COMPONENT BREAKDOWN</p>
            <h2 id="spread-02-title" className="headline-h2">
              Compliance balance across components.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Reading verdicts decomposed into ACCEPT, RE-CHECK, and FAIL proportions alongside a
              sortable component register.
            </p>
            <div className="mt-5">
              <svg
                viewBox="0 0 600 96"
                className="w-full"
                role="img"
                aria-label={`Overall verdict composition: ${totalSummary.accept} Accept, ${totalSummary.reCheck} Re-check, ${totalSummary.fail} Fail`}
              >
                <rect
                  x="0"
                  y="14"
                  width={(600 * acceptPct) / 100}
                  height="38"
                  fill="var(--violet)"
                  onMouseEnter={(e) =>
                    showTooltip(
                      {
                        category: "ACCEPT",
                        value: `${totalSummary.accept.toLocaleString("en-US")} (${acceptPct.toFixed(1)}%)`,
                        subtitle: "Meets required thickness minimum",
                      },
                      e.clientX,
                      e.clientY,
                    )
                  }
                  onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                  onMouseLeave={hideTooltip}
                />
                <rect
                  x={(600 * acceptPct) / 100}
                  y="14"
                  width={(600 * recheckPct) / 100}
                  height="38"
                  fill="var(--magenta)"
                  onMouseEnter={(e) =>
                    showTooltip(
                      {
                        category: "RE-CHECK",
                        value: `${totalSummary.reCheck.toLocaleString("en-US")} (${recheckPct.toFixed(1)}%)`,
                        subtitle: "Within gauge deadband or flagged anomaly",
                      },
                      e.clientX,
                      e.clientY,
                    )
                  }
                  onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                  onMouseLeave={hideTooltip}
                />
                <rect
                  x={(600 * (acceptPct + recheckPct)) / 100}
                  y="14"
                  width={(600 * failPct) / 100}
                  height="38"
                  fill="var(--vermilion)"
                  onMouseEnter={(e) =>
                    showTooltip(
                      {
                        category: "FAIL",
                        value: `${totalSummary.fail.toLocaleString("en-US")} (${failPct.toFixed(1)}%)`,
                        subtitle: "Below t-required code minimum",
                      },
                      e.clientX,
                      e.clientY,
                    )
                  }
                  onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                  onMouseLeave={hideTooltip}
                />
                <text x="0" y="76" className="svg-micro">
                  {`0% · ACCEPT ${acceptPct.toFixed(1)}%`}
                </text>
                <text x="300" y="76" textAnchor="middle" className="svg-micro">
                  {`RE-CHECK ${recheckPct.toFixed(1)}%`}
                </text>
                <text x="600" y="76" textAnchor="end" className="svg-micro">
                  {`FAIL ${failPct.toFixed(1)}% · 100%`}
                </text>
              </svg>
            </div>
            <div className="body-single mt-4">
              <p>
                Click any column header on the adjacent component schedule to reorder tanks by
                minimum measured thickness, failing reading count, or overall acceptance ratio.
              </p>
            </div>
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">Component &amp; Tank Schedule</span>
              <span className="mono-meta num">{rows.length} component groups</span>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">
                      <button type="button" className="sort-btn" onClick={() => toggleSort("tank")}>
                        Component {sortCol === "tank" ? (sortAsc ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th scope="col" className="is-num">
                      <button type="button" className="sort-btn" onClick={() => toggleSort("total")}>
                        Readings {sortCol === "total" ? (sortAsc ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th scope="col" className="is-num">
                      <button type="button" className="sort-btn" onClick={() => toggleSort("acceptPct")}>
                        Accept % {sortCol === "acceptPct" ? (sortAsc ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th scope="col" className="is-num">
                      <button type="button" className="sort-btn" onClick={() => toggleSort("fail")}>
                        Fail {sortCol === "fail" ? (sortAsc ? "↑" : "↓") : ""}
                      </button>
                    </th>
                    <th scope="col" className="is-num">
                      <button type="button" className="sort-btn" onClick={() => toggleSort("minThicknessMm")}>
                        Min (mm) {sortCol === "minThicknessMm" ? (sortAsc ? "↑" : "↓") : ""}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row) => (
                    <tr key={row.tank}>
                      <td className="font-medium">{row.tank}</td>
                      <td className="is-num">{row.total.toLocaleString("en-US")}</td>
                      <td className="is-num">
                        <span className="inline-bar-cell">
                          <span className="num">{row.acceptPct.toFixed(1)}%</span>
                          <span className="inline-bar-track" aria-hidden="true">
                            <span
                              className="inline-bar-fill"
                              style={{ width: `${row.acceptPct}%` }}
                            />
                          </span>
                        </span>
                      </td>
                      <td
                        className="is-num font-medium"
                        style={{ color: row.fail > 0 ? "var(--vermilion-ink)" : "var(--ink)" }}
                      >
                        {row.fail.toLocaleString("en-US")}
                      </td>
                      <td className="is-num font-mono">{formatFixed(row.minThicknessMm, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <FolioFigureCaption
              figureNumber="02"
              title="Stacked disposition distribution and per-tank thickness extremes"
              sourceNote="Sorted dynamically across evaluated reading groups; all percentages sum to 100%."
            />
          </div>
        </div>
      </div>
    </section>
  );
}
