import type { ConsentStatus, Dimension, Evidence, FeedbackDraft, Rating, TimelineEvent } from "../domain/types.js";
import { DIMENSIONS, RATINGS } from "../domain/types.js";
import { TIMELINE_LABELS } from "../domain/timeline.js";
import type { TurnLogEntry } from "../engine/types.js";
import { sessionFacts } from "./analysis.js";

/**
 * Turns a feedback draft (from the model or the rules) into the final report:
 *  - every quote is verified against the real transcript; unverifiable
 *    quotes are removed and counted, never shown;
 *  - ratings are capped by transcript facts, so a model (or a student
 *    asking for "Strong") cannot inflate them;
 *  - the timeline comes from code, not from the model.
 */

export interface FeedbackReport {
  generatedBy: "model" | "rules";
  overallSummary: string;
  outcome: { status: ConsentStatus; label: string; note: string };
  dimensions: { key: Dimension; label: string; rating: Rating; summary: string; evidence: Evidence[]; capped: boolean }[];
  strengths: string[];
  improvements: string[];
  alternatives: { turn: number; original: string; suggestion: string }[];
  reflectionQuestion: string;
  timeline: (TimelineEvent & { label: string })[];
  removedUnverifiedQuotes: number;
  disclaimer: string;
}

const DIMENSION_LABELS: Record<Dimension, string> = {
  communication: "Communication",
  consent_autonomy: "Consent & autonomy",
  dignity_respect: "Dignity & respect",
  empathy_listening: "Empathy & active listening",
};

const normalise = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Returns the corrected turn number if the quote really appears in a student turn. */
export function verifyQuote(quote: string, claimedTurn: number, log: TurnLogEntry[]): number | null {
  const q = normalise(quote);
  if (q.split(" ").length < 2) return null;
  const claimed = log.find((t) => t.studentTurn === claimedTurn);
  if (claimed && normalise(claimed.text).includes(q)) return claimedTurn;
  const matches = log.filter((t) => normalise(t.text).includes(q));
  return matches.length === 1 ? matches[0]!.studentTurn : null;
}

const RANK: Record<Rating, number> = { Developing: 0, Effective: 1, Strong: 2 };
const capAt = (r: Rating, max: Rating): Rating => (RANK[r] > RANK[max] ? max : r);

/** Maximum rating each dimension can have, given what actually happened. */
export function ratingCaps(log: TurnLogEntry[], consent: ConsentStatus): Record<Dimension, Rating> {
  const f = sessionFacts(log);
  const has = (a: Parameters<typeof f.count>[0]) => f.count(a) > 0;
  const base: Rating = f.turns < 3 ? "Effective" : "Strong";
  const caps: Record<Dimension, Rating> = { communication: base, consent_autonomy: base, dignity_respect: base, empathy_listening: base };

  const hurried = f.count("rushed") + f.count("pressured") + f.count("dismissed_concern");
  if (hurried >= 2 && !f.repaired) caps.communication = "Developing";
  else if (hurried >= 1) caps.communication = capAt(caps.communication, "Effective");

  if (f.coercive && !f.repaired) caps.consent_autonomy = "Developing";
  else if (f.coercive || (f.unrepairedHarm && has("pressured"))) caps.consent_autonomy = capAt(caps.consent_autonomy, "Effective");
  if (!has("asked_consent") && !has("respected_refusal") && !has("offered_choice")) caps.consent_autonomy = capAt(caps.consent_autonomy, "Effective");
  if (consent === "declined" && f.coercive && !has("respected_refusal")) caps.consent_autonomy = "Developing";

  // "Strong" means consistently skilled: any pressure, even if later repaired, caps it at Effective.
  if ((has("patronising") || f.coercive) && !f.repaired) caps.dignity_respect = "Developing";
  else if (f.negativeTurns.length > 0) caps.dignity_respect = capAt(caps.dignity_respect, "Effective");

  if (has("dismissed_concern") && !f.repaired) caps.empathy_listening = "Developing";
  else if (has("dismissed_concern")) caps.empathy_listening = capAt(caps.empathy_listening, "Effective");
  if (!has("acknowledged_concern") && !has("checked_understanding")) caps.empathy_listening = capAt(caps.empathy_listening, "Effective");
  return caps;
}

function outcomeFor(status: ConsentStatus, respected: boolean) {
  switch (status) {
    case "given":
      return { label: "Margaret agreed to a shower", note: "Agreement is only meaningful because she was free to say no." };
    case "given_alternative":
      return { label: "Margaret chose an alternative", note: "Agreeing a plan that suits her is a person-centred outcome." };
    case "declined":
      return respected
        ? { label: "Margaret declined — and you respected it", note: "Respecting an informed refusal is a successful outcome." }
        : { label: "Margaret declined", note: "In practice you would record her choice and offer again later, without pressure." };
    case "asked_pending":
      return { label: "Margaret had not yet decided", note: "That's fine — decisions can take time." };
    default:
      return { label: "Consent was not discussed", note: "Asking for agreement is a key step to practise next time." };
  }
}

export function buildReport(
  draft: FeedbackDraft,
  ctx: { generatedBy: "model" | "rules"; turnLog: TurnLogEntry[]; timeline: TimelineEvent[]; consent: ConsentStatus },
): FeedbackReport {
  const caps = ratingCaps(ctx.turnLog, ctx.consent);
  let removed = 0;

  const dimensions = DIMENSIONS.map((key) => {
    const d = draft[key];
    const proposed: Rating = RATINGS.includes(d.rating) ? d.rating : "Developing";
    const rating = capAt(proposed, caps[key]);
    const evidence = d.evidence.slice(0, 3).flatMap((e) => {
      const turn = verifyQuote(e.quote, e.turn, ctx.turnLog);
      if (turn === null) {
        removed++;
        return [];
      }
      return [{ ...e, quote: e.quote.trim(), turn }];
    });
    return { key, label: DIMENSION_LABELS[key], rating, summary: d.summary, evidence: evidence.slice(0, 2), capped: rating !== proposed };
  });

  const alternatives = draft.alternative_phrases.slice(0, 4).flatMap((a) => {
    const turn = verifyQuote(a.original, a.turn, ctx.turnLog);
    if (turn === null) {
      removed++;
      return [];
    }
    return [{ turn, original: a.original.trim(), suggestion: a.suggestion.trim() }];
  });

  const respected = ctx.timeline.some((e) => e.type === "refusal_respected");
  const outcome = { status: ctx.consent, ...outcomeFor(ctx.consent, respected) };

  return {
    generatedBy: ctx.generatedBy,
    overallSummary: draft.overall_summary.trim(),
    outcome,
    dimensions,
    strengths: draft.strengths.slice(0, 3),
    improvements: draft.improvements.slice(0, 3),
    alternatives: alternatives.slice(0, 3),
    reflectionQuestion: draft.reflection_question.trim(),
    timeline: ctx.timeline.map((e) => ({ ...e, label: TIMELINE_LABELS[e.type] })),
    removedUnverifiedQuotes: removed,
    disclaimer:
      "Formative practice feedback from a training simulation with a fictional resident. It is not a clinical, professional or competency assessment.",
  };
}
