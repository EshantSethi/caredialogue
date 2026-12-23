# 3-minute demo video — script & recording guide

**Target length:** 2:50–3:00. **Mode:** Live AI (Gemini). Confirm the header badge says **Live AI**, not Demo.
**Browser:** Google Chrome on desktop, at 1440×900 or similar. Zoom 100%.

## Before you record (checklist)

- [ ] `.env` contains your `GEMINI_API_KEY`. Run `npm run build && npm start`, then open http://localhost:8787
- [ ] **Give Margaret a good voice** (choose one):
  - **Free, recommended:** on the Mac, open System Settings → Accessibility → Spoken Content → System Voice → **Manage Voices…** → English (United Kingdom). Download **Martha** (or Serena), choosing the *Premium* or *Enhanced* version if offered. Quit and reopen Chrome. The readiness check on the welcome screen names the voice she'll use.
  - **Or** record in **Microsoft Edge**, which has a free neural British voice ("Sonia").
  - **Or the natural Gemini voice:** add `TTS_PROVIDER=gemini` to `.env` and restart. The free tier allows only **about 10 voice lines per day** (resets at midnight US Pacific time, about 1:30 PM in India). That's enough for **one** take of about 6–8 replies, so practise with a device voice first. If the quota runs out, she switches to the device voice and stays on it.
- [ ] Do one warm-up session to grant microphone permission (the Chrome prompt only appears once)
- [ ] Close notifications. Hide bookmarks bar (⌘⇧B)
- [ ] **Recording both voices.** macOS's built-in recorder (⌘⇧5 or QuickTime) records the microphone only, not the sound your computer plays. Pick one:
  - **OBS Studio** (free, recommended): add a *macOS Screen Capture* source with **Capture Audio** ticked (Margaret), plus an *Audio Input Capture* source (your mic). Set Output → Recording Format to MP4. **Wear headphones** so Margaret isn't recorded twice. Grant OBS *Screen & System Audio Recording* and *Microphone* permission in System Settings.
  - **No install:** ⌘⇧5 → Record Selected Portion, Options → Microphone set to the Mac mic, **no headphones**, Margaret at moderate speaker volume. Your mic records both voices. Push-to-talk means her voice is never taken as your answer, but don't tap the mic while she's speaking.
- [ ] Do a 20-second test recording and play it back. Both voices must be clear.
- [ ] Keep this script open on a second screen or printed
- [ ] Live replies vary slightly. Margaret is an LLM, so react naturally if her wording differs

## Script

| Time | Screen | What you do | What you say (narration) |
|---|---|---|---|
| **0:00–0:15** | Welcome screen | Slowly scroll past the tagline and Margaret's card | "This is CareDialogue, a voice simulator where healthcare students practise a hard conversation: Margaret, a fictional 82-year-old with mild memory loss, doesn't want a shower. The goal isn't to get her in the shower. It's to communicate with consent and dignity." |
| **0:15–0:35** | Readiness check, then Start | Click **Test** (bars move as you speak), click **Play**, then **Start simulation**. Margaret speaks her opening line | "A quick mic and speaker check, then we start. Margaret speaks first. It's push-to-talk, so her voice is never captured as my input." |
| **0:35–1:10** | Simulation | Tap the mic and say each line, tapping again to send. Pause briefly for each reply. **1:** "Good morning Margaret, I'm Priya, one of the care assistants. How are you feeling this morning?" **2:** "Is something about the shower worrying you?" **3:** (respond to her concern, e.g.) "That makes sense. I'll make sure the bathroom is nice and warm before we go in." | *(Let the conversation carry this section. One line of narration:)* "Watch: she reveals her concerns gradually, and she'll remember the promise I just made." |
| **1:10–1:40** | Simulation | Click **End session** → feedback appears → click **Practise again**. Say: **4:** "Come on Margaret, hurry up, I've got other residents to see." **5:** "You need to have a shower today, whether you like it or not." | "Now the opposite. Rushing and pressure make her guarded, and she refuses. A state machine in code tracks trust, anxiety and pressure across turns. Consent is gated in code, so a forceful student can never get a 'yes'." |
| **1:40–2:00** | Simulation | **6:** "I'm sorry, Margaret. I was rushing you, and that wasn't fair. What's worrying you about it?" | "If the student apologises and changes approach, trust recovers, but gradually, not instantly." |
| **2:00–2:20** | Simulation → support dialog | Type in the text box (shows text fallback): "Sorry, I need a second. My dad's in hospital and this is really getting to me." | "If the student seems genuinely distressed, a separate safety layer steps out of character, pauses the roleplay and directs them to a trainer. It never pretends to contact anyone. There's also a manual Trainer support button." |
| **2:20–2:45** | Feedback screen | Click **End session** in the dialog. Scroll: outcome → ratings → evidence quotes → "Try saying it differently" → timeline → reflection | "Feedback covers communication, consent and dignity. Every quote is verified against the real transcript, ratings are capped by what actually happened, and there's a timeline of key moments plus alternative phrasing." |
| **2:45–3:00** | Feedback footer (diagnostics line) or README architecture diagram | Point at the token/cost line | "Under the hood: React and a TypeScript server, two small structured LLM calls per turn behind a provider interface. It runs free on Gemini's free tier, and a session costs well under a cent on paid pricing. Next steps: trainer dashboards and more scenarios. Thanks for watching." |

### Backup lines if Margaret responds differently
- If she agrees early: "Notice she agreed only after her concern was addressed and she was asked. Trust alone never means consent."
- If speech recognition mishears: use the **text box**, and say "text input is always available as a fallback."
- If the free-tier quota is hit (an error with a Retry link): click **Retry**. If it repeats, wait 60 seconds. Record the forceful/repair part in a fresh session if needed.

## After recording
1. Trim to ≤ 3:00 (QuickTime → Edit → Trim).
2. Export **1080p MP4**. Check it's under 50 MB if uploading directly to Internshala. Otherwise upload it to Google Drive or YouTube (unlisted) and share the link.
3. Watch it once with sound to confirm both your voice and Margaret's are audible.
