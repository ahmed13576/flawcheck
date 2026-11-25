import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { FolioFigureCaption } from "@/components/folio/FolioFigureCaption";
import { useFolioTooltip } from "@/components/folio/FolioTooltip";
import type { HeatmapMatrixCell, HeatmapMatrixData } from "@/lib/analytics/folio";
import { formatFixed } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";

export function Spread07Heatmap({
  matrix,
  selectedCmlId,
  onSelectCml,
}: {
  matrix: HeatmapMatrixData;
  selectedCmlId: string | null;
  onSelectCml: (cmlId: string | null) => void;
}) {
  const { marginsMax } = useMemo(() => {
    const vals = matrix.items.map((i) => i.marginMm);
    return {
      marginsMax: vals.length > 0 ? Math.max(0.5, Math.ceil(Math.max(...vals))) : 5,
    };
  }, [matrix.items]);

  const [thresholdMm, setThresholdMm] = useState<number>(marginsMax);
  const { showTooltip, moveTooltip, hideTooltip, announce } = useFolioTooltip();
  const cellRefs = useRef<Map<string, HTMLButtonElement | null>>(new Map());

  const colorStyleForCell = (cell: HeatmapMatrixCell): { bg: string; fg: string } => {
    if (cell.verdict === "reject" || cell.marginMm < 0) {
      return { bg: "var(--vermilion)", fg: "var(--on-vermilion)" };
    }
    if (cell.verdict === "re_check") {
      return { bg: "var(--magenta)", fg: "var(--on-magenta)" };
    }
    if (cell.marginMm < 0.5) {
      return { bg: "var(--violet-200)", fg: "var(--ink)" };
    }
    if (cell.marginMm < 1.5) {
      return { bg: "var(--violet-400)", fg: "var(--ink)" };
    }
    return { bg: "var(--violet-600)", fg: "var(--white)" };
  };

  const handleCellKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    rowIdx: number,
    colIdx: number,
  ) => {
    let nr = rowIdx;
    let nc = colIdx;
    if (e.key === "ArrowRight") nc += 1;
    else if (e.key === "ArrowLeft") nc -= 1;
    else if (e.key === "ArrowDown") nr += 1;
    else if (e.key === "ArrowUp") nr -= 1;
    else return;

    e.preventDefault();
    const targetRow = matrix.rows[nr];
    if (!targetRow) return;
    const targetCell = targetRow.cells[nc];
    if (!targetCell) return;
    cellRefs.current.get(targetCell.cmlId)?.focus();
  };

  const visibleCount = matrix.items.filter((i) => i.marginMm <= thresholdMm).length;

  return (
    <section
      id="spread-07"
      className="spread spread--spined"
      aria-labelledby="spread-07-title"
    >
      <div className="spread-container">
        <div className="spread-grid">
          <div className="page-full">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="kicker">SPREAD 07 · SPATIAL CML HEATMAP &amp; SAFETY MARGIN</p>
                <h2 id="spread-07-title" className="headline-h2" style={{ maxWidth: "24ch" }}>
                  Interactive plate &amp; piping CML map.
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="range-control">
                  <span>Highlight margin ≤</span>
                  <input
                    type="range"
                    min={-2}
                    max={marginsMax}
                    step={0.1}
                    value={Math.min(thresholdMm, marginsMax)}
                    onChange={(e) => setThresholdMm(Number(e.target.value))}
                  />
                  <span className="font-mono num">{thresholdMm.toFixed(1)} mm</span>
                </label>
                {selectedCmlId ? (
                  <button
                    type="button"
                    className="seg-btn"
                    onClick={() => onSelectCml(null)}
                  >
                    Clear selection ({selectedCmlId})
                  </button>
                ) : null}
              </div>
            </div>
            <hr className="rule-light" />
            <p className="lede">
              Click any cell (or navigate with arrow keys) to select a CML and highlight all of its
              rows in Spread 10’s full register below. Showing{" "}
              <span className="num font-medium">{visibleCount}</span> of{" "}
              <span className="num font-medium">{matrix.items.length}</span> CMLs within safety
              margin filter.
            </p>
          </div>

          <div className="page-full">
            <div className="heatmap-scroll">
              <table className="heatmap-table" role="grid" aria-label="Spatial CML thickness heatmap">
                <thead>
                  <tr>
                    <th scope="col" className="text-left">Grid Row</th>
                    {matrix.colLabels.map((lbl) => (
                      <th key={lbl} scope="col">{lbl}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.rows.map((row, rIdx) => (
                    <tr key={row.rowLabel}>
                      <th scope="row" className="hm-row-label">{row.rowLabel}</th>
                      {row.cells.map((cell, cIdx) => {
                        if (!cell) {
                          return <td key={`empty-${rIdx}-${cIdx}`} className="bg-transparent" />;
                        }
                        const isSelected = selectedCmlId === cell.cmlId;
                        const isBelowFilter = cell.marginMm > thresholdMm;
                        const tone = colorStyleForCell(cell);
                        return (
                          <td key={cell.cmlId}>
                            <button
                              ref={(el) => {
                                cellRefs.current.set(cell.cmlId, el);
                              }}
                              type="button"
                              aria-pressed={isSelected}
                              aria-label={`${cell.cmlId}: historical minimum ${formatFixed(cell.tActualMm, 2)} mm, margin ${formatFixed(cell.marginMm, 2)} mm, ${verdictLabel(cell.verdict)}${isBelowFilter ? ", above selected margin" : ""}`}
                              onKeyDown={(e) => handleCellKeyDown(e, rIdx, cIdx)}
                              onClick={() => {
                                const next = isSelected ? null : cell.cmlId;
                                onSelectCml(next);
                                announce(
                                  next
                                    ? `Highlighted ${cell.cmlId} in findings register`
                                    : "Cleared CML highlight",
                                );
                              }}
                              onMouseEnter={(e) =>
                                showTooltip(
                                  {
                                    category: `${cell.cmlId} · ${verdictLabel(cell.verdict)}`,
                                    value: `${formatFixed(cell.tActualMm, 2)} mm min`,
                                    subtitle: `Margin: ${cell.marginMm >= 0 ? "+" : ""}${formatFixed(cell.marginMm, 2)} mm vs t-req ${formatFixed(cell.tRequiredMm, 2)} mm`,
                                  },
                                  e.clientX,
                                  e.clientY,
                                )
                              }
                              onMouseMove={(e) => moveTooltip(e.clientX, e.clientY)}
                              onMouseLeave={hideTooltip}
                              className={`hm-cell-btn ${isSelected ? "is-selected" : ""} ${isBelowFilter ? "is-below" : ""}`}
                              style={{ backgroundColor: tone.bg, color: tone.fg }}
                            >
                              <span className="font-mono break-words text-[10px]">{cell.cmlId}</span>
                              <span className="num text-xs font-semibold">
                                {formatFixed(cell.tActualMm, 2)}
                              </span>
                              <span aria-hidden="true" className="hm-verdict">{verdictLabel(cell.verdict)}</span>
                              <span aria-hidden="true" className="hm-margin">{formatFixed(cell.marginMm, 2)} mm margin</span>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="hm-ramp" aria-label="Heatmap disposition ramp">
              <span className="hm-ramp-item">
                <span className="hm-ramp-box" style={{ backgroundColor: "var(--vermilion)" }} />
                Fail (below t-req)
              </span>
              <span className="hm-ramp-item">
                <span className="hm-ramp-box" style={{ backgroundColor: "var(--magenta)" }} />
                Re-check / Flagged
              </span>
              <span className="hm-ramp-item">
                <span className="hm-ramp-box" style={{ backgroundColor: "var(--violet-200)" }} />
                Margin 0–0.5 mm
              </span>
              <span className="hm-ramp-item">
                <span className="hm-ramp-box" style={{ backgroundColor: "var(--violet-400)" }} />
                Margin 0.5–1.5 mm
              </span>
              <span className="hm-ramp-item">
                <span className="hm-ramp-box" style={{ backgroundColor: "var(--violet-600)" }} />
                Margin &gt; 1.5 mm
              </span>
              <span className="hm-ramp-item">
                <span aria-hidden="true" className="hm-ramp-box hm-ramp-above" />
                Above selected margin
              </span>
            </div>

            <FolioFigureCaption
              figureNumber="07"
              title="Spatial grid map keyed by historical minimum wall thickness per CML"
              sourceNote="Select a point to highlight its readings in the register."
            />
          </div>
        </div>
      </div>
    </section>
  );
}
