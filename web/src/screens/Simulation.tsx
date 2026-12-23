import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Clock, Keyboard, LifeBuoy, Loader2, Mic, Pause, Play, RotateCcw, Send, Square, Volume2, VolumeX, WifiOff } from "lucide-react";
import { Logo, ModeBadge } from "../components/Brand";
import { MargaretAvatar } from "../components/MargaretAvatar";
import { LevelMeter } from "../components/LevelMeter";
import { SupportDialog } from "../components/SupportDialog";
import { useMicLevel } from "../hooks/useMicLevel";
import { useSpeechRecognition, type RecognitionErrorKind } from "../hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "../hooks/useSpeechSynthesis";
import { formatClock, useActiveTimer, useOnline } from "../hooks/useOnline";
import { api, ApiError, newId } from "../lib/api";
import { unlockAudio } from "../lib/pcmPlayer";
import type { FeedbackReport, ScenarioInfo, SupportMessage, TranscriptEntry } from "../lib/types";

export type Phase = "idle" | "listening" | "processing" | "speaking" | "paused" | "support" | "ending";

interface UiEntry extends TranscriptEntry {
  pending?: boolean;
  failed?: { message: string; retryable: boolean };
  clientTurnId?: string;
}

/** Used if the support request can't reach the server: the control must still work. */
const LOCAL_SUPPORT: SupportMessage = {
  kind: "manual",
  title: "Trainer support",
  body: [
    "The simulation is paused and Margaret's role is on hold.",
    "Please speak with your trainer or supervisor — in person, or however your course normally reaches them. This app hasn't contacted anyone on your behalf.",
    "You can return to the conversation when you're ready, or end the session now.",
  ],
  allowResume: true,
};

const RECOGNITION_ERRORS: Record<RecognitionErrorKind, string> = {
  permission: "Microphone access is blocked. Allow it in your browser's site settings, or type your reply below.",
  "no-speech": "I didn't hear anything. Try again, a little closer to the microphone — or type instead.",
  network: "The browser's speech service isn't reachable right now. Please type your reply instead.",
  audio: "No microphone was found. Please type your reply instead.",
  unknown: "Voice input stopped unexpectedly. Please try again or type instead.",
};

interface Props {
  info: ScenarioInfo;
  sessionId: string;
  opening: TranscriptEntry;
  onEnded: (report: FeedbackReport) => void;
}

export function Simulation({ info, sessionId, opening, onEnded }: Props) {
  const [entries, setEntries] = useState<UiEntry[]>([opening]);
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [support, setSupport] = useState<SupportMessage | null>(null);
  const [muted, setMuted] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [endError, setEndError] = useState<string | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);

  const phaseRef = useRef<Phase>("idle");
  const inFlightRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const recErrorRef = useRef<RecognitionErrorKind | null>(null);
  /** True while the mic stream is opening; a stop requested then is applied once ready. */
  const startingRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const mutedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);

  const online = useOnline();
  const tts = useSpeechSynthesis();
  const mic = useMicLevel();
  const seconds = useActiveTimer(phase !== "paused" && phase !== "support" && phase !== "ending");

  // ---------- speaking ----------
  const speakMargaret = useCallback(
    async (text: string, entryId?: string) => {
      if (mutedRef.current || !tts.supported) return setPhase("idle");
      setPhase("speaking");
      const naturalUrl = info.voice === "natural" && entryId ? `/api/sessions/${sessionId}/speech/${entryId}` : undefined;
      await tts.speak(text, { naturalUrl });
      if (phaseRef.current === "speaking") setPhase("idle");
    },
    [tts, setPhase, info.voice, sessionId],
  );

  const stopSpeaking = useCallback(() => {
    tts.cancel();
    if (phaseRef.current === "speaking") setPhase("idle");
  }, [tts, setPhase]);

  // ---------- submitting a turn ----------
  const submit = useCallback(
    async (rawText: string, inputMode: "voice" | "text", retry?: UiEntry) => {
      const text = rawText.replace(/\s+/g, " ").trim();
      if (!text || inFlightRef.current) return;
      if (["paused", "support", "ending"].includes(phaseRef.current)) return;
      if (text.length > info.maxInputChars) {
        setNotice(`Please keep each message under ${info.maxInputChars} characters.`);
        return;
      }
      inFlightRef.current = true;
      setNotice(null);
      tts.cancel();
      setPhase("processing");
      const clientTurnId = retry?.clientTurnId ?? newId();
      const pendingId = `pending-${clientTurnId}`;
      setEntries((prev) => [
        ...prev.filter((e) => e.id !== retry?.id),
        { id: pendingId, speaker: "student", text, inputMode, at: Date.now(), pending: true, clientTurnId },
      ]);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await api.turn(sessionId, text, inputMode, clientTurnId, controller.signal);
        // Keep the client-side key stable so the confirmed bubble doesn't re-mount.
        setEntries((prev) => prev.map((e) => (e.id === pendingId ? { ...res.student, id: pendingId } : e)));
        inFlightRef.current = false;
        if (res.type === "reply") {
          setEntries((prev) => [...prev, res.margaret]);
          void speakMargaret(res.margaret.text, res.margaret.id);
        } else {
          setSupport(res.support);
          setPhase("support");
        }
      } catch (err) {
        inFlightRef.current = false;
        if (phaseRef.current === "ending") return;
        const e = err instanceof ApiError ? err : new ApiError("network", "unknown", "Something went wrong.");
        if (e.code === "session_paused") {
          setSupport(LOCAL_SUPPORT);
          setPhase("support");
        } else {
          setPhase("idle");
        }
        setEntries((prev) => prev.map((x) => (x.id === pendingId ? { ...x, pending: false, failed: { message: e.message, retryable: e.retryable } } : x)));
      } finally {
        abortRef.current = null;
      }
    },
    [info.maxInputChars, sessionId, speakMargaret, setPhase, tts],
  );

  // ---------- listening ----------
  const recognition = useSpeechRecognition({
    lang: "en-GB",
    onError: (kind) => {
      recErrorRef.current = kind;
    },
    onFinal: (text) => {
      mic.stop();
      const err = recErrorRef.current;
      recErrorRef.current = null;
      if (phaseRef.current !== "listening") return;
      if (!text) {
        setPhase("idle");
        setNotice(RECOGNITION_ERRORS[err ?? "no-speech"]);
        return;
      }
      void submit(text, "voice");
    },
  });

  const startListening = useCallback(async () => {
    const p = phaseRef.current;
    if (inFlightRef.current || p === "processing" || p === "paused" || p === "support" || p === "ending" || p === "listening") return;
    if (!online) return setNotice("You're offline. Reconnect to continue the conversation.");
    if (!recognition.supported) {
      setNotice("Voice input isn't supported in this browser. Please type your reply.");
      inputRef.current?.focus();
      return;
    }
    tts.cancel(); // interruption: Margaret stops before we listen, so she is never captured as input
    setNotice(null);
    setPhase("listening");
    startingRef.current = true;
    stopRequestedRef.current = false;
    const permission = await mic.start();
    startingRef.current = false;
    if (phaseRef.current !== "listening") return mic.stop();
    if (permission === "denied") {
      setPhase("idle");
      setNotice(RECOGNITION_ERRORS.permission);
      return;
    }
    if (!recognition.start()) {
      mic.stop();
      setPhase("idle");
      setNotice(RECOGNITION_ERRORS.unknown);
      return;
    }
    if (stopRequestedRef.current) recognition.stop();
  }, [online, recognition, tts, mic, setPhase]);

  const stopListening = useCallback(() => {
    if (phaseRef.current !== "listening") return;
    if (startingRef.current) stopRequestedRef.current = true;
    else recognition.stop();
  }, [recognition]);

  const haltAudio = useCallback(() => {
    tts.cancel();
    recognition.abort();
    mic.stop();
  }, [tts, recognition, mic]);

  // ---------- session controls ----------
  const pause = () => {
    haltAudio();
    setPhase("paused");
  };
  const resumeFromPause = () => setPhase("idle");

  const requestSupport = async () => {
    haltAudio();
    setPhase("support");
    setSupport(LOCAL_SUPPORT);
    try {
      const res = await api.support(sessionId);
      setSupport(res.support);
    } catch {
      /* the local message is already shown; the control works offline */
    }
  };

  const resumeFromSupport = async () => {
    setDialogBusy(true);
    try {
      await api.resume(sessionId);
      setSupport(null);
      setPhase("idle");
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : "Couldn't resume the session.");
      setSupport(null);
      setPhase("idle");
    } finally {
      setDialogBusy(false);
    }
  };

  const endSession = useCallback(async () => {
    haltAudio();
    abortRef.current?.abort();
    setSupport(null);
    setPhase("ending");
    setEndError(null);
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const report = await api.end(sessionId);
        onEnded(report);
        return;
      } catch (err) {
        // The server may still be finishing the last turn; wait briefly and retry.
        if (err instanceof ApiError && err.code === "busy") {
          await new Promise((r) => setTimeout(r, 700));
          continue;
        }
        setEndError(err instanceof ApiError ? err.message : "Couldn't prepare feedback.");
        return;
      }
    }
    setEndError("Margaret is still finishing. Please try again in a moment.");
  }, [haltAudio, onEnded, sessionId, setPhase]);

  // ---------- effects ----------
  useEffect(() => {
    // Speak the opening line once (the Start click counts as the user gesture).
    void speakMargaret(opening.text, opening.id);
    return () => {
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) stopSpeaking();
  }, [muted, stopSpeaking]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [entries, recognition.interim]);

  useEffect(() => {
    if (!online && phaseRef.current === "listening") {
      recognition.abort();
      mic.stop();
      setPhase("idle");
    }
  }, [online, recognition, mic, setPhase]);

  // Hold Space to talk (when not typing or on a button); Escape stops Margaret's voice.
  useEffect(() => {
    const ignore = (t: EventTarget | null) => t instanceof HTMLElement && (t.closest("input, textarea, button, a, [role='alertdialog']") !== null);
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phaseRef.current === "speaking") return stopSpeaking();
      if (e.code !== "Space" || e.repeat || ignore(e.target)) return;
      e.preventDefault();
      void startListening();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "Space" || ignore(e.target)) return;
      e.preventDefault();
      stopListening();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [startListening, stopListening, stopSpeaking]);

  // ---------- render ----------
  const onMicClick = () => {
    unlockAudio();
    // Read the ref, not state: two taps can land before React re-renders.
    if (phaseRef.current === "listening") stopListening();
    else void startListening();
  };

  const onTextSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    void submit(draft, "text");
    setDraft("");
  };

  const locked = phase === "paused" || phase === "support" || phase === "ending";
  const statusText: Record<Phase, string> = {
    idle: recognition.supported ? "Tap the microphone, or hold Space, to speak" : "Type your reply below",
    listening: "Listening… tap again when you've finished",
    processing: "Margaret is thinking…",
    speaking: "Margaret is speaking — tap the mic to interrupt",
    paused: "Simulation paused",
    support: "Paused for support",
    ending: "Preparing your feedback…",
  };
  const micLabel = phase === "listening" ? "Finish speaking and send" : phase === "speaking" ? "Interrupt Margaret and speak" : "Start speaking";

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-paper/95 px-3 py-3 sm:gap-3 sm:px-6">
        <Logo compact />
        <span className="hidden h-6 w-px bg-line md:block" aria-hidden="true" />
        <p className="hidden text-sm text-muted md:block">{info.scenario.title}</p>
        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <span className="hidden sm:inline-flex">
            <ModeBadge mode={info.mode} />
          </span>
          <span className="chip px-2.5 tabular-nums sm:px-3" aria-label={`Session time ${formatClock(seconds)}`}>
            <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {formatClock(seconds)}
          </span>
          <button
            type="button"
            className="btn-ghost px-2.5 py-2 text-sm"
            onClick={requestSupport}
            disabled={phase === "ending" || phase === "support"}
            aria-label="Trainer support"
          >
            <LifeBuoy className="h-4 w-4" aria-hidden="true" />
            <span className="hidden lg:inline" aria-hidden="true">
              Trainer support
            </span>
          </button>
          {phase === "paused" ? (
            <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={resumeFromPause} aria-label="Resume">
              <Play className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline" aria-hidden="true">
                Resume
              </span>
            </button>
          ) : (
            <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={pause} disabled={locked} aria-label="Pause">
              <Pause className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline" aria-hidden="true">
                Pause
              </span>
            </button>
          )}
          <button
            type="button"
            className="btn-secondary px-3 py-2 text-sm whitespace-nowrap"
            onClick={endSession}
            disabled={phase === "ending"}
            aria-label="End session"
          >
            <span className="sm:hidden" aria-hidden="true">
              End
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              End session
            </span>
          </button>
        </div>
      </header>

      {!online && (
        <div role="status" className="flex items-center justify-center gap-2 bg-amber-50 px-4 py-2 text-sm text-amber-700">
          <WifiOff className="h-4 w-4" aria-hidden="true" /> You're offline. Your conversation is kept — reconnect to continue.
        </div>
      )}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[300px_1fr]">
        <aside className="hidden flex-col items-center border-r border-line bg-sand/40 px-6 py-8 text-center lg:flex" aria-label="Resident">
          <MargaretAvatar size={168} speaking={phase === "speaking"} />
          <h1 className="mt-5 text-2xl font-semibold">
            {info.profile.name}, {info.profile.age}
          </h1>
          <p className="text-sm text-muted">{info.profile.room}</p>
          <p className="mt-5 rounded-xl border border-line bg-white/70 p-4 text-left text-sm text-ink-soft">{info.scenario.setting}</p>
          <p className="mt-auto pt-6 text-xs text-muted">Fictional resident · practice simulation</p>
        </aside>

        <section className="flex min-h-0 flex-col" aria-label="Conversation">
          <div className="flex items-center gap-3 border-b border-line px-4 py-2.5 lg:hidden">
            <MargaretAvatar size={44} speaking={phase === "speaking"} />
            <div>
              <p className="font-serif font-semibold">
                {info.profile.name}, {info.profile.age}
              </p>
              <p className="text-xs text-muted">Fictional resident</p>
            </div>
            <span className="ml-auto sm:hidden">
              <ModeBadge mode={info.mode} />
            </span>
          </div>

          <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <ol role="log" aria-live="polite" aria-label="Conversation transcript" className="mx-auto flex max-w-2xl flex-col gap-4">
              {entries.map((e) => (
                <Message key={e.id} entry={e} onRetry={(x) => void submit(x.text, x.inputMode ?? "text", x)} />
              ))}
              {phase === "listening" && recognition.interim && (
                <li aria-hidden="true" className="self-end max-w-[85%] rounded-2xl rounded-br-md border border-dashed border-teal-200 bg-teal-50/60 px-4 py-2.5 text-ink-soft italic">
                  {recognition.interim}
                </li>
              )}
            </ol>
            {phase === "processing" && (
              <div className="mx-auto mt-4 flex max-w-2xl items-center gap-2 text-sm text-muted" aria-hidden="true">
                <span className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-line-strong" style={{ animationDelay: `${i * 150}ms` }} />
                  ))}
                </span>
                Margaret is thinking
              </div>
            )}

            {phase === "paused" && (
              <div className="absolute inset-0 flex items-center justify-center bg-paper/80 backdrop-blur-[1px]">
                <div className="card max-w-sm animate-fade-up p-6 text-center">
                  <h2 className="text-xl font-semibold">Simulation paused</h2>
                  <p className="mt-2 text-sm text-muted">Take your time. The timer is stopped and Margaret will wait.</p>
                  <button type="button" className="btn-primary mt-5" onClick={resumeFromPause}>
                    <Play className="h-4 w-4" aria-hidden="true" /> Resume conversation
                  </button>
                </div>
              </div>
            )}
            {phase === "ending" && (
              <div className="absolute inset-0 flex items-center justify-center bg-paper/85">
                <div className="card max-w-sm p-6 text-center" role="status">
                  {endError ? (
                    <>
                      <AlertCircle className="mx-auto h-6 w-6 text-clay-600" aria-hidden="true" />
                      <p className="mt-2 text-sm">{endError}</p>
                      <button type="button" className="btn-primary mt-4" onClick={endSession}>
                        Try again
                      </button>
                    </>
                  ) : (
                    <>
                      <Loader2 className="mx-auto h-6 w-6 animate-spin text-teal-600" aria-hidden="true" />
                      <p className="mt-3 font-semibold">Preparing your feedback…</p>
                      <p className="mt-1 text-sm text-muted">Reviewing what you said, turn by turn.</p>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-line bg-white/80 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-8">
            <div className="mx-auto max-w-2xl">
              <p className="mb-3 text-center text-sm text-ink-soft" aria-live="polite" data-testid="status">
                {online ? statusText[phase] : "You're offline — reconnect to continue"}
              </p>
              {notice && (
                <p role="alert" className="mb-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {notice}
                </p>
              )}
              <div className="flex items-center justify-center gap-4 sm:gap-6">
                <button
                  type="button"
                  className="btn-ghost h-11 w-11 rounded-full p-0"
                  onClick={() => setMuted((m) => !m)}
                  aria-pressed={muted}
                  aria-label={muted ? "Turn Margaret's voice on" : "Mute Margaret's voice (text only)"}
                  title={muted ? "Voice off" : "Voice on"}
                >
                  {muted ? <VolumeX className="h-5 w-5" aria-hidden="true" /> : <Volume2 className="h-5 w-5" aria-hidden="true" />}
                </button>

                <div className="relative">
                  {phase === "listening" && <span className="absolute -inset-2 animate-breathe rounded-full bg-teal-200" aria-hidden="true" />}
                  <button
                    type="button"
                    onClick={onMicClick}
                    disabled={!recognition.supported || !online || phase === "processing" || locked}
                    aria-label={micLabel}
                    aria-pressed={phase === "listening"}
                    data-testid="mic-button"
                    className={`relative flex h-20 w-20 items-center justify-center rounded-full text-white shadow-lift transition-colors disabled:bg-line-strong disabled:shadow-none ${
                      phase === "listening" ? "bg-teal-800" : "bg-teal-600 hover:bg-teal-700"
                    }`}
                  >
                    {phase === "processing" ? (
                      <Loader2 className="h-7 w-7 animate-spin" aria-hidden="true" />
                    ) : phase === "listening" ? (
                      <Square className="h-6 w-6 fill-current" aria-hidden="true" />
                    ) : (
                      <Mic className="h-8 w-8" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="flex h-11 w-11 items-center justify-center">
                  {phase === "speaking" ? (
                    <button type="button" className="btn-ghost h-11 w-11 rounded-full p-0" onClick={stopSpeaking} aria-label="Stop Margaret speaking">
                      <Square className="h-4 w-4 fill-current" aria-hidden="true" />
                    </button>
                  ) : (
                    <LevelMeter level={mic.level} active={phase === "listening"} />
                  )}
                </div>
              </div>

              <form onSubmit={onTextSubmit} className="mt-4 flex items-center gap-2">
                <label htmlFor="text-reply" className="sr-only">
                  Type your reply to Margaret
                </label>
                <div className="relative flex-1">
                  <Keyboard className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                  <input
                    id="text-reply"
                    ref={inputRef}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={info.maxInputChars}
                    disabled={locked}
                    placeholder="Or type your reply…"
                    autoComplete="off"
                    className="w-full rounded-xl border border-line-strong bg-white py-2.5 pr-3 pl-9 text-[0.95rem] placeholder:text-muted focus:border-teal-500 focus:outline-none disabled:bg-sand"
                  />
                </div>
                <button type="submit" className="btn-primary px-3.5" disabled={locked || !draft.trim() || phase === "processing"} aria-label="Send typed reply">
                  <Send className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>
            </div>
          </div>
        </section>
      </div>

      {support && phase === "support" && <SupportDialog support={support} onEnd={endSession} onResume={resumeFromSupport} busy={dialogBusy} />}
    </div>
  );
}

function Message({ entry, onRetry }: { entry: UiEntry; onRetry: (e: UiEntry) => void }) {
  if (entry.speaker === "system") {
    return (
      <li data-speaker="system" className="self-center rounded-full bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600" role="note">
        {entry.text}
      </li>
    );
  }
  const student = entry.speaker === "student";
  return (
    <li data-speaker={entry.speaker} className={`flex max-w-[88%] animate-fade-up flex-col gap-1 ${student ? "self-end items-end" : "self-start items-start"}`}>
      <span className="flex items-center gap-1.5 px-1 text-xs font-semibold text-muted">
        {student ? (
          <>
            You {entry.inputMode === "voice" ? <Mic className="h-3 w-3" aria-label="spoken" /> : <Keyboard className="h-3 w-3" aria-label="typed" />}
          </>
        ) : (
          "Margaret"
        )}
      </span>
      <p
        className={`rounded-2xl px-4 py-2.5 text-[0.98rem] leading-relaxed ${
          student ? "rounded-br-md bg-teal-600 text-white" : "rounded-bl-md border border-line bg-white text-ink shadow-soft"
        } ${entry.pending ? "opacity-70" : ""} ${entry.failed ? "bg-teal-600/60" : ""}`}
      >
        {entry.text}
      </p>
      {entry.fallback && <span className="px-1 text-xs text-muted">Fallback reply (the AI response was unavailable)</span>}
      {entry.failed && (
        <span className="flex items-center gap-2 px-1 text-xs text-clay-600" role="alert">
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> {entry.failed.message}
          {entry.failed.retryable && (
            <button type="button" onClick={() => onRetry(entry)} className="inline-flex items-center gap-1 font-semibold underline underline-offset-2">
              <RotateCcw className="h-3 w-3" aria-hidden="true" /> Retry
            </button>
          )}
        </span>
      )}
    </li>
  );
}
