import { ApiError, GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { LLMError, type LLMProvider, type StructuredRequest, type StructuredResult } from "./provider.js";

export interface GeminiProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
}

/** Zod -> JSON Schema for Gemini's schema-constrained JSON output. */
export function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

/**
 * Google Gemini via the official @google/genai SDK. Same contract as the
 * Anthropic provider: schema-constrained JSON, re-validated with Zod, and
 * every failure mapped to a typed LLMError.
 */
export class GeminiProvider implements LLMProvider {
  readonly name = "gemini";
  readonly model: string;
  private readonly client: GoogleGenAI;
  private readonly timeoutMs: number;

  constructor(opts: GeminiProviderOptions) {
    this.model = opts.model;
    this.timeoutMs = opts.timeoutMs;
    this.client = new GoogleGenAI({ apiKey: opts.apiKey });
  }

  async generate<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = performance.now();
    let response;
    try {
      response = await this.callWithRetry(req);
    } catch (err) {
      throw mapError(err);
    }
    return this.parse(req, response, started);
  }

  /** One bounded retry for transient overload (5xx) or a short rate-limit wait (429). */
  private async callWithRetry<T>(req: StructuredRequest<T>) {
    try {
      return await this.call(req);
    } catch (err) {
      const wait = retryDelayMs(err);
      if (wait === null) throw err;
      await new Promise((r) => setTimeout(r, wait));
      return this.call(req);
    }
  }

  private call<T>(req: StructuredRequest<T>) {
    return this.client.models.generateContent({
        model: this.model,
        contents: req.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          responseJsonSchema: toGeminiSchema(req.schema),
          maxOutputTokens: req.maxTokens,
          abortSignal: AbortSignal.timeout(this.timeoutMs),
        },
      });
  }

  private parse<T>(req: StructuredRequest<T>, response: Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>, started: number): StructuredResult<T> {
    const finish = response.candidates?.[0]?.finishReason;
    if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT" || finish === "BLOCKLIST") throw new LLMError("refused", "Model declined the request");
    if (finish === "MAX_TOKENS") throw new LLMError("invalid_output", "Model output was truncated");

    let parsed: unknown;
    try {
      parsed = JSON.parse(response.text ?? "");
    } catch {
      throw new LLMError("invalid_output", "Model output was not valid JSON");
    }
    const checked = req.schema.safeParse(parsed);
    if (!checked.success) throw new LLMError("invalid_output", "Model output did not match schema");

    const usage = response.usageMetadata;
    return {
      data: checked.data,
      usage: {
        inputTokens: usage?.promptTokenCount ?? 0,
        outputTokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
      },
      latencyMs: Math.round(performance.now() - started),
    };
  }
}

/** Returns how long to wait before retrying, or null if the error isn't worth retrying. */
export function retryDelayMs(err: unknown): number | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status >= 500) return 1200;
  if (err.status === 429) {
    const m = /retry in ([\d.]+)s|"retryDelay":\s*"(\d+)s"/i.exec(err.message);
    const seconds = m ? Number(m[1] ?? m[2]) : NaN;
    return Number.isFinite(seconds) && seconds <= 6 ? Math.ceil(seconds * 1000) : null;
  }
  return null;
}

function mapError(err: unknown): LLMError {
  if (err instanceof LLMError) return err;
  const name = (err as { name?: string }).name;
  if (name === "TimeoutError" || name === "AbortError") return new LLMError("timeout", "Model request timed out");
  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) return new LLMError("auth", "Model credentials were rejected");
    if (err.status === 429) return new LLMError("unavailable", "Model rate limit reached (free-tier quotas are low)");
    if (err.status === 400) return new LLMError("invalid_output", "Model rejected the request format");
    return new LLMError("unavailable", `Model provider error (${err.status})`);
  }
  return new LLMError("unavailable", "Could not reach the model provider");
}
