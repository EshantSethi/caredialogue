/**
 * Plays Margaret's natural voice: raw 16-bit PCM streamed from the server, scheduled
 * gap-free with the Web Audio API so playback starts before synthesis finishes.
 */
export type PlayResult = "done" | "failed" | "cancelled";

export interface Playback {
  done: Promise<PlayResult>;
  cancel: () => void;
}

const SAMPLE_RATE = 24_000;
const MIN_CHUNK_BYTES = SAMPLE_RATE * 2 * 0.2; // schedule ~200 ms at a time
const START_DELAY_S = 0.08;

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (typeof Ctor !== "function") return null;
  ctx = new Ctor();
  return ctx;
}

/** Call from a click/tap handler so browsers allow audio playback later on. */
export function unlockAudio() {
  const c = audioContext();
  if (c && c.state === "suspended") void c.resume().catch(() => undefined);
}

export function pcmToFloat32(bytes: Uint8Array): Float32Array<ArrayBuffer> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength - (bytes.byteLength % 2));
  const out = new Float32Array(view.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
  return out;
}

export function playPcmStream(url: string, opts: { firstAudioTimeoutMs?: number; onStart?: () => void } = {}): Playback {
  const controller = new AbortController();
  const sources: AudioBufferSourceNode[] = [];
  let settle: (r: PlayResult) => void = () => undefined;
  let settled = false;
  const done = new Promise<PlayResult>((resolve) => {
    settle = (r) => {
      if (settled) return;
      settled = true;
      resolve(r);
    };
  });

  const cancel = () => {
    controller.abort();
    for (const s of sources) {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    }
    settle("cancelled");
  };

  void (async () => {
    const c = audioContext();
    if (!c) return settle("failed");
    if (c.state === "suspended") await c.resume().catch(() => undefined);
    if (c.state !== "running") return settle("failed");

    const timer = window.setTimeout(() => controller.abort(), opts.firstAudioTimeoutMs ?? 12_000);
    let nextTime = 0;
    let scheduled = 0;
    let lastSource: AudioBufferSourceNode | null = null;

    const schedule = (bytes: Uint8Array) => {
      const samples = pcmToFloat32(bytes);
      if (!samples.length) return;
      const buffer = c.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.connect(c.destination);
      const at = Math.max(nextTime, c.currentTime + START_DELAY_S);
      src.start(at);
      nextTime = at + buffer.duration;
      sources.push(src);
      lastSource = src;
      if (scheduled++ === 0) opts.onStart?.();
    };

    try {
      const res = await fetch(url, { signal: controller.signal, headers: { Accept: "audio/L16" } });
      if (!res.ok || !res.body) {
        window.clearTimeout(timer);
        return settle("failed");
      }
      const reader = res.body.getReader();
      let pending: Uint8Array[] = [];
      let pendingBytes = 0;
      const flush = () => {
        if (!pendingBytes) return;
        const all = new Uint8Array(pendingBytes);
        let o = 0;
        for (const p of pending) {
          all.set(p, o);
          o += p.byteLength;
        }
        // Keep an odd trailing byte for the next chunk so samples are never split.
        const even = pendingBytes - (pendingBytes % 2);
        pending = even < pendingBytes ? [all.slice(even)] : [];
        pendingBytes -= even;
        schedule(all.subarray(0, even));
      };
      for (;;) {
        let chunk: ReadableStreamReadResult<Uint8Array>;
        try {
          chunk = await reader.read();
        } catch {
          break; // network cut mid-stream: play what we have
        }
        if (chunk.done) break;
        window.clearTimeout(timer);
        pending.push(chunk.value);
        pendingBytes += chunk.value.byteLength;
        if (pendingBytes >= MIN_CHUNK_BYTES) flush();
      }
      flush();
    } catch {
      // aborted (cancel or first-audio timeout) or network failure
    }
    window.clearTimeout(timer);
    if (settled) return;
    if (!scheduled || !lastSource) return settle("failed");

    // Resolve when the last scheduled buffer finishes (with a watchdog in case onended never fires).
    const remainingMs = Math.max(0, (nextTime - c.currentTime) * 1000);
    const watchdog = window.setTimeout(() => settle("done"), remainingMs + 1500);
    (lastSource as AudioBufferSourceNode).onended = () => {
      window.clearTimeout(watchdog);
      settle("done");
    };
  })();

  return { done, cancel };
}
