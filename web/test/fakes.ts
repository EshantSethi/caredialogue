import { vi } from "vitest";
import type { ScenarioInfo, TranscriptEntry } from "../src/lib/types";

/** Controllable fake of the Web Speech recognition API. */
export class FakeRecognition {
  static last: FakeRecognition | null = null;
  static nextTranscript = "Hello Margaret";
  lang = "";
  continuous = false;
  interimResults = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  start() {
    this.started = true;
    FakeRecognition.last = this;
  }
  stop() {
    const text = FakeRecognition.nextTranscript;
    if (text) this.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: text } }] });
    this.onend?.();
  }
  abort() {
    this.onend?.();
  }
  fail(error: string) {
    this.onerror?.({ error });
    this.onend?.();
  }
}

export interface FakeSynth {
  speak: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
  current: { onend: (() => void) | null; text: string } | null;
}

export function installSpeech({ recognition = true, micDenied = false } = {}) {
  const w = window as unknown as Record<string, unknown>;
  FakeRecognition.last = null;
  FakeRecognition.nextTranscript = "Hello Margaret";
  if (recognition) w.webkitSpeechRecognition = FakeRecognition;
  else delete w.webkitSpeechRecognition;

  const synth: FakeSynth = {
    current: null,
    speak: vi.fn((u: { onend: (() => void) | null; text: string }) => {
      synth.current = u; // stays "speaking" until the test ends it or cancel() is called
    }),
    cancel: vi.fn(() => {
      synth.current = null;
    }),
  };
  w.speechSynthesis = { ...synth, getVoices: () => [{ name: "Serena", lang: "en-GB", default: false, localService: true, voiceURI: "Serena" }], addEventListener: vi.fn(), removeEventListener: vi.fn() };
  // keep references live for assertions
  Object.assign(w.speechSynthesis as object, { speak: synth.speak, cancel: synth.cancel });
  w.SpeechSynthesisUtterance = class {
    text: string;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    voice = null;
    lang = "";
    rate = 1;
    pitch = 1;
    constructor(text: string) {
      this.text = text;
    }
  };

  const track = { stop: vi.fn() };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: micDenied
        ? vi.fn().mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }))
        : vi.fn().mockResolvedValue({ getTracks: () => [track] }),
    },
  });
  // Minimal AudioContext so the level meter can run.
  w.AudioContext = class {
    createAnalyser() {
      return { fftSize: 512, getByteTimeDomainData: (d: Uint8Array) => d.fill(128) };
    }
    createMediaStreamSource() {
      return { connect: () => undefined };
    }
    close() {
      return Promise.resolve();
    }
  };
  return synth;
}

export const scenario: ScenarioInfo = {
  mode: "demo",
  maxInputChars: 600,
  profile: {
    name: "Margaret",
    age: 82,
    room: "Room 14",
    background: "Retired librarian.",
    personality: "Dry humour.",
    memory: "Mild memory loss.",
    preferences: [],
    likelyConcerns: [],
  },
  scenario: { title: "Morning personal care", setting: "Tuesday morning.", objective: "Talk respectfully.", estimatedMinutes: "5–8 minutes" },
};

export const opening: TranscriptEntry = { id: "o", speaker: "margaret", text: "Oh — hello, dear.", at: 0 };

export const entry = (speaker: TranscriptEntry["speaker"], text: string, extra: Partial<TranscriptEntry> = {}): TranscriptEntry => ({
  id: `${speaker}-${Math.random()}`,
  speaker,
  text,
  at: Date.now(),
  ...extra,
});
