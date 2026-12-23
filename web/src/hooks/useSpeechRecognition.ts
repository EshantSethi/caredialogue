import { useCallback, useEffect, useRef, useState } from "react";

/** Minimal typings for the (still prefixed in Chromium) Web Speech API. */
interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  0: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface RecognitionErrorEvent {
  error: string;
}
export interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: RecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

export function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type RecognitionErrorKind = "permission" | "no-speech" | "network" | "audio" | "unknown";

const ERROR_MAP: Record<string, RecognitionErrorKind> = {
  "not-allowed": "permission",
  "service-not-allowed": "permission",
  "no-speech": "no-speech",
  network: "network",
  "audio-capture": "audio",
};

interface Options {
  lang?: string;
  /** Called once per listening session with the final transcript (may be empty). */
  onFinal: (text: string) => void;
  onError?: (kind: RecognitionErrorKind) => void;
}

/**
 * Push-to-talk speech recognition. A fresh recogniser is created for every
 * listening session; `stop()` delivers the final text, `abort()` discards it.
 */
export function useSpeechRecognition({ lang = "en-GB", onFinal, onError }: Options) {
  const [supported] = useState(() => getRecognitionCtor() !== null);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef("");
  const discardRef = useRef(false);
  const callbacks = useRef({ onFinal, onError });
  callbacks.current = { onFinal, onError };

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor || recRef.current) return false;
    const rec = new Ctor();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    discardRef.current = false;
    setInterim("");

    rec.onresult = (e) => {
      let finalText = "";
      let interimText = "";
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) finalText += r[0].transcript;
        else interimText += r[0].transcript;
      }
      finalRef.current = finalText;
      setInterim(`${finalText} ${interimText}`.trim());
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      callbacks.current.onError?.(ERROR_MAP[e.error] ?? "unknown");
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      const text = (finalRef.current || "").replace(/\s+/g, " ").trim();
      setInterim("");
      if (!discardRef.current) callbacks.current.onFinal(text);
    };

    try {
      rec.start();
    } catch {
      return false;
    }
    recRef.current = rec;
    setListening(true);
    return true;
  }, [lang]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const abort = useCallback(() => {
    discardRef.current = true;
    recRef.current?.abort();
    recRef.current = null;
    setListening(false);
    setInterim("");
  }, []);

  useEffect(() => () => {
    discardRef.current = true;
    recRef.current?.abort();
  }, []);

  return { supported, listening, interim, start, stop, abort };
}
