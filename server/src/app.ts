import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { existsSync } from "node:fs";
import path from "node:path";
import type { AppConfig } from "./config.js";
import { MARGARET_PROFILE, OPENING_LINE, SCENARIO } from "./domain/persona.js";
import { ServiceError, type SimulationService } from "./orchestrator.js";
import { PCM_CONTENT_TYPE, type SpeechService } from "./voice/speech.js";

/** The welcome-screen speaker test plays Margaret's opening line, which is cached at startup (saves TTS quota). */
export const VOICE_SAMPLE = OPENING_LINE;

const SESSION_ID = /^[0-9a-f-]{36}$/i;

export function createApp(service: SimulationService, config: AppConfig, opts: { staticDir?: string; speech?: SpeechService } = {}) {
  const speech = opts.speech;
  const voice = speech ? "natural" : "device";
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", "blob:"],
          // The app is served over plain http on localhost; Safari (unlike Chrome) applies this
          // directive to localhost and would rewrite asset URLs to https, leaving a blank page.
          // HTTPS deployments put TLS + HSTS at the proxy instead.
          upgradeInsecureRequests: null,
        },
      },
      strictTransportSecurity: false,
    }),
  );
  app.use(express.json({ limit: "8kb" }));

  const api = express.Router();
  api.use(rateLimit({ windowMs: 60_000, limit: config.rateLimitPerMinute, standardHeaders: "draft-8", legacyHeaders: false }));

  api.get("/health", (_req, res) => {
    res.json({ ok: true, mode: service.mode, provider: service.mode === "live" ? config.provider : null, model: service.mode === "live" ? config.model : null, voice });
  });

  api.get("/scenario", (_req, res) => {
    res.json({ profile: MARGARET_PROFILE, scenario: SCENARIO, mode: service.mode, maxInputChars: config.maxInputChars, voice });
  });

  /** Streams raw PCM. Errors before the first byte become a JSON 503 so the browser can fall back to its own voice. */
  async function streamSpeech(res: Response, text: string) {
    if (!speech) throw new ServiceError("tts_unavailable", 503, "Natural voice is not configured.");
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const chunks = speech.stream(text, controller.signal)[Symbol.asyncIterator]();
    let first: IteratorResult<Buffer>;
    try {
      first = await chunks.next();
    } catch {
      first = { done: true, value: undefined };
    }
    if (first.done) {
      if (!res.headersSent && !controller.signal.aborted) res.status(503).json({ error: "tts_unavailable", message: "Natural voice is unavailable right now." });
      return;
    }
    res.status(200).set({ "Content-Type": PCM_CONTENT_TYPE, "Cache-Control": "no-store" });
    res.write(first.value);
    try {
      for (let next = await chunks.next(); !next.done; next = await chunks.next()) res.write(next.value);
    } catch {
      // Mid-stream failure: end what we have; the client plays the audio it received.
    }
    res.end();
  }

  api.get("/voice/sample", async (_req, res, next) => {
    try {
      await streamSpeech(res, VOICE_SAMPLE);
    } catch (err) {
      next(err);
    }
  });

  api.post("/sessions", (_req, res) => {
    res.status(201).json(service.createSession());
  });

  const id = (req: Request) => {
    const value = String(req.params.id ?? "");
    if (!SESSION_ID.test(value)) throw new ServiceError("session_not_found", 404, "Unknown session.");
    return value;
  };

  api.post("/sessions/:id/turns", async (req, res, next) => {
    try {
      const body = (req.body ?? {}) as { text?: unknown; inputMode?: unknown; clientTurnId?: unknown };
      const inputMode = body.inputMode === "voice" ? "voice" : "text";
      const clientTurnId = typeof body.clientTurnId === "string" ? body.clientTurnId.slice(0, 64) : undefined;
      res.json(await service.turn(id(req), body.text, inputMode, clientTurnId));
    } catch (err) {
      next(err);
    }
  });

  api.get("/sessions/:id/speech/:entryId", async (req, res, next) => {
    try {
      const entryId = String(req.params.entryId ?? "");
      if (!SESSION_ID.test(entryId)) throw new ServiceError("entry_not_found", 404, "Unknown message.");
      await streamSpeech(res, service.speakableText(id(req), entryId));
    } catch (err) {
      next(err);
    }
  });

  api.post("/sessions/:id/support", (req, res, next) => {
    try {
      res.json(service.requestSupport(id(req)));
    } catch (err) {
      next(err);
    }
  });

  api.post("/sessions/:id/resume", (req, res, next) => {
    try {
      res.json(service.resume(id(req)));
    } catch (err) {
      next(err);
    }
  });

  api.post("/sessions/:id/end", async (req, res, next) => {
    try {
      res.json(await service.end(id(req)));
    } catch (err) {
      next(err);
    }
  });

  api.delete("/sessions/:id", (req, res, next) => {
    try {
      res.json(service.reset(id(req)));
    } catch (err) {
      next(err);
    }
  });

  api.use((_req, res) => res.status(404).json({ error: "not_found", message: "Unknown endpoint." }));
  app.use("/api", api);

  if (opts.staticDir && existsSync(opts.staticDir)) {
    app.use(express.static(opts.staticDir, { index: false, maxAge: "1h" }));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(opts.staticDir!, "index.html")));
  }

  // Errors never leak stack traces, prompts or credentials to the client.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ServiceError) return res.status(err.status).json({ error: err.code, message: err.message });
    if (err instanceof SyntaxError) return res.status(400).json({ error: "invalid_json", message: "Request body must be valid JSON." });
    const status = (err as { status?: number }).status;
    if (status === 413) return res.status(413).json({ error: "payload_too_large", message: "Request too large." });
    console.error("[server] unexpected error:", err instanceof Error ? err.message : "unknown");
    return res.status(500).json({ error: "internal_error", message: "Something went wrong. Please try again." });
  });

  return app;
}
