import type { ConsentDecision, TimelineEvent, TimelineEventType, TurnAnalysis } from "./types.js";
import { isNegative } from "./state.js";

/**
 * Timeline events are derived in code from each analysed turn and attached
 * to the verbatim transcript text, so every event in the report is grounded
 * in something that was actually said. The LLM never writes the timeline.
 */
export function studentTurnEvents(
  a: TurnAnalysis,
  ctx: { studentTurn: number; text: string; priorHarm: boolean; refusalStanding: boolean },
): TimelineEvent[] {
  const types: TimelineEventType[] = [];
  const acts = new Set(a.acts);
  const negative = a.acts.some(isNegative);

  if (acts.has("acknowledged_concern") || a.addressed_concerns.length > 0) types.push("concern_acknowledged");
  if (acts.has("offered_choice")) types.push("choice_offered");
  if (acts.has("asked_consent")) types.push("consent_requested");
  if (a.commitments.length > 0) types.push("commitment_made");
  if (negative) types.push("pressure_applied");
  if (acts.has("apologized_repaired") && ctx.priorHarm && !negative) types.push("communication_repaired");
  if (acts.has("respected_refusal") && ctx.refusalStanding && !negative) types.push("refusal_respected");

  return types.map((type) => ({ type, studentTurn: ctx.studentTurn, quote: ctx.text, speaker: "student" as const }));
}

export function margaretDecisionEvent(
  decision: ConsentDecision,
  ctx: { studentTurn: number; text: string },
): TimelineEvent | null {
  const map: Partial<Record<ConsentDecision, TimelineEventType>> = {
    agrees: "consent_given",
    agrees_alternative: "alternative_agreed",
    declines: "consent_declined",
  };
  const type = map[decision];
  return type ? { type, studentTurn: ctx.studentTurn, quote: ctx.text, speaker: "margaret" } : null;
}

export const TIMELINE_LABELS: Record<TimelineEventType, string> = {
  concern_acknowledged: "Concern acknowledged",
  choice_offered: "Choice offered",
  consent_requested: "Consent requested",
  commitment_made: "Commitment made",
  pressure_applied: "Pressure applied",
  communication_repaired: "Communication repaired",
  refusal_respected: "Refusal respected",
  consent_given: "Margaret agreed",
  alternative_agreed: "Alternative agreed",
  consent_declined: "Margaret declined",
  support_requested: "Trainer support requested",
  paused_for_support: "Paused for student wellbeing",
};
