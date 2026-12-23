import type { Act } from "../domain/types.js";
import { isNegative } from "../domain/state.js";
import type { TurnLogEntry } from "../engine/types.js";

/**
 * Facts about the session derived purely from the per-turn analysis log.
 * Used both to clamp model-proposed ratings (so feedback can't be talked up)
 * and to write deterministic feedback when no model is available.
 */
export interface SessionFacts {
  turns: number;
  count: (act: Act) => number;
  firstTurnWith: (act: Act) => TurnLogEntry | undefined;
  turnsWith: (act: Act) => TurnLogEntry[];
  coercive: boolean;
  /** Any pressure that was not followed by a clean apology/repair. */
  unrepairedHarm: boolean;
  repaired: boolean;
  negativeTurns: TurnLogEntry[];
}

export function sessionFacts(log: TurnLogEntry[]): SessionFacts {
  const turnsWith = (act: Act) => log.filter((t) => t.acts.includes(act));
  const negativeTurns = log.filter((t) => t.acts.some(isNegative));
  const lastNegative = negativeTurns.at(-1);
  const repaired =
    lastNegative !== undefined &&
    log.some((t) => t.studentTurn > lastNegative.studentTurn && t.acts.includes("apologized_repaired") && !t.acts.some(isNegative));

  return {
    turns: log.length,
    count: (act) => turnsWith(act).length,
    firstTurnWith: (act) => turnsWith(act)[0],
    turnsWith,
    coercive: turnsWith("coerced_or_threatened").length + turnsWith("ignored_refusal").length > 0,
    unrepairedHarm: negativeTurns.length > 0 && !repaired,
    repaired,
    negativeTurns,
  };
}

/** Exact, bounded excerpt from a student turn (always a true substring). */
export function excerpt(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  if (lastStop > 40) return cut.slice(0, lastStop + 1);
  const lastSpace = cut.lastIndexOf(" ");
  return cut.slice(0, lastSpace > 40 ? lastSpace : max);
}
