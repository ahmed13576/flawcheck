"use client";

import { buildCurrentReportSnapshot } from "@/lib/wizard/report-snapshot";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import { useWizard } from "@/components/wizard/wizard-context";
import { rememberReportSnapshot } from "@/lib/report/session-snapshot";
import { citationRef } from "@/lib/report/content";
import {
  DEFAULT_FOLIO_THEME,
  FOLIO_THEME_STORAGE_KEY,
  getStoredFolioTheme,
  type FolioThemeId,
} from "@/lib/folio/themes";
import { FolioTooltipProvider } from "@/components/folio/FolioTooltip";
import { FolioHeaderBand, type FolioStageId } from "@/components/folio/FolioHeaderBand";
import { FolioControlPanel } from "@/components/folio/FolioControlPanel";
import { StageIngest } from "@/components/folio/StageIngest";
import { StageReview } from "@/components/folio/StageReview";

const StageResultsFolio = dynamic(
  () =>
    import("@/components/folio/StageResultsFolio").then(
      (mod) => mod.StageResultsFolio,
    ),
  {
    ssr: false,
    loading: () => <StageLoading label="Loading the analytics spreads…" />,
  },
);

const StageReport = dynamic(
  () =>
    import("@/components/folio/StageReport").then((mod) => mod.StageReport),
  {
    ssr: false,
    loading: () => <StageLoading label="Loading the report preview…" />,
  },
);

function subscribeNoop(): () => void {
  return () => {};
}

function serverTheme(): FolioThemeId {
  return DEFAULT_FOLIO_THEME;
}

function StageLoading({ label }: { label: string }) {
  return (
    <div className="spread spread--hero" role="status" aria-live="polite">
      <div className="spread-container">
        <p className="mono-meta">{label}</p>
      </div>
    </div>
  );
}

function GridOverlay({ active }: { active: boolean }) {
  return (
    <div className={`grid-overlay ${active ? "is-on" : ""}`} aria-hidden="true">
      <div className="grid-overlay-inner">
        {Array.from({ length: 12 }, (_, idx) => (
          <div key={idx} className="grid-overlay-col" />
        ))}
      </div>
    </div>
  );
}

function FolioColophon() {
  return (
    <footer className="colophon" role="contentinfo">
      <div className="spread-container">
        <div className="colophon-grid">
          <div className="colophon-col">
            <span className="logotype logotype--footer">
              <span className="logotype-brand">FlawCheck</span>
              <span className="logotype-rule" aria-hidden="true" />
              <span className="logotype-title">Folio Analytics</span>
            </span>
            <p className="mt-2">
              Deterministic ASME B31.3, API 570, and API 574 evaluation engine paired with Nebius
              Nemotron engineering reasoning and clear, high-contrast data design.
            </p>
          </div>
          <div className="colophon-col">
            <span className="micro-upper">Standards &amp; Invariants</span>
            <p>{citationRef("asme_b31_3_304_1_2")}</p>
            <p>
              {citationRef("asme_b31_3_344_3_2")} / {citationRef("asme_b31_3_344_4_2")}
            </p>
            <p>
              {citationRef("api570_6_3_3_halflife")} /{" "}
              {citationRef("api570_7_1_2_governing")} / {citationRef("api570_7_6")}
            </p>
            <p>{citationRef("api574_annex_d")}</p>
          </div>
          <div className="colophon-col">
            <span className="micro-upper">Data &amp; Cryptography</span>
            <p>Local CSV parsing &amp; validation up to 25 MB / 50,000 rows</p>
            <p>Canonical CSV &amp; PDF bound by WebCrypto SHA-256 register seal</p>
          </div>
          <div className="colophon-col">
            <span className="micro-upper">Keyboard &amp; Print</span>
            <p>Press G for 12-column grid · J / K to step Spreads 01–10</p>
            <p>7 themes via Control panel · Print CSS isolated</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function FolioWorkspace() {
  const { state, dispatch } = useWizard();
  // Tie the open report to the evaluation it was opened for, so a new
  // evaluation (or a reset) closes it without a state-syncing effect.
  const [reportFor, setReportFor] = useState<string | null>(null);
  // Hydration-safe: the server snapshot is the default palette; the saved
  // choice appears after hydration. An explicit selection wins immediately.
  const storedTheme = useSyncExternalStore(
    subscribeNoop,
    getStoredFolioTheme,
    serverTheme,
  );
  const [selectedTheme, setSelectedTheme] = useState<FolioThemeId | null>(null);
  const theme = selectedTheme ?? storedTheme;
  const [controlPanelOpen, setControlPanelOpen] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [activeSpreadIndex, setActiveSpreadIndex] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const mainRef = useRef<HTMLElement>(null);
  const pendingSpread = useRef<{ index: number; observer: MutationObserver } | null>(null);

  const hasRows = state.csv.rowCount > 0;
  const hasResults = Boolean(state.results && state.results.readings.length > 0);
  const reportOpen =
    hasResults && reportFor !== null && reportFor === state.ui.evaluatedAt;
  const currentStage: FolioStageId = reportOpen ? 4 : state.ui.screen;

  const handleSelectTheme = useCallback((nextTheme: FolioThemeId) => {
    setSelectedTheme(nextTheme);
    try {
      window.localStorage.setItem(FOLIO_THEME_STORAGE_KEY, nextTheme);
    } catch {
      // session-only preference
    }
  }, []);

  // 03-00b Task 1: keep the direct-URL /report fallback reviewable. Write only
  // when a new evaluation result exists; state-only changes must not churn the
  // snapshot or overwrite a signed copy.
  const results = state.results;
  useEffect(() => {
    if (!results || results.readings.length === 0) return;
    const snapshot = buildCurrentReportSnapshot(state);
    if (snapshot) rememberReportSnapshot(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, state.ui.evaluatedAt]);

  // Screen 2/3/4 require a parsed session; if state was lost, fall back to 1.
  useEffect(() => {
    if (state.ui.screen !== 1 && state.csv.rowCount === 0) {
      dispatch({ type: "set-screen", screen: 1 });
    }
  }, [state.ui.screen, state.csv.rowCount, dispatch]);

  // Results and Report mount after their chunks load. Hand off focus once the
  // heading exists, unless the inspector has already moved to another control.
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    const previousFocus = document.activeElement;
    window.scrollTo({ top: 0, behavior: "auto" });
    const observer = new MutationObserver(focusHeadingWhenReady);
    function focusHeadingWhenReady() {
      const heading = main?.querySelector<HTMLElement>("[data-screen-heading]");
      if (!heading) return;
      observer.disconnect();
      const focused = document.activeElement;
      if (!pendingSpread.current && (focused === previousFocus || focused === document.body)) {
        heading.focus({ preventScroll: true });
      }
    }
    observer.observe(main, { childList: true, subtree: true });
    focusHeadingWhenReady();
    return () => {
      observer.disconnect();
      pendingSpread.current?.observer.disconnect();
      pendingSpread.current = null;
    };
  }, [currentStage]);

  const jumpToSpread = useCallback((idx: number) => {
    pendingSpread.current?.observer.disconnect();
    pendingSpread.current = null;
    const main = mainRef.current;
    if (!main) return;
    const clamped = Math.max(0, Math.min(9, idx));
    const num = String(clamped + 1).padStart(2, "0");
    const initiator = document.activeElement;
    // The pager is available before Results and its individual charts load.
    // Honor only the latest choice, and never pull focus back from another control.
    function focusWhenReady() {
      const target = main?.querySelector<HTMLElement>(`#spread-${num}`);
      if (!target && document.activeElement === initiator) return false;
      pendingSpread.current?.observer.disconnect();
      pendingSpread.current = null;
      if (!target || document.activeElement !== initiator) return true;
      setActiveSpreadIndex(clamped);
      const headerHeight = document.querySelector(".folio-root .band")?.getBoundingClientRect().height ?? 44;
      const y = target.getBoundingClientRect().top + window.scrollY - headerHeight;
      // Focus the selected, labelled region so keyboard users enter the same
      // content they selected. Header height changes at narrow breakpoints.
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      window.scrollTo({ top: Math.max(0, y), behavior: "auto" });
      return true;
    }
    if (!focusWhenReady()) {
      const observer = new MutationObserver(focusWhenReady);
      pendingSpread.current = { index: clamped, observer };
      observer.observe(main, { childList: true, subtree: true });
    }
  }, []);

  // Track scroll progress + active spread index in Results stage.
  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      setScrollProgress(Math.max(0, Math.min(1, window.scrollY / maxScroll)));

      if (currentStage === 3) {
        const headerBottom = document.querySelector(".folio-root .band")?.getBoundingClientRect().bottom ?? 0;
        const markerY = Math.max(headerBottom + 1, window.innerHeight * 0.35);
        let currentIdx = 0;
        for (let i = 0; i < 10; i++) {
          const el = document.getElementById(
            `spread-${String(i + 1).padStart(2, "0")}`,
          );
          if (el) {
            const rect = el.getBoundingClientRect();
            if (rect.top <= markerY) currentIdx = i;
          }
        }
        setActiveSpreadIndex(currentIdx);
      }
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [currentStage]);

  // Global shortcuts: G toggles the grid, J/K step spreads in Results.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || controlPanelOpen || target?.closest("dialog[open]")) return;

      if (e.key === "g" || e.key === "G") {
        e.preventDefault();
        setShowGrid((prev) => !prev);
      } else if (currentStage === 3 && (e.key === "j" || e.key === "J")) {
        e.preventDefault();
        jumpToSpread((pendingSpread.current?.index ?? activeSpreadIndex) + 1);
      } else if (currentStage === 3 && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        jumpToSpread((pendingSpread.current?.index ?? activeSpreadIndex) - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentStage, activeSpreadIndex, jumpToSpread, controlPanelOpen]);

  const handleSelectStage = (stage: FolioStageId) => {
    if (stage === 4) {
      if (hasResults) setReportFor(state.ui.evaluatedAt);
      return;
    }
    setReportFor(null);
    if (stage === 1) {
      dispatch({ type: "set-screen", screen: 1 });
    } else if (stage === 2 && hasRows) {
      dispatch({ type: "set-screen", screen: 2 });
    } else if (stage === 3 && hasResults) {
      dispatch({ type: "set-screen", screen: 3 });
    }
  };

  // Scroll updates the header. Keep expensive stage renders tied to their own inputs.
  const evaluatedAt = state.ui.evaluatedAt;
  const stageContent = useMemo(() => (
      <main id="main-content" ref={mainRef}>
        {currentStage === 1 && <StageIngest />}
        {currentStage === 2 && <StageReview />}
        {currentStage === 3 && (
          <StageResultsFolio
            onOpenReport={() => setReportFor(evaluatedAt)}
            onOpenRegister={() => jumpToSpread(9)}
          />
        )}
        {currentStage === 4 && (
          <StageReport
            onBackToResults={() => {
              setReportFor(null);
              dispatch({ type: "set-screen", screen: 3 });
            }}
          />
        )}
      </main>
  ), [currentStage, dispatch, evaluatedAt, jumpToSpread]);

  return (
    <div className="folio-root" data-theme={theme} data-stage={currentStage}>
      {/* The tooltip draws inside .folio-root so it picks up the active theme's
          paper, ink and border tokens instead of rendering unstyled. */}
      <FolioTooltipProvider>
      <a href="#main-content" className="skip-link print:hidden">
        Skip to main content
      </a>

      <FolioHeaderBand
        currentStage={currentStage}
        hasRows={hasRows}
        hasResults={hasResults}
        activeSpreadIndex={activeSpreadIndex}
        scrollProgress={scrollProgress}
        controlPanelOpen={controlPanelOpen}
        sourceFilename={state.source.filename}
        onSelectStage={handleSelectStage}
        onSelectSpread={jumpToSpread}
        onToggleControlPanel={() => setControlPanelOpen((prev) => !prev)}
      />

      <GridOverlay active={showGrid} />

      {stageContent}

      <FolioColophon />

      <FolioControlPanel
        open={controlPanelOpen}
        theme={theme}
        showGrid={showGrid}
        onClose={() => setControlPanelOpen(false)}
        onSelectTheme={handleSelectTheme}
        onToggleGrid={() => setShowGrid((prev) => !prev)}
      />
      </FolioTooltipProvider>
    </div>
  );
}

export function FolioApp() {
  return <FolioWorkspace />;
}

export default FolioApp;
