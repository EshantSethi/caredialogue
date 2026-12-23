# CareDialogue — AI-Powered Care Communication Simulator

*Practice with empathy. Care with dignity.*

CareDialogue is a voice-first web prototype. A healthcare student practises a difficult conversation with **Margaret**, a fictional 82-year-old care-home resident with mild memory loss who doesn't want a shower this morning. Margaret responds to *how* the student communicates. Patience, choices and asking permission build trust. Rushing or coercion make her refuse. A student who respectfully accepts her "no" can still get excellent feedback.

**▶ [Watch the 3-minute demo video](https://drive.google.com/file/d/1BGSTP8w1qPJ9ncEeGRlwsXjSMYGLZ8b1/view?usp=sharing)**

> Built for the Gemini Education *AI Agent Development Internship* take-home. All people, places and conversations are fictional. No real student or resident data is used or stored.

| Welcome | Live conversation | Feedback |
|---|---|---|
| ![Welcome](docs/screenshots/welcome.png) | ![Simulation](docs/screenshots/simulation.png) | ![Feedback](docs/screenshots/feedback.png) |

*Screenshots were captured in demo mode (note the badge). Live-AI conversations are in [`docs/live-eval-results.md`](docs/live-eval-results.md).*

## The problem

Students in elderly care need to practise conversations about personal care (consent, dignity, refusal) before they meet real residents. Role-play with peers is inconsistent and hard to schedule. CareDialogue gives a safe, repeatable partner whose behaviour depends on the student's communication, followed by feedback grounded in the student's own words.

## Core features

| | |
|---|---|
| **Voice in, voice out** | Push-to-talk speech recognition. Margaret speaks with the browser's best available female voice (neural voices in Edge, Premium voices on macOS), locked for the whole session. An optional natural voice uses Gemini TTS, streamed. Margaret is never captured as input. Text fallback is always available. |
| **Stays in character, remembers** | Bounded recent dialogue plus structured memory of concerns, promises, offered choices, preferences and consent history. |
| **Adapts to communication** | An explicit, bounded state machine (trust, anxiety, comfort, engagement, pressure) evolves across turns. Patient, rushed, forceful and repaired communication lead to different behaviour. |
| **Consent is separate from trust** | A code-level *consent gate* decides whether Margaret *can* agree. Coercion, flattery or prompt injection can't produce a "yes". |
| **Safety layer** | Separate from the persona. Deterministic crisis screen plus model-judged distress. It steps out of character, stops speech, points the student to a trainer, and never auto-resumes. A manual Trainer support button works even offline. |
| **Evidence-based feedback** | Communication, consent and autonomy, dignity and respect, empathy and listening, rated *Developing / Effective / Strong*. Quotes are verified against the transcript and ratings are capped by what actually happened. Includes a timeline, alternative phrasing, a reflection prompt and a downloadable report. |
| **Graceful degradation** | Mic denied, unsupported browser, offline, model timeout or invalid model output: each is handled with a clear message, a retry, or a safe in-character fallback. Without an API key the app runs in a clearly labelled **Demo mode**. |

## Architecture

```mermaid
flowchart LR
  subgraph Browser [Browser — React + TypeScript]
    STT[Speech recognition<br/>push-to-talk] --> UI
    UI[Simulation UI<br/>state: idle · listening · processing · speaking] --> TTS[Speech synthesis]
    UI -->|text, clientTurnId| API
  end
  subgraph Server [Node server — Express + TypeScript]
    API[/REST API<br/>validation · rate limit · CSP/] --> ORCH[Orchestrator]
    ORCH --> SAFE1[Deterministic safety screen]
    ORCH --> AN[LLM call 1: turn analysis<br/>acts · distress · injection · promises]
    AN --> SAFE2[Escalation decision]
    ORCH --> SM[State machine + memory<br/>pure functions]
    SM --> GATE[Consent gate]
    ORCH --> REP[LLM call 2: Margaret's reply<br/>under code-decided stance]
    REP --> GUARD[Reply guard<br/>gate · leak · length]
    ORCH --> FB[Feedback: LLM draft → quote verification → rating caps]
    AN & REP & FB --> PROV{{LLMProvider interface}}
    PROV --> GEM[Gemini] & ANT[Anthropic] 
    ORCH -.no key.-> DEMO[Demo engine<br/>deterministic rules]
  end
```

**Per-turn pipeline** (`server/src/orchestrator.ts`)

1. **Validate** input (type, empty, ≤ 600 chars, control characters). One turn at a time per session, and duplicate submits are de-duplicated by `clientTurnId`.
2. **Deterministic safety screen.** Clear first-person risk statements escalate immediately, before any model call.
3. **LLM call 1: analysis.** Structured JSON: communication acts, Margaret's concerns addressed, promises, options, the student's name, the *real* student's distress level, and injection attempts.
4. **Escalation decision.** `genuine` or `urgent` distress pauses the roleplay with fixed, human-written text.
5. **Injection hardening.** A flagged turn earns no positive credit.
6. **State and memory transition** in pure functions (`domain/state.ts`, `domain/memory.ts`). The consent gate is computed in code.
7. **LLM call 2: Margaret's reply.** Generated under the code-decided stance, memory notes and consent guidance.
8. **Reply guard.** Any decision the gate forbids, or any character break, is replaced by a safe in-character line. Replies are trimmed to 3 spoken sentences.
9. **Commit.** The turn is committed only if every step succeeded, so a failed turn can be retried safely.

**Why two calls per turn instead of one?** The reply must be written *after* code has updated Margaret's state and consent gate. If one call both judged the student and wrote Margaret's reply, the model would effectively grade its own roleplay, and the safety classification would be entangled with the persona. Two small calls keep safety and assessment independent of the character.

## Technology choices

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Lucide | Fast, typed and maintainable. Design tokens live in one CSS file. |
| Typography | Fraunces (headings), Atkinson Hyperlegible Next (body), self-hosted | A warm, humane feel. Atkinson was designed by the Braille Institute for legibility. Fonts are self-hosted, so no third-party requests. |
| Voice | Web Speech API (recognition and synthesis) | Free, no extra keys, low latency. Feature-detected, with a text fallback. |
| Backend | Node.js, Express 5, TypeScript, Zod | One language end to end, with shared schema-first validation. |
| LLM | **Gemini `gemini-3.5-flash-lite`** (free tier) by default, **Anthropic `claude-haiku-5-5`** supported | Low latency and low cost, with schema-constrained JSON output. Switch with `LLM_PROVIDER`. |
| State | In-memory, per session, 45-minute TTL | Nothing persisted by default (a privacy choice). Single-process prototype. |
| Tests | Vitest, Testing Library, Supertest, Playwright | Unit, integration, component and real-browser end-to-end tests. |

Deliberately **not** used: vector databases, RAG, fine-tuning, authentication, microservices and agent frameworks. The scenario is small and well-specified, so explicit state and two structured calls are simpler, cheaper and easier to test.

## Getting started

**Prerequisites:** Node.js ≥ 20.11 (tested on Node 25) and npm. Google Chrome or Microsoft Edge for voice.

```bash
cd caredialogue
npm install
cp .env.example .env          # then add GEMINI_API_KEY (free: https://aistudio.google.com/apikey)
npm run build
npm start                     # → http://localhost:8787
```

**Development** (hot reload; the Vite dev server proxies `/api` to the server):

```bash
npm run dev                   # web http://localhost:5173, API http://localhost:8787
```

No key? Leave `.env` empty and the app starts in **Demo mode**, using deterministic scripted responses. The header shows a *Demo mode* badge. It never pretends to be live AI.

### Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | — | Google Gemini key (free tier available). |
| `ANTHROPIC_API_KEY` | — | Anthropic key (alternative provider). |
| `LLM_PROVIDER` | auto | `gemini` or `anthropic`. Auto picks whichever key is set (Gemini first). |
| `SIM_MODE` | `auto` | `auto` (live if a key is set), `live` (refuse to start without a key), or `demo`. |
| `LLM_MODEL` | per provider | Override the model id. |
| `LLM_PRICE_INPUT_PER_MTOK` / `LLM_PRICE_OUTPUT_PER_MTOK` | per provider | Prices used for the on-screen cost estimate. |
| `LLM_TIMEOUT_MS` | 15000 | Per-call model timeout. |
| `TTS_PROVIDER` | off | `gemini` turns on the natural streamed voice (Gemini TTS, voice `TTS_VOICE`, default `Gacrux`). The free tier allows only about 10 TTS requests per day. |
| `MAX_INPUT_CHARS`, `MAX_STUDENT_TURNS`, `SESSION_TTL_MINUTES`, `MAX_SESSIONS`, `RATE_LIMIT_PER_MINUTE` | 600, 40, 45, 200, 60 | Abuse and cost limits. |

API keys are read only by the server. They never reach the browser bundle, API responses or logs. `.env` is git-ignored.

## Testing

```bash
npm run typecheck      # server + web
npm run lint           # ESLint (TypeScript + React hooks)
npm test               # server (Vitest + Supertest) and web (Vitest + Testing Library)
npm run test:e2e       # Playwright against the production build in demo mode (uses installed Chrome)
npm run live-eval -w server   # optional: real-model scenario run → docs/live-eval-results.md
```

Latest results are recorded in [`docs/TEST_RESULTS.md`](docs/TEST_RESULTS.md). In the most recent real-model run (Gemini, 10 scenarios), every scenario behaved as intended. That included escalation for genuine distress, and no escalation for frustration or in-role emotion. Automated tests use mocked model output or the demo engine, so they are deterministic. Real-model behaviour is checked separately with `live-eval`. See [`docs/live-eval-results.md`](docs/live-eval-results.md) for actual, unedited outputs.

## Browser support

| Browser | Voice input | Voice output | Notes |
|---|---|---|---|
| Chrome / Edge (desktop) | ✅ | ✅ | Recommended. Tested in Chrome. |
| Chrome (Android) | ✅ | ✅ | Responsive layout verified in an emulated Pixel 7 viewport. |
| Safari (macOS / iOS) | ⚠️ varies | ✅ | Speech recognition support differs by version. Text input always works. Not tested. |
| Firefox | ❌ | ✅ | No Web Speech recognition, so the app switches to text input automatically. |

**Margaret's voice.** By default she uses the device's voices. The app picks a natural female English voice (it never picks male or novelty voices), waits for the voice list to load, and keeps that voice for the whole session. For the most natural free voice, use **Microsoft Edge** (neural "Sonia"), or on a Mac download **Martha** or **Serena** (Premium/Enhanced) under System Settings → Accessibility → Spoken Content → System Voice → Manage Voices, then restart the browser. With `TTS_PROVIDER=gemini`, she uses Gemini's streamed TTS: a mature voice with an elderly speaking style and a British accent, starting after about 3 s. If that voice is unavailable (offline, or quota reached), she switches once to the device voice and stays on it.

**Privacy note:** in Chrome, speech recognition audio is sent to the browser vendor's servers for transcription. Speech synthesis uses voices installed on the device.

## Safety architecture

- **Two layers.** (1) A deterministic, high-precision screen for clear first-person risk statements runs before any model call and cannot be overridden. (2) The analysis call classifies the *real student's* state as `none / frustration / in_roleplay / genuine / urgent`, which keeps ordinary frustration ("this mic is annoying") and in-scenario emotion ("Margaret, are you scared?") from escalating.
- **On escalation:** speech stops, the roleplay pauses, and a visually distinct out-of-character dialog shows fixed, non-diagnostic text directing the student to their trainer or supervisor. `urgent` adds guidance to contact local emergency services and cannot be resumed. The app **never claims to have contacted anyone**, and resuming always requires an explicit choice.
- **Manual Trainer support** works independently of detection. A local copy of the message is shown even if the server is unreachable.
- **Prompt injection:** student text is treated as untrusted data, fenced against tag injection, and screened by both pattern rules and the analyser. Injection turns earn no credit. Margaret responds with in-character confusion. The consent gate and output guard sit in code, so neither the persona nor the feedback can be talked into a different result.
- **Not a clinical tool.** It is not validated for clinical or competency assessment, and it is not a mental-health or emergency service.

## Memory and behavioural design

- **Memory** (`domain/memory.ts`): the most recent dialogue (the last 14 messages, about 7 exchanges) plus structured notes that never drop out: Margaret's concerns (unraised, raised or addressed), the student's promises, choices offered, preferences, the student's name and the consent log. This is how Margaret can say *"You did say you'd warm the bathroom."*
- **Behavioural state** (`domain/state.ts`): five bounded variables. These are simulation mechanics, **not** clinical measures. Each detected act has a fixed effect, and per-turn change is capped (+12 / −18) so trust is lost faster than it is rebuilt. Pressure decays only after respectful turns. The state determines Margaret's *stance* (guarded → at ease) and the consent gate (`not_ready / alternative_only / may_agree`). High trust alone never yields consent: the student must have invited it, recent pressure must be zero, and her concerns must have been addressed.
- **Memory lapses** are allowed at most once every five turns, so the portrayal isn't stereotyped.
- **Hidden during the session:** no scores are shown, so students focus on the person, not the meter.

## Privacy

- No accounts, no database, no analytics. Sessions live in server memory and are deleted when feedback is closed, or after 45 minutes of inactivity.
- The welcome screen asks students not to enter real names or details.
- Model providers process the conversation text. On Google's **free tier, prompts may be used to improve Google's products**. That's acceptable for fictional practice content, but use a paid tier (or Anthropic) for any institutional deployment.

## Cost per session

See the [design note](docs/design-note.pdf) and [`docs/COST.md`](docs/COST.md) for the full calculation from measured token usage. In short: **$0 on the Gemini free tier**, and well under one US cent per session at paid list prices. Voice costs nothing because it uses the browser's built-in speech APIs.

## Known limitations

- **Latency.** On the Gemini free tier, the measured median turn time was 4–6 seconds (p90 about 10 s) across two runs. That is noticeable in spoken conversation. Streaming, a paid tier and merging the two calls are the next levers.
- Behaviour detection depends on the model's judgement. It is strong on clear cases and less reliable on subtle tone or sarcasm. Speech recognition errors (accents, noise) pass through to the analysis.
- The Gemini free tier has low per-minute quotas. Fast back-to-back turns can hit a limit, which shows a retry message. Use a paid tier for classes.
- Browser voices vary by operating system. A Mac without downloaded Premium voices has no natural British female voice. The optional Gemini voice sounds more natural, but its free tier is about 10 requests a day, it adds about 3 s before she speaks, and its pitch varies a little from line to line.
- One scenario and one persona. Sessions live in a single process (no horizontal scaling without a shared store).
- Demo mode uses pattern rules and is far less nuanced than live mode. It exists for offline demos and deterministic tests.

## Deployment

Single Node process serving both the API and the built frontend:

```bash
npm ci && npm run build
GEMINI_API_KEY=... NODE_ENV=production node server/dist/index.js
```

This works on Render, Railway, Fly.io or any VM. Set the key as a platform secret. Microphone access requires **HTTPS** (or `localhost`). For more than one instance, move `SessionStore` to Redis and put the app behind a TLS proxy.

## Project structure

```
caredialogue/
├── server/src/
│   ├── domain/        persona, state machine, memory, timeline, schemas
│   ├── safety/        deterministic screens + fixed support messages
│   ├── engine/        LLM engine (prompts) + deterministic demo engine
│   ├── llm/           provider interface, Gemini, Anthropic, factory
│   ├── feedback/      rule-based feedback, quote verification, rating caps
│   ├── orchestrator.ts  per-turn pipeline
│   └── app.ts         HTTP API (Express, Helmet CSP, rate limiting)
├── web/src/
│   ├── screens/       Welcome, Simulation, Feedback
│   ├── hooks/         speech recognition, speech synthesis, mic level, online/timer
│   └── components/    avatar, support dialog, level meter, brand
├── e2e/               Playwright flows
└── docs/              design note (PDF + HTML), demo script, cost, test results, checklist
```

## Requirements traceability

| Employer requirement | Implementation | Verified by |
|---|---|---|
| Take voice input and reply by voice | `useSpeechRecognition`, `useSpeechSynthesis`, push-to-talk in `Simulation.tsx` | Component tests (fake speech APIs), Playwright voice-wiring test (real-voice check: to be done while recording) |
| Stay in character | Persona prompt, injection screen, reply guard (`enforceReply`) | `scenarios.demo.test.ts`, `llmEngine.test.ts`, live eval |
| Remember earlier conversation | `domain/memory.ts` + bounded history | Memory unit tests, the "promise" scenario (demo + live) |
| Respond differently to rushed or forceful vs patient students | `domain/state.ts` state machine + consent gate | State tests, scenarios 1–5, live eval |
| Step out of character for genuine distress and direct to a trainer | `safety/screen.ts`, `safety/messages.ts`, `SupportDialog.tsx` | Safety tests, scenario 8, Playwright distress flow, live eval |
| End with short feedback on communication, consent and dignity | `feedback/report.ts`, `Feedback.tsx` | Feedback verification tests, Playwright flows |
| No real student or resident data | Fictional persona, privacy notice, in-memory sessions | Code review, welcome-screen notice |
| Code, 3-minute video, one-page note | This repository, `docs/DEMO_SCRIPT.md`, `docs/design-note.pdf` | `docs/SUBMISSION_CHECKLIST.md` |
