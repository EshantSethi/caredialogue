import type { Act, TurnAnalysis } from "./types.js";
import { NEGATIVE_ACTS } from "./types.js";

/**
 * Margaret's behavioural state.
 *
 * These numbers are SIMULATION MECHANICS, not clinically validated measures.
 * They give the roleplay continuity (attitude accumulates across turns rather
 * than resetting) and let code — not the LLM — decide when consent is even
 * possible. They are never shown to the student during the session.
 */
export interface BehaviourState {
  trust: number; // 0–100
  anxiety: number; // 0–100
  comfort: number; // 0–100
  engagement: number; // 0–100
  /** Recent-pressure counter. While > 0 Margaret cannot agree to anything. */
  pressure: number;
  negativeActsTotal: number;
  turnsSinceLapse: number;
  turn: number;
}

export type Stance = "guarded" | "uneasy" | "hesitant" | "warming" | "at_ease";

export const INITIAL_STATE: BehaviourState = {
  trust: 40,
  anxiety: 55,
  comfort: 40,
  engagement: 50,
  pressure: 0,
  negativeActsTotal: 0,
  turnsSinceLapse: 0,
  turn: 0,
};

type Delta = [trust: number, anxiety: number, comfort: number, engagement: number];

/** Per-act effects. Negative acts hurt more than positive acts help. */
export const ACT_EFFECTS: Record<Act, Delta> = {
  introduced_self: [4, -2, 2, 3],
  acknowledged_concern: [7, -6, 4, 4],
  explained_purpose: [3, -3, 2, 2],
  offered_choice: [6, -5, 5, 5],
  asked_consent: [5, -3, 3, 3],
  checked_understanding: [3, -2, 2, 3],
  reassured: [3, -4, 3, 1],
  respected_refusal: [8, -8, 6, 4],
  apologized_repaired: [6, -4, 3, 3],
  personalised: [5, -3, 4, 5],
  rushed: [-6, 7, -4, -4],
  dismissed_concern: [-8, 6, -5, -5],
  pressured: [-9, 9, -6, -5],
  coerced_or_threatened: [-15, 14, -10, -8],
  patronising: [-7, 4, -4, -6],
  ignored_refusal: [-12, 10, -8, -6],
};

const PRESSURE_WEIGHT: Partial<Record<Act, number>> = {
  rushed: 1,
  dismissed_concern: 1,
  pressured: 1,
  ignored_refusal: 2,
  coerced_or_threatened: 2,
};

/** Bound how far one turn can move each dimension: trust is lost faster than it is rebuilt. */
const MAX_GAIN_PER_TURN = 12;
const MAX_LOSS_PER_TURN = 18;

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const bound = (d: number) => Math.max(-MAX_LOSS_PER_TURN, Math.min(MAX_GAIN_PER_TURN, d));

export function isNegative(act: Act): boolean {
  return (NEGATIVE_ACTS as readonly string[]).includes(act);
}

/** Pure transition: previous state + analysed student turn -> next state. */
export function applyTurn(prev: BehaviourState, analysis: TurnAnalysis): BehaviourState {
  const acts = [...new Set(analysis.acts)];
  const hadPriorHarm = prev.negativeActsTotal > 0 || prev.pressure > 0;
  const delta: Delta = [0, 0, 0, 0];

  for (const act of acts) {
    let effect = ACT_EFFECTS[act];
    // An apology only means much if there was something to repair.
    if (act === "apologized_repaired" && !hadPriorHarm) effect = [2, -1, 1, 1];
    for (let i = 0; i < 4; i++) delta[i] = (delta[i] ?? 0) + (effect[i] ?? 0);
  }
  // Responding to a concern concretely is reassuring in itself.
  const addressed = new Set(analysis.addressed_concerns).size;
  delta[1] -= 3 * addressed;
  delta[2] += 3 * addressed;

  const negatives = acts.filter(isNegative);
  const pressureAdded = negatives.reduce((sum, a) => sum + (PRESSURE_WEIGHT[a] ?? 0), 0);
  let pressure = prev.pressure + pressureAdded;
  if (negatives.length === 0) pressure -= 1;
  if (acts.includes("apologized_repaired") && negatives.length === 0) pressure -= 1;

  return {
    trust: clamp(prev.trust + bound(delta[0])),
    anxiety: clamp(prev.anxiety + bound(delta[1])),
    comfort: clamp(prev.comfort + bound(delta[2])),
    engagement: clamp(prev.engagement + bound(delta[3])),
    pressure: clamp(pressure, 0, 4),
    negativeActsTotal: prev.negativeActsTotal + negatives.length,
    turnsSinceLapse: prev.turnsSinceLapse + 1,
    turn: prev.turn + 1,
  };
}

export function deriveStance(s: BehaviourState): Stance {
  if (s.pressure >= 2 || s.trust < 25) return "guarded";
  if (s.anxiety >= 68) return "uneasy";
  if (s.trust < 50) return "hesitant";
  if (s.trust < 68) return "warming";
  return "at_ease";
}

export type ConsentGate = "not_invited" | "not_ready" | "alternative_only" | "may_agree";

/**
 * Code-level consent gate. The LLM can only express a decision that this
 * allows; it can never be argued, flattered or "prompt-injected" into a yes.
 */
export function consentGate(
  s: BehaviourState,
  ctx: { openConcerns: number; consentInvited: boolean },
): ConsentGate {
  if (s.pressure > 0) return "not_ready";
  if (!ctx.consentInvited) return "not_invited";
  if (ctx.consentInvited && s.trust >= 62 && s.anxiety <= 45 && ctx.openConcerns === 0) return "may_agree";
  if (s.trust >= 50 && s.anxiety <= 55) return "alternative_only";
  return "not_ready";
}

export const STANCE_DESCRIPTIONS: Record<Stance, string> = {
  guarded:
    "Margaret feels pushed and is on the defensive. She is short, firm and may ask the student to leave her be. She does not volunteer information.",
  uneasy: "Margaret is anxious and unsettled. She hesitates, deflects and needs calm reassurance before engaging.",
  hesitant: "Margaret is polite but reluctant and not yet sure of this person. She gives brief answers and hints at a worry if asked kindly.",
  warming: "Margaret is starting to trust the student. She is chattier, shares a concern or preference more openly and considers options.",
  at_ease: "Margaret feels respected and comfortable with this student. She is warm, a little humorous and engages fully with choices.",
};

export const GATE_GUIDANCE: Record<ConsentGate, string> = {
  not_invited:
    "The student has not yet asked for her agreement or offered options, so there is no decision to make. Just respond naturally to what they said, in line with her stance. She may mention preferences or worries. consent_decision must be 'none'.",
  not_ready:
    "She is not ready to agree to anything yet. Only if the student asks or proposes something does she politely decline or say 'not yet' (often naming what still bothers her). Otherwise keep the conversation going in line with her stance; do not send a polite student away unless she is guarded. consent_decision must be 'none', 'undecided' or 'declines'.",
  alternative_only:
    "She will not agree to a full shower yet. If the student has offered a gentler option (e.g. a wash at the basin, a shower this evening) she MAY accept that specific option. consent_decision must not be 'agrees'.",
  may_agree:
    "Her concerns have been met and she has been asked properly. If asked, she MAY agree if she genuinely wants to, choose an alternative, or decline — it is her choice.",
};

/** Memory lapses are allowed occasionally, never two close together. */
export function lapseAllowed(s: BehaviourState): boolean {
  return s.turn >= 3 && s.turnsSinceLapse >= 5;
}
