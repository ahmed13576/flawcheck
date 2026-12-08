"use client";

import { useSyncExternalStore } from "react";

export type AiMode = "unknown" | "automatic" | "off";
export interface AiPreference { mode: AiMode; persistent: boolean }
export const AI_PREFERENCE_STORAGE_KEY = "flawcheck.ai-preference.v1";
const serverSnapshot: AiPreference = { mode: "unknown", persistent: true };
let snapshot = serverSnapshot;
const listeners = new Set<() => void>();
let listening = false;

function publish(mode: AiMode, persistent: boolean) {
  if (snapshot.mode === mode && snapshot.persistent === persistent) return;
  snapshot = { mode, persistent };
  for (const listener of listeners) listener();
}

export function getAiPreference(): AiPreference {
  if (snapshot.mode === "unknown" && typeof window !== "undefined") {
    try {
      snapshot = { mode: window.localStorage.getItem(AI_PREFERENCE_STORAGE_KEY) === "off" ? "off" : "automatic", persistent: true };
    } catch {
      snapshot = { mode: "automatic", persistent: false };
    }
  }
  return snapshot;
}

function onStorage(event: StorageEvent) {
  if (event.key !== AI_PREFERENCE_STORAGE_KEY && event.key !== null) return;
  try {
    const storage = window.localStorage;
    if (event.storageArea && event.storageArea !== storage) return;
    // Storage events are queued. A later write in this tab (including Off)
    // may already supersede the event's value by the time it is delivered.
    publish(storage.getItem(AI_PREFERENCE_STORAGE_KEY) === "off" ? "off" : "automatic", true);
  } catch {
    publish(snapshot.mode, false);
  }
}

export function subscribeAiPreference(listener: () => void): () => void {
  getAiPreference();
  listeners.add(listener);
  if (!listening && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
    listening = true;
  }
  return () => {
    listeners.delete(listener);
    if (listening && listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      listening = false;
    }
  };
}

export function setAiPreference(mode: "automatic" | "off"): void {
  let persistent = true;
  try {
    window.localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, mode);
  } catch {
    persistent = false;
  }
  // Synchronous publication also cancels requests owned by unmounted sessions.
  publish(mode, persistent);
}

export function useAiPreference(): AiPreference {
  return useSyncExternalStore(subscribeAiPreference, getAiPreference, () => serverSnapshot);
}

export function __resetAiPreferenceForTests(): void {
  if (listening && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  listening = false;
  listeners.clear();
  snapshot = serverSnapshot;
}
