import type { FeedbackReport } from "./types";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A self-contained, printable HTML report (fictional practice content only). */
export function reportToHtml(r: FeedbackReport, reflection: string): string {
  const date = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  const dims = r.dimensions
    .map(
      (d) => `<section><h3>${esc(d.label)} — <span class="rating">${d.rating}</span></h3><p>${esc(d.summary)}</p>${
        d.evidence.length
          ? `<ul>${d.evidence.map((e) => `<li><strong>${e.effect === "helped" ? "Helped" : "Hindered"} (turn ${e.turn}):</strong> “${esc(e.quote)}” — ${esc(e.why)}</li>`).join("")}</ul>`
          : ""
      }</section>`,
    )
    .join("");
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
  const transcript = r.transcript
    .filter((e) => e.speaker !== "system")
    .map((e) => `<p><strong>${e.speaker === "student" ? "You" : "Margaret"}:</strong> ${esc(e.text)}</p>`)
    .join("");
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><title>CareDialogue session report</title>
<style>body{font-family:Georgia,serif;max-width:760px;margin:40px auto;padding:0 20px;color:#23272b;line-height:1.55}h1,h2,h3{font-weight:600}h2{margin-top:2em;border-bottom:1px solid #e3dccf;padding-bottom:.3em}.rating{color:#2f6f68}.note{background:#eef5f3;padding:12px 16px;border-radius:8px}.muted{color:#646a70;font-size:.9em}</style></head><body>
<h1>CareDialogue — session report</h1>
<p class="muted">${esc(date)} · ${r.stats.studentTurns} turns · ${Math.round(r.stats.durationSec / 60)} min · ${r.mode === "demo" ? "Demo mode (scripted responses)" : "Live AI"}</p>
<p class="note"><strong>Fictional practice content only.</strong> ${esc(r.disclaimer)}</p>
<h2>Outcome</h2><p><strong>${esc(r.outcome.label)}.</strong> ${esc(r.outcome.note)}</p><p>${esc(r.overallSummary)}</p>
<h2>Feedback</h2>${dims}
<h2>Strengths</h2>${list(r.strengths)}<h2>Areas to develop</h2>${list(r.improvements)}
${r.alternatives.length ? `<h2>Alternative phrasing</h2><ul>${r.alternatives.map((a) => `<li>You said: “${esc(a.original)}”<br>You could say: “${esc(a.suggestion)}”</li>`).join("")}</ul>` : ""}
<h2>Timeline</h2><ul>${r.timeline.map((t) => `<li>Turn ${t.studentTurn}: ${esc(t.label)}</li>`).join("") || "<li>No notable events.</li>"}</ul>
<h2>Reflection</h2><p><em>${esc(r.reflectionQuestion)}</em></p>${reflection.trim() ? `<p>${esc(reflection)}</p>` : ""}
<h2>Transcript</h2>${transcript}
</body></html>`;
}

export function downloadReport(r: FeedbackReport, reflection: string) {
  const blob = new Blob([reportToHtml(r, reflection)], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `caredialogue-report-${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
