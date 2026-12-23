# Submission checklist — due 28 December

The Internshala upload accepts zip/pdf/doc/ppt/xls/png/jpg/mp3/mp4 files, **50 MB combined**, plus one assignment link.

## Done (in this repository)
- [x] Working prototype: voice in and out, stays in character, memory, adapts to communication, safety step-out, end feedback
- [x] Live AI on Gemini (free tier) and Anthropic, plus a clearly labelled demo mode
- [x] Automated tests: see `docs/TEST_RESULTS.md`
- [x] Real-model evaluation transcripts: `docs/live-eval-results.md`
- [x] One-page design note: `docs/design-note.pdf` (editable source `docs/design-note.html`)
- [x] README with setup, architecture and requirements traceability
- [x] Demo script and recording guide: `docs/DEMO_SCRIPT.md`
- [x] Submission message template: `docs/SUBMISSION_EMAIL.md`

## You need to do
- [x] **Record the 3-minute demo video** following `docs/DEMO_SCRIPT.md`, in **Live AI** mode
- [ ] Watch it back: both voices audible, ≤ 3:00, nothing private on screen (no `.env`, no browser tabs or bookmarks)
- [ ] **Code hosting** (choose one):
  - GitHub repository (recommended for the assignment link). Before the first push, run `git status` and confirm `.env` and `1.env/` are **not** listed
  - or a zip: `cd ~/Desktop/gemini && zip -r caredialogue.zip caredialogue -x "*/node_modules/*" "*/dist/*" "*/.env" "*/1.env/*" "*/test-results/*" "*/playwright-report/*"`, then check the zip contains no `.env`
- [ ] If the video is over about 40 MB, upload it to Google Drive or YouTube (unlisted) and put the link in the notes instead
- [ ] Fill the placeholders in `docs/SUBMISSION_EMAIL.md` (`[REPOSITORY_LINK]`, `[VIDEO_LINK]`, `[YOUR NAME]` …)
- [ ] Upload to Internshala: `design-note.pdf` and the zip or video (≤ 50 MB total), plus the repository link in the link field
- [ ] Optional: **rotate your Gemini key** after submission if the repository or zip was ever shared with the key inside it

## Final sanity run before submitting
```bash
npm install && npm run check       # typecheck + lint + unit/integration tests
npm run test:e2e                   # browser flows
npm run build && npm start         # open http://localhost:8787 and do one full voice session
```
