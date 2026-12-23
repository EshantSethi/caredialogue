import { useCallback, useEffect, useRef, useState } from "react";

export type MicPermission = "unknown" | "granted" | "denied" | "unsupported" | "error";

/**
 * Real microphone input level (0–1) from an AnalyserNode, so the on-screen
 * meter reflects actual audio rather than a decorative animation.
 */
export function useMicLevel() {
  const [level, setLevel] = useState(0);
  const [permission, setPermission] = useState<MicPermission>(() =>
    typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function" ? "unknown" : "unsupported",
  );
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    void ctxRef.current?.close().catch(() => undefined);
    ctxRef.current = null;
    setLevel(0);
  }, []);

  const start = useCallback(async (): Promise<MicPermission> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setPermission("unsupported");
      return "unsupported";
    }
    if (streamRef.current) return "granted";
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      ctxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.fftSize);
      let last = 0;
      const tick = (t: number) => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (const v of data) sum += ((v - 128) / 128) ** 2;
        const rms = Math.sqrt(sum / data.length);
        if (t - last > 60) {
          setLevel(Math.min(1, rms * 4));
          last = t;
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
      setPermission("granted");
      return "granted";
    } catch (err) {
      const name = (err as { name?: string }).name;
      const result: MicPermission = name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error";
      setPermission(result);
      return result;
    }
  }, []);

  useEffect(() => stop, [stop]);

  return { level, permission, start, stop };
}
