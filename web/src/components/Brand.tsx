import { FlaskConical, Sparkles } from "lucide-react";
import type { Mode } from "../lib/types";

export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="var(--color-teal-600)" />
      <path d="M9 11.5C9 9.6 10.6 8 12.5 8h7C21.4 8 23 9.6 23 11.5v5c0 1.9-1.6 3.5-3.5 3.5H15l-4 3.5V20c-1.1-.4-2-1.7-2-3.5z" fill="var(--color-paper)" />
      <path d="M16 16.6s-3-1.8-3-3.6c0-.9.7-1.6 1.6-1.6.6 0 1.1.3 1.4.8.3-.5.8-.8 1.4-.8.9 0 1.6.7 1.6 1.6 0 1.8-3 3.6-3 3.6z" fill="var(--color-teal-600)" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className={`leading-tight ${compact ? "hidden sm:block" : ""}`}>
        <div className="font-serif text-lg font-semibold tracking-tight text-ink">CareDialogue</div>
        {!compact && <div className="hidden text-xs text-muted sm:block">Practice with empathy. Care with dignity.</div>}
      </div>
    </div>
  );
}

export function ModeBadge({ mode }: { mode: Mode | null }) {
  if (!mode) return null;
  return mode === "live" ? (
    <span className="chip border-teal-200 bg-teal-50 text-teal-800" title="Margaret's replies are generated live by an AI model.">
      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Live AI
    </span>
  ) : (
    <span
      className="chip border-amber-700/25 bg-amber-50 text-amber-700"
      title="No AI model is configured. Margaret's replies come from deterministic demo rules, not a live language model."
    >
      <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" /> Demo mode<span className="hidden sm:inline"> · scripted responses</span>
    </span>
  );
}
