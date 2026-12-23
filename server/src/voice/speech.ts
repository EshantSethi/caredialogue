import { GoogleGenAI } from "@google/genai";

/** Raw audio format streamed to the browser: 16-bit signed little-endian PCM, mono. */
export const PCM_SAMPLE_RATE = 24_000;
export const PCM_CONTENT_TYPE = `audio/L16;rate=${PCM_SAMPLE_RATE};channels=1`;

/** A text-to-speech backend that streams raw PCM chunks. */
export interface SpeechEngine {
  readonly name: string;
  readonly voice: string;
  stream(text: string, signal: AbortSignal): AsyncIterable<Buffer>;
}

export interface GeminiSpeechOptions {
  apiKey: string;
  model: string;
  voice: string;
  style: string;
  language: string;
}

/**
 * Gemini TTS (Interactions API, streaming). A prebuilt "mature" voice plus a short
 * style note gives Margaret a consistent, natural, older British voice.
 */
export class GeminiSpeechEngine implements SpeechEngine {
  readonly name = "gemini";
  readonly voice: string;
  private readonly client: GoogleGenAI;

  constructor(private readonly opts: GeminiSpeechOptions) {
    this.voice = opts.voice;
    this.client = new GoogleGenAI({ apiKey: opts.apiKey, httpOptions: { apiVersion: "v1beta" } });
  }

  async *stream(text: string, signal: AbortSignal): AsyncIterable<Buffer> {
    const params = {
      model: this.opts.model,
      stream: true,
      input: [
        {
          type: "user_input",
          content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style: this.opts.style }] }],
        },
      ],
      response_format: { type: "audio", mime_type: "audio/l16", sample_rate: PCM_SAMPLE_RATE },
      generation_config: { speech_config: [{ voice: this.opts.voice, language: this.opts.language }] },
    };
    // The SDK's discriminated param types don't model TTS audio output yet; the shape follows the TTS docs.
    const events = (await this.client.interactions.create(params as never, { fetch_options: { signal } })) as unknown as AsyncIterable<unknown>;
    for await (const ev of events) {
      const delta = (ev as { delta?: { type?: string; data?: string } }).delta;
      if (delta?.type === "audio" && delta.data) yield Buffer.from(delta.data, "base64");
    }
  }
}

/** Parse "retry in 23h44m59s" / "retry in 30s" from a quota error; default 10 minutes, max 24 h. */
export function quotaPauseMs(err: unknown): number {
  const m = /retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i.exec(String((err as { message?: string }).message ?? ""));
  const ms = m && (m[1] || m[2] || m[3]) ? ((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 : 10 * 60_000;
  return Math.min(Math.max(ms, 30_000), 24 * 3_600_000);
}

/**
 * Wraps an engine with: a first-audio timeout, caching of fixed lines (the opening
 * line and the readiness-check sample play instantly), and byte alignment so the
 * browser always receives whole 16-bit samples.
 */
export class SpeechService {
  private readonly cache = new Map<string, Buffer>();
  /** After a quota/rate-limit error, stop calling the provider until this time. */
  private pausedUntil = 0;

  constructor(
    private readonly engine: SpeechEngine,
    private readonly firstAudioTimeoutMs = 10_000,
  ) {}

  get voice() {
    return this.engine.voice;
  }

  /** Pre-generate fixed lines in the background. Failures are ignored (live synthesis is the fallback). */
  warm(lines: string[]) {
    for (const line of lines) {
      void (async () => {
        const chunks: Buffer[] = [];
        for await (const c of this.stream(line, AbortSignal.timeout(30_000))) chunks.push(c);
        if (chunks.length) this.cache.set(line, Buffer.concat(chunks));
      })().catch(() => undefined);
    }
  }

  async *stream(text: string, signal: AbortSignal): AsyncIterable<Buffer> {
    const cached = this.cache.get(text);
    if (cached) {
      yield cached;
      return;
    }
    if (Date.now() < this.pausedUntil) throw new Error("natural voice paused after a quota error");
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("first audio timeout")), this.firstAudioTimeoutMs);
    let carry: Buffer | null = null;
    try {
      for await (const chunk of this.engine.stream(text, controller.signal)) {
        clearTimeout(timer);
        const data: Buffer = carry ? Buffer.concat([carry, chunk]) : chunk;
        const even = data.length - (data.length % 2);
        carry = even < data.length ? data.subarray(even) : null;
        if (even > 0) yield data.subarray(0, even);
      }
    } catch (err) {
      const status = (err as { status?: number; statusCode?: number }).status ?? (err as { statusCode?: number }).statusCode;
      if (status === 429) this.pausedUntil = Date.now() + quotaPauseMs(err);
      throw err;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  }
}
