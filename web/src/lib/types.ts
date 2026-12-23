/** Client-side mirrors of the server's public response shapes. */

export type Mode = "live" | "demo";
export type Speaker = "student" | "margaret" | "system";
export type Rating = "Developing" | "Effective" | "Strong";

export interface TranscriptEntry {
  id: string;
  speaker: Speaker;
  text: string;
  studentTurn?: number;
  inputMode?: "voice" | "text";
  fallback?: boolean;
  at: number;
}

export interface ScenarioInfo {
  mode: Mode;
  maxInputChars: number;
  /** "natural": server-side Gemini voice; "device": the browser's own voices. */
  voice?: "natural" | "device";
  profile: {
    name: string;
    age: number;
    room: string;
    background: string;
    personality: string;
    memory: string;
    preferences: string[];
    likelyConcerns: string[];
  };
  scenario: { title: string; setting: string; objective: string; estimatedMinutes: string };
}

export interface SupportMessage {
  kind: "genuine" | "urgent" | "manual";
  title: string;
  body: string[];
  allowResume: boolean;
}

export type TurnResponse =
  | { type: "reply"; student: TranscriptEntry; margaret: TranscriptEntry; status: string }
  | { type: "escalation"; student: TranscriptEntry; support: SupportMessage; status: string };

export interface Evidence {
  turn: number;
  quote: string;
  effect: "helped" | "hindered";
  why: string;
}

export interface TimelineItem {
  type: string;
  label: string;
  studentTurn: number;
  quote: string;
  speaker: Speaker;
}

export interface FeedbackReport {
  generatedBy: "model" | "rules";
  mode: Mode;
  overallSummary: string;
  outcome: { status: string; label: string; note: string };
  dimensions: { key: string; label: string; rating: Rating; summary: string; evidence: Evidence[]; capped: boolean }[];
  strengths: string[];
  improvements: string[];
  alternatives: { turn: number; original: string; suggestion: string }[];
  reflectionQuestion: string;
  timeline: TimelineItem[];
  removedUnverifiedQuotes: number;
  disclaimer: string;
  escalation: SupportMessage["kind"] | null;
  transcript: TranscriptEntry[];
  stats: { studentTurns: number; voiceTurns: number; durationSec: number };
  usage: {
    model: string;
    modelCalls: number;
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
    avgTurnLatencyMs: number | null;
    fallbacks: number;
  } | null;
}
