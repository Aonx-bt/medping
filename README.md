# MedPing 💊📞

**Voice-first medication adherence for elderly patients and their caregivers.**

MedPing isn't just a reminder app – it's an autonomous agent. When a dose is due it *phones the patient*, has a short conversation with them, and uses the AI-generated call summary to mark the dose as taken, retrying if they don't confirm. Caregivers add medicines by snapping a photo of the prescription, and track adherence over the week.

> 🎥 **Demo video of a real phone call:** _add link here_

## Try it

| | |
|---|---|
| **Live demo** | _add your Vercel URL here_ |
| **No phone needed** | Open **John Doe → Talk to Vaidya** and have a real spoken conversation with the reminder agent in your browser – in English, Hindi or any of 11 Indian languages. Tell Vaidya you took your medicine and how you feel, and watch the dose flip to **Taken** with your wellbeing report logged. |
| **Real phone call** | Enter your number and press **Get call**. The voice agent runs on a Bolna trial account, which can only call whitelisted numbers – unverified numbers get a clear message and the browser option instead. |

All data lives in your own browser (`localStorage`), so every visitor gets their own sandbox with a sample patient.

## Features

- **Profiles** – manage several patients from one caregiver account.
- **Dashboard** – today's doses with Taken / Remaining counts and a live *Calling…* indicator.
- **AI Prescription Scanner** – Gemini (`gemini-3-flash-preview`) turns a prescription photo into structured medicines with a strict JSON schema; one tap adds each to the schedule.
- **AI Photo Enhancer** – Gemini image editing (`gemini-2.5-flash-image`) sharpens, brightens or boosts contrast on blurry prescriptions before scanning.
- **Voice Hub** – trigger a real Bolna reminder call, watch the outcome arrive, and browse the call log.
- **Vaidya, the multilingual voice agent** – a full spoken conversation in the browser on Sarvam AI's stack (details below). It confirms the dose, asks about side effects and a 1–10 discomfort score, and logs a structured report for the caregiver.
- **Compliance stats** – 7-day adherence chart (Recharts) and a dose history log.
- **Elderly-friendly UI** – large type (`elderly-text`, `elderly-title`), big tap targets, high contrast, mobile-first.

## Vaidya – the in-browser voice agent (Sarvam AI)

Each turn of the conversation is one request to `/api/agent/turn`:

```
mic ──▶ voice-activity detection ──▶ Sarvam STT (saaras:v4, language auto-detect)
                                        │ transcript + language
                                        ▼
                        Sarvam chat (sarvam-105b-conversations) with the Vaidya prompt
                                        │ reply (in the patient's language)
                                        ▼
speaker ◀── Sarvam TTS (bulbul:v3, language picked from the reply's script)
```

- **Multilingual:** Vaidya opens in the language you pick and then answers in whatever language the patient speaks: English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi or Odia.
- **Hands-free:** the recording stops on its own when the patient pauses. There is also an “I'm done speaking” button, and answers can be typed when no microphone is available.
- **Ends itself:** when Vaidya says goodbye, `/api/agent/outcome` turns the transcript into structured JSON (`took_medicine`, `feeling`, `side_effects`, `discomfort_score`, `language`, `follow_up_needed`, `summary`) using Sarvam's JSON-schema output.
- **The prompt** lives in [`server/vaidyaPrompt.ts`](server/vaidyaPrompt.ts), word for word. The server fills in the patient, medicine, dosage and timing, and adds a few voice-app rules: short spoken replies, reply in the patient's language, and an end-of-call marker.

## How the automation loop works

```
            every 60 s                                  every 15 s
┌───────────────────────────────┐          ┌───────────────────────────────┐
│ Compliance Engine             │          │ Call Outcome Poller           │
│ dose Pending, time = timeSlot │──call──▶ │ GET /api/bolna/status?id=…    │
│ or 10 min since last attempt  │  Bolna   │ call ended?                   │
│ (max 3 retries)               │          │  ├ confirmed → status = Taken │
│ → store activeCallId          │          │  └ otherwise → clear call,    │
└───────────────────────────────┘          │    engine retries in 10 min   │
                                           └───────────────────────────────┘
```

A call counts as **confirmed** when Bolna reports `completed` and the summary (or, failing that, the patient's lines of the transcript) contains a confirmation word – *took, taken, confirmed, yes, agreed, done* – and no denial such as *not taken* or *not yet*.

Each day at midnight the previous day's outcome is archived to the history (an unconfirmed dose counts as **Missed**) and statuses reset to **Pending**.

> **Demo limitation:** the loops run in the open browser tab, so automatic calls only happen while MedPing is open somewhere. A production version would run the engine as a scheduled server job with a database.

## Architecture

```
src/                         React 19 + TypeScript + Tailwind v4 (Vite)
  App.tsx                    state, persistence, Compliance Engine + Outcome Poller
  types.ts                   Patient, Medicine, CallLogEntry, …
  components/                ProfilePicker, Dashboard, Scheduler, PrescriptionEditor,
                             ComplianceView, VoiceHub, VoiceAgent (Vaidya)
  services/                  voiceAgentService.ts, geminiService.ts (browser clients)
api/                         Vercel serverless functions – the only place API keys are used
  bolna/call.ts              POST  → api.bolna.ai/call
  bolna/status.ts            GET   → Bolna call / execution status
  gemini/parse.ts            POST  prescription photo → medicines (JSON schema)
  gemini/edit.ts             POST  image enhancement
  gemini/tts.ts              POST  text → 24 kHz PCM speech
  agent/turn.ts              POST  one Vaidya turn: Sarvam STT → chat → TTS
  agent/outcome.ts           POST  conversation → structured outcome (JSON schema)
server/                      shared server code (Bolna, Gemini and Sarvam clients, Vaidya prompt, HTTP helpers)
```

The browser never sees an API key: every Bolna and Gemini request goes through `/api/*`.

## Run locally

```bash
npm install
cp .env.example .env     # then fill in your keys
npm run dev              # http://localhost:5173 – serves the /api routes too
```

| Variable | Used for |
|---|---|
| `GEMINI_API_KEY` | Prescription scanning, photo enhancement, TTS ([Google AI Studio](https://aistudio.google.com/apikey)) |
| `BOLNA_API_KEY` | Placing reminder calls ([Bolna dashboard](https://platform.bolna.ai)) |
| `BOLNA_AGENT_ID` | The Bolna agent that conducts the reminder call |
| `SARVAM_API_KEY` | The in-browser Vaidya voice agent ([Sarvam dashboard](https://dashboard.sarvam.ai)) |
| `SARVAM_TTS_SPEAKER` | *Optional.* Bulbul v3 voice for Vaidya (default `shubh`) |

`.env` is git-ignored – never commit real keys.

## Deploy to Vercel

1. Import this repository in Vercel (framework: **Vite** is detected automatically).
2. In **Project → Settings → Environment Variables**, add the variables above.
3. Deploy. Every push to `main` redeploys.

## Setting up the Bolna agent

Each call sends these variables in `user_data`: `patient_name`, `medicine_name`, `dosage`, `timing` and `time_slot`. For phone calls that behave like the browser agent, paste the Vaidya prompt from [`server/vaidyaPrompt.ts`](server/vaidyaPrompt.ts) into the Bolna agent. Its placeholders are written `{{medicine_name}}`; change them to Bolna's variable syntax if it differs.

For the automatic confirmation to work, have the agent's **summary** state clearly whether the patient *took* / *confirmed* the dose or has *not taken* it.

## A note on the public demo

The `/api` routes are open so evaluators can use the app without signing in. Bolna's trial restriction limits who can be called, but anyone with the link can use your Gemini and Sarvam credits. Set usage caps in Google AI Studio and the Sarvam dashboard, and add authentication or rate-limiting before using MedPing with real patients.
