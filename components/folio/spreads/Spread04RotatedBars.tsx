import { useMemo, useState } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { TankSummaryRow } from "@/lib/folio/adapters";

export function Spread04RotatedBars({
  tankRows,
  totalSummary,
}: {
  tankRows: TankSummaryRow[];
  totalSummary: { total: number; accept: number; reCheck: number; fail: number };
}) {
  const [selectedTank, setSelectedTank] = useState<string>("__ALL__");
  const { showTooltip, moveTooltip, hideTooltip, announce } = useFolioTooltip();

  const active = useMemo(() => {
    if (selectedTank === "__ALL__") {
      return {
        label: "All Components",
        accept: totalSummary.accept,
        reCheck: totalSummary.reCheck,
        fail: totalSummary.fail,
        total: totalSummary.total,
      };
    }
    const found = tankRows.find((t) => t.tank === selectedTank);
    if (!found) {
      return {
        label: "All Components",
        accept: totalSummary.accept,
        reCheck: totalSummary.reCheck,
        fail: totalSummary.fail,
        total: totalSummary.total,
      };
    }
    return {
      label: found.tank,
      accept: found.accept,
      reCheck: found.reCheck,
      fail: found.fail,
      total: found.total,
    };
  }, [selectedTank, tankRows, totalSummary]);

  const maxVal = Math.max(1, active.accept, active.reCheck, active.fail);
  const bars = [
    {
      id: "accept",
      label: "Accepted readings",
      value: active.accept,
      fill: "var(--violet)",
      onFill: "var(--on-violet)",
    },
    {
      id: "re_check",
      label: "Re-check readings",
      value: active.reCheck,
      fill: "var(--magenta)",
      onFill: "var(--on-magenta)",
    },
    {
      id: "fail",
      label: "Fail readings",
      value: active.fail,
      fill: "var(--vermilion)",
      onFill: "var(--on-vermilion)",
    },
  ];

  return (
    <section
      id="spread-04"
      className="spread spread--spined"
      aria-labelledby="spread-04-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-left">
            <p className="kicker">SPREAD 04 · ROTATED-NUMERAL VERDICT VOLUME</p>
            <h2 id="spread-04-title" className="headline-h2">
              Verdict volume by component scope.
            </h2>
            <hr className="rule-strong" />
            <p className="lede">
              Filter between the full evaluated register and individual components to compare
              disposition counts using the signature rotated-numeral columns.
            </p>
            <div className="body-single mt-4">
              <p>
                Active scope: <strong className="text-[var(--ink)]">{active.label}</strong> (
                <span className="num">{active.total.toLocaleString("en-US")}</span> total readings).
              </p>
            </div>
          </div>

          <div className="page-right">
            <div className="controls-row">
              <span className="micro-upper">Disposition Columns</span>
              <div className="seg-group" role="group" aria-label="Filter KPI bars by component">
                <button
                  type="button"
                  className="seg-btn"
                  aria-pressed={selectedTank === "__ALL__"}
                  onClick={() => {
                    setSelectedTank("__ALL__");
                    announce("Showing verdict bars for all components");
                  }}
                >
                  All
                </button>
                {tankRows.slice(0, 6).map((t) => (
                  <button
                    key={t.tank}
                    type="button"
                    className="seg-btn"
                    aria-pressed={selectedTank === t.tank}
                    onClick={() => {
                      setSelectedTank(t.tank);
                      announce(`Showing verdict bars for ${t.tank}`);
                    }}
                  >
                    {t.tank}
                  </button>
                ))}
              </div>
            </div>

            <div className="rot-bars-stage">
              {bars.map((bar) => {
                const ratio = Math.max(0.02, bar.value / maxVal);
                const topClipPct = Math.round((1 - ratio) * 100);
                const formatted = bar.value.toLocaleString("en-US");
                return (
                  <button
                    key={bar.id}
                    type="button"
                    className="rot-bar-btn"
                    onMouseEnter={(e) =>
                      showTooltip(
                        {
                          category: active.label,
                          value: `${formatted} ${bar.label}`,
                          subtitle: `${active.total > 0 ? ((bar.value / active.total) * 100).toFixed(1) : "0.0"}% of scope`,
                        },
                        e.clientX,
                        e.clientY,
                      )
                    }
                    onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                    onMouseLeave={hideTooltip}
                  >
                    <span
                      className="rot-bar-fill"
                      style={{
                        backgroundColor: bar.fill,
                        transform: `scaleY(${bar.value === 0 ? 0.01 : ratio})`,
                      }}
                    />
                    <span className="rot-num-anchor">
                      <span className="rot-num-text">{formatted}</span>
                    </span>
                    <span
                      className="rot-bar-clip"
                      style={{ clipPath: `inset(${topClipPct}% 0 0 0)` }}
                      aria-hidden="true"
                    >
                      <span className="rot-num-anchor">
                        <span className="rot-num-text" style={{ color: bar.onFill }}>
                          {formatted}
                        </span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="rot-bars-labels">
              {bars.map((bar) => (
                <div key={bar.id} className="rot-bar-label">
                  {bar.label}
                </div>
              ))}
            </div>

            <FolioFigureCaption
              figureNumber="04"
              title="Rotated-numeral verdict columns for selected component scope"
              sourceNote="Counts reflect exact evaluate() reading verdicts."
            >
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Verdict Band</th>
                    <th scope="col" className="is-num">Count</th>
                    <th scope="col" className="is-num">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {bars.map((b) => (
                    <tr key={b.id}>
                      <td>{b.label}</td>
                      <td className="is-num">{b.value.toLocaleString("en-US")}</td>
                      <td className="is-num">
                        {active.total > 0 ? `${((b.value / active.total) * 100).toFixed(1)}%` : "0.0%"}
                      </td>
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
