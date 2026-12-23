import type { Usage } from "../llm/provider.js";
import type { ConsentGate, Stance } from "../domain/state.js";
import type { ConversationMemory } from "../domain/memory.js";
import type { Act, FeedbackDraft, MargaretReply, TimelineEvent, TranscriptEntry, TurnAnalysis } from "../domain/types.js";

export interface EngineResult<T> {
  data: T;
  usage?: Usage;
  latencyMs: number;
}

export interface AnalysisInput {
  studentText: string;
  /** Recent transcript, NOT including the new student message. */
  recent: TranscriptEntry[];
  memoryNotes: string;
}

export interface ReplyInput {
  /** Recent transcript INCLUDING the new student message as the last entry. */
  recent: TranscriptEntry[];
  analysis: TurnAnalysis;
  memory: ConversationMemory;
  memoryNotes: string;
  stance: Stance;
  gate: ConsentGate;
  lapseAllowed: boolean;
  injectionSuspected: boolean;
  /** True if the student has applied pressure earlier in the session. */
  priorHarm: boolean;
  studentTurn: number;
}

export interface TurnLogEntry {
  studentTurn: number;
  text: string;
  acts: Act[];
}

export interface FeedbackInput {
  transcript: TranscriptEntry[];
  timeline: TimelineEvent[];
  turnLog: TurnLogEntry[];
  memory: ConversationMemory;
}

/**
 * The orchestrator talks to this interface only. `LlmEngine` uses a model
 * provider; `DemoEngine` is deterministic and clearly labelled as demo mode.
 */
export interface SimulationEngine {
  readonly mode: "live" | "demo";
  analyzeTurn(input: AnalysisInput): Promise<EngineResult<TurnAnalysis>>;
  generateReply(input: ReplyInput): Promise<EngineResult<MargaretReply>>;
  generateFeedback(input: FeedbackInput): Promise<EngineResult<FeedbackDraft>>;
}
