import { describe, expect, it } from "vitest";
import { pickVoice } from "../src/hooks/useSpeechSynthesis";
import { groupTimeline } from "../src/screens/Feedback";
import { reportToHtml } from "../src/lib/reportExport";
import type { FeedbackReport, TimelineItem } from "../src/lib/types";

const voice = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;

describe("voice selection", () => {
  it("prefers a natural British voice when available", () => {
    expect(pickVoice([voice("Alex", "en-US"), voice("Google UK English Female", "en-GB")])!.name).toBe("Google UK English Female");
  });
  it("prefers natural/neural voices, including macOS Premium voices", () => {
    expect(pickVoice([voice("Google UK English Female", "en-GB"), voice("Microsoft Sonia Online (Natural) - English (United Kingdom)", "en-GB")])!.name).toMatch(/Sonia/);
    expect(pickVoice([voice("Samantha", "en-US"), voice("Serena (Premium)", "en-GB")])!.name).toBe("Serena (Premium)");
    expect(pickVoice([voice("Jamie (Premium)", "en-GB"), voice("Moira", "en-IE")])!.name).toBe("Moira");
  });
  it("on a Mac with only built-in voices, picks a real female voice, not Daniel or novelty voices", () => {
    const mac = ["Daniel|en-GB", "Grandma (English (United Kingdom))|en-GB", "Flo (English (United Kingdom))|en-GB", "Albert|en-US", "Moira|en-IE", "Samantha|en-US", "Karen|en-AU"];
    expect(pickVoice(mac.map((m) => voice(...(m.split("|") as [string, string]))))!.name).toBe("Moira");
    expect(pickVoice([voice("Grandma (English (United Kingdom))", "en-GB"), voice("Shelley (English (United Kingdom))", "en-GB")])).toBeNull();
    expect(pickVoice([voice("Serena (Premium)", "en-GB"), voice("Martha (Enhanced)", "en-GB")])!.name).toBe("Martha (Enhanced)");
  });
  it("never falls back to a male voice (Margaret must not change gender)", () => {
    expect(pickVoice([voice("Daniel", "en-GB"), voice("Google UK English Male", "en-GB"), voice("Moira", "en-IE")])!.name).toBe("Moira");
    expect(pickVoice([voice("Daniel", "en-GB"), voice("Fred", "en-US")])).toBeNull();
    expect(pickVoice([voice("Thomas", "fr-FR"), voice("Microsoft Susan - English (Great Britain)", "en-GB")])!.name).toMatch(/Susan/);
    expect(pickVoice([])).toBeNull();
  });
});

describe("timeline grouping", () => {
  it("merges events on the same turn and speaker", () => {
    const t = (type: string, studentTurn: number, speaker: TimelineItem["speaker"] = "student"): TimelineItem => ({ type, label: type, studentTurn, quote: "q", speaker });
    const groups = groupTimeline([t("a", 1), t("b", 1), t("c", 1, "margaret"), t("d", 2)]);
    expect(groups.map((g) => g.items.length)).toEqual([2, 1, 1]);
  });
});

describe("downloadable report", () => {
  it("escapes transcript content", () => {
    const report = {
      mode: "demo",
      stats: { studentTurns: 1, voiceTurns: 0, durationSec: 60 },
      disclaimer: "d",
      outcome: { status: "x", label: "L", note: "N" },
      overallSummary: "S",
      dimensions: [],
      strengths: [],
      improvements: [],
      alternatives: [],
      timeline: [],
      reflectionQuestion: "Q",
      transcript: [{ id: "1", speaker: "student", text: "<script>alert(1)</script>", at: 0 }],
    } as unknown as FeedbackReport;
    const html = reportToHtml(report, "<b>me</b>");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Fictional practice content only");
  });
});

import { pcmToFloat32 } from "../src/lib/pcmPlayer";
describe("natural-voice PCM decoding", () => {
  it("decodes 16-bit little-endian samples and ignores a trailing odd byte", () => {
    const out = pcmToFloat32(new Uint8Array([0x00, 0x40, 0x00, 0xc0, 0xff, 0x7f, 0x01]));
    expect(Array.from(out)).toEqual([0.5, -0.5, 32767 / 32768]);
  });
});
