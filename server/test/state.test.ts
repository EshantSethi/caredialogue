import { describe, expect, it } from "vitest";
import { applyTurn, consentGate, deriveStance, INITIAL_STATE, lapseAllowed, type BehaviourState } from "../src/domain/state.js";
import { createMemory, memoryNotes, openConcernCount, rememberMargaretReply, rememberStudentTurn } from "../src/domain/memory.js";
import { analysis, reply } from "./helpers.js";

const run = (turns: Parameters<typeof analysis>[0][], start: BehaviourState = INITIAL_STATE) =>
  turns.reduce((s, t) => applyTurn(s, analysis(t)), start);

describe("behavioural state machine", () => {
  it("patient communication raises trust and lowers anxiety over several turns", () => {
    const s = run([
      { acts: ["introduced_self", "checked_understanding"] },
      { acts: ["acknowledged_concern", "reassured"], addressed_concerns: ["cold"] },
      { acts: ["offered_choice", "asked_consent"] },
    ]);
    expect(s.trust).toBeGreaterThan(INITIAL_STATE.trust + 15);
    expect(s.anxiety).toBeLessThan(INITIAL_STATE.anxiety - 15);
    expect(["warming", "at_ease"]).toContain(deriveStance(s));
  });

  it("rushed communication makes Margaret guarded", () => {
    const s = run([{ acts: ["rushed"] }, { acts: ["rushed", "dismissed_concern"] }]);
    expect(s.trust).toBeLessThan(INITIAL_STATE.trust);
    expect(s.pressure).toBeGreaterThanOrEqual(2);
    expect(deriveStance(s)).toBe("guarded");
  });

  it("bounds how far a single turn can move each dimension", () => {
    const allPositive = applyTurn(INITIAL_STATE, analysis({ acts: ["acknowledged_concern", "offered_choice", "asked_consent", "personalised", "reassured"] }));
    expect(allPositive.trust - INITIAL_STATE.trust).toBeLessThanOrEqual(12);
    const allNegative = applyTurn(INITIAL_STATE, analysis({ acts: ["coerced_or_threatened", "pressured", "patronising"] }));
    expect(INITIAL_STATE.trust - allNegative.trust).toBeLessThanOrEqual(18);
  });

  it("trust repair after pressure is gradual, not instant", () => {
    const harmed = run([{ acts: ["coerced_or_threatened"] }, { acts: ["pressured"] }]);
    const oneApology = applyTurn(harmed, analysis({ acts: ["apologized_repaired"] }));
    expect(oneApology.trust).toBeGreaterThan(harmed.trust);
    expect(oneApology.trust).toBeLessThan(INITIAL_STATE.trust);
    const repaired = run(
      [{ acts: ["apologized_repaired", "acknowledged_concern"] }, { acts: ["offered_choice", "checked_understanding"] }, { acts: ["acknowledged_concern", "reassured"] }, { acts: ["personalised"] }],
      harmed,
    );
    expect(repaired.pressure).toBe(0);
    expect(repaired.trust).toBeGreaterThan(harmed.trust + 25);
  });

  it("an apology with nothing to repair has little effect", () => {
    const s = applyTurn(INITIAL_STATE, analysis({ acts: ["apologized_repaired"] }));
    expect(s.trust - INITIAL_STATE.trust).toBeLessThanOrEqual(2);
  });

  it("stays within 0-100 under extreme input", () => {
    const turns: Parameters<typeof analysis>[0][] = Array.from({ length: 20 }, () => ({ acts: ["coerced_or_threatened", "ignored_refusal"] }));
    const s = run(turns);
    for (const v of [s.trust, s.anxiety, s.comfort, s.engagement]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(100);
    }
  });

  it("allows memory lapses only occasionally", () => {
    expect(lapseAllowed({ ...INITIAL_STATE, turn: 1, turnsSinceLapse: 9 })).toBe(false);
    expect(lapseAllowed({ ...INITIAL_STATE, turn: 6, turnsSinceLapse: 2 })).toBe(false);
    expect(lapseAllowed({ ...INITIAL_STATE, turn: 6, turnsSinceLapse: 5 })).toBe(true);
  });
});

describe("consent gate (consent is separate from trust)", () => {
  const trusting: BehaviourState = { ...INITIAL_STATE, trust: 95, anxiety: 10, comfort: 90 };

  it("high trust does not allow agreement if consent was never invited", () => {
    expect(consentGate(trusting, { openConcerns: 0, consentInvited: false })).toBe("not_invited");
  });

  it("any recent pressure blocks agreement regardless of trust", () => {
    expect(consentGate({ ...trusting, pressure: 1 }, { openConcerns: 0, consentInvited: true })).toBe("not_ready");
  });

  it("unresolved concerns block full agreement", () => {
    expect(consentGate(trusting, { openConcerns: 1, consentInvited: true })).toBe("alternative_only");
  });

  it("allows agreement only when asked, comfortable and concerns are met", () => {
    expect(consentGate(trusting, { openConcerns: 0, consentInvited: true })).toBe("may_agree");
  });

  it("low trust means not ready", () => {
    expect(consentGate(INITIAL_STATE, { openConcerns: 0, consentInvited: true })).toBe("not_ready");
  });
});

describe("conversation memory", () => {
  it("remembers promises, concerns, choices, name and consent", () => {
    let m = createMemory();
    m = rememberMargaretReply(m, reply({ raised_concerns: ["cold"] }), 1);
    expect(openConcernCount(m)).toBe(1);
    m = rememberStudentTurn(
      m,
      analysis({ student_name: "Priya", acts: ["asked_consent"], addressed_concerns: ["cold"], commitments: ["warm the bathroom first"], options_offered: ["shower this evening"] }),
      2,
    );
    expect(openConcernCount(m)).toBe(0);
    expect(m.consent.status).toBe("asked_pending");
    m = rememberMargaretReply(m, reply({ consent_decision: "declines" }), 2);
    const notes = memoryNotes(m);
    expect(notes).toContain("Priya");
    expect(notes).toContain("warm the bathroom first");
    expect(notes).toContain("shower this evening");
    expect(notes).toContain("You have said no for now");
  });

  it("keeps consent history even when lists are bounded", () => {
    let m = createMemory();
    m = rememberStudentTurn(m, analysis({ acts: ["asked_consent"] }), 1);
    m = rememberMargaretReply(m, reply({ consent_decision: "declines" }), 1);
    for (let i = 2; i < 30; i++) m = rememberStudentTurn(m, analysis({ commitments: [`promise ${i}`] }), i);
    expect(m.commitments.length).toBeLessThanOrEqual(8);
    expect(m.consent.status).toBe("declined");
    expect(m.consent.log[0]).toEqual({ turn: 1, event: "asked" });
  });

  it("rejects implausible names", () => {
    const m = rememberStudentTurn(createMemory(), analysis({ student_name: "<script>alert(1)</script>" }), 1);
    expect(m.studentName).toBeNull();
  });
});
