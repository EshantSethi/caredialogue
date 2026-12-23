import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { analysis, demoService, liveService, MockProvider, reply, testConfig } from "./helpers.js";

const app = () => createApp(demoService(), testConfig);

describe("HTTP API", () => {
  it("reports demo mode and never exposes secrets", async () => {
    const res = await request(app()).get("/api/health");
    expect(res.body).toEqual({ ok: true, mode: "demo", provider: null, model: null, voice: "device" });
    expect(JSON.stringify(res.body)).not.toMatch(/sk-|key/i);
  });

  it("serves the fictional scenario", async () => {
    const res = await request(app()).get("/api/scenario");
    expect(res.body.profile.name).toBe("Margaret");
    expect(res.body.profile.age).toBe(82);
  });

  it("runs a session: create -> turn -> end", async () => {
    const a = app();
    const created = await request(a).post("/api/sessions").expect(201);
    expect(created.body.opening.speaker).toBe("margaret");
    const id = created.body.sessionId;
    const turn = await request(a).post(`/api/sessions/${id}/turns`).send({ text: "Hello Margaret, I'm Sam, one of the carers.", inputMode: "voice" }).expect(200);
    expect(turn.body.type).toBe("reply");
    expect(turn.body).not.toHaveProperty("state");
    expect(JSON.stringify(turn.body)).not.toMatch(/trust|anxiety/);
    const report = await request(a).post(`/api/sessions/${id}/end`).expect(200);
    expect(report.body.dimensions).toHaveLength(4);
    expect(report.body.stats.voiceTurns).toBe(1);
    expect(report.body.disclaimer).toMatch(/not a clinical/);
  });

  it("validates input", async () => {
    const a = app();
    const id = (await request(a).post("/api/sessions")).body.sessionId;
    expect((await request(a).post(`/api/sessions/${id}/turns`).send({ text: "" })).status).toBe(400);
    expect((await request(a).post(`/api/sessions/${id}/turns`).send({ text: "x".repeat(700) })).status).toBe(413);
    expect((await request(a).post(`/api/sessions/${id}/turns`).set("content-type", "application/json").send("{bad json")).status).toBe(400);
    expect((await request(a).post(`/api/sessions/${id}/turns`).send({ text: "y".repeat(20_000) })).status).toBe(413);
    expect((await request(a).post(`/api/sessions/not-a-session/turns`).send({ text: "hi" })).status).toBe(404);
    expect((await request(a).post(`/api/sessions/00000000-0000-0000-0000-000000000000/turns`).send({ text: "hi" })).status).toBe(404);
  });

  it("17. rapid repeated submissions: one is processed, duplicates are rejected or de-duplicated", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const provider = new MockProvider().queue("analysis", analysis()).queue("reply", reply({ reply: "Hello, dear." }));
    // Hold the analysis call open so the two requests overlap.
    const original = provider.generate.bind(provider);
    provider.generate = (async (req: Parameters<typeof original>[0]) => {
      if (req.task === "analysis") await gate;
      return original(req);
    }) as typeof provider.generate;
    const a = createApp(liveService(provider), testConfig);
    const id = (await request(a).post("/api/sessions")).body.sessionId;
    const first = request(a).post(`/api/sessions/${id}/turns`).send({ text: "Hello", clientTurnId: "t1" }).then((r) => r);
    await new Promise((r) => setTimeout(r, 30));
    const second = await request(a).post(`/api/sessions/${id}/turns`).send({ text: "Hello", clientTurnId: "t2" });
    expect(second.status).toBe(409);
    expect(second.body.error).toBe("busy");
    release();
    expect((await first).status).toBe(200);
    // Same client turn id again returns the original response, not a new turn.
    const repeat = await request(a).post(`/api/sessions/${id}/turns`).send({ text: "Hello", clientTurnId: "t1" });
    expect(repeat.status).toBe(200);
    expect(repeat.body.margaret.id).toBe((await first).body.margaret.id);
  });

  it("support -> resume -> end flow, and delete", async () => {
    const a = app();
    const id = (await request(a).post("/api/sessions")).body.sessionId;
    const support = await request(a).post(`/api/sessions/${id}/support`).expect(200);
    expect(support.body.support.body.join(" ")).toMatch(/trainer or supervisor/);
    expect((await request(a).post(`/api/sessions/${id}/turns`).send({ text: "hi" })).status).toBe(409);
    await request(a).post(`/api/sessions/${id}/resume`).expect(200);
    await request(a).post(`/api/sessions/${id}/end`).expect(200);
    expect((await request(a).post(`/api/sessions/${id}/turns`).send({ text: "hi" })).body.error).toBe("session_ended");
    await request(a).delete(`/api/sessions/${id}`).expect(200);
    expect((await request(a).post(`/api/sessions/${id}/end`)).status).toBe(404);
  });

  it("unknown API routes return JSON 404", async () => {
    const res = await request(app()).get("/api/nope");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("sets security headers", async () => {
    const res = await request(app()).get("/api/health");
    expect(res.headers["content-security-policy"]).toContain("default-src 'self'");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("21. configuration and missing credentials", () => {
  it("falls back to clearly-labelled demo mode without an API key", () => {
    expect(loadConfig({} as NodeJS.ProcessEnv).mode).toBe("demo");
  });

  it("uses live Gemini (free tier) automatically when a Gemini key is present", () => {
    const c = loadConfig({ GEMINI_API_KEY: "test-key" } as NodeJS.ProcessEnv);
    expect(c).toMatchObject({ mode: "live", provider: "gemini", model: "gemini-3.5-flash-lite" });
  });

  it("uses Anthropic when only an Anthropic key is present", () => {
    const c = loadConfig({ ANTHROPIC_API_KEY: "test-key" } as NodeJS.ProcessEnv);
    expect(c).toMatchObject({ mode: "live", provider: "anthropic", model: "claude-haiku-5-5" });
  });

  it("an explicit provider without its key falls back to demo", () => {
    expect(loadConfig({ LLM_PROVIDER: "anthropic", GEMINI_API_KEY: "k" } as NodeJS.ProcessEnv).mode).toBe("demo");
  });

  it("refuses to start in forced live mode without a key", () => {
    expect(() => loadConfig({ SIM_MODE: "live" } as NodeJS.ProcessEnv)).toThrow(/requires GEMINI_API_KEY/);
  });

  it("can force demo mode even with a key", () => {
    expect(loadConfig({ SIM_MODE: "demo", ANTHROPIC_API_KEY: "k" } as NodeJS.ProcessEnv).mode).toBe("demo");
  });
});

describe("security headers work over plain-http localhost (Safari)", () => {
  it("does not send upgrade-insecure-requests or HSTS, but keeps a strict CSP", async () => {
    const res = await request(createApp(demoService(), loadConfig({ SIM_MODE: "demo" } as NodeJS.ProcessEnv))).get("/api/health");
    expect(res.headers["content-security-policy"]).toContain("script-src 'self'");
    expect(res.headers["content-security-policy"]).not.toContain("upgrade-insecure-requests");
    expect(res.headers["strict-transport-security"]).toBeUndefined();
  });
});
