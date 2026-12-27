# Unvague

**Clear briefs. Zero guesswork.** Live at [unvague.vercel.app](https://unvague.vercel.app).

Unvague turns a vague client request into a draft brief where every line carries a receipt: the client's exact words, checked by code. Anything the client did not say stays marked *To be confirmed*, and Unvague drafts the questions to send back.

Built by Team O(1) (Lakshay Modi) for CodeCrafters India 2026, during the official build window.

## What it does

- Paste text and attach up to 5 files: screenshots, PDFs, Word (.docx), text files or **voice notes** (WhatsApp .opus, .m4a, .mp3, .wav, or record one in the browser). Text is extracted and shown to you to check.
- Voice notes are written out by Whisper, line by line with timings; every receipt from a voice note has a **said at 0:42** button that replays that moment.
- Every point is labelled **Confirmed**, **Unclear** or **Missing**. Confirmed and Unclear points quote the client; the quote checker drops any point whose quote is not in the request.
- Vague words ("modern", "quickly", "simple") and missing decisions (pages, budget, deadline, content owner…) are flagged per project type.
- Phrases that pull against each other ("simple" + "online booking") are called out.
- The editable brief is built only from Confirmed points; the rest reads *To be confirmed*.
- A prioritised list of questions, and a **ready-to-send reply**: a short, friendly WhatsApp message (in Hinglish if the client wrote in Hinglish) or a formal email with subject, recap of confirmed points and your sign-off. Code checks that every price, date and number in the AI's words is already in the brief; otherwise a clean template is used and the screen says so.
- A **work plan** from the confirmed brief: phases, your hours per week, dated bars, a fit check against a confirmed deadline, open decisions listed as blocked with their question number, copy or export to a calendar (.ics).
- Drafts are saved only in your browser (IndexedDB). No accounts, no database. Deleted drafts can be restored with Undo.
- Tap any segment of the clarity meter to jump to that point; points are numbered in each group.
- Light and dark themes (follows your device, remembers your choice).
- Long pastes become an attached text file instead of being cut off; a slow AI times out after 25 s and the rules take over.
- Works on phones, can be added to the home screen, and shows a branded preview card when the link is shared.

## How it works

1. Files are read in the browser: pdf.js (PDF), Tesseract.js (screenshots, English + Hindi), mammoth.js (Word).
2. Phone numbers, emails and UPI IDs are masked before any AI call.
3. `/api/analyze` asks an open model on Groq (free tier) for confirmed and unclear points with exact quotes, using a Zod schema via the Vercel AI SDK. Cloudflare Workers AI is the fallback.
4. In the browser, the rules engine adds vague-word flags, checklist gaps and tensions, and the **quote checker** verifies every AI quote against the original text.
5. If no AI is available, Unvague still works on rules alone.
6. `/api/transcribe` passes a voice note to Whisper on Groq (`whisper-large-v3`, then `whisper-large-v3-turbo`), then Cloudflare Workers AI's Whisper. Audio is never stored on the server; the recording stays in the browser for replay.
7. `/api/reply` lets the AI write only the opening line, the next step and the wording of the questions. Code adds the greeting, recap and sign-off and checks the draft again in the browser before showing it.
8. The work plan is computed in the browser from a phase template per project type; no AI call.

The home page loads about 237 KB of JavaScript (gzip); the review screens, the TipTap editor and the analysis engine load on demand.

## Run locally

```bash
npm install
cp .env.example .env.local   # add a free Groq key (optional)
npm run dev
npm test
```

## Environment variables

| Name | Required | Notes |
| --- | --- | --- |
| `GROQ_API_KEY` | Recommended | Free key from console.groq.com (`Groq_API` also accepted). Without it, rules-only mode. |
| `GROQ_MODELS` | No | Comma list, default `openai/gpt-oss-120b,openai/gpt-oss-20b` |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | No | Free Workers AI fallback |
| `CLOUDFLARE_MODEL` | No | Default `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| `GROQ_WHISPER_MODELS` | No | Comma list, default `whisper-large-v3,whisper-large-v3-turbo` |
| `CLOUDFLARE_WHISPER_MODEL` | No | Default `@cf/openai/whisper-large-v3-turbo` |

## Quality checks

Every push to `main` runs [CI](.github/workflows/ci.yml): type-check, lint, unit tests, the evaluation script, a production build, and Playwright end-to-end tests with axe-core accessibility checks on desktop and mobile. Dependabot keeps dependencies current.

```bash
npm test        # engine, quote checker, masking, mocked-AI, work plan, transcript and reply-check tests
npm run eval    # scores eval/heldout.json and eval/requests.json, writes src/data/eval-results.json
npm run eval:ai # scores the AI path on the same labels with the keys in .env.local (-- --dev: development set only, writes nothing)
npm run e2e     # Playwright + axe (set PW_CHROMIUM to use a preinstalled Chromium)
```

Rules-only results (no AI), shown live on [/how](https://unvague.vercel.app/how):

| Set | Requests | Receipts that are exact quotes | Decisions labelled correctly |
| --- | --- | --- | --- |
| Held-out (never used for tuning) | 12 (4 Hinglish) | 36/36 (100%) | 87% |
| Development | 26 (8 Hinglish) | 110/110 (100%) | 97.2% |

AI path results (gpt-oss-120b on Groq, scored 2026-12-27). A request the AI doesn't answer is counted as a fallback and left out of the score; all 38 were answered:

| Set | Requests | Receipts that are exact quotes | Decisions labelled correctly |
| --- | --- | --- | --- |
| AI path, held-out | 12 (4 Hinglish) | 56/56 (100%) | 100% |
| AI path, development | 26 (8 Hinglish) | 133/133 (100%) | 97.2% |

These are the reviews a user sees: the AI's answer after the quote check and the rules' help. The AI's own answers alone score 97.8% and 95.3%. Where it still misses: 2 of 5 conflicts are shown. The strict check for invented words flags none in this run (1 in the run before). A model can answer a little differently each time: development was 98.1% the run before. No request gets more than 7 questions. The held-out 100% is 46 labels, a small set: the last miss (a budget) was fixed by a general change made for 12 other requests, where the AI had scored 54 of 56 before it.

## Disclosures

- Open-source libraries: Next.js, React, Tailwind CSS, Vercel AI SDK, Zod, chrono-node, idb-keyval, pdf.js, Tesseract.js, mammoth.js, Vitest, Fontsource fonts (OFL). Each is used under its own licence.
- AI assistance: Claude (Anthropic) helped write code and documentation during the build window. UI mockups made during planning were used as design references only.
- The product calls an open model on Groq's free tier, with Cloudflare Workers AI as fallback.
