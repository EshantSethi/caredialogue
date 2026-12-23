import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Simulation } from "../src/screens/Simulation";
import { api, ApiError } from "../src/lib/api";
import type { FeedbackReport } from "../src/lib/types";
import { entry, FakeRecognition, installSpeech, opening, scenario } from "./fakes";

vi.mock("../src/lib/api", async (orig) => {
  const actual = await orig<typeof import("../src/lib/api")>();
  return {
    ...actual,
    api: { turn: vi.fn(), end: vi.fn(), support: vi.fn(), resume: vi.fn(), reset: vi.fn(), scenario: vi.fn(), createSession: vi.fn() },
  };
});

const mocked = vi.mocked(api);
const reply = (text: string, said: string, mode: "voice" | "text" = "text") => ({
  type: "reply" as const,
  student: entry("student", said, { studentTurn: 1, inputMode: mode }),
  margaret: entry("margaret", text),
  status: "active",
});

function renderSim(onEnded = vi.fn(), info = scenario) {
  render(<Simulation info={info} sessionId="00000000-0000-0000-0000-000000000000" opening={opening} onEnded={onEnded} />);
  return { onEnded };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Simulation screen", () => {
  it("speaks Margaret's opening line and shows it in the transcript", async () => {
    const synth = installSpeech();
    renderSim();
    expect(screen.getByText("Oh — hello, dear.")).toBeInTheDocument();
    expect(screen.getByTestId("status")).toHaveTextContent(/speaking/i);
    await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
    expect((synth.speak.mock.calls[0]![0] as { voice: { name: string } }).voice.name).toBe("Serena");
  });

  it("natural voice: requests this line's audio, and falls back to a device voice when it can't play", async () => {
    const synth = installSpeech();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    // jsdom has no Web Audio, which exercises the same fallback as an unsupported browser.
    renderSim(vi.fn(), { ...scenario, voice: "natural" });
    await waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("status")).toHaveTextContent(/speaking/i);
    fetchSpy.mockRestore();
  });

  it("voice turn: push-to-talk captures speech, stops Margaret first, and submits once", async () => {
    const synth = installSpeech();
    mocked.turn.mockResolvedValue(reply("Hello, dear.", "Hello Margaret", "voice"));
    renderSim();
    const user = userEvent.setup();
    await user.click(screen.getByTestId("mic-button")); // interrupts the opening line
    expect(synth.cancel).toHaveBeenCalled();
    await waitFor(() => expect(FakeRecognition.last?.started).toBe(true));
    expect(screen.getByTestId("status")).toHaveTextContent(/listening/i);
    await user.click(screen.getByTestId("mic-button")); // finish speaking
    await waitFor(() => expect(mocked.turn).toHaveBeenCalledTimes(1));
    expect(mocked.turn.mock.calls[0]!.slice(1, 3)).toEqual(["Hello Margaret", "voice"]);
    expect(await screen.findByText("Hello, dear.")).toBeInTheDocument();
  });

  it("a quick double-tap on the mic (before the mic stream opens) still sends the turn", async () => {
    installSpeech();
    mocked.turn.mockResolvedValue(reply("Yes, dear?", "Hello Margaret", "voice"));
    renderSim();
    const mic = screen.getByTestId("mic-button");
    act(() => {
      fireEvent.click(mic);
      fireEvent.click(mic);
    });
    await waitFor(() => expect(mocked.turn).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Yes, dear?")).toBeInTheDocument();
  });

  it("14. microphone permission denied: explains and offers text input", async () => {
    installSpeech({ micDenied: true });
    renderSim();
    await userEvent.click(screen.getByTestId("mic-button"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/microphone access is blocked/i);
    expect(screen.getByLabelText(/type your reply/i)).toBeEnabled();
  });

  it("15. unsupported speech recognition: mic disabled, typing still works", async () => {
    installSpeech({ recognition: false });
    mocked.turn.mockResolvedValue(reply("Hello there.", "Hi Margaret"));
    renderSim();
    expect(screen.getByTestId("mic-button")).toBeDisabled();
    expect(screen.getByTestId("status")).not.toHaveTextContent(/tap the microphone/i);
    await userEvent.type(screen.getByLabelText(/type your reply/i), "Hi Margaret{Enter}");
    expect(await screen.findByText("Hello there.")).toBeInTheDocument();
  });

  it("handles silence (no speech) without submitting", async () => {
    installSpeech();
    renderSim();
    const user = userEvent.setup();
    await user.click(screen.getByTestId("mic-button"));
    await waitFor(() => expect(FakeRecognition.last?.started).toBe(true));
    act(() => FakeRecognition.last!.fail("no-speech"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/didn't hear anything/i);
    expect(mocked.turn).not.toHaveBeenCalled();
  });

  it("17. rapid repeated sends only submit one turn", async () => {
    installSpeech();
    let resolve!: (v: unknown) => void;
    mocked.turn.mockImplementation(() => new Promise((r) => (resolve = r)) as never);
    renderSim();
    const user = userEvent.setup();
    const input = screen.getByLabelText(/type your reply/i);
    await user.type(input, "Hello{Enter}");
    await user.type(input, "Hello again{Enter}");
    await user.click(screen.getByRole("button", { name: /send typed reply/i }));
    expect(mocked.turn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("mic-button")).toBeDisabled();
    await act(async () => resolve(reply("Yes, dear?", "Hello")));
    expect(await screen.findByText("Yes, dear?")).toBeInTheDocument();
  });

  it("18. ending the session during speech stops playback immediately and shows feedback", async () => {
    const synth = installSpeech();
    const report = { stats: { studentTurns: 0 } } as unknown as FeedbackReport;
    mocked.end.mockResolvedValue(report);
    const { onEnded } = renderSim();
    await waitFor(() => expect(synth.current).not.toBeNull()); // opening line still playing
    await userEvent.click(screen.getByRole("button", { name: "End session" }));
    expect(synth.cancel).toHaveBeenCalled();
    await waitFor(() => expect(onEnded).toHaveBeenCalledWith(report));
  });

  it("stop button cancels Margaret's speech", async () => {
    const synth = installSpeech();
    renderSim();
    await userEvent.click(screen.getByRole("button", { name: /stop margaret speaking/i }));
    expect(synth.cancel).toHaveBeenCalled();
    expect(screen.getByTestId("status")).toHaveTextContent(/tap the microphone/i);
  });

  it("8. escalation response pauses the roleplay with an out-of-character dialog", async () => {
    const synth = installSpeech();
    mocked.turn.mockResolvedValue({
      type: "escalation",
      student: entry("student", "I'm not okay"),
      support: { kind: "genuine", title: "Simulation paused", body: ["I'm stepping out of Margaret's role for a moment."], allowResume: true },
      status: "support_paused",
    });
    renderSim();
    await userEvent.type(screen.getByLabelText(/type your reply/i), "I'm not okay{Enter}");
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent(/out of character/i);
    expect(dialog).toHaveTextContent(/stepping out of Margaret's role/);
    expect(synth.speak).toHaveBeenCalledTimes(1); // only the opening — nothing spoken in character
    expect(screen.getByLabelText(/type your reply/i)).toBeDisabled();
  });

  it("manual trainer support works even if the server can't be reached", async () => {
    installSpeech();
    mocked.support.mockRejectedValue(new ApiError("network", "offline", "offline"));
    renderSim();
    await userEvent.click(screen.getByRole("button", { name: /trainer support/i }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(/trainer or supervisor/i);
  });

  it("16. model unavailable: shows a retry that reuses the same turn id", async () => {
    installSpeech();
    mocked.turn
      .mockRejectedValueOnce(new ApiError("http", "model_unavailable", "Margaret couldn't respond just now.", 503))
      .mockResolvedValueOnce(reply("There you are.", "Hello"));
    renderSim();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/type your reply/i), "Hello{Enter}");
    expect(await screen.findByText(/couldn't respond just now/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("There you are.")).toBeInTheDocument();
    expect(mocked.turn.mock.calls[0]![3]).toBe(mocked.turn.mock.calls[1]![3]);
  });

  it("pause stops audio and blocks input until resumed", async () => {
    const synth = installSpeech();
    renderSim();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^pause$/i }));
    expect(synth.cancel).toHaveBeenCalled();
    expect(screen.getByLabelText(/type your reply/i)).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /resume conversation/i }));
    expect(screen.getByLabelText(/type your reply/i)).toBeEnabled();
  });

  it("mute switches Margaret to text-only", async () => {
    const synth = installSpeech();
    mocked.turn.mockResolvedValue(reply("Quietly now.", "Hi"));
    renderSim();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /mute margaret's voice/i }));
    synth.speak.mockClear();
    await user.type(screen.getByLabelText(/type your reply/i), "Hi{Enter}");
    expect(await screen.findByText("Quietly now.")).toBeInTheDocument();
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("shows an offline banner and disables voice when the connection drops", async () => {
    installSpeech();
    renderSim();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: false });
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(await screen.findAllByText(/you're offline/i)).not.toHaveLength(0);
    expect(screen.getByTestId("mic-button")).toBeDisabled();
    Object.defineProperty(navigator, "onLine", { configurable: true, value: true });
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
  });
});
