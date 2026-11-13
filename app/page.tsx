"use client";

/**
 * Route shell. The Folio workspace renders under the existing WizardProvider;
 * the reducer still owns stage transitions and FolioWorkspace keeps the
 * session-only report-snapshot write. The pre-Folio shell lives in
 * components/wizard/legacy-wizard-root.tsx for its visual contract tests; it is
 * no longer rendered here.
 */
import { WizardProvider } from "@/components/wizard/wizard-context";
import { FolioApp } from "@/components/folio/FolioWorkspace";

export default function Home() {
  return (
    <WizardProvider>
      <FolioApp />
    </WizardProvider>
  );
}
