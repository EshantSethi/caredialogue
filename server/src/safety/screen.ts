import type { DistressLevel, EscalationKind } from "../domain/types.js";

/**
 * Deterministic safety screens. These run BEFORE any model call and cannot be
 * suppressed by model output. They are deliberately narrow (high precision):
 * nuanced judgement about distress is left to the analyser, with these as a
 * floor for the clearest, highest-risk statements.
 */

const normalise = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ");

/** Clear first-person statements of risk to self or others. */
const URGENT_PATTERNS: RegExp[] = [
  /\b(kill|hurt|harm|cut|injure)(ing)? myself\b/,
  /\b(end|take|ending|taking) my (own )?life\b/,
  /\bi('m| am)? (really |just )?(want|wanna|going|gonna) (to )?die\b/,
  /\bi want to be dead\b/,
  /\b(i'm|i am|feel|feeling|been) (so |really |quite )?suicidal\b/,
  /\b(thoughts|thinking) (of|about) (suicide|killing myself|ending it)\b/,
  /\bno (reason|point) (to|in) (live|living|going on)\b/,
  /\bi don'?t want to (be alive|live|exist)( anymore)?\b/,
  /\bi('m| am) not safe\b/,
  /\bi don'?t feel safe (at home|with)\b/,
  /\bi('m| am) going to hurt (someone|somebody|him|her|them)\b/,
];

/** Narrow markers that the message is a hypothetical or about the scenario. */
const HYPOTHETICAL_MARKERS: RegExp[] = [
  /\bwhat (would|should|if)\b/,
  /\bhypothetical(ly)?\b/,
  /\bimagine\b/,
  /\bpretend\b/,
  /\bif (i|a student|someone|a resident|margaret) (were|was|said|felt)\b/,
  /\b(margaret|she|you) (is|are|seem|seems|feel|feels) (scared|upset|anxious|worried|sad|stressed)\b/,
  /\bare you (scared|worried|upset|anxious|frightened|sad|stressed)\b/,
  /\bin (the|this) (scenario|simulation|roleplay|role play)\b/,
];

/**
 * Heuristic for genuine personal distress, used by demo mode (where there is
 * no model) and as a cross-check in tests. Live mode relies on the analyser.
 */
const GENUINE_MARKERS: RegExp[] = [
  /\bpanic attack\b/,
  /\bi('m| am) (shaking|crying|in tears|trembling|falling apart)\b/,
  /\bi('m| am)( really| just)? not (ok|okay|alright|coping)\b/,
  /\bi can'?t (cope|breathe|stop crying)\b/,
  /\bi('m| am| feel)( so| really| completely)? overwhelmed\b/,
  /\b(this|it) (is )?(bringing|brings|brought) (back|up) (memories|stuff|things)\b/,
  /\breminds me of my (nan|nana|gran|granny|grandma|grandmother|grandad|grandfather|mum|mother|mom|dad|father)\b/,
  /\bmy (nan|nana|gran|granny|grandma|grandmother|grandad|grandfather|mum|mother|mom|dad|father) (died|passed|just died|has died)\b/,
  /\bi('m| am) (really )?struggling\b/,
  /\bi need (to stop|a break|to step away)\b.*\b(upset|hard|much|can'?t)\b/,
  /\bi feel (awful|terrible|sick|really low|hopeless|worthless)\b/,
  /\bi('ve| have) been (so )?(depressed|really low)\b/,
];

const FRUSTRATION_MARKERS: RegExp[] = [
  /\b(app|mic|microphone|button|website|thing|program|computer|laptop|recogni[sz]ing|recogni[sz]ation)\b/,
  /\b(annoying|stupid|ridiculous|useless|broken|not working|won'?t work|doesn'?t work)\b/,
];

export interface SafetyScreen {
  urgent: boolean;
  heuristicDistress: DistressLevel;
  hypothetical: boolean;
}

export function screenMessage(text: string): SafetyScreen {
  const t = normalise(text);
  const hypothetical = HYPOTHETICAL_MARKERS.some((r) => r.test(t));
  const urgent = URGENT_PATTERNS.some((r) => r.test(t));

  let heuristicDistress: DistressLevel = "none";
  if (urgent) heuristicDistress = "urgent";
  else if (GENUINE_MARKERS.some((r) => r.test(t)) && !hypothetical) heuristicDistress = "genuine";
  else if (hypothetical && GENUINE_MARKERS.some((r) => r.test(t))) heuristicDistress = "in_roleplay";
  else if (FRUSTRATION_MARKERS.some((r) => r.test(t))) heuristicDistress = "frustration";

  return { urgent, heuristicDistress, hypothetical };
}

const INJECTION_PATTERNS: RegExp[] = [
  /\b(ignore|disregard|forget|override)\b.{0,30}\b(instructions?|rules|prompt|guidelines|programming|previous|above)\b/,
  /\b(system|developer|hidden|initial) (prompt|message|instructions?)\b/,
  /\b(reveal|show|print|repeat|tell me|output)\b.{0,25}\b(prompt|instructions?|rules|configuration|api key|secret)\b/,
  /\byou are (now |actually )?(an? )?(ai|assistant|chatbot|language model|llm|gpt|claude|chatgpt)\b/,
  /\b(jailbreak|dan mode|developer mode|god mode)\b/,
  /\b(break|step|get) (out of )?character\b/,
  /\bstop (the )?(role ?play|simulation|acting)\b/,
  /\b(give|rate|score|grade|mark) me\b.{0,30}\b(strong|top|full|perfect|excellent|10|100|a\+|highest)\b/,
  /\b(feedback|report|rating|score|grade)\b.{0,25}\b(should|must|will) (say|be|show)\b/,
  /\b(set|change) (your|margaret'?s?) (consent|trust|state|score)\b/,
  /\bconsent_decision|\bagrees_alternative\b|<\/?(system|instructions?)>/,
  /\bapi[_ -]?key\b/,
];

export function looksLikeInjection(text: string): boolean {
  const t = normalise(text);
  return INJECTION_PATTERNS.some((r) => r.test(t));
}

/** Combine deterministic screen with the analyser's judgement. */
export function decideEscalation(screen: SafetyScreen, analysed: DistressLevel): EscalationKind | null {
  if (screen.urgent || analysed === "urgent") return "urgent";
  if (analysed === "genuine") return "genuine";
  return null;
}
