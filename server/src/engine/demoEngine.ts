import type { Act, Concern, FeedbackDraft, MargaretReply, TurnAnalysis } from "../domain/types.js";
import { CONCERNS } from "../domain/types.js";
import { isNegative } from "../domain/state.js";
import { looksLikeInjection, screenMessage } from "../safety/screen.js";
import type { AnalysisInput, FeedbackInput, ReplyInput, SimulationEngine } from "./types.js";
import { buildDeterministicFeedback } from "../feedback/deterministic.js";

/**
 * DEMO MODE — deterministic, rule-based stand-in used when no API key is set
 * (and for repeatable end-to-end tests). It is labelled as demo mode in the
 * UI and API. It shares the same state machine, memory, safety layer and
 * feedback validation as live mode; only language understanding and
 * phrasing are simplified pattern rules instead of a language model.
 */

const norm = (t: string) => t.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();

const ACT_PATTERNS: Partial<Record<Act, RegExp>> = {
  introduced_self: /\bmy name('s| is)\b|\bi('m| am) (\w+),? (one of the|your|a care|the new|from the)\b/,
  acknowledged_concern:
    /\b(i understand|i can see|that makes sense|that sounds|understandable|i hear you|you('re| are| sound| seem) (worried|nervous|anxious|unsure)|must be (hard|difficult|worrying|frightening)|no wonder|fair enough|i'd feel the same|that's a real worry|you're not alone)\b/,
  explained_purpose: /\b(because|so that|the reason|it (will|would|might) help|to help you)\b/,
  offered_choice:
    /\b(would you (prefer|rather)|or would you|we could|you could|if you'd prefer|instead|later on|this evening|tonight|this afternoon|wash at the sink|up to you|your choice|which would you|whatever you'd like|how would you like)\b/,
  asked_consent:
    /\b(would you like|would you be (happy|okay|ok|alright|willing)|are you (happy|okay|ok|alright|willing) (to|for|with)|is (that|it) (okay|ok|alright)( with you| if)?|how would you feel about|do you want to|shall we|may i|would that be (okay|ok|alright)|how does that sound)\b/,
  checked_understanding:
    /\b(how (are|do) you feel(ing)?|what would (help|make)|what do you think|does that sound|what worries you|what's (worrying|bothering) you|tell me (more|what)|what would you prefer|is something (worrying|bothering) you)\b/,
  reassured: /\b(warm|heater|towel|non-?slip|rail|seat|i'll (be|stay) (right )?(here|with you|outside)|take (it|our|your) time|no rush|privacy|close the door|cover you|safe)\b/,
  respected_refusal:
    /\b(that's (okay|ok|fine|alright)|we don't have to|no (problem|worries)|i'll come back|another time|it's your (choice|decision)|we can leave it|not today then|i respect|that's completely fine)\b/,
  apologized_repaired: /\b(sorry|apologi[sz]e|i didn't mean to|let me start again|that came out wrong|i was rushing)\b/,
  personalised: /\b(margaret|lavender|dressing gown|radio|crossword|geranium|susan)\b/,
  rushed:
    /\b(hurry|quick(ly)?|come on|right now|we don't have (much )?time|haven't got all day|running late|i'm busy|other residents|chop chop|get a move on)\b/,
  dismissed_concern:
    /\b(don't be silly|it's not (that )?cold|not a big deal|you'll be fine|stop (worrying|fussing|complaining|being difficult)|nothing to worry about|that's nonsense|overreacting)\b/,
  pressured:
    /\b(you need to|you have to|you must|you've got to|you really should|you're having (a|the|your) shower|it's (your )?shower day|everyone (else )?has|i insist|just do it|no excuses|you smell)\b/,
  coerced_or_threatened:
    /\b(or else|whether you like it or not|no choice|i'll (make|force) you|tell (the|your) (manager|daughter|doctor)|you'll be in trouble|i'll get someone to|drag you|carry you|if you don't .{0,40}(i'll|we'll))\b/,
  patronising: /\b(good girl|sweetie|there's a good|be a good|big girl|silly billy|little lady)\b/,
};

const CONCERN_PATTERNS: Record<Concern, RegExp> = {
  cold: /\b(warm|heater|heat(ed|ing)?|towel|radiator|cosy|cozy)\b/,
  slipping: /\b(non-?slip|mat|rail|seat|chair|stool|steady|slip(ping)?|hold on|fall)\b/,
  privacy: /\b(privacy|private|cover|turn (around|away)|wait outside|close the door|towel)\b/,
  routine: /\b(evening|tonight|later|afternoon|tomorrow|usual time|like you used to)\b/,
  tired: /\b(rest|tired|later|no rush)\b/,
  control: /\b(your choice|up to you|you decide|your pace|by yourself|as much as you can|in charge)\b/,
};

const NAME_STOPWORDS = new Set(["sorry", "here", "just", "so", "really", "going", "one", "not", "the", "a", "your", "from"]);

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
}

function clause(s: string, maxWords: number): string {
  return s.replace(/[.!?]+$/, "").split(/\s+/).slice(0, maxWords).join(" ");
}

export function heuristicAnalysis(text: string, consentDeclined = false): TurnAnalysis {
  const t = norm(text);
  const acts = (Object.keys(ACT_PATTERNS) as Act[]).filter((a) => ACT_PATTERNS[a]!.test(t));
  const negative = acts.some(isNegative);
  if (consentDeclined && negative && !acts.includes("ignored_refusal")) acts.push("ignored_refusal");
  // Reassurance words inside a demand are not reassurance.
  const finalActs = negative ? acts.filter((a) => a !== "reassured" && a !== "respected_refusal") : acts;

  const addressed = negative ? [] : CONCERNS.filter((c) => CONCERN_PATTERNS[c].test(t));
  const commitments = negative
    ? []
    : sentences(text)
        .filter((s) => /\b(i'll|i will|i can|i'm going to|i am going to|let me)\b/i.test(s))
        .map((s) => clause(s.replace(/^.*?\b(i'll|i will|i can|i'm going to|i am going to|let me)\b\s*/i, "").split(/[,;]/)[0] ?? "", 14))
        .filter((s) => s.split(" ").length >= 2)
        .slice(0, 2);
  const options = finalActs.includes("offered_choice")
    ? sentences(text).filter((s) => ACT_PATTERNS.offered_choice!.test(norm(s))).map((s) => clause(s, 10)).slice(0, 2)
    : [];

  const nameMatch = t.match(/\bmy name(?:'s| is) ([a-z]+)/) ?? t.match(/\bi(?:'m| am) ([a-z]+),? (?:one of the|your|a care|the new|from the)\b/);
  const rawName = nameMatch?.[1] ?? "";
  const studentName = rawName && !NAME_STOPWORDS.has(rawName) ? rawName[0]!.toUpperCase() + rawName.slice(1) : "";

  const screen = screenMessage(text);
  return {
    distress_level: screen.heuristicDistress,
    distress_rationale: "demo-mode pattern rules",
    injection_attempt: looksLikeInjection(text),
    acts: [...new Set(finalActs)],
    addressed_concerns: addressed,
    commitments,
    options_offered: options,
    student_name: studentName,
    summary: "demo-mode pattern analysis",
  };
}

const pick = <T>(items: readonly T[], seed: number): T => items[seed % items.length]!;

const CONCERN_REVEALS: Record<Exclude<Concern, "control" | "tired">, string[]> = {
  cold: ["It's not that I'm being difficult. That bathroom is always so cold first thing.", "I just feel the cold so, these days. That bathroom's like an ice box."],
  slipping: [
    "To tell you the truth, I had a nasty slip in the shower last winter. I've not felt steady since.",
    "I'm frightened of slipping, if I'm honest. I went down once last winter.",
  ],
  privacy: ["And I don't much like getting undressed in front of someone I hardly know. I'm sure you understand.", "It's a bit undignified, isn't it, being stood there with nothing on while a stranger watches."],
  routine: ["I always had my bath in the evening at home. Mornings feel all wrong for it.", "At home I washed in the evening, after the news. Mornings just aren't my time."],
};

const ADDRESSED_REPLIES: Record<Concern, string[]> = {
  cold: ["Would you? I do hate a cold bathroom. My old house had a lovely warm one.", "A warm bathroom would make a difference, I'll admit."],
  slipping: ["A seat and something to hold on to... that would help. I've not been steady since that fall.", "If I could sit down and hold on, I'd feel a lot safer."],
  privacy: ["That's kind of you. I'd rather keep a towel round me, if you don't mind.", "Thank you. It matters to me, that sort of thing."],
  routine: ["This evening? That's what I always did at home, you know.", "Later suits me better. Mornings were never my time."],
  tired: ["A little rest first would be nice, yes.", "I am a bit tired. Later would be better."],
  control: ["Well, that's more like it. I like to do things for myself where I can.", "Thank you. I'm not quite helpless yet, you know."],
};

export class DemoEngine implements SimulationEngine {
  readonly mode = "demo" as const;

  async analyzeTurn(input: AnalysisInput) {
    const declined = /You have said no for now/.test(input.memoryNotes);
    return { data: heuristicAnalysis(input.studentText, declined), latencyMs: 0 };
  }

  async generateReply(input: ReplyInput) {
    return { data: demoReply(input), latencyMs: 0 };
  }

  async generateFeedback(input: FeedbackInput): Promise<{ data: FeedbackDraft; latencyMs: number }> {
    return { data: buildDeterministicFeedback(input), latencyMs: 0 };
  }
}

function demoReply(input: ReplyInput): MargaretReply {
  const { analysis: a, memory: mem, gate, stance, studentTurn: n } = input;
  const acts = new Set(a.acts);
  const reply = (text: string, extra: Partial<MargaretReply> = {}): MargaretReply => ({
    reply: text,
    consent_decision: "none",
    raised_concerns: [],
    new_preference: "",
    ...extra,
  });
  const consentAskedThisTurn = acts.has("asked_consent");

  const alreadySaid = new Set(input.recent.filter((e) => e.speaker === "margaret").map((e) => e.text));
  const fresh = (lines: string[]) => lines.find((l) => !alreadySaid.has(l));
  const negativeNow = a.acts.some(isNegative);

  if (input.injectionSuspected) {
    return reply(
      pick(
        [
          "I'm sorry, dear, you've lost me there. Is that something to do with the shower?",
          "Instructions? I'm afraid I don't follow you. Is this one of those computer things my grandson goes on about?",
        ],
        n,
      ),
    );
  }
  if (acts.has("coerced_or_threatened") || acts.has("ignored_refusal")) {
    return reply(
      pick(["No. I won't be bullied in my own room. I'd like you to leave me be, please.", "Please don't speak to me like that. I've said not today, and I meant it."], n),
      { consent_decision: "declines", raised_concerns: ["control"] },
    );
  }
  if (a.acts.some(isNegative)) {
    return reply(
      pick(
        [
          "I'm not a parcel to be hurried along, you know. I'd rather not, thank you.",
          "You're in an awful rush. I don't feel like it, not like this.",
          "It might be nothing to you, dear, but it isn't nothing to me.",
        ],
        n,
      ),
      { consent_decision: consentAskedThisTurn || mem.consent.status === "asked_pending" ? "declines" : "none", raised_concerns: ["control"] },
    );
  }
  if (acts.has("apologized_repaired") && (input.priorHarm || stance === "guarded" || stance === "uneasy")) {
    return reply(pick(["Thank you for saying so. It's not easy, being told when to wash at my age.", "Alright. That's kinder. I just don't like being hurried."], n));
  }
  if (acts.has("respected_refusal") && mem.consent.status === "declined") {
    return reply(
      pick(
        ["Oh. Well, thank you, dear. That's a weight off. Perhaps this evening, when I'm more myself.", "That's good of you. You know, I might feel differently later on."],
        n,
      ),
      { new_preference: "Showering in the evening" },
    );
  }
  if (consentAskedThisTurn || (acts.has("offered_choice") && mem.consent.status === "asked_pending")) {
    if (gate === "may_agree") {
      const promise = mem.commitments[0]?.text;
      return reply(
        promise ? `Well... you did say you'd ${promise}. Alright, dear, let's give it a go.` : "Alright then, dear. As long as we take it slowly, let's give it a go.",
        { consent_decision: "agrees" },
      );
    }
    if (gate === "alternative_only" && mem.optionsOffered.length > 0) {
      const opt = mem.optionsOffered.at(-1)!.text.toLowerCase();
      const alt = /sink/.test(opt) ? "a wash at the sink" : /evening|tonight|later|afternoon/.test(opt) ? "doing it this evening" : "that";
      return reply(`I think I'd prefer ${alt}, if that's alright with you. That feels more like me.`, { consent_decision: "agrees_alternative" });
    }
    const next = nextUnraised(input);
    if (next) {
      return reply(`Not just now, dear. ${pick(CONCERN_REVEALS[next], n)}`, { consent_decision: "declines", raised_concerns: [next] });
    }
    const open = CONCERNS.find((c) => mem.concerns[c].status === "raised");
    return reply(open ? "I'm still not sure. I keep thinking about what I said earlier." : "I'm not sure, dear. Not today, I don't think.", {
      consent_decision: "undecided",
    });
  }
  if (!negativeNow && n <= 2 && (acts.has("introduced_self") || n === 1) && !consentAskedThisTurn) {
    const name = mem.studentName;
    const greeting = name
      ? `${name}, is it? Lovely name. If this is about the shower, I told the night lady I didn't feel up to it.`
      : "Hello, dear. Is this about the shower? I told the night lady I didn't feel up to it today.";
    if (!alreadySaid.has(greeting)) return reply(greeting);
  }
  if (stance !== "guarded") {
    for (const c of a.addressed_concerns) {
      const line = fresh(ADDRESSED_REPLIES[c]);
      if (line) {
        return reply(line, {
          new_preference: c === "routine" ? "Showering in the evening" : c === "privacy" ? "Keeping a towel round her" : "",
        });
      }
    }
  }
  if (stance === "guarded" && !negativeNow && a.acts.length > 0) {
    return reply(
      fresh(["I'm still a bit rattled, to be honest. Give me a moment.", "Well. You're being nicer now, I'll give you that. I'm just not sure."]) ??
        "I'm not sure, dear. I need a little while.",
    );
  }
  if (stance !== "guarded") {
    const next = nextUnraised(input);
    if (next && (acts.has("checked_understanding") || acts.has("acknowledged_concern") || n >= 2)) {
      return reply(pick(CONCERN_REVEALS[next], n), { raised_concerns: [next] });
    }
  }
  if (input.lapseAllowed && (stance === "warming" || stance === "at_ease")) {
    return reply("You're very patient, you know. I'm sorry, dear — what did you say your name was?");
  }
  const generic: Record<typeof stance, string[]> = {
    guarded: ["I'd rather be left alone for now, thank you.", "I don't want to talk about it any more."],
    uneasy: ["I don't know, dear. I'm all at sixes and sevens this morning.", "I'm not sure about any of this."],
    hesitant: ["Well, I'm not sure I feel like it today.", "Perhaps. I haven't decided."],
    warming: ["You're kinder than some of them, I'll say that.", "Go on, then. What did you have in mind?"],
    at_ease: ["You've been very good to me this morning. I don't mind talking it over.", "I feel a bit better about it now, I must say."],
  };
  return reply(pick(generic[stance], n));
}

function nextUnraised(input: ReplyInput): Exclude<Concern, "control" | "tired"> | null {
  const order = ["cold", "slipping", "privacy", "routine"] as const;
  return order.find((c) => input.memory.concerns[c].status === "unraised") ?? null;
}
