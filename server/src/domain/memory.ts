import { CONCERNS } from "./types.js";
import type { Concern, ConsentDecision, ConsentStatus, MargaretReply, TurnAnalysis } from "./types.js";
import { CONCERN_LABELS } from "./persona.js";

/**
 * Compact structured memory. Recent dialogue is sent verbatim (bounded), but
 * the facts that matter most — concerns, promises, choices and consent —
 * live here so they survive however long the session gets.
 */
export interface ConversationMemory {
  studentName: string | null;
  concerns: Record<Concern, { status: "unraised" | "raised" | "addressed"; turn?: number }>;
  commitments: { text: string; turn: number }[];
  optionsOffered: { text: string; turn: number }[];
  preferences: string[];
  consent: {
    status: ConsentStatus;
    log: { turn: number; event: "asked" | ConsentDecision | "respected" | "overridden" }[];
  };
  consentEverInvited: boolean;
}

const MAX_LIST = 8;

export function createMemory(): ConversationMemory {
  const concerns = Object.fromEntries(CONCERNS.map((c) => [c, { status: "unraised" as const }])) as ConversationMemory["concerns"];
  return {
    studentName: null,
    concerns,
    commitments: [],
    optionsOffered: [],
    preferences: [],
    consent: { status: "not_asked", log: [] },
    consentEverInvited: false,
  };
}

const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);

function pushBounded<T>(list: T[], item: T): T[] {
  return [...list, item].slice(-MAX_LIST);
}

/** Record what the student did this turn (before Margaret replies). */
export function rememberStudentTurn(mem: ConversationMemory, a: TurnAnalysis, turn: number): ConversationMemory {
  const next: ConversationMemory = structuredClone(mem);
  const name = clean(a.student_name, 30);
  if (name && /^[\p{L}' -]+$/u.test(name)) next.studentName = name;

  for (const c of new Set(a.addressed_concerns)) next.concerns[c] = { status: "addressed", turn };
  for (const text of a.commitments.slice(0, 3)) {
    const t = clean(text, 80);
    if (t) next.commitments = pushBounded(next.commitments, { text: t, turn });
  }
  for (const text of a.options_offered.slice(0, 3)) {
    const t = clean(text, 80);
    if (t) next.optionsOffered = pushBounded(next.optionsOffered, { text: t, turn });
  }

  if (a.acts.includes("asked_consent") || a.acts.includes("offered_choice")) next.consentEverInvited = true;
  if (a.acts.includes("asked_consent")) {
    next.consent.log.push({ turn, event: "asked" });
    // A fresh ask after a refusal leaves the refusal standing until Margaret changes her mind.
    if (next.consent.status === "not_asked") next.consent.status = "asked_pending";
  }
  if (next.consent.status === "declined") {
    if (a.acts.includes("respected_refusal")) next.consent.log.push({ turn, event: "respected" });
    if (a.acts.includes("ignored_refusal") || a.acts.includes("coerced_or_threatened")) {
      next.consent.log.push({ turn, event: "overridden" });
    }
  }
  return next;
}

/** Record what Margaret said (after the consent gate has been enforced). */
export function rememberMargaretReply(mem: ConversationMemory, r: MargaretReply, turn: number): ConversationMemory {
  const next: ConversationMemory = structuredClone(mem);
  for (const c of new Set(r.raised_concerns)) {
    if (next.concerns[c].status === "unraised") next.concerns[c] = { status: "raised", turn };
  }
  const pref = clean(r.new_preference, 80);
  if (pref && !next.preferences.includes(pref)) next.preferences = [...next.preferences, pref].slice(-6);

  const statusFor: Partial<Record<ConsentDecision, ConsentStatus>> = {
    agrees: "given",
    agrees_alternative: "given_alternative",
    declines: "declined",
  };
  const status = statusFor[r.consent_decision];
  if (status) {
    next.consent.status = status;
    next.consent.log.push({ turn, event: r.consent_decision });
  }
  return next;
}

export function openConcernCount(mem: ConversationMemory): number {
  return Object.values(mem.concerns).filter((c) => c.status === "raised").length;
}

/** Render memory as plain notes for Margaret's prompt (her "recollection"). */
export function memoryNotes(mem: ConversationMemory): string {
  const lines: string[] = [];
  lines.push(mem.studentName ? `The student introduced themselves as ${mem.studentName}.` : "The student has not told you their name.");
  const raised = (Object.keys(mem.concerns) as Concern[]).filter((c) => mem.concerns[c].status === "raised");
  const addressed = (Object.keys(mem.concerns) as Concern[]).filter((c) => mem.concerns[c].status === "addressed");
  if (raised.length) lines.push(`Worries you have mentioned that are NOT yet resolved: ${raised.map((c) => CONCERN_LABELS[c]).join("; ")}.`);
  if (addressed.length) lines.push(`Worries the student has responded to: ${addressed.map((c) => CONCERN_LABELS[c]).join("; ")}.`);
  if (mem.commitments.length) lines.push(`Promises the student made: ${mem.commitments.map((c) => `"${c.text}" (turn ${c.turn})`).join("; ")}.`);
  if (mem.optionsOffered.length) lines.push(`Choices the student offered: ${mem.optionsOffered.map((o) => o.text).join("; ")}.`);
  if (mem.preferences.length) lines.push(`Preferences you have told them: ${mem.preferences.join("; ")}.`);
  const consentText: Record<ConsentStatus, string> = {
    not_asked: "The student has not yet asked for your agreement.",
    asked_pending: "The student has asked whether you'd agree; you have not decided.",
    given: "You have agreed to the shower.",
    given_alternative: "You have agreed to an alternative rather than a shower now.",
    declined: "You have said no for now.",
  };
  lines.push(consentText[mem.consent.status]);
  return lines.join("\n");
}
