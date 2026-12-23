import type { AppConfig } from "../config.js";
import { providerKey } from "../config.js";
import { AnthropicProvider } from "./anthropic.js";
import { GeminiProvider } from "./gemini.js";
import type { LLMProvider } from "./provider.js";

/** The only place that knows which vendor SDK backs the provider interface. */
export function createProvider(config: AppConfig, env: NodeJS.ProcessEnv = process.env): LLMProvider {
  const apiKey = providerKey(env, config.provider);
  if (!apiKey) throw new Error(`No API key configured for provider "${config.provider}".`);
  if (config.provider === "gemini") return new GeminiProvider({ apiKey, model: config.model, timeoutMs: config.llmTimeoutMs });
  const effort = (["low", "medium", "high"] as const).find((e) => e === env.LLM_EFFORT) ?? "low";
  return new AnthropicProvider({ apiKey, model: config.model, timeoutMs: config.llmTimeoutMs, effort });
}
