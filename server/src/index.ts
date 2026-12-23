import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { DemoEngine } from "./engine/demoEngine.js";
import { LlmEngine } from "./engine/llmEngine.js";
import { createProvider } from "./llm/factory.js";
import { SimulationService } from "./orchestrator.js";
import { SessionStore } from "./sessionStore.js";
import type { SimulationEngine } from "./engine/types.js";
import { OPENING_LINE } from "./domain/persona.js";
import { GeminiSpeechEngine, SpeechService } from "./voice/speech.js";
import { providerKey } from "./config.js";

const config = loadConfig();

const engine: SimulationEngine = config.mode === "live" ? new LlmEngine(createProvider(config)) : new DemoEngine();

const store = new SessionStore(config.sessionTtlMs, config.maxSessions);
setInterval(() => store.sweep(), 60_000).unref();

const here = path.dirname(fileURLToPath(import.meta.url));
const staticDir = path.resolve(here, "../../web/dist");
let speech: SpeechService | undefined;
if (config.tts.enabled) {
  const { model, voice, style, language } = config.tts;
  speech = new SpeechService(new GeminiSpeechEngine({ apiKey: providerKey(process.env, "gemini")!, model, voice, style, language }));
  speech.warm([OPENING_LINE]);
}
const app = createApp(new SimulationService(engine, store, config), config, { staticDir, speech });

app.listen(config.port, () => {
  console.log(`[caredialogue] listening on http://localhost:${config.port}`);
  console.log(
    config.mode === "live"
      ? `[caredialogue] LIVE mode — ${config.provider} / ${config.model}`
      : "[caredialogue] DEMO mode — deterministic scripted responses (set GEMINI_API_KEY or ANTHROPIC_API_KEY for live AI)",
  );
  console.log(
    speech ? `[caredialogue] Voice: natural (Gemini TTS ${config.tts.model}, voice ${config.tts.voice})` : "[caredialogue] Voice: browser speech synthesis",
  );
});
