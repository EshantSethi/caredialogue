import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp, VOICE_SAMPLE } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { quotaPauseMs, SpeechService, type SpeechEngine } from "../src/voice/speech.js";
import { demoService } from "./helpers.js";

class FakeEngine implements SpeechEngine {
  readonly name = "fake";
  readonly voice = "Gacrux";
  calls: string[] = [];
  constructor(private readonly behaviour: "ok" | "fail" | "odd" = "ok") {}
  async *stream(text: string): AsyncIterable<Buffer> {
    this.calls.push(text);
    if (this.behaviour === "fail") throw new Error("quota");
    if (this.behaviour === "odd") {
      yield Buffer.from([1, 2, 3]);
      yield Buffer.from([4, 5, 6, 7]);
      yield Buffer.from([8]);
      return;
    }
    yield Buffer.alloc(4800, 1);
    yield Buffer.alloc(4800, 2);
  }
}

const config = loadConfig({ SIM_MODE: "demo" } as NodeJS.ProcessEnv);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const binary = (res: any, cb: (err: Error | null, body: Buffer) => void) => {
  const parts: Buffer[] = [];
  res.on("data", (c: Buffer) => parts.push(c));
  res.on("end", () => cb(null, Buffer.concat(parts)));
};

function setup(behaviour: "ok" | "fail" | "odd" = "ok") {
  const engine = new FakeEngine(behaviour);
  const service = demoService();
  const app = createApp(service, config, { speech: new SpeechService(engine, 500) });
  return { engine, service, app };
}

describe("natural voice (server-side TTS)", () => {
  it("reports which voice is available", async () => {
    expect((await request(setup().app).get("/api/health")).body.voice).toBe("natural");
    expect((await request(createApp(demoService(), config)).get("/api/scenario")).body.voice).toBe("device");
  });

  it("streams Margaret's line from the session as 16-bit PCM", async () => {
    const { app, engine } = setup();
    const created = await request(app).post("/api/sessions").send({});
    const res = await request(app).get(`/api/sessions/${created.body.sessionId}/speech/${created.body.opening.id}`).buffer(true).parse(binary);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/^audio\/L16/);
    expect((res.body as Buffer).length).toBe(9600);
    expect(engine.calls).toEqual([created.body.opening.text]);
  });

  it("only voices Margaret's own lines (no open text-to-speech proxy)", async () => {
    const { app, service } = setup();
    const created = await request(app).post("/api/sessions").send({});
    const turn = await service.turn(created.body.sessionId, "Good morning Margaret", "text");
    const studentId = turn.student.id;
    expect((await request(app).get(`/api/sessions/${created.body.sessionId}/speech/${studentId}`)).status).toBe(404);
    expect((await request(app).get(`/api/sessions/${crypto.randomUUID()}/speech/${created.body.opening.id}`)).status).toBe(404);
    expect((await request(app).get(`/api/sessions/${created.body.sessionId}/speech/not-a-uuid`)).status).toBe(404);
  });

  it("returns a JSON 503 when synthesis fails, so the browser can fall back to its own voice", async () => {
    const { app } = setup("fail");
    const res = await request(app).get("/api/voice/sample");
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("tts_unavailable");
  });

  it("returns 503 when natural voice is not configured", async () => {
    expect((await request(createApp(demoService(), config)).get("/api/voice/sample")).status).toBe(503);
  });

  it("always sends whole 16-bit samples, even when upstream chunks split them", async () => {
    const svc = new SpeechService(new FakeEngine("odd"));
    const sizes: number[] = [];
    for await (const c of svc.stream("hi", new AbortController().signal)) sizes.push(c.length);
    expect(sizes.every((n) => n % 2 === 0)).toBe(true);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(8);
  });

  it("caches fixed lines so the opening line and sample play instantly", async () => {
    const engine = new FakeEngine();
    const svc = new SpeechService(engine);
    svc.warm([VOICE_SAMPLE]);
    await new Promise((r) => setTimeout(r, 20));
    const app = createApp(demoService(), config, { speech: svc });
    expect((await request(app).get("/api/voice/sample")).status).toBe(200);
    expect(engine.calls).toEqual([VOICE_SAMPLE]);
  });

  it("natural voice is opt-in (the free tier's ~10 requests/day would run out mid-session)", () => {
    expect(loadConfig({ GEMINI_API_KEY: "k" } as NodeJS.ProcessEnv).tts.enabled).toBe(false);
    expect(loadConfig({ GEMINI_API_KEY: "k", TTS_PROVIDER: "gemini" } as NodeJS.ProcessEnv).tts).toMatchObject({ enabled: true, voice: "Gacrux", language: "en-GB" });
    expect(loadConfig({ ANTHROPIC_API_KEY: "k", TTS_PROVIDER: "gemini" } as NodeJS.ProcessEnv).tts.enabled).toBe(false);
  });

  it("after a daily-quota error, stops calling the provider instead of failing on every line", async () => {
    let calls = 0;
    const quotaEngine: SpeechEngine = {
      name: "q",
      voice: "v",
      // eslint-disable-next-line require-yield
      async *stream() {
        calls++;
        throw Object.assign(new Error("Rate limit exceeded (limit: 10 requests per day). Please retry in 23h44m59s"), { status: 429 });
      },
    };
    const svc = new SpeechService(quotaEngine);
    const drain = async () => {
      for await (const c of svc.stream("hi", new AbortController().signal)) void c;
    };
    await expect(drain()).rejects.toThrow();
    await expect(drain()).rejects.toThrow(/paused/);
    expect(calls).toBe(1);
    expect(quotaPauseMs(new Error("Please retry in 23h44m59s"))).toBe(((23 * 60 + 44) * 60 + 59) * 1000);
    expect(quotaPauseMs(new Error("Please retry in 30s"))).toBe(30_000);
    expect(quotaPauseMs(new Error("no hint"))).toBe(600_000);
  });
});
