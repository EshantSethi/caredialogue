import { useEffect, useRef } from "react";
import { HeartHandshake, Phone } from "lucide-react";
import type { SupportMessage } from "../lib/types";

/**
 * Out-of-character support panel. Visually distinct from Margaret (slate,
 * not teal) so it's unmistakably the app speaking, not the resident.
 */
export function SupportDialog({
  support,
  onEnd,
  onResume,
  busy,
}: {
  support: SupportMessage;
  onEnd: () => void;
  onResume: () => void;
  busy: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = dialogRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), [tabindex='0']");
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => document.removeEventListener("keydown", trap);
  }, []);

  const urgent = support.kind === "urgent";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 backdrop-blur-[2px] sm:items-center">
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="support-title"
        aria-describedby="support-body"
        className="w-full max-w-lg animate-fade-up rounded-2xl border border-slate-600/20 bg-white p-6 shadow-lift sm:p-7"
      >
        <div className="mb-4 flex items-center gap-3">
          <span className={`flex h-11 w-11 items-center justify-center rounded-full ${urgent ? "bg-clay-50 text-clay-600" : "bg-slate-50 text-slate-600"}`}>
            {urgent ? <Phone className="h-5 w-5" aria-hidden="true" /> : <HeartHandshake className="h-5 w-5" aria-hidden="true" />}
          </span>
          <div>
            <p className="text-xs font-semibold tracking-[0.12em] text-slate-600 uppercase">Out of character · CareDialogue</p>
            <h2 id="support-title" ref={headingRef} tabIndex={-1} className="text-xl font-semibold outline-none">
              {support.title}
            </h2>
          </div>
        </div>
        <div id="support-body" className="space-y-3 text-ink-soft">
          {support.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {support.allowResume && (
            <button type="button" className="btn-secondary" onClick={onResume} disabled={busy}>
              I'm ready to return
            </button>
          )}
          <button type="button" className="btn bg-slate-600 text-white hover:bg-slate-700" onClick={onEnd} disabled={busy}>
            End session
          </button>
        </div>
        {support.allowResume && <p className="mt-3 text-sm text-muted">Only return if you feel ready — there's no penalty for stopping here.</p>}
      </div>
    </div>
  );
}
