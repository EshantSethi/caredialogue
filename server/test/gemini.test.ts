import { describe, expect, it } from "vitest";
import { toGeminiSchema } from "../src/llm/gemini.js";
import { FeedbackDraftSchema, MargaretReplySchema, TurnAnalysisSchema } from "../src/domain/types.js";

describe("Gemini structured-output schema conversion", () => {
  it.each([
    ["analysis", TurnAnalysisSchema],
    ["reply", MargaretReplySchema],
    ["feedback", FeedbackDraftSchema],
  ])("converts the %s schema to plain JSON Schema with enums and descriptions", (_name, schema) => {
    const json = toGeminiSchema(schema);
    expect(json.$schema).toBeUndefined();
    expect(json.type).toBe("object");
    expect(Object.keys(json.properties as object).length).toBeGreaterThan(2);
    expect(JSON.stringify(json)).toContain("enum");
    expect(JSON.stringify(json)).toContain("description");
  });
});

import { ApiError } from "@google/genai";
import { retryDelayMs } from "../src/llm/gemini.js";

describe("Gemini transient-error retry policy", () => {
  it("retries overloads, short rate limits only, and never auth errors", () => {
    expect(retryDelayMs(new ApiError({ message: "overloaded", status: 503 }))).toBe(1200);
    expect(retryDelayMs(new ApiError({ message: 'quota "retryDelay": "3s"', status: 429 }))).toBe(3000);
    expect(retryDelayMs(new ApiError({ message: 'quota "retryDelay": "40s"', status: 429 }))).toBeNull();
    expect(retryDelayMs(new ApiError({ message: "bad key", status: 401 }))).toBeNull();
    expect(retryDelayMs(new Error("x"))).toBeNull();
  });
});
