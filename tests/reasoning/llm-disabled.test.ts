import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { isLlmDisabled } from "@/lib/reasoning/schemas";

const KEYS = [
  "FLAWCHECK_DISABLE_LLM",
  "NEBIUS_API_KEY",
  "NEBIUS_MODEL_REASONING",
  "NEBIUS_MODEL_EXTRACTION",
] as const;

const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of KEYS) saved.set(key, process.env[key]);
  delete process.env.FLAWCHECK_DISABLE_LLM;
});

afterEach(() => {
  for (const key of KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("isLlmDisabled — incomplete routing config", () => {
  it("is disabled when the API key is present but a model ID is missing", () => {
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    delete process.env.NEBIUS_MODEL_EXTRACTION;
    expect(isLlmDisabled()).toBe(true);
  });

  it("is disabled when a model ID is a placeholder", () => {
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "REPLACE_WITH_MODEL";
    process.env.NEBIUS_MODEL_EXTRACTION = "vendor/extraction";
    expect(isLlmDisabled()).toBe(true);
  });

  it("is enabled only when the key and both model IDs are real", () => {
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    process.env.NEBIUS_MODEL_EXTRACTION = "vendor/extraction";
    expect(isLlmDisabled()).toBe(false);
  });
});
