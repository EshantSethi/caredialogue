# Test results

Recorded 23 December 2026 on macOS, Node 25.9 and Google Chrome. All of these were actually executed. Re-run them with the commands in the README.

| Suite | Command | Result |
|---|---|---|
| Type checking (server + web) | `npm run typecheck` | ✅ no errors |
| Lint (ESLint, TS + React hooks) | `npm run lint` | ✅ no problems |
| Server unit + integration (Vitest, Supertest) | `npm test -w server` | ✅ **101 passed** (7 files) |
| Web components + hooks (Vitest, Testing Library, jsdom) | `npm test -w web` | ✅ **25 passed** (3 files) |
| Production build | `npm run build` | ✅ |
| End-to-end (Playwright, real Chrome, demo mode, desktop 1440×900 + mobile Pixel 7) | `npm run test:e2e` | ✅ **8 passed**, 2 skipped (keyboard-only and voice-wiring tests run only on desktop) |
| Real-model behaviour (Gemini `gemini-3.5-flash-lite`, 10 scenarios, 28 turns) | `npm run live-eval -w server` | All 10 behaved as intended. See [`live-eval-results.md`](live-eval-results.md) |

## What the automated tests cover
- **State machine and consent gate:** bounded per-turn change, faster loss than gain, pressure decay, high trust alone never giving consent, and the new `not_invited` gate.
- **Memory:** concerns, promises, consent history, bounded lists.
- **Security headers:** strict CSP without HTTPS-only directives, so plain-http localhost works in Safari.
- **Voice:** never a male or novelty device voice, the voice locked for the session, the natural-voice stream (only Margaret's own lines, whole 16-bit samples, cached opening line), a JSON 503 and device fallback when it fails, and the daily-quota circuit breaker.
- **Safety:** urgent and genuine distress, frustration and hypothetical phrasing (no escalation), manual support, no auto-resume, no resume after urgent, an automatic-pause timeline event.
- **Prompt injection and feedback manipulation:** no positive credit, no consent, in-character replies, ratings capped.
- **Feedback integrity:** fabricated quotes removed, ratings capped by transcript facts, rule-based fallback when the model fails.
- **Resilience:** model timeout, outage and invalid output handled with retry or fallback. Duplicate submits de-duplicated, concurrent turns rejected, oversized and empty input rejected, unknown sessions return 404, no internal details in errors.
- **Config and providers:** Gemini or Anthropic selection, demo fallback without a key, Zod-to-JSON-Schema conversion for Gemini, transient-error retry policy.
- **UI:** push-to-talk state machine, double-tap race, interrupting speech, retry of failed turns, support dialog focus, offline handling, feedback rendering, report export escaping.
- **Browser flows:** patient conversation with memory and report download, forceful and repaired timeline, distress dialog, keyboard-only use, voice wiring.

## Real-model findings worth noting (not hidden)
- One run classified "It's okay to feel anxious. Lots of people feel that way" (said after Margaret denied being scared) as mild pressure. That's defensible as dismissing her stated feeling, but debatable.
- In the patient scenario, Margaret volunteered agreement one turn before being asked ("Shall we give it a try then?"), after the student had offered choices and addressed her concerns.
- Free tier: one rate-limit pause in 64 calls (retried automatically). Median turn latency was 4.0 s in one run and 6.4 s in another (p90 about 10.4 s).
- An earlier run exposed a bug in the evaluation script itself (reused turn ids), which was fixed before the final run. The app's de-duplication behaved correctly.

## Natural-voice findings (Gemini TTS, measured)
- The first audio arrives about 3 s after the request (streamed). The cached opening line plays instantly.
- The same voice and style measured 150–231 Hz median pitch across separate generations. It's clearly female in most runs, but it varies.
- The free tier's limit is **10 TTS requests per day**, which my testing reached. That's why it's opt-in.

## Not tested
- Safari, Firefox and real mobile devices (only an emulated mobile viewport was tested).
- **Real voice input and output by a person.** Automated tests use fake speech APIs and Chrome's fake microphone. Do one full spoken session yourself before recording the demo. Also untested: accents and background noise.
- Load or concurrency beyond a single process.
- The Anthropic provider against the live API (no Anthropic key was available. It is unit-tested with mocks only.)
