import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Download,
  Ear,
  HandHeart,
  HeartHandshake,
  LifeBuoy,
  MessageCircleQuestion,
  MessagesSquare,
  RotateCcw,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { Logo, ModeBadge } from "../components/Brand";
import { downloadReport } from "../lib/reportExport";
import type { FeedbackReport, Rating, TimelineItem } from "../lib/types";

const RATING_STEPS: Rating[] = ["Developing", "Effective", "Strong"];

/** Merge events that share a turn and speaker so each quote is shown once. */
export function groupTimeline(items: TimelineItem[]) {
  const groups: { key: string; items: TimelineItem[] }[] = [];
  for (const t of items) {
    const last = groups[groups.length - 1];
    const first = last?.items[0];
    if (first && first.studentTurn === t.studentTurn && first.speaker === t.speaker) last.items.push(t);
    else groups.push({ key: `${t.studentTurn}-${t.speaker}-${groups.length}`, items: [t] });
  }
  return groups;
}

function RatingScale({ rating }: { rating: Rating }) {
  const idx = RATING_STEPS.indexOf(rating);
  return (
    <div className="flex items-center gap-2" aria-label={`Rating: ${rating}`}>
      <div className="flex gap-1" aria-hidden="true">
        {RATING_STEPS.map((r, i) => (
          <span key={r} className={`h-1.5 w-6 rounded-full ${i <= idx ? "bg-teal-600" : "bg-line"}`} />
        ))}
      </div>
      <span className="text-sm font-semibold text-teal-800">{rating}</span>
    </div>
  );
}

const DIM_ICONS: Record<string, typeof Ear> = {
  communication: MessagesSquare,
  consent_autonomy: ShieldCheck,
  dignity_respect: HandHeart,
  empathy_listening: Ear,
};

const EVENT_STYLE: Record<string, { icon: typeof Ear; tone: string }> = {
  concern_acknowledged: { icon: Ear, tone: "text-teal-700 bg-teal-50" },
  choice_offered: { icon: MessagesSquare, tone: "text-teal-700 bg-teal-50" },
  consent_requested: { icon: MessageCircleQuestion, tone: "text-teal-700 bg-teal-50" },
  commitment_made: { icon: HeartHandshake, tone: "text-teal-700 bg-teal-50" },
  communication_repaired: { icon: Wrench, tone: "text-teal-700 bg-teal-50" },
  refusal_respected: { icon: ShieldCheck, tone: "text-teal-700 bg-teal-50" },
  pressure_applied: { icon: TriangleAlert, tone: "text-clay-600 bg-clay-50" },
  consent_given: { icon: CheckCircle2, tone: "text-slate-600 bg-slate-50" },
  alternative_agreed: { icon: CheckCircle2, tone: "text-slate-600 bg-slate-50" },
  consent_declined: { icon: CircleAlert, tone: "text-slate-600 bg-slate-50" },
  support_requested: { icon: LifeBuoy, tone: "text-slate-600 bg-slate-50" },
  paused_for_support: { icon: LifeBuoy, tone: "text-slate-600 bg-slate-50" },
};

export function Feedback({ report, onRestart, onHome }: { report: FeedbackReport; onRestart: () => void; onHome: () => void }) {
  const [reflection, setReflection] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  const minutes = Math.max(1, Math.round(report.stats.durationSec / 60));
  const empty = report.stats.studentTurns === 0;

  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <ModeBadge mode={report.mode} />
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-16 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Session feedback</p>
            <h1 ref={headingRef} tabIndex={-1} className="mt-2 text-3xl font-semibold outline-none sm:text-[2.2rem]">
              Your conversation with Margaret
            </h1>
            <p className="mt-1 text-sm text-muted">
              {report.stats.studentTurns} {report.stats.studentTurns === 1 ? "turn" : "turns"} · about {minutes} min · {report.stats.voiceTurns} spoken
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={() => downloadReport(report, reflection)}>
              <Download className="h-4 w-4" aria-hidden="true" /> Download report
            </button>
            <button type="button" className="btn-primary" onClick={onRestart}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Practise again
            </button>
          </div>
        </div>

        {report.escalation && report.escalation !== "manual" && (
          <div className="mt-6 flex gap-3 rounded-xl border border-slate-600/20 bg-slate-50 p-4 text-slate-700" role="note">
            <HeartHandshake className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
            <p>
              This session was paused for your wellbeing. The feedback below is secondary — please make sure you've spoken with your trainer or supervisor.
            </p>
          </div>
        )}

        <section className="card mt-6 p-6 sm:p-7" aria-labelledby="outcome-title">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Outcome</p>
          <h2 id="outcome-title" className="mt-1 text-xl font-semibold">
            {report.outcome.label}
          </h2>
          <p className="mt-1 text-sm text-teal-800">{report.outcome.note}</p>
          <p className="mt-4 text-[1.02rem] text-ink-soft">{report.overallSummary}</p>
        </section>

        {!empty && (
          <>
            <section className="mt-8" aria-labelledby="dims-title">
              <h2 id="dims-title" className="text-xl font-semibold">
                How you did
              </h2>
              <p className="mt-1 text-sm text-muted">Descriptive, formative ratings based only on what you said in this session.</p>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {report.dimensions.map((d) => {
                  const Icon = DIM_ICONS[d.key] ?? MessagesSquare;
                  return (
                    <article key={d.key} className="card flex flex-col p-5" aria-labelledby={`dim-${d.key}`}>
                      <div className="flex items-start justify-between gap-3">
                        <h3 id={`dim-${d.key}`} className="flex items-center gap-2 text-lg font-semibold">
                          <Icon className="h-5 w-5 text-teal-700" aria-hidden="true" /> {d.label}
                        </h3>
                      </div>
                      <div className="mt-2">
                        <RatingScale rating={d.rating} />
                      </div>
                      <p className="mt-3 text-[0.95rem] text-ink-soft">{d.summary}</p>
                      {d.evidence.length > 0 && (
                        <ul className="mt-4 space-y-3 border-t border-line pt-4">
                          {d.evidence.map((e) => (
                            <li key={`${e.turn}-${e.quote}`} className="flex gap-2.5 text-sm">
                              {e.effect === "helped" ? (
                                <ThumbsUp className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-label="Helped" />
                              ) : (
                                <ThumbsDown className="mt-0.5 h-4 w-4 shrink-0 text-clay-600" aria-label="Hindered" />
                              )}
                              <span>
                                <q className="text-ink">{e.quote}</q> <span className="text-muted">· turn {e.turn}</span>
                                <span className="mt-0.5 block text-muted">{e.why}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>

            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <section className="card p-5" aria-labelledby="strengths-title">
                <h2 id="strengths-title" className="text-lg font-semibold">
                  Strengths
                </h2>
                <ul className="mt-3 space-y-2">
                  {report.strengths.map((s) => (
                    <li key={s} className="flex gap-2 text-[0.95rem] text-ink-soft">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" /> {s}
                    </li>
                  ))}
                  {report.strengths.length === 0 && <li className="text-sm text-muted">Not enough evidence yet — try a longer conversation.</li>}
                </ul>
              </section>
              <section className="card p-5" aria-labelledby="improve-title">
                <h2 id="improve-title" className="text-lg font-semibold">
                  Areas to develop
                </h2>
                <ul className="mt-3 space-y-2">
                  {report.improvements.map((s) => (
                    <li key={s} className="flex gap-2 text-[0.95rem] text-ink-soft">
                      <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" /> {s}
                    </li>
                  ))}
                </ul>
              </section>
            </div>

            {report.alternatives.length > 0 && (
              <section className="mt-8" aria-labelledby="alt-title">
                <h2 id="alt-title" className="text-xl font-semibold">
                  Try saying it differently
                </h2>
                <div className="mt-4 space-y-3">
                  {report.alternatives.map((a) => (
                    <div key={`${a.turn}-${a.original}`} className="card grid gap-3 p-5 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold tracking-wide text-clay-600 uppercase">You said · turn {a.turn}</p>
                        <p className="mt-1 text-ink-soft">“{a.original}”</p>
                      </div>
                      <div className="md:border-l md:border-line md:pl-4">
                        <p className="text-xs font-semibold tracking-wide text-teal-700 uppercase">You could say</p>
                        <p className="mt-1 text-ink">“{a.suggestion}”</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-8" aria-labelledby="timeline-title">
              <h2 id="timeline-title" className="text-xl font-semibold">
                Conversation timeline
              </h2>
              <p className="mt-1 text-sm text-muted">Key moments detected in your conversation, linked to what was said.</p>
              {report.timeline.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No notable moments were detected.</p>
              ) : (
                <ol className="mt-4 space-y-0 border-l-2 border-line pl-5">
                  {groupTimeline(report.timeline).map(({ key, items }) => {
                    const t = items[0]!;
                    const negative = items.some((x) => x.type === "pressure_applied");
                    const style = negative ? EVENT_STYLE.pressure_applied! : (EVENT_STYLE[t.type] ?? EVENT_STYLE.consent_declined!);
                    const Icon = style.icon;
                    return (
                      <li key={key} className="relative pb-5">
                        <span className={`absolute top-0 -left-[33px] flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-paper ${style.tone}`}>
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                          <span className="text-muted">{t.speaker === "margaret" ? "Margaret" : t.speaker === "system" ? "Session" : "You"} · turn {t.studentTurn}</span>
                          {items.map((x) => (
                            <span
                              key={x.type}
                              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${x.type === "pressure_applied" ? "bg-clay-50 text-clay-600" : "bg-teal-50 text-teal-800"}`}
                            >
                              {x.label}
                            </span>
                          ))}
                        </p>
                        {t.speaker !== "system" && <p className="mt-1 line-clamp-2 text-sm text-ink-soft">“{t.quote}”</p>}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </>
        )}

        <section className="mt-8 rounded-2xl border border-teal-200 bg-teal-50 p-6" aria-labelledby="reflect-title">
          <h2 id="reflect-title" className="flex items-center gap-2 text-lg font-semibold text-teal-800">
            <MessageCircleQuestion className="h-5 w-5" aria-hidden="true" /> Reflection
          </h2>
          <p className="mt-2 font-serif text-lg text-ink">{report.reflectionQuestion}</p>
          <label htmlFor="reflection" className="mt-4 block text-sm text-teal-800">
            Your thoughts (optional — stays on this device and is included only if you download the report)
          </label>
          <textarea
            id="reflection"
            value={reflection}
            onChange={(e) => setReflection(e.target.value)}
            rows={3}
            maxLength={2000}
            className="mt-1.5 w-full rounded-xl border border-teal-200 bg-white p-3 text-[0.95rem] focus:border-teal-500 focus:outline-none"
          />
        </section>

        <details className="card mt-8 p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
            Full transcript <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </summary>
          <ol className="mt-4 space-y-2 text-[0.95rem]">
            {report.transcript.map((e) => (
              <li key={e.id} className={e.speaker === "system" ? "text-sm text-slate-600 italic" : ""}>
                {e.speaker !== "system" && <strong>{e.speaker === "student" ? `You${e.studentTurn ? ` (turn ${e.studentTurn})` : ""}` : "Margaret"}: </strong>}
                {e.text}
              </li>
            ))}
          </ol>
        </details>

        <footer className="mt-8 space-y-2 border-t border-line pt-6 text-xs text-muted">
          <p>{report.disclaimer}</p>
          <p>
            Feedback {report.generatedBy === "model" ? "written by the AI model, then checked against your transcript" : "generated by transparent rules from your transcript"}.
            {report.removedUnverifiedQuotes > 0 && ` ${report.removedUnverifiedQuotes} quote(s) that could not be matched to the transcript were removed.`}
          </p>
          {report.usage && (
            <p data-testid="usage">
              Session diagnostics: {report.usage.model} · {report.usage.modelCalls} model calls · {report.usage.inputTokens.toLocaleString()} input /{" "}
              {report.usage.outputTokens.toLocaleString()} output tokens · est. ${report.usage.estimatedCostUsd.toFixed(4)}
              {report.usage.avgTurnLatencyMs !== null && ` · avg reply ${(report.usage.avgTurnLatencyMs / 1000).toFixed(1)}s`}
            </p>
          )}
          <button type="button" className="btn-ghost -ml-3 mt-2 px-3 py-1.5 text-sm" onClick={onHome}>
            Back to start
          </button>
        </footer>
      </main>
    </div>
  );
}
