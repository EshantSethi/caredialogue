import { useState } from "react";
import { ArrowRight, CheckCircle2, Clock, Ear, Keyboard, Mic, ShieldCheck, Target, Volume2, XCircle } from "lucide-react";
import { Logo, ModeBadge } from "../components/Brand";
import { MargaretAvatar } from "../components/MargaretAvatar";
import { LevelMeter } from "../components/LevelMeter";
import { useMicLevel } from "../hooks/useMicLevel";
import { getRecognitionCtor } from "../hooks/useSpeechRecognition";
import { useSpeechSynthesis } from "../hooks/useSpeechSynthesis";
import type { ScenarioInfo } from "../lib/types";
import { unlockAudio } from "../lib/pcmPlayer";

type Status = "idle" | "checking" | "ok" | "fail";

function StatusIcon({ status }: { status: Status }) {
  if (status === "ok") return <CheckCircle2 className="h-5 w-5 text-teal-600" aria-label="Ready" />;
  if (status === "fail") return <XCircle className="h-5 w-5 text-clay-600" aria-label="Not available" />;
  return <span className="h-5 w-5 rounded-full border-2 border-line-strong" aria-hidden="true" />;
}

function ReadinessCheck({ naturalVoice }: { naturalVoice: boolean }) {
  const mic = useMicLevel();
  const tts = useSpeechSynthesis();
  const [micStatus, setMicStatus] = useState<Status>("idle");
  const [speakerStatus, setSpeakerStatus] = useState<Status>("idle");
  const recognitionSupported = getRecognitionCtor() !== null;

  const testMic = async () => {
    setMicStatus("checking");
    const result = await mic.start();
    if (result !== "granted") return setMicStatus("fail");
    setMicStatus("ok");
    window.setTimeout(() => mic.stop(), 6000);
  };

  const testSpeaker = async () => {
    if (!tts.supported) return setSpeakerStatus("fail");
    unlockAudio();
    setSpeakerStatus("checking");
    await tts.speak("Hello, dear. Can you hear me all right?", { naturalUrl: naturalVoice ? "/api/voice/sample" : undefined, keepVoice: false });
    setSpeakerStatus("ok");
  };

  const micMessage =
    mic.permission === "denied"
      ? "Microphone access is blocked. Allow it in your browser's site settings, or use text input."
      : mic.permission === "unsupported"
        ? "This browser can't access a microphone. You can type instead."
        : mic.permission === "error"
          ? "No microphone was found. You can type instead."
          : micStatus === "ok"
            ? "Say something — the bars should move."
            : "Checks your browser can hear you.";

  return (
    <section aria-labelledby="ready-title" className="card p-5 sm:p-6">
      <h2 id="ready-title" className="text-lg font-semibold">
        Readiness check
      </h2>
      <p className="mt-1 text-sm text-muted">Optional, but recommended before a voice session.</p>
      <ul className="mt-4 divide-y divide-line">
        <li className="flex items-center gap-3 py-3">
          <StatusIcon status={micStatus} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Microphone</p>
            <p className="text-sm text-muted" aria-live="polite">
              {micMessage}
            </p>
          </div>
          {micStatus === "ok" && <LevelMeter level={mic.level} active={mic.level > 0} />}
          <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={testMic} disabled={micStatus === "checking"}>
            <Mic className="h-4 w-4" aria-hidden="true" /> Test
          </button>
        </li>
        <li className="flex items-center gap-3 py-3">
          <StatusIcon status={recognitionSupported ? "ok" : "fail"} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Speech recognition</p>
            <p className="text-sm text-muted">
              {recognitionSupported ? "Supported in this browser." : "Not supported here — use Chrome or Edge for voice, or type your replies."}
            </p>
          </div>
          <Ear className="h-5 w-5 text-muted" aria-hidden="true" />
        </li>
        <li className="flex items-center gap-3 py-3">
          <StatusIcon status={speakerStatus} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Speaker</p>
            <p className="text-sm text-muted">
              {!tts.supported
                ? "Voice playback isn't supported here. Margaret's words will appear as text."
                : speakerStatus === "ok" && tts.lastSource === "device"
                  ? `The natural voice wasn't available, so your device's “${tts.voice?.name ?? "default"}” voice was used.`
                  : naturalVoice
                    ? "Margaret speaks with a natural, AI-generated voice."
                    : tts.voice
                      ? `Margaret will use your device's “${tts.voice.name}” voice.`
                      : "Plays a short sample of Margaret's voice."}
            </p>
          </div>
          <button type="button" className="btn-secondary px-3 py-2 text-sm" onClick={testSpeaker} disabled={speakerStatus === "checking"}>
            <Volume2 className="h-4 w-4" aria-hidden="true" /> Play
          </button>
        </li>
      </ul>
    </section>
  );
}

export function Welcome({ info, error, onStart, starting }: { info: ScenarioInfo | null; error: string | null; onStart: () => void; starting: boolean }) {
  const p = info?.profile;
  const s = info?.scenario;
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <ModeBadge mode={info?.mode ?? null} />
      </header>

      <main className="mx-auto grid max-w-6xl gap-8 px-5 pb-16 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-12">
        <div className="animate-fade-up pt-2 lg:pt-8">
          <p className="eyebrow">AI-powered care communication simulator</p>
          <h1 className="mt-3 text-[2.1rem] leading-[1.15] font-semibold sm:text-[2.6rem]">Practise a difficult conversation before it matters.</h1>
          <p className="mt-4 max-w-xl text-lg text-ink-soft">
            Speak with Margaret, a fictional resident who doesn't want a shower this morning. She responds to <em>how</em> you communicate — then you get
            feedback on communication, consent and dignity.
          </p>

          <ul className="mt-6 flex flex-wrap gap-2" aria-label="Principles">
            <li className="chip">Person-centred care</li>
            <li className="chip">Autonomy &amp; informed consent</li>
            <li className="chip">Safe, reflective learning</li>
          </ul>

          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["Talk", "Use your voice, or type if you prefer."],
              ["Adapt", "Margaret reacts to patience, pressure and repair."],
              ["Reflect", "Get evidence-based feedback from your own words."],
            ].map(([title, text], i) => (
              <li key={title} className="rounded-xl border border-line bg-white/60 p-4">
                <span className="font-serif text-sm text-teal-700">0{i + 1}</span>
                <p className="mt-1 font-semibold">{title}</p>
                <p className="mt-0.5 text-sm text-muted">{text}</p>
              </li>
            ))}
          </ol>

          <div className="mt-8 flex gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-800" role="note">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              <strong>Fictional practice only.</strong> Please don't use real names or details of residents, patients, colleagues or yourself. Conversations
              are kept in memory only for this session and are not stored afterwards. In Chrome, speech recognition audio may be processed by the browser
              vendor's servers.
            </p>
          </div>

          <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <button type="button" className="btn-primary px-6 py-3.5 text-base whitespace-nowrap" onClick={() => (unlockAudio(), onStart())} disabled={!info || starting}>
              {starting ? "Starting…" : "Start simulation"} <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <Keyboard className="h-4 w-4" aria-hidden="true" /> Voice works best in Chrome or Edge. Text input always available.
            </p>
          </div>
          {error && (
            <p role="alert" className="mt-4 rounded-lg bg-clay-50 px-4 py-3 text-sm text-clay-600">
              {error}
            </p>
          )}
        </div>

        <div className="space-y-5 lg:pt-8">
          <section aria-labelledby="resident-title" className="card overflow-hidden">
            <div className="flex items-center gap-5 border-b border-line bg-sand/60 p-5 sm:p-6">
              <MargaretAvatar size={92} />
              <div>
                <p className="eyebrow">Fictional resident</p>
                <h2 id="resident-title" className="text-2xl font-semibold">
                  {p ? `${p.name}, ${p.age}` : "Loading…"}
                </h2>
                <p className="text-sm text-muted">{p?.room}</p>
              </div>
            </div>
            {p && s && (
              <div className="space-y-4 p-5 text-[0.95rem] sm:p-6">
                <p className="text-ink-soft">
                  {p.background} {p.personality}
                </p>
                <p className="text-ink-soft">{p.memory}</p>
                <div className="rounded-xl bg-paper p-4">
                  <p className="text-xs font-semibold tracking-wide text-muted uppercase">This morning</p>
                  <p className="mt-1 text-ink-soft">{s.setting}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                  <p className="flex gap-2">
                    <Target className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
                    <span>
                      <strong className="font-semibold">Your objective: </strong>
                      {s.objective}
                    </span>
                  </p>
                  <p className="flex items-center gap-1.5 text-sm whitespace-nowrap text-muted">
                    <Clock className="h-4 w-4" aria-hidden="true" /> {s.estimatedMinutes}
                  </p>
                </div>
              </div>
            )}
          </section>
          <ReadinessCheck naturalVoice={info?.voice === "natural"} />
        </div>
      </main>
    </div>
  );
}
