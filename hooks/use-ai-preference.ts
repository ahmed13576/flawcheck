"use client";

import { useSyncExternalStore } from "react";

export type AiMode = "unknown" | "automatic" | "off";
export interface AiPreference { mode: AiMode; persistent: boolean }
export const AI_PREFERENCE_STORAGE_KEY = "flawcheck.ai-preference.v1";
const serverSnapshot: AiPreference = { mode: "unknown", persistent: true };
let snapshot = serverSnapshot;
let hasUnsavedChoice = false;
const listeners = new Set<() => void>();
let listening = false;

function publish(mode: AiMode, persistent: boolean) {
  if (snapshot.mode === mode && snapshot.persistent === persistent) return;
  snapshot = { mode, persistent };
  for (const listener of listeners) listener();
}

function readStoredPreference(): AiPreference {
  let next: AiPreference;
  try {
    next = { mode: window.localStorage.getItem(AI_PREFERENCE_STORAGE_KEY) === "off" ? "off" : "automatic", persistent: true };
  } catch {
    next = { mode: snapshot.mode === "unknown" ? "automatic" : snapshot.mode, persistent: false };
  }
  return next.mode === snapshot.mode && next.persistent === snapshot.persistent ? snapshot : next;
}

export function getAiPreference(): AiPreference {
  if (snapshot.mode === "unknown" && typeof window !== "undefined") {
    snapshot = readStoredPreference();
  }
  return snapshot;
}

function onStorage(event: StorageEvent) {
  // A failed local write leaves the stored value older than this visit's choice.
  if (hasUnsavedChoice) return;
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
  // Events were not observed while every consumer was unmounted. Reconcile
  // before a returning provider can start work, preserving an unsaved choice.
  if (!listening && !hasUnsavedChoice && typeof window !== "undefined") {
    snapshot = readStoredPreference();
  }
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
  try {
    window.localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, mode);
    hasUnsavedChoice = false;
  } catch {
    hasUnsavedChoice = true;
  }
  // Synchronous publication also cancels requests owned by unmounted sessions.
  publish(mode, !hasUnsavedChoice);
}

export function useAiPreference(): AiPreference {
  return useSyncExternalStore(subscribeAiPreference, getAiPreference, () => serverSnapshot);
}

export function __resetAiPreferenceForTests(): void {
  if (listening && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  listening = false;
  hasUnsavedChoice = false;
  listeners.clear();
  snapshot = serverSnapshot;
}
