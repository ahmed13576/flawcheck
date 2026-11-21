"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useReducer,
  type Dispatch,
  type ReactNode,
} from "react";
import {
  createInitialState,
  unchangedWizardDemoScope,
  wizardReducer,
  type WizardAction,
  type WizardState,
} from "@/lib/wizard/reducer";
import { readReportSnapshot } from "@/lib/report/session-snapshot";

interface WizardContextValue {
  state: WizardState;
  dispatch: Dispatch<WizardAction>;
}

const WizardContext = createContext<WizardContextValue | null>(null);

export const WIZARD_SESSION_KEY = "flawcheck:wizard-state:v1";
const WIZARD_CURRENT_EVALUATION_KEY = "flawcheck:wizard-current-evaluation:v1";
const WIZARD_SAVE_INCOMPLETE = "save-incomplete";
const COMPACT_DEMO_VERSION = 2;

export function serializeWizardState(state: WizardState): string {
  const compactScope = unchangedWizardDemoScope(state);
  if (compactScope !== null && compactScope === state.ui.demoScope) {
    // For demo scenario, save compact descriptor to prevent hitting browser 5MB sessionStorage quota
    return JSON.stringify({
      __compactDemo: true,
      __compactDemoVersion: COMPACT_DEMO_VERSION,
      hasResults: state.results !== null,
      ui: state.ui,
      ptmt: state.ptmt,
    });
  }
  // For uploaded CSV, strip redundant heavy raw text string before saving
  const copy = {
    ...state,
    csv: { ...state.csv, content: "" },
  };
  return JSON.stringify(copy);
}

/**
 * HYDRATION-SAFE: called only from a post-hydration effect — NEVER during
 * render. The reducer's lazy initializer runs on the server (prerender →
 * createInitialState, Screen 1) and again on the first client render; reading
 * sessionStorage there makes the two trees disagree when a saved session
 * exists (server renders Screen 1, client restores Screen 3) and Next discards
 * the server HTML — the hydration-mismatch crash seen on deployed builds.
 * Initial state is always createInitialState() so it byte-matches the server.
 *
 * Exported pure for the node test-suite (never called during render).
 */
export function readSavedWizardState(): WizardState | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const saved = sessionStorage.getItem(WIZARD_SESSION_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed?.__compactDemo) {
        if (parsed.__compactDemoVersion !== COMPACT_DEMO_VERSION || !["full", "subset"].includes(parsed.ui?.demoScope)) {
          // Old descriptors omitted edited rows/mappings. Their missing data
          // cannot be recovered or verified by rebuilding the bundled demo.
          try {
            const legacyKey = `${WIZARD_SESSION_KEY}:legacy-compact`;
            if (sessionStorage.getItem(legacyKey) === null) sessionStorage.setItem(legacyKey, saved);
          } catch { /* Keep the original key untouched until an explicit reload. */ }
          const initial = createInitialState();
          return { ...initial, ui: { ...initial.ui, legacyDemoNeedsReload: true,
            evaluationError: "This saved demo cannot be verified because an older version did not retain all edits. The previous session record has been retained. Load a fresh bundled sample or upload the original CSV." } };
        }
        // Re-hydrate demo scenario cleanly. CR-03: the scope stored on the
        // ui decides subset vs FULL register — always rebuild from the same
        // scope the user originally loaded (the full-register demo must not
        // silently collapse to the 420-row subset), and re-run the
        // evaluation only when the saved session had results.
        const restoredDemoScope = parsed.ui?.demoScope;
        const demoBase = wizardReducer(createInitialState(), {
          type: restoredDemoScope === "full" ? "load-demo-full" : "load-demo",
        });
        const hadResults = parsed.hasResults === true;
        const evaluated = hadResults
          ? wizardReducer(demoBase, { type: "run-evaluation" })
          : demoBase;
        const restored = {
          ...evaluated,
          ui: { ...evaluated.ui, ...(parsed.ui ?? {}) },
          ptmt: parsed.ptmt ? { ...evaluated.ptmt, ...parsed.ptmt } : evaluated.ptmt,
        };
        return wizardReducer(createInitialState(), { type: "restore-session", state: restored });
      }
      if (parsed && typeof parsed === "object" && parsed.ui && parsed.csv) {
        return wizardReducer(createInitialState(), { type: "restore-session", state: parsed as WizardState });
      }
    }
  } catch {
    // ignore
  }

  // Fallback: If WIZARD_SESSION_KEY was evicted or failed to save, but report snapshot exists,
  // restore Screen 3 state from snapshot so "Back to results" never loses evaluation results!
  try {
    const snap = readReportSnapshot();
    if (snap && snap.readings && snap.readings.length > 0) {
      const initial = createInitialState();
      return {
        ...initial,
        source: { filename: snap.sourceName, isDemo: false, ingestedAt: snap.evaluatedAt },
        units: snap.units,
        metadata: snap.metadata,
        results: {
          summary: snap.summary,
          readings: snap.readings,
          indications: snap.indications,
          citationsUsed: [],
        },
        ptmt: { notes: snap.notes, indications: snap.indications },
        ui: {
          ...initial.ui,
          screen: 3,
          evaluatedAt: snap.evaluatedAt,
        },
      };
    }
  } catch {
    // ignore
  }
  return null;
}

/** Direct report exports need the last successfully saved active evaluation. */
export function readSavedEvaluationForReport(): WizardState | null {
  try {
    const evaluatedAt = sessionStorage.getItem(WIZARD_CURRENT_EVALUATION_KEY);
    if (!evaluatedAt) return null;
    const saved = readSavedWizardState();
    return saved?.ui.evaluatedAt === evaluatedAt ? saved : null;
  } catch {
    return null;
  }
}

export function saveWizardState(state: WizardState): void {
  try {
    // If the new session exceeds storage capacity, preserve the older data but
    // revoke its status as the active evaluation before the main write.
    sessionStorage.setItem(WIZARD_CURRENT_EVALUATION_KEY, WIZARD_SAVE_INCOMPLETE);
    if (state.ui.legacyDemoNeedsReload) return;
    sessionStorage.setItem(WIZARD_SESSION_KEY, serializeWizardState(state));
    if (state.rows.length && state.results && state.ui.evaluatedAt) {
      sessionStorage.setItem(WIZARD_CURRENT_EVALUATION_KEY, state.ui.evaluatedAt);
    } else {
      sessionStorage.removeItem(WIZARD_CURRENT_EVALUATION_KEY);
    }
  } catch {
    // In-memory work remains available. An unsaved evaluation cannot be
    // treated as current on the direct report route.
  }
}

export function WizardProvider({ children }: { children: ReactNode }) {
  // Always start from the identical server state (hydration-safe by construction);
  // any saved session is restored a moment after mount via the effect below.
  const [state, dispatch] = useReducer(wizardReducer, undefined, createInitialState);
  // The FIRST save-effect run corresponds to the pristine mount state — if it
  // wrote to storage it would clobber the saved session before the restore
  // dispatch re-renders. Skipping it preserves the session (d2bca54 guarantee).
  const skipFirstSaveRef = useRef(true);

  useEffect(() => {
    const saved = readSavedWizardState();
    if (!saved) return;
    let recoveredOlderInput = false;
    try {
      recoveredOlderInput = saved.results !== null && sessionStorage.getItem(WIZARD_CURRENT_EVALUATION_KEY) === WIZARD_SAVE_INCOMPLETE;
    } catch { /* An unavailable marker does not authorize direct report exports. */ }
    dispatch({
      type: "restore-session",
      state: recoveredOlderInput
        ? { ...saved, results: null, ui: { ...saved.ui, screen: saved.rows.length ? 2 : 1, evaluatedAt: null,
          evaluationError: "The latest session could not be saved. Review the recovered inputs and run a new evaluation." } }
        : saved,
    });
  }, []);

  useEffect(() => {
    if (skipFirstSaveRef.current) {
      skipFirstSaveRef.current = false;
      return;
    }
    saveWizardState(state);
  }, [state]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <WizardContext.Provider value={value}>{children}</WizardContext.Provider>;
}

export function useWizard(): WizardContextValue {
  const ctx = useContext(WizardContext);
  if (!ctx) throw new Error("useWizard must be used within a WizardProvider");
  return ctx;
}
