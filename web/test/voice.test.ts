import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { installSpeech } from "./fakes";

const play = vi.fn();
vi.mock("../src/lib/pcmPlayer", () => ({
  playPcmStream: (...args: unknown[]) => play(...args),
  unlockAudio: () => undefined,
}));

import { useSpeechSynthesis } from "../src/hooks/useSpeechSynthesis";

describe("Margaret's voice consistency", () => {
  it("uses the natural voice when it works", async () => {
    installSpeech();
    play.mockReset().mockReturnValue({ done: Promise.resolve("done"), cancel: vi.fn() });
    const { result } = renderHook(() => useSpeechSynthesis());
    await act(() => result.current.speak("Hello dear", { naturalUrl: "/a" }));
    await act(() => result.current.speak("Again", { naturalUrl: "/b" }));
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("after one natural-voice failure, stays on the same device voice for the rest of the session", async () => {
    const synth = installSpeech();
    play.mockReset().mockReturnValue({ done: Promise.resolve("failed"), cancel: vi.fn() });
    const { result } = renderHook(() => useSpeechSynthesis());

    let first!: Promise<void>;
    act(() => void (first = result.current.speak("Hello dear", { naturalUrl: "/a" })));
    await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(1));
    act(() => synth.current!.onend!());
    await act(() => first);

    let second!: Promise<void>;
    act(() => void (second = result.current.speak("Second line", { naturalUrl: "/b" })));
    await vi.waitFor(() => expect(synth.speak).toHaveBeenCalledTimes(2));
    act(() => synth.current!.onend!());
    await act(() => second);

    expect(play).toHaveBeenCalledTimes(1); // never retried the natural voice mid-session
    const voices = synth.speak.mock.calls.map((c) => (c[0] as { voice: { name: string } }).voice.name);
    expect(voices).toEqual(["Serena", "Serena"]);
  });
});
