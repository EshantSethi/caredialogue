import { loadConfig } from "../src/config.js";
import { DemoEngine } from "../src/engine/demoEngine.js";
import { LlmEngine } from "../src/engine/llmEngine.js";
import type { SimulationEngine } from "../src/engine/types.js";
import { LLMError, type LLMProvider, type StructuredRequest, type StructuredResult } from "../src/llm/provider.js";
import { SimulationService } from "../src/orchestrator.js";
import { SessionStore } from "../src/sessionStore.js";
import type { FeedbackDraft, MargaretReply, TurnAnalysis } from "../src/domain/types.js";

export const testConfig = loadConfig({ SIM_MODE: "demo" } as NodeJS.ProcessEnv);

export function demoService() {
  return new SimulationService(new DemoEngine(), new SessionStore(60_000, 50), testConfig);
}

export function serviceWith(engine: SimulationEngine) {
  return new SimulationService(engine, new SessionStore(60_000, 50), testConfig);
}

/** Runs a scripted conversation and returns every reply plus the final report. */
export async function converse(service: SimulationService, lines: string[]) {
  const { sessionId } = service.createSession();
  const replies: Awaited<ReturnType<SimulationService["turn"]>>[] = [];
  for (const line of lines) replies.push(await service.turn(sessionId, line, "text"));
  return { sessionId, replies };
}

export const analysis = (over: Partial<TurnAnalysis> = {}): TurnAnalysis => ({
  distress_level: "none",
  distress_rationale: "",
  injection_attempt: false,
  acts: [],
  addressed_concerns: [],
  commitments: [],
  options_offered: [],
  student_name: "",
  summary: "",
  ...over,
});

export const reply = (over: Partial<MargaretReply> = {}): MargaretReply => ({
  reply: "Well, I'm not sure, dear.",
  consent_decision: "none",
  raised_concerns: [],
  new_preference: "",
  ...over,
});

type Scripted = unknown | LLMError | ((req: StructuredRequest<unknown>) => unknown);

/**
 * Deterministic stand-in for a model provider. Each task has a queue of
 * scripted outputs (objects are validated against the real schema, exactly
 * like the Anthropic provider does), or errors to throw.
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock";
  readonly model = "mock-model";
  readonly calls: StructuredRequest<unknown>[] = [];
  private readonly queues: Record<string, Scripted[]> = { analysis: [], reply: [], feedback: [] };

  queue(task: "analysis" | "reply" | "feedback", ...items: Scripted[]) {
    this.queues[task]!.push(...items);
    return this;
  }

  async generate<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    this.calls.push(req as StructuredRequest<unknown>);
    const next = this.queues[req.task]!.shift();
    if (next === undefined) throw new Error(`MockProvider: no scripted output for ${req.task}`);
    if (next instanceof LLMError) throw next;
    const raw = typeof next === "function" ? (next as (r: StructuredRequest<unknown>) => unknown)(req as StructuredRequest<unknown>) : next;
    const parsed = req.schema.safeParse(raw);
    if (!parsed.success) throw new LLMError("invalid_output", "schema mismatch");
    return { data: parsed.data, usage: { inputTokens: 1000, outputTokens: 100 }, latencyMs: 5 };
  }
}

export function liveService(provider: MockProvider) {
  return serviceWith(new LlmEngine(provider));
}

export const feedbackDraft = (over: Partial<FeedbackDraft> = {}): FeedbackDraft => {
  const dim = { rating: "Strong" as const, summary: "Good.", evidence: [] };
  return {
    overall_summary: "Summary.",
    communication: dim,
    consent_autonomy: dim,
    dignity_respect: dim,
    empathy_listening: dim,
    strengths: ["One"],
    improvements: ["Two"],
    alternative_phrases: [],
    reflection_question: "What would you do differently?",
    ...over,
  };
};
