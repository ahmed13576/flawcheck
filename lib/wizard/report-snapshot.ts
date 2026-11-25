import { buildReportSnapshot } from "@/lib/report/session-snapshot";
import { unchangedWizardDemoScope, type WizardState } from "@/lib/wizard/reducer";

export function buildCurrentReportSnapshot(state: WizardState) {
  if (state.rows.length === 0 || !state.ui.evaluatedAt || !state.results) return null;
  const frozenFullBenchmark = unchangedWizardDemoScope(state) === "full";
  return buildReportSnapshot(state, state.ui.evaluatedAt, frozenFullBenchmark ? true : undefined);
}
