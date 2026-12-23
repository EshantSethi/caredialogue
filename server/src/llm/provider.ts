import type { z } from "zod";

/**
 * Provider-neutral structured-generation interface. The simulation engine
 * depends only on this; swapping Anthropic for another vendor means writing
 * one new class that implements `generate`.
 */
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface StructuredRequest<T> {
  /** Label for logging/metrics only. */
  task: "analysis" | "reply" | "feedback";
  system: string;
  messages: ChatMessage[];
  schema: z.ZodType<T>;
  maxTokens: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface StructuredResult<T> {
  data: T;
  usage: Usage;
  latencyMs: number;
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>>;
}

export type LLMErrorKind = "timeout" | "unavailable" | "invalid_output" | "refused" | "auth";

export class LLMError extends Error {
  constructor(
    public readonly kind: LLMErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "LLMError";
  }
}
