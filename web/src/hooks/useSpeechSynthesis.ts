import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playPcmStream, type Playback } from "../lib/pcmPlayer";

/**
 * Margaret's voice. Preferred: the natural server-side voice (streamed PCM). Fallback:
 * the browser's speech synthesis, restricted to female English voices and locked for
 * the whole session so she never changes voice mid-conversation.
 */
const PREFERRED = [
  // Neural voices (free in Microsoft Edge): the most natural-sounding option without an API.
  "Microsoft Sonia Online (Natural) - English (United Kingdom)",
  "Microsoft Libby Online (Natural) - English (United Kingdom)",
  "Microsoft Hollie Online (Natural) - English (United Kingdom)",
  "Microsoft Abbi Online (Natural) - English (United Kingdom)",
  // macOS high-quality voices (free download: System Settings → Accessibility → Spoken Content → Manage Voices).
  // Martha has the most mature British female sound, closest to an 82-year-old.
  "Martha (Premium)",
  "Martha (Enhanced)",
  "Serena (Premium)",
  "Kate (Premium)",
  "Stephanie (Premium)",
  "Serena (Enhanced)",
  "Kate (Enhanced)",
  "Stephanie (Enhanced)",
  "Google UK English Female",
  "Serena",
  "Martha",
  "Kate",
  "Stephanie",
  "Fiona",
  "Moira",
  "Microsoft Hazel - English (United Kingdom)",
  "Karen",
  "Tessa",
  "Samantha",
  "Victoria",
  "Microsoft Zira - English (United States)",
];

/** Common male system voices across macOS, Windows, ChromeOS and Android. */
const MALE = /\b(male|daniel|alex|fred|arthur|oliver|rishi|aaron|gordon|george|ryan|thomas|tom|lee|ralph|albert|bruce|junior|eddy|reed|rocko|grandpa|jacques|james|guy|david|mark|christopher|eric|brian|william|jamie|liam|nathan|evan|tony)\b/i;

/** Apple novelty and retro (Eloquence) voices: robotic or comic, never suitable for Margaret. */
const NOVELTY = /^(bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;

export function isLikelyMale(v: SpeechSynthesisVoice) {
  return MALE.test(v.name);
}

export function pickVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  for (const name of PREFERRED) {
    const v = voices.find((x) => x.name === name || x.name.startsWith(`${name} (`));
    if (v) return v;
  }
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en") && !isLikelyMale(v) && !NOVELTY.test(v.name));
  const highQuality = /premium|enhanced|natural|neural/i;
  return (
    english.find((v) => highQuality.test(v.name) && v.lang === "en-GB") ??
    english.find((v) => /female|woman/i.test(v.name) && v.lang === "en-GB") ??
    english.find((v) => /female|woman/i.test(v.name)) ??
    english.find((v) => v.lang === "en-GB") ??
    english[0] ??
    null
  );
}

export interface SpeakOptions {
  /** Server URL streaming this line in the natural voice. */
  naturalUrl?: string;
  /** Once the device voice has been used, keep it for the rest of the session (default true). */
  keepVoice?: boolean;
}

export function useSpeechSynthesis() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [speaking, setSpeaking] = useState(false);
  const [lastSource, setLastSource] = useState<"natural" | "device" | null>(null);
  // Hold a reference so Chrome doesn't garbage-collect the utterance mid-speech.
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const resolveRef = useRef<(() => void) | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const playbackRef = useRef<Playback | null>(null);
  const lockedVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const tokenRef = useRef(0);
  /** Set after a natural-voice failure so Margaret never switches voice mid-conversation. */
  const deviceOnlyRef = useRef(false);

  useEffect(() => {
    if (!supported) return;
    const load = () => setVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, [supported]);

  const voice = useMemo(() => lockedVoiceRef.current ?? pickVoice(voices), [voices]);

  const finish = useCallback(() => {
    if (watchdogRef.current) window.clearTimeout(watchdogRef.current);
    watchdogRef.current = null;
    utteranceRef.current = null;
    setSpeaking(false);
    const resolve = resolveRef.current;
    resolveRef.current = null;
    resolve?.();
  }, []);

  const cancel = useCallback(() => {
    tokenRef.current++;
    playbackRef.current?.cancel();
    playbackRef.current = null;
    if (supported) window.speechSynthesis.cancel();
    finish();
  }, [supported, finish]);

  /** Voices load asynchronously; wait briefly so the first line isn't spoken in a default (often male) voice. */
  const ensureVoice = useCallback(async () => {
    if (lockedVoiceRef.current) return lockedVoiceRef.current;
    let list = window.speechSynthesis.getVoices();
    if (!list.length) {
      await new Promise<void>((resolve) => {
        const t = window.setTimeout(resolve, 1500);
        window.speechSynthesis.addEventListener("voiceschanged", () => (window.clearTimeout(t), resolve()), { once: true });
      });
      list = window.speechSynthesis.getVoices();
    }
    lockedVoiceRef.current = pickVoice(list);
    return lockedVoiceRef.current;
  }, []);

  const speakWithDevice = useCallback(
    async (text: string, token: number) => {
      if (!supported) return;
      const chosen = await ensureVoice();
      if (token !== tokenRef.current) return;
      await new Promise<void>((resolve) => {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        if (chosen) u.voice = chosen;
        u.lang = chosen?.lang ?? "en-GB";
        u.rate = 0.9;
        u.pitch = 1;
        u.onend = finish;
        u.onerror = finish;
        utteranceRef.current = u;
        resolveRef.current = resolve;
        setSpeaking(true);
        setLastSource("device");
        // Some engines never fire onend; never let the UI get stuck in "speaking".
        watchdogRef.current = window.setTimeout(finish, 4000 + text.length * 120);
        window.speechSynthesis.speak(u);
      });
    },
    [supported, ensureVoice, finish],
  );

  /** Speak text; resolves when finished or cancelled. Never rejects. */
  const speak = useCallback(
    async (text: string, opts: SpeakOptions = {}) => {
      if (!text.trim()) return;
      cancel();
      const token = tokenRef.current;
      if (opts.naturalUrl && !deviceOnlyRef.current) {
        setSpeaking(true);
        const playback = playPcmStream(opts.naturalUrl, { onStart: () => setLastSource("natural") });
        playbackRef.current = playback;
        const result = await playback.done;
        if (playbackRef.current === playback) playbackRef.current = null;
        if (token !== tokenRef.current || result === "cancelled") return;
        if (result === "done") return finish();
        // Natural voice unavailable (offline, quota, unsupported audio): fall back to the device voice
        // and stay on it for the rest of this session, so her voice stays consistent.
        if (opts.keepVoice !== false) deviceOnlyRef.current = true;
      }
      await speakWithDevice(text, token);
    },
    [cancel, finish, speakWithDevice],
  );

  const canSpeak = supported || typeof window.AudioContext === "function";
  return { supported: canSpeak, deviceSupported: supported, voice, voices, speaking, lastSource, speak, cancel };
}
