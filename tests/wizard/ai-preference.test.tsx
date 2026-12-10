// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AI_PREFERENCE_STORAGE_KEY, __resetAiPreferenceForTests, getAiPreference, setAiPreference, subscribeAiPreference, useAiPreference } from "@/hooks/use-ai-preference";
import { ReasoningProvider, __resetReasoningEvaluationCache } from "@/components/wizard/reasoning-context";
import { createInitialSession } from "@/lib/wizard/reducer";

beforeEach(() => { localStorage.clear(); __resetAiPreferenceForTests(); });
afterEach(() => { vi.restoreAllMocks(); __resetAiPreferenceForTests(); });

it("defaults to automatic and returns a stable snapshot", () => {
  expect(getAiPreference()).toEqual({ mode: "automatic", persistent: true });
  expect(getAiPreference()).toBe(getAiPreference());
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, "invalid");
  __resetAiPreferenceForTests();
  expect(getAiPreference().mode).toBe("automatic");
});

it("remembers off and synchronously notifies same-tab subscribers", () => {
  const changed = vi.fn();
  const unsubscribe = subscribeAiPreference(changed);
  setAiPreference("off");
  expect(changed).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem(AI_PREFERENCE_STORAGE_KEY)).toBe("off");
  __resetAiPreferenceForTests();
  expect(getAiPreference().mode).toBe("off");
  unsubscribe();
});

it("keeps an explicit off effective when storage throws", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
  expect(getAiPreference()).toEqual({ mode: "automatic", persistent: false });
  setAiPreference("off");
  expect(getAiPreference()).toEqual({ mode: "off", persistent: false });
});

it("keeps extraction off across queued storage events after a failed write", async () => {
  const session = createInitialSession();
  const results = {
    readings: [], indications: [], citationsUsed: [],
    summary: { total: 0, locations: 0, accept: 0, reCheck: 0, fail: 0 },
  };
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ disabled: true }));
  const root = createRoot(document.createElement("div"));
  const queuedClear = new StorageEvent("storage", { key: null, storageArea: localStorage });
  const queuedAutomatic = new StorageEvent("storage", {
    key: AI_PREFERENCE_STORAGE_KEY, newValue: "automatic", storageArea: localStorage,
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new DOMException("full", "QuotaExceededError"); });
  setAiPreference("off");
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  env.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => { root.render(
      <ReasoningProvider {...session} {...session.ptmt} results={results} evaluatedAt="test-unsaved-off">{null}</ReasoningProvider>,
    ); });
    expect(fetchSpy).not.toHaveBeenCalled();
    await act(async () => {
      window.dispatchEvent(queuedClear);
      window.dispatchEvent(queuedAutomatic);
    });
    expect(getAiPreference()).toEqual({ mode: "off", persistent: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    // A successful local write restores normal cross-tab synchronization.
    await act(async () => { setAiPreference("off"); });
    expect(getAiPreference()).toEqual({ mode: "off", persistent: true });
    localStorage.removeItem(AI_PREFERENCE_STORAGE_KEY);
    await act(async () => { window.dispatchEvent(queuedClear); });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => { root.unmount(); });
    __resetReasoningEvaluationCache();
    delete env.IS_REACT_ACT_ENVIRONMENT;
  }
});

it("applies a cross-tab storage update and removal", () => {
  const unsubscribe = subscribeAiPreference(() => {});
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, "off");
  window.dispatchEvent(new StorageEvent("storage", { key: AI_PREFERENCE_STORAGE_KEY, newValue: "off" }));
  expect(getAiPreference().mode).toBe("off");
  localStorage.removeItem(AI_PREFERENCE_STORAGE_KEY);
  window.dispatchEvent(new StorageEvent("storage", { key: AI_PREFERENCE_STORAGE_KEY, newValue: null }));
  expect(getAiPreference().mode).toBe("automatic");
  unsubscribe();
});

it.each(["off", "automatic"] as const)("reconciles missed cross-tab %s when the first subscriber returns", mode => {
  setAiPreference(mode === "off" ? "automatic" : "off");
  subscribeAiPreference(() => {})();
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, mode);
  window.dispatchEvent(new StorageEvent("storage", { key: AI_PREFERENCE_STORAGE_KEY, newValue: mode, storageArea: localStorage }));
  const unsubscribe = subscribeAiPreference(() => {});
  expect(getAiPreference()).toEqual({ mode, persistent: true });
  const reconciled = getAiPreference();
  expect(getAiPreference()).toBe(reconciled);
  unsubscribe();
});

it("retains off if storage cannot be read after a subscriber gap", () => {
  setAiPreference("off");
  subscribeAiPreference(() => {})();
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
  const unsubscribe = subscribeAiPreference(() => {});
  expect(getAiPreference()).toEqual({ mode: "off", persistent: false });
  unsubscribe();
});

it.each(["off", "automatic"] as const)("preserves an unsaved %s choice after a subscriber gap", mode => {
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, mode === "off" ? "automatic" : "off");
  subscribeAiPreference(() => {})();
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("full"); });
  setAiPreference(mode);
  const unsubscribe = subscribeAiPreference(() => {});
  expect(getAiPreference()).toEqual({ mode, persistent: false });
  unsubscribe();
});

it("resolves a missed Off update before a remounted provider can extract", async () => {
  const session = createInitialSession();
  const results = {
    readings: [], indications: [], citationsUsed: [],
    summary: { total: 0, locations: 0, accept: 0, reCheck: 0, fail: 0 },
  };
  subscribeAiPreference(() => {})();
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, "off");
  window.dispatchEvent(new StorageEvent("storage", { key: AI_PREFERENCE_STORAGE_KEY, newValue: "off", storageArea: localStorage }));
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ disabled: true }));
  const root = createRoot(document.createElement("div"));
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  env.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => { root.render(
      <ReasoningProvider {...session} {...session.ptmt} results={results} evaluatedAt="test-missed-off">{null}</ReasoningProvider>,
    ); });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getAiPreference().mode).toBe("off");
  } finally {
    await act(async () => { root.unmount(); });
    __resetReasoningEvaluationCache();
    delete env.IS_REACT_ACT_ENVIRONMENT;
  }
});

it.each([
  { key: AI_PREFERENCE_STORAGE_KEY, newValue: "automatic", label: "Automatic update" },
  { key: null, newValue: null, label: "clear" },
])("keeps a later explicit off when an older cross-tab $label event arrives", ({ key, newValue }) => {
  const unsubscribe = subscribeAiPreference(() => {});
  // The other tab's write/clear queued this event before this tab chose Off.
  const queuedEvent = new StorageEvent("storage", { key, newValue, storageArea: localStorage });
  setAiPreference("off");
  window.dispatchEvent(queuedEvent);
  expect(localStorage.getItem(AI_PREFERENCE_STORAGE_KEY)).toBe("off");
  expect(getAiPreference()).toEqual({ mode: "off", persistent: true });
  unsubscribe();
});

it("retains an explicit off when reading current storage during an event fails", () => {
  const unsubscribe = subscribeAiPreference(() => {});
  setAiPreference("off");
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
  window.dispatchEvent(new StorageEvent("storage", {
    key: AI_PREFERENCE_STORAGE_KEY, newValue: "automatic", storageArea: localStorage,
  }));
  expect(getAiPreference()).toEqual({ mode: "off", persistent: false });
  unsubscribe();
});

it("retains the in-memory choice when accessing storageArea throws", () => {
  const storage = window.localStorage;
  const unsubscribe = subscribeAiPreference(() => {});
  setAiPreference("off");
  vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("denied"); });
  window.dispatchEvent(new StorageEvent("storage", { key: AI_PREFERENCE_STORAGE_KEY, storageArea: storage, newValue: "automatic" }));
  expect(getAiPreference()).toEqual({ mode: "off", persistent: false });
  unsubscribe();
});

it("uses unknown server markup then hydrates remembered off without enabling generation", async () => {
  localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, "off");
  function Probe() { return <p>{useAiPreference().mode}</p>; }
  expect(renderToString(<Probe />)).toContain("unknown");
  const container = document.createElement("div");
  const root = createRoot(container);
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => { root.render(<Probe />); });
    expect(container.textContent).toBe("off");
  } finally {
    await act(async () => root.unmount());
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  }
});
