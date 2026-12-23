/** Microphone level bars driven by the real analyser level (0–1). */
export function LevelMeter({ level, active, bars = 5 }: { level: number; active: boolean; bars?: number }) {
  const weights = [0.55, 0.8, 1, 0.8, 0.55, 0.7, 0.9];
  return (
    <div className="flex h-6 items-center gap-[3px]" aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => {
        const h = active ? Math.max(0.15, Math.min(1, level * 1.6 * (weights[i % weights.length] ?? 1))) : 0.15;
        return (
          <span
            key={i}
            className={`w-[3px] rounded-full transition-[height] duration-75 ${active ? "bg-teal-600" : "bg-line-strong"}`}
            style={{ height: `${Math.round(h * 24)}px` }}
          />
        );
      })}
    </div>
  );
}
