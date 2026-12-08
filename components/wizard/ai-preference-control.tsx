"use client";

import { useId } from "react";
import { setAiPreference, useAiPreference } from "@/hooks/use-ai-preference";

export function AiPreferenceControl() {
  const { mode, persistent } = useAiPreference();
  const descriptionId = useId();
  const description = mode === "unknown"
    ? "Checking your saved AI setting."
    : mode === "off"
      ? "AI is off in this browser. Calculations remain available."
      : "AI starts automatically after evaluation when server generation is available.";

  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-start gap-2 font-medium">
        <input
          type="checkbox"
          checked={mode === "automatic"}
          disabled={mode === "unknown"}
          aria-describedby={descriptionId}
          onChange={event => setAiPreference(event.target.checked ? "automatic" : "off")}
          className="mt-1 size-4 shrink-0 accent-[var(--violet-ink)]"
        />
        <span>Use AI extraction and narration</span>
      </label>
      <p id={descriptionId} className="text-muted-foreground" role="status">{description}</p>
      {mode !== "unknown" && !persistent && (
        <p className="text-muted-foreground">
          Browser storage is unavailable. This setting lasts for this visit.
        </p>
      )}
    </div>
  );
}
