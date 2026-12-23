import { randomUUID } from "node:crypto";
import type { BehaviourState } from "./domain/state.js";
import { INITIAL_STATE } from "./domain/state.js";
import type { ConversationMemory } from "./domain/memory.js";
import { createMemory } from "./domain/memory.js";
import type { EscalationKind, SessionStatus, TimelineEvent, TranscriptEntry } from "./domain/types.js";
import type { TurnLogEntry } from "./engine/types.js";
import type { FeedbackReport } from "./feedback/report.js";

export interface SessionMetrics {
  inputTokens: number;
  outputTokens: number;
  modelCalls: number;
  turnLatenciesMs: number[];
  fallbacks: number;
  gateCorrections: number;
}

export interface Session {
  id: string;
  createdAt: number;
  lastActiveAt: number;
  status: SessionStatus;
  escalation: { kind: EscalationKind; at: number } | null;
  transcript: TranscriptEntry[];
  state: BehaviourState;
  memory: ConversationMemory;
  timeline: TimelineEvent[];
  turnLog: TurnLogEntry[];
  studentTurns: number;
  busy: boolean;
  /** Responses keyed by client turn id, so a double-submit is answered once. */
  recentResponses: Map<string, unknown>;
  metrics: SessionMetrics;
  report: (FeedbackReport & Record<string, unknown>) | null;
}

/**
 * In-memory, per-process session store. Nothing is written to disk; sessions
 * expire after a period of inactivity and are deleted on reset.
 */
export class SessionStore {
  private readonly sessions = new Map<string, Session>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxSessions: number,
    private readonly now: () => number = Date.now,
  ) {}

  create(): Session {
    this.sweep();
    if (this.sessions.size >= this.maxSessions) {
      const oldest = [...this.sessions.values()].sort((a, b) => a.lastActiveAt - b.lastActiveAt)[0];
      if (oldest) this.sessions.delete(oldest.id);
    }
    const t = this.now();
    const session: Session = {
      id: randomUUID(),
      createdAt: t,
      lastActiveAt: t,
      status: "active",
      escalation: null,
      transcript: [],
      state: { ...INITIAL_STATE },
      memory: createMemory(),
      timeline: [],
      turnLog: [],
      studentTurns: 0,
      busy: false,
      recentResponses: new Map(),
      metrics: { inputTokens: 0, outputTokens: 0, modelCalls: 0, turnLatenciesMs: [], fallbacks: 0, gateCorrections: 0 },
      report: null,
    };
    this.sessions.set(session.id, session);
    return session;
  }

  get(id: string): Session | undefined {
    const s = this.sessions.get(id);
    if (!s) return undefined;
    if (this.now() - s.lastActiveAt > this.ttlMs) {
      this.sessions.delete(id);
      return undefined;
    }
    s.lastActiveAt = this.now();
    return s;
  }

  delete(id: string): boolean {
    return this.sessions.delete(id);
  }

  sweep(): void {
    const t = this.now();
    for (const [id, s] of this.sessions) if (t - s.lastActiveAt > this.ttlMs) this.sessions.delete(id);
  }

  get size(): number {
    return this.sessions.size;
  }
}
