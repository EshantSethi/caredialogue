/**
 * Centralised configuration. Secrets are read only here, only on the server,
 * and are never echoed in responses or logs.
 */
export type SimMode = "live" | "demo";
export type ProviderName = "gemini" | "anthropic";

export interface AppConfig {
  port: number;
  mode: SimMode;
  provider: ProviderName;
  model: string;
  /** USD per million tokens (paid-tier list price), used only for the transparent cost estimate. */
  pricing: { inputPerMTok: number; outputPerMTok: number };
  llmTimeoutMs: number;
  maxInputChars: number;
  sessionTtlMs: number;
  maxSessions: number;
  maxStudentTurns: number;
  /** Requests per minute per IP on the API. */
  rateLimitPerMinute: number;
  hasApiKey: boolean;
  /** Margaret's voice: natural server-side Gemini TTS, or the browser's own voices. */
  tts: { enabled: boolean; model: string; voice: string; style: string; language: string };
}

const PROVIDER_DEFAULTS: Record<ProviderName, { model: string; input: number; output: number }> = {
  // Free tier available; paid Standard-tier list prices (Dec 2026) used for the estimate.
  gemini: { model: "gemini-3.5-flash-lite", input: 0.3, output: 2.5 },
  anthropic: { model: "claude-haiku-5-5", input: 0.1, output: 0.5 },
};

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function providerKey(env: NodeJS.ProcessEnv, provider: ProviderName): string | undefined {
  const key = provider === "gemini" ? (env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY) : env.ANTHROPIC_API_KEY;
  return key?.trim() || undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const requestedProvider = env.LLM_PROVIDER?.toLowerCase();
  let provider: ProviderName;
  if (requestedProvider === "gemini" || requestedProvider === "anthropic") provider = requestedProvider;
  else provider = providerKey(env, "gemini") ? "gemini" : providerKey(env, "anthropic") ? "anthropic" : "gemini";

  const hasApiKey = Boolean(providerKey(env, provider));
  const requested = (env.SIM_MODE ?? "auto").toLowerCase();

  let mode: SimMode;
  if (requested === "live") {
    if (!hasApiKey) {
      const name = provider === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
      throw new Error(`SIM_MODE=live with provider "${provider}" requires ${name}. Set it in .env, or use SIM_MODE=demo.`);
    }
    mode = "live";
  } else if (requested === "demo") {
    mode = "demo";
  } else {
    mode = hasApiKey ? "live" : "demo";
  }

  const d = PROVIDER_DEFAULTS[provider];
  return {
    port: num(env.PORT, 8787),
    mode,
    provider,
    model: env.LLM_MODEL?.trim() || d.model,
    pricing: {
      inputPerMTok: num(env.LLM_PRICE_INPUT_PER_MTOK, d.input),
      outputPerMTok: num(env.LLM_PRICE_OUTPUT_PER_MTOK, d.output),
    },
    llmTimeoutMs: num(env.LLM_TIMEOUT_MS, 15_000),
    maxInputChars: num(env.MAX_INPUT_CHARS, 600),
    sessionTtlMs: num(env.SESSION_TTL_MINUTES, 45) * 60_000,
    maxSessions: num(env.MAX_SESSIONS, 200),
    maxStudentTurns: num(env.MAX_STUDENT_TURNS, 40),
    rateLimitPerMinute: num(env.RATE_LIMIT_PER_MINUTE, 60),
    hasApiKey,
    tts: {
      // Opt-in: the Gemini free tier allows only ~10 TTS requests/day, which would run out mid-session and
      // change Margaret's voice. Enable with TTS_PROVIDER=gemini on a paid tier (or for a short demo).
      enabled: (env.TTS_PROVIDER ?? "off").toLowerCase() === "gemini" && Boolean(providerKey(env, "gemini")),
      model: env.TTS_MODEL?.trim() || "gemini-3.8-flash-lite-tts",
      voice: env.TTS_VOICE?.trim() || "Gacrux",
      style: env.TTS_STYLE?.trim() || "an elderly woman in her eighties, soft, slightly frail, slow and kindly",
      language: env.TTS_LANGUAGE?.trim() || "en-GB",
    },
  };
}
