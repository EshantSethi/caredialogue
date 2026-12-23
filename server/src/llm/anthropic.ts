import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { LLMError, type LLMProvider, type StructuredRequest, type StructuredResult } from "./provider.js";

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  effort?: "low" | "medium" | "high";
}

/**
 * Claude via the official SDK with schema-constrained structured outputs.
 * The SDK validates JSON against the Zod schema; we re-validate defensively
 * and map every failure to a typed LLMError the orchestrator can handle.
 */
export class AnthropicProvider implements LLMProvider {
  readonly name = "anthropic";
  readonly model: string;
  private readonly client: Anthropic;
  private readonly effort: "low" | "medium" | "high";

  constructor(opts: AnthropicProviderOptions) {
    this.model = opts.model;
    this.effort = opts.effort ?? "low";
    // One retry keeps worst-case latency bounded for a voice conversation.
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: opts.timeoutMs, maxRetries: 1 });
  }

  async generate<T>(req: StructuredRequest<T>): Promise<StructuredResult<T>> {
    const started = performance.now();
    let response;
    try {
      response = await this.client.messages.parse({
        model: this.model,
        max_tokens: req.maxTokens,
        system: req.system,
        messages: req.messages,
        output_config: { format: zodOutputFormat(req.schema), effort: this.effort },
      });
    } catch (err) {
      throw mapError(err);
    }

    if (response.stop_reason === "refusal") throw new LLMError("refused", "Model declined the request");
    if (response.stop_reason === "max_tokens") throw new LLMError("invalid_output", "Model output was truncated");

    const checked = req.schema.safeParse(response.parsed_output);
    if (!checked.success) throw new LLMError("invalid_output", "Model output did not match schema");

    return {
      data: checked.data,
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
      latencyMs: Math.round(performance.now() - started),
    };
  }
}

function mapError(err: unknown): LLMError {
  if (err instanceof LLMError) return err;
  if (err instanceof Anthropic.APIConnectionTimeoutError) return new LLMError("timeout", "Model request timed out");
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new LLMError("auth", "Model credentials were rejected");
  }
  if (err instanceof Anthropic.RateLimitError) return new LLMError("unavailable", "Model rate limit reached");
  if (err instanceof Anthropic.APIConnectionError) return new LLMError("unavailable", "Could not reach the model provider");
  if (err instanceof Anthropic.APIError) return new LLMError("unavailable", `Model provider error (${err.status ?? "unknown"})`);
  // Parse/validation errors thrown by the SDK's structured-output helper.
  return new LLMError("invalid_output", "Model output could not be parsed");
}
