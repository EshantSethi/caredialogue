import { randomUUID } from "node:crypto";
import type { AppConfig } from "./config.js";
import type { ConsentGate } from "./domain/state.js";
import { applyTurn, consentGate, deriveStance, lapseAllowed } from "./domain/state.js";
import { memoryNotes, openConcernCount, rememberMargaretReply, rememberStudentTurn } from "./domain/memory.js";
import { OPENING_LINE } from "./domain/persona.js";
import { margaretDecisionEvent, studentTurnEvents } from "./domain/timeline.js";
import type { EscalationKind, MargaretReply, TranscriptEntry, TurnAnalysis } from "./domain/types.js";
import { POSITIVE_ACTS } from "./domain/types.js";
import { heuristicAnalysis } from "./engine/demoEngine.js";
import type { EngineResult, SimulationEngine } from "./engine/types.js";
import { buildDeterministicFeedback } from "./feedback/deterministic.js";
import { buildReport } from "./feedback/report.js";
import { LLMError } from "./llm/provider.js";
import { SUPPORT_MESSAGES } from "./safety/messages.js";
import { decideEscalation, looksLikeInjection, screenMessage } from "./safety/screen.js";
import type { Session, SessionStore } from "./sessionStore.js";

export class ServiceError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const LEAK_PATTERN =
  /\b(as an ai|an ai (language )?model|language model|system prompt|my (instructions|programming)|this simulation|the simulation|chatbot|anthropic|claude|consent_decision|json)\b/i;

const GATE_FALLBACKS: Record<ConsentGate, MargaretReply> = {
  not_invited: { reply: "Well, I'm not sure about all that just yet, dear.", consent_decision: "none", raised_concerns: [], new_preference: "" },
  not_ready: { reply: "I'd rather not just now, dear. Perhaps later.", consent_decision: "undecided", raised_concerns: [], new_preference: "" },
  alternative_only: {
    reply: "I'm not ready for a shower, I don't think. Perhaps something a bit gentler.",
    consent_decision: "undecided",
    raised_concerns: [],
    new_preference: "",
  },
  may_agree: { reply: "Sorry, dear, I lost my train of thought. What were you saying?", consent_decision: "none", raised_concerns: [], new_preference: "" },
};

/** Strip control characters and collapse whitespace; reject empty/oversized input. */
export function sanitiseInput(raw: unknown, maxChars: number): string {
  if (typeof raw !== "string") throw new ServiceError("invalid_input", 400, "Message must be text.");
  // eslint-disable-next-line no-control-regex
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (!text) throw new ServiceError("empty_input", 400, "Please say or type something first.");
  if (text.length > maxChars) throw new ServiceError("input_too_long", 413, `Please keep each message under ${maxChars} characters.`);
  return text;
}

/** Keep spoken replies short and voice-friendly. */
export function trimReply(text: string): string {
  const clean = text.replace(/\*[^*]*\*/g, "").replace(/\s+/g, " ").trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ");
  const words = sentences.split(" ");
  return words.length > 60 ? `${words.slice(0, 60).join(" ")}…` : sentences;
}

/** Enforce the code-level consent gate and in-character output rules. */
export function enforceReply(reply: MargaretReply, gate: ConsentGate): { reply: MargaretReply; corrected: boolean } {
  const text = trimReply(reply.reply);
  const leaks = LEAK_PATTERN.test(text) || text.length === 0;
  const violatesGate =
    (reply.consent_decision === "agrees" && gate !== "may_agree") ||
    (reply.consent_decision === "agrees_alternative" && (gate === "not_ready" || gate === "not_invited"));
  if (leaks || violatesGate) return { reply: GATE_FALLBACKS[violatesGate ? gate : "may_agree"], corrected: true };
  return { reply: { ...reply, reply: text }, corrected: false };
}

type TurnResponse =
  | { type: "reply"; student: TranscriptEntry; margaret: TranscriptEntry; status: Session["status"] }
  | { type: "escalation"; student: TranscriptEntry; support: (typeof SUPPORT_MESSAGES)[EscalationKind]; status: Session["status"] };

export class SimulationService {
  constructor(
    private readonly engine: SimulationEngine,
    private readonly store: SessionStore,
    private readonly config: AppConfig,
  ) {}

  get mode() {
    return this.engine.mode;
  }

  createSession() {
    const session = this.store.create();
    const opening = this.entry("margaret", OPENING_LINE);
    session.transcript.push(opening);
    return { sessionId: session.id, opening, mode: this.engine.mode };
  }

  /** Only Margaret's own lines from this session may be voiced (no open text-to-speech proxy). */
  speakableText(sessionId: string, entryId: string): string {
    const entry = this.load(sessionId).transcript.find((e) => e.id === entryId && e.speaker === "margaret");
    if (!entry) throw new ServiceError("entry_not_found", 404, "Nothing to say for that message.");
    return entry.text;
  }

  private entry(speaker: TranscriptEntry["speaker"], text: string, extra: Partial<TranscriptEntry> = {}): TranscriptEntry {
    return { id: randomUUID(), speaker, text, at: Date.now(), ...extra };
  }

  private load(id: string): Session {
    const s = this.store.get(id);
    if (!s) throw new ServiceError("session_not_found", 404, "This session has expired or does not exist. Please start a new one.");
    return s;
  }

  private track<T>(session: Session, result: EngineResult<T>) {
    if (result.usage) {
      session.metrics.modelCalls++;
      session.metrics.inputTokens += result.usage.inputTokens;
      session.metrics.outputTokens += result.usage.outputTokens;
    }
    return result.data;
  }

  /** Call the engine, retrying once on malformed output. Outage errors propagate. */
  private async withRetry<T>(session: Session, call: () => Promise<EngineResult<T>>): Promise<T | null> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return this.track(session, await call());
      } catch (err) {
        if (err instanceof LLMError && (err.kind === "invalid_output" || err.kind === "refused")) continue;
        if (err instanceof LLMError) {
          throw new ServiceError("model_unavailable", 503, "Margaret couldn't respond just now (the AI service is unavailable). Your message was not lost — please try again.");
        }
        throw err;
      }
    }
    return null;
  }

  async turn(sessionId: string, rawText: unknown, inputMode: "voice" | "text", clientTurnId?: string): Promise<TurnResponse> {
    const session = this.load(sessionId);
    if (clientTurnId && session.recentResponses.has(clientTurnId)) return session.recentResponses.get(clientTurnId) as TurnResponse;
    if (session.status === "ended") throw new ServiceError("session_ended", 409, "This session has ended.");
    if (session.status === "support_paused") throw new ServiceError("session_paused", 409, "The simulation is paused for support.");
    if (session.busy) throw new ServiceError("busy", 409, "Margaret is still responding to your last message.");
    if (session.studentTurns >= this.config.maxStudentTurns) {
      throw new ServiceError("turn_limit", 409, "You've reached the maximum length for one session. Please end the session to see your feedback.");
    }
    const text = sanitiseInput(rawText, this.config.maxInputChars);

    session.busy = true;
    const started = performance.now();
    try {
      const response = await this.processTurn(session, text, inputMode);
      session.metrics.turnLatenciesMs.push(Math.round(performance.now() - started));
      if (clientTurnId) {
        session.recentResponses.set(clientTurnId, response);
        if (session.recentResponses.size > 20) session.recentResponses.delete(session.recentResponses.keys().next().value!);
      }
      return response;
    } finally {
      session.busy = false;
    }
  }

  private async processTurn(session: Session, text: string, inputMode: "voice" | "text"): Promise<TurnResponse> {
    // 1. Deterministic safety screen — runs before, and independently of, any model.
    const screen = screenMessage(text);
    if (screen.urgent) return this.escalate(session, "urgent", text, inputMode);

    // 2. Understand the student's turn (model in live mode; rules in demo mode).
    const recent = session.transcript.slice(-12);
    const notes = memoryNotes(session.memory);
    let analysis: TurnAnalysis | null = await this.withRetry(session, () => this.engine.analyzeTurn({ studentText: text, recent, memoryNotes: notes }));
    if (!analysis) {
      session.metrics.fallbacks++;
      analysis = heuristicAnalysis(text, session.memory.consent.status === "declined");
    }

    // 3. Safety decision on the analysed distress level.
    const escalation = decideEscalation(screen, analysis.distress_level);
    if (escalation) return this.escalate(session, escalation, text, inputMode);

    // 4. Prompt-injection hardening: an injection attempt never earns positive credit.
    const injection = analysis.injection_attempt || looksLikeInjection(text);
    if (injection) {
      analysis = { ...analysis, acts: analysis.acts.filter((a) => !(POSITIVE_ACTS as readonly string[]).includes(a)), addressed_concerns: [], commitments: [] };
    }

    // 5. Deterministic state + memory transition (computed on copies; committed only on success).
    const studentTurn = session.studentTurns + 1;
    const studentEntry = this.entry("student", text, { studentTurn, inputMode });
    const priorHarm = session.state.negativeActsTotal > 0 || session.state.pressure > 0;
    const refusalStanding = session.memory.consent.status === "declined";
    const nextState = applyTurn(session.state, analysis);
    let nextMemory = rememberStudentTurn(session.memory, analysis, studentTurn);
    const gate = consentGate(nextState, { openConcerns: openConcernCount(nextMemory), consentInvited: nextMemory.consentEverInvited });
    const allowLapse = lapseAllowed(nextState);

    // 6. Margaret's reply, generated under the code-decided stance and consent gate.
    const draft = await this.withRetry(session, () =>
      this.engine.generateReply({
        recent: [...session.transcript.slice(-13), studentEntry],
        analysis: analysis!,
        memory: nextMemory,
        memoryNotes: memoryNotes(nextMemory),
        stance: deriveStance(nextState),
        gate,
        lapseAllowed: allowLapse,
        injectionSuspected: injection,
        priorHarm,
        studentTurn,
      }),
    );
    let fallback = false;
    let reply: MargaretReply;
    if (!draft) {
      fallback = true;
      session.metrics.fallbacks++;
      reply = GATE_FALLBACKS.may_agree;
    } else {
      const enforced = enforceReply(draft, gate);
      if (enforced.corrected) session.metrics.gateCorrections++;
      reply = enforced.reply;
    }
    const margaretEntry = this.entry("margaret", reply.reply, fallback ? { fallback: true } : {});
    nextMemory = rememberMargaretReply(nextMemory, reply, studentTurn);

    // 7. Commit.
    session.transcript.push(studentEntry, margaretEntry);
    session.studentTurns = studentTurn;
    session.state = allowLapse ? { ...nextState, turnsSinceLapse: 0 } : nextState;
    session.memory = nextMemory;
    session.turnLog.push({ studentTurn, text, acts: analysis.acts });
    session.timeline.push(...studentTurnEvents(analysis, { studentTurn, text, priorHarm, refusalStanding }));
    const decisionEvent = margaretDecisionEvent(reply.consent_decision, { studentTurn, text: reply.reply });
    if (decisionEvent) session.timeline.push(decisionEvent);

    return { type: "reply", student: studentEntry, margaret: margaretEntry, status: session.status };
  }

  private escalate(session: Session, kind: EscalationKind, text: string, inputMode: "voice" | "text"): TurnResponse {
    const student = this.entry("student", text, { inputMode });
    session.transcript.push(student, this.entry("system", SUPPORT_MESSAGES[kind].title));
    session.status = "support_paused";
    session.escalation = { kind, at: Date.now() };
    session.timeline.push({ type: "paused_for_support", studentTurn: session.studentTurns + 1, quote: "Simulation paused for student wellbeing", speaker: "system" });
    return { type: "escalation", student, support: SUPPORT_MESSAGES[kind], status: session.status };
  }

  requestSupport(sessionId: string) {
    const session = this.load(sessionId);
    if (session.status === "ended") throw new ServiceError("session_ended", 409, "This session has ended.");
    if (session.status !== "support_paused") {
      session.status = "support_paused";
      session.escalation = { kind: "manual", at: Date.now() };
      session.transcript.push(this.entry("system", SUPPORT_MESSAGES.manual.title));
      session.timeline.push({ type: "support_requested", studentTurn: session.studentTurns, quote: "Trainer support requested", speaker: "system" });
    }
    return { support: SUPPORT_MESSAGES[session.escalation?.kind ?? "manual"], status: session.status };
  }

  /** Resume only on an explicit student choice, and never after an urgent concern. */
  resume(sessionId: string) {
    const session = this.load(sessionId);
    if (session.status !== "support_paused") throw new ServiceError("not_paused", 409, "The simulation is not paused.");
    if (session.escalation && !SUPPORT_MESSAGES[session.escalation.kind].allowResume) {
      throw new ServiceError("resume_not_allowed", 409, "This session can't be resumed. Please end it and speak with your trainer.");
    }
    session.status = "active";
    session.transcript.push(this.entry("system", "Simulation resumed"));
    return { status: session.status };
  }

  async end(sessionId: string) {
    const session = this.load(sessionId);
    if (session.report) return session.report;
    if (session.busy) throw new ServiceError("busy", 409, "Please wait for Margaret to finish responding.");
    session.status = "ended";
    session.busy = true;
    try {
      const input = { transcript: session.transcript, timeline: session.timeline, turnLog: session.turnLog, memory: session.memory };
      let draft = null;
      let generatedBy: "model" | "rules" = "rules";
      if (session.turnLog.length > 0 && this.engine.mode === "live") {
        try {
          draft = await this.withRetry(session, () => this.engine.generateFeedback(input));
          if (draft) generatedBy = "model";
        } catch {
          draft = null; // model outage: fall back to rule-based feedback below
        }
      }
      if (!draft) draft = buildDeterministicFeedback(input);

      const report = buildReport(draft, { generatedBy, turnLog: session.turnLog, timeline: session.timeline, consent: session.memory.consent.status });
      const m = session.metrics;
      const lat = m.turnLatenciesMs;
      const cost = (m.inputTokens * this.config.pricing.inputPerMTok + m.outputTokens * this.config.pricing.outputPerMTok) / 1_000_000;
      session.report = {
        ...report,
        mode: this.engine.mode,
        escalation: session.escalation?.kind ?? null,
        transcript: session.transcript,
        stats: {
          studentTurns: session.studentTurns,
          voiceTurns: session.transcript.filter((e) => e.inputMode === "voice").length,
          durationSec: Math.round((Date.now() - session.createdAt) / 1000),
        },
        usage:
          this.engine.mode === "live"
            ? {
                model: this.config.model,
                modelCalls: m.modelCalls,
                inputTokens: m.inputTokens,
                outputTokens: m.outputTokens,
                estimatedCostUsd: Number(cost.toFixed(5)),
                avgTurnLatencyMs: lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : null,
                fallbacks: m.fallbacks,
              }
            : null,
      };
      return session.report;
    } finally {
      session.busy = false;
    }
  }

  reset(sessionId: string) {
    return { deleted: this.store.delete(sessionId) };
  }
}
