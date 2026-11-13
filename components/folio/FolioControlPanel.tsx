"use client";

import { useEffect, useRef, useState } from "react";
import {
  DEFAULT_FOLIO_THEME,
  FOLIO_THEMES,
  type FolioThemeId,
} from "@/lib/folio/themes";

interface CapabilityStatus {
  llmMode: "live" | "fallback";
  reasoningModel: string;
  extractionModel: string;
  tavilyEnabled: boolean;
}

export interface FolioControlPanelProps {
  open: boolean;
  theme: FolioThemeId;
  showGrid: boolean;
  onClose: () => void;
  onSelectTheme: (theme: FolioThemeId) => void;
  onToggleGrid: () => void;
}

export function FolioControlPanel({
  open,
  theme,
  showGrid,
  onClose,
  onSelectTheme,
  onToggleGrid,
}: FolioControlPanelProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  const triggerRef = useRef<HTMLElement | null>(null);
  const [capabilities, setCapabilities] = useState<CapabilityStatus | null>(null);
  const [capabilitiesUnavailable, setCapabilitiesUnavailable] = useState(false);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      triggerRef.current = document.activeElement as HTMLElement | null;
      if (typeof dialog.showModal === "function") {
        dialog.showModal();
      } else {
        dialog.setAttribute("open", "");
      }
    } else if (!open && dialog.open) {
      if (typeof dialog.close === "function") {
        dialog.close();
      } else {
        dialog.removeAttribute("open");
      }
    }
  }, [open]);

  // Escape is handled explicitly as well as through the native dialog cancel
  // event: the modal must always be dismissible for keyboard users. Focus
  // returns to the trigger and body scroll is restored on close.
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      triggerRef.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  useEffect(() => {
    if (!open || capabilities !== null) return;
    let cancelled = false;
    fetch("/api/capabilities", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(`capabilities ${res.status}`);
        return (await res.json()) as CapabilityStatus;
      })
      .then((data) => {
        if (cancelled) return;
        setCapabilities(data);
        setCapabilitiesUnavailable(false);
      })
      .catch(() => {
        if (cancelled) return;
        setCapabilities(null);
        setCapabilitiesUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, capabilities]);

  const modeLabel = capabilitiesUnavailable
    ? "Status unavailable; evaluation still works"
    : capabilities
      ? capabilities.llmMode === "live"
        ? "Live (Nebius Token Factory)"
        : "Deterministic fallback"
      : "Checking…";

  return (
    <dialog
      ref={dialogRef}
      id="themePanel"
      className="theme-panel"
      aria-labelledby="themePanelTitle"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
      <div className="theme-panel-inner">
        <div className="theme-panel-band">
          <div className="theme-panel-band-left">
            <h2 id="themePanelTitle">Control Panel &amp; Folio Edition</h2>
          </div>
          <button
            type="button"
            className="band-btn"
            aria-label="Close control panel"
            onClick={onClose}
          >
            <span className="band-close-x" aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        <div className="theme-panel-body">
          <p className="micro-upper">Contrast-checked colour editions</p>
          <p className="theme-panel-lede">
            Seven curated editorial palettes calibrated for contrast across charts, inspection
            heatmaps, and tabular findings.
          </p>

          <fieldset className="theme-list">
            <legend className="sr-only">Select Folio colour edition</legend>
            {FOLIO_THEMES.map((item) => (
              <label key={item.id} className="theme-opt">
                <input
                  type="radio"
                  name="folioTheme"
                  value={item.id}
                  checked={theme === item.id}
                  onChange={() => onSelectTheme(item.id)}
                  className="theme-radio"
                />
                <span className="theme-opt-body">
                  <span className="theme-swatch" data-swatch={item.id} aria-hidden="true">
                    <span className="sw-band" />
                    <span className="sw-mid">
                      <span className="sw-line" />
                      <span className="sw-bars">
                        <i />
                        <i />
                        <i />
                      </span>
                    </span>
                    <span className="sw-ramp">
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                  <span className="theme-opt-text">
                    <span className="theme-opt-name">{item.name}</span>
                    <span className="theme-opt-desc">{item.description}</span>
                  </span>
                  <span className="theme-opt-mark" aria-hidden="true" />
                </span>
              </label>
            ))}
          </fieldset>

          <div className="mt-6 border-t border-[var(--rule)] pt-4">
            <p className="micro-upper">Layout &amp; Navigation</p>
            <label className="check-control mt-2">
              <input type="checkbox" checked={showGrid} onChange={onToggleGrid} />
              <span>Show 12-column editorial grid overlay (Shortcut: G)</span>
            </label>
            <p className="mono-meta mt-2">
              Shortcuts: J / K jump spreads in Results · Esc closes drawer
            </p>
          </div>

          <div className="mt-6 border-t border-[var(--rule)] pt-4">
            <p className="micro-upper">Server Reasoning &amp; Code Lookup Runtime</p>
            <dl className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-[var(--ink-2)]">
              <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
                <dt>Inference mode</dt>
                <dd className="font-mono font-medium text-[var(--ink)]">{modeLabel}</dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
                <dt>Reasoning model</dt>
                <dd
                  className="truncate font-mono text-[var(--ink)]"
                  title={capabilities?.reasoningModel}
                >
                  {capabilitiesUnavailable
                    ? "Not reported"
                    : capabilities?.reasoningModel ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
                <dt>Extraction model</dt>
                <dd
                  className="truncate font-mono text-[var(--ink)]"
                  title={capabilities?.extractionModel}
                >
                  {capabilitiesUnavailable
                    ? "Not reported"
                    : capabilities?.extractionModel ?? "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-2 border-b border-[var(--rule)] py-1">
                <dt>Tavily lookup</dt>
                <dd className="font-mono text-[var(--ink)]">
                  {capabilitiesUnavailable
                    ? "Degraded / optional"
                    : capabilities
                      ? capabilities.tavilyEnabled
                        ? "Enabled (server env)"
                        : "Degraded / optional"
                      : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="theme-panel-footer">
          <button
            type="button"
            className="folio-btn-secondary"
            onClick={() => onSelectTheme(DEFAULT_FOLIO_THEME)}
          >
            Reset theme
          </button>
          <button type="button" className="folio-btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
