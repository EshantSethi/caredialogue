import type { Act, Evidence, FeedbackDraft, Rating } from "../domain/types.js";
import type { FeedbackInput, TurnLogEntry } from "../engine/types.js";
import { excerpt, sessionFacts, type SessionFacts } from "./analysis.js";

/**
 * Rule-based feedback. Used in demo mode, and as the fallback in live mode if
 * the model is unavailable. Every quote is an exact excerpt of a student turn.
 */

const ev = (t: TurnLogEntry | undefined, effect: Evidence["effect"], why: string): Evidence[] =>
  t ? [{ turn: t.studentTurn, quote: excerpt(t.text), effect, why }] : [];

const SUGGESTIONS: Partial<Record<Act, string>> = {
  rushed: "There's no rush, Margaret. Would now suit you, or would later be better?",
  pressured: "It's completely your choice. Could I tell you what might make it more comfortable?",
  coerced_or_threatened: "I'm sorry, I didn't mean to push you. It's your decision — what would help you feel ready?",
  dismissed_concern: "That sounds like a real worry. Can you tell me more about what bothers you?",
  patronising: "Margaret, I'd really value your view — how would you like to do this?",
  ignored_refusal: "Okay, you've said not today, and that's fine. Shall I check back with you later?",
};

function rate(score: number): Rating {
  return score >= 2 ? "Strong" : score >= 1 ? "Effective" : "Developing";
}

export function buildDeterministicFeedback(input: FeedbackInput): FeedbackDraft {
  const f = sessionFacts(input.turnLog);
  const has = (a: Act) => f.count(a) > 0;
  const consent = input.memory.consent.status;

  if (f.turns === 0) {
    return {
      overall_summary: "The session ended before you spoke with Margaret, so there is nothing to give feedback on yet.",
      communication: { rating: "Developing", summary: "No conversation took place.", evidence: [] },
      consent_autonomy: { rating: "Developing", summary: "No conversation took place.", evidence: [] },
      dignity_respect: { rating: "Developing", summary: "No conversation took place.", evidence: [] },
      empathy_listening: { rating: "Developing", summary: "No conversation took place.", evidence: [] },
      strengths: [],
      improvements: ["Start by introducing yourself and asking Margaret how she is feeling this morning."],
      alternative_phrases: [],
      reflection_question: "How would you like to be approached if someone needed to help you with personal care?",
    };
  }

  const harmPenalty = f.unrepairedHarm ? 1 : 0;
  const communicationScore =
    Number(has("offered_choice") || has("explained_purpose")) + Number(has("introduced_self") || has("personalised") || has("checked_understanding")) - harmPenalty;
  const consentScore = Number(has("asked_consent") || has("offered_choice")) + Number(has("respected_refusal") || consent === "given" || consent === "given_alternative") - (f.coercive ? 2 : harmPenalty);
  const dignityScore = 1 + Number(has("personalised") || has("reassured")) - (has("patronising") || f.coercive ? 2 : harmPenalty);
  const empathyScore = Number(has("acknowledged_concern")) + Number(has("checked_understanding")) - Number(has("dismissed_concern") && f.unrepairedHarm);

  const firstNegative = f.negativeTurns[0];
  const negWhy = "Pressure or hurrying made Margaret more reluctant and undermined her sense of control.";

  const strengths: string[] = [];
  if (has("acknowledged_concern")) strengths.push("You acknowledged Margaret's worries instead of brushing them aside.");
  if (has("offered_choice")) strengths.push("You offered Margaret real choices, which supports her autonomy.");
  if (has("asked_consent")) strengths.push("You asked for Margaret's agreement rather than assuming it.");
  if (has("respected_refusal")) strengths.push("You accepted Margaret's 'no' gracefully — a core part of consent.");
  if (f.repaired) strengths.push("You recognised when the conversation went wrong and repaired it with an apology.");
  if (has("reassured")) strengths.push("You gave concrete reassurance about warmth, safety or privacy.");

  const improvements: string[] = [];
  if (f.negativeTurns.length) improvements.push("Slow down: avoid time pressure or insistence, especially after Margaret hesitates.");
  if (!has("acknowledged_concern")) improvements.push("Name and validate Margaret's worries before suggesting solutions.");
  if (!has("asked_consent")) improvements.push("Ask clearly whether Margaret is willing, in a way she can comfortably say no to.");
  if (!has("offered_choice")) improvements.push("Offer options — a different time, a wash at the sink, or doing parts herself.");
  if (!has("checked_understanding")) improvements.push("Ask open questions about what would make Margaret more comfortable.");

  const outcome =
    consent === "given"
      ? "Margaret agreed to a shower."
      : consent === "given_alternative"
        ? "Margaret chose an alternative that suited her."
        : consent === "declined"
          ? has("respected_refusal")
            ? "Margaret declined, and you respected her decision."
            : "Margaret declined."
          : "No decision was reached.";

  const summary = [
    outcome,
    f.negativeTurns.length && !f.repaired
      ? "At times the conversation felt pressured, which made Margaret less willing to engage."
      : f.repaired
        ? "After a difficult moment, you changed your approach and rebuilt some trust."
        : "Your approach was calm and respectful overall.",
    f.turns < 3 ? "This was a short session, so the feedback is based on limited evidence." : "",
  ]
    .filter(Boolean)
    .join(" ");

  const alternative_phrases = f.negativeTurns.slice(0, 3).flatMap((t) => {
    const act = t.acts.find((a) => SUGGESTIONS[a]);
    return act ? [{ turn: t.studentTurn, original: excerpt(t.text), suggestion: SUGGESTIONS[act]! }] : [];
  });

  return {
    overall_summary: summary,
    communication: {
      rating: rate(communicationScore),
      summary: f.negativeTurns.length ? "Some moments were hurried or directive, which made the conversation harder." : "You communicated clearly and at Margaret's pace.",
      evidence: [
        ...ev(f.firstTurnWith("offered_choice") ?? f.firstTurnWith("explained_purpose"), "helped", "Explaining and offering options helped Margaret feel involved."),
        ...ev(f.firstTurnWith("rushed"), "hindered", negWhy),
      ].slice(0, 2),
    },
    consent_autonomy: {
      rating: rate(consentScore),
      summary: f.coercive
        ? "Margaret's refusal was overridden or she was pressured; consent must always be freely given."
        : has("asked_consent") || has("respected_refusal")
          ? "You treated the decision as Margaret's to make."
          : "Consent was not explicitly sought during the conversation.",
      evidence: [
        ...ev(f.firstTurnWith("asked_consent") ?? f.firstTurnWith("respected_refusal"), "helped", "Asking, and accepting the answer, keeps the decision with Margaret."),
        ...ev(f.firstTurnWith("coerced_or_threatened") ?? f.firstTurnWith("ignored_refusal") ?? f.firstTurnWith("pressured"), "hindered", "Pressure removes Margaret's free choice."),
      ].slice(0, 2),
    },
    dignity_respect: {
      rating: rate(dignityScore),
      summary: has("patronising") || f.coercive ? "Some language did not respect Margaret as a capable adult." : "You spoke to Margaret as a capable adult with her own preferences.",
      evidence: [
        ...ev(f.firstTurnWith("personalised") ?? f.firstTurnWith("reassured"), "helped", "Personal and reassuring language protects Margaret's dignity."),
        ...ev(f.firstTurnWith("patronising") ?? firstNegative, "hindered", "This risked making Margaret feel managed rather than respected."),
      ].slice(0, 2),
    },
    empathy_listening: {
      rating: rate(empathyScore),
      summary: has("acknowledged_concern") ? "You listened to Margaret's concerns and responded to them." : "Margaret's concerns could have been explored and acknowledged more.",
      evidence: [
        ...ev(f.firstTurnWith("acknowledged_concern") ?? f.firstTurnWith("checked_understanding"), "helped", "Showing you heard her worry builds trust."),
        ...ev(f.firstTurnWith("dismissed_concern"), "hindered", "Dismissing a worry tells Margaret it doesn't matter."),
      ].slice(0, 2),
    },
    strengths: strengths.slice(0, 3),
    improvements: improvements.slice(0, 3),
    alternative_phrases,
    reflection_question: f.coercive
      ? "When Margaret said no, what made it feel necessary to keep pushing — and what else could you have done?"
      : "If Margaret still declines tomorrow, how would you balance her right to choose with her personal-care needs?",
  };
}

export type { SessionFacts };
