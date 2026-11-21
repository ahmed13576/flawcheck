import { ShieldCheck } from "lucide-react";
import { useState } from "react";

export type FolioStageId = 1 | 2 | 3 | 4;

export interface FolioHeaderBandProps {
  currentStage: FolioStageId;
  hasRows: boolean;
  hasResults: boolean;
  activeSpreadIndex: number;
  scrollProgress: number;
  controlPanelOpen: boolean;
  sourceFilename: string;
  onSelectStage: (stage: FolioStageId) => void;
  onSelectSpread: (spreadIndex: number) => void;
  onToggleControlPanel: () => void;
}

const SPREAD_NUMBERS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"] as const;
const SPREAD_LABELS = [
  "Overview", "Disposition", "Measured wall", "Verdict volume", "Survey timeline",
  "Limiting locations", "CML map", "Action and flags", "Corrosion rates", "Register and reasoning",
] as const;

export function FolioHeaderBand({
  currentStage,
  hasRows,
  hasResults,
  activeSpreadIndex,
  scrollProgress,
  controlPanelOpen,
  sourceFilename,
  onSelectStage,
  onSelectSpread,
  onToggleControlPanel,
}: FolioHeaderBandProps) {
  const [pendingSpreadIndex, setPendingSpreadIndex] = useState<number | null>(null);
  const stageLabels: Array<{ id: FolioStageId; code: string; label: string; enabled: boolean }> = [
    { id: 1, code: "01", label: "Ingest", enabled: true },
    { id: 2, code: "02", label: "Review", enabled: hasRows },
    { id: 3, code: "03", label: "Results", enabled: hasResults },
    { id: 4, code: "04", label: "Report", enabled: hasResults },
  ];

  const folioRightLabel =
    currentStage === 1
      ? "STAGE 01 · INGEST"
      : currentStage === 2
        ? "STAGE 02 · REVIEW & METADATA"
        : currentStage === 3
          ? `SPREAD ${SPREAD_NUMBERS[activeSpreadIndex] ?? "01"} · RESULTS`
          : "STAGE 04 · REPORT & SEAL";

  return (
    <header className="band" role="banner">
      <div className="band-inner">
        <div className="band-left">
          <span className="logotype logotype--band">
            <ShieldCheck className="mr-1.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="logotype-brand">FlawCheck</span>
            <span className="logotype-rule" aria-hidden="true" />
            <span className="logotype-title">NDT Inspection Copilot</span>
          </span>
          <span
            className="band-running"
            id="bandRunning"
            title={sourceFilename ? `Register: ${sourceFilename}` : undefined}
          >
            {sourceFilename ? `Register: ${sourceFilename}` : "ASME B31.3 · API 570 · API 574"}
          </span>
        </div>

        <nav className="band-stage-nav" aria-label="Inspection workflow stages">
          {stageLabels.map((st) => (
            <button
              key={st.id}
              type="button"
              disabled={!st.enabled}
              aria-current={currentStage === st.id ? "step" : undefined}
              onClick={() => onSelectStage(st.id)}
              className="band-stage-btn"
            >
              <span className="num">{st.code}</span> {st.label}
            </button>
          ))}
        </nav>

        <div className="band-right">
          {currentStage === 3 && (
            <>
              <nav className="pager-nav pager-desktop" aria-label="Results spread sections">
                <span className="pager-label">Spread</span>
                <ol className="pager-list">
                  <span
                    className="pager-circle"
                    aria-hidden="true"
                    style={{
                      transform: `translateX(${activeSpreadIndex * 24 + 2}px)`,
                    }}
                  />
                  {SPREAD_NUMBERS.map((num, idx) => (
                    <li key={num}>
                      <a
                        href={`#spread-${num}`}
                        className="pager-link"
                        aria-current={activeSpreadIndex === idx ? "true" : undefined}
                        onClick={(e) => {
                          e.preventDefault();
                          onSelectSpread(idx);
                        }}
                      >
                        {num}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
              <span className="band-sep" aria-hidden="true" />
            </>
          )}

          <span className="band-folio" id="bandFolioRight">
            {folioRightLabel}
          </span>

          <button
            type="button"
            className="band-btn"
            id="themeBtn"
            aria-expanded={controlPanelOpen}
            aria-label="Control panel"
            aria-controls="themePanel"
            onClick={onToggleControlPanel}
          >
            <span className="band-btn-glyph" aria-hidden="true" />
            <span className="band-btn-label">Control panel</span>
          </button>
        </div>
      </div>

      {currentStage === 3 && (
        <div className="band-spread-picker">
          <span>Section {SPREAD_NUMBERS[activeSpreadIndex]}/10</span>
          <select
            aria-label="Results section"
            value={pendingSpreadIndex ?? activeSpreadIndex}
            onChange={(event) => setPendingSpreadIndex(Number(event.target.value))}
          >
            {SPREAD_NUMBERS.map((num, index) => (
              <option key={num} value={index}>{num} · {SPREAD_LABELS[index]}</option>
            ))}
          </select>
          <button type="button" className="band-btn" aria-label="Go to selected results section"
            onClick={() => {
              onSelectSpread(pendingSpreadIndex ?? activeSpreadIndex);
              setPendingSpreadIndex(null);
            }}>Go</button>
        </div>
      )}

      <div
        className="scroll-progress"
        aria-hidden="true"
        style={{ transform: `scaleX(${Math.max(0, Math.min(1, scrollProgress))})` }}
      />
    </header>
  );
}
