# MedPing 💊📞

**Voice-first medication adherence for elderly patients and their caregivers.**

MedPing isn't just a reminder app – it's an autonomous agent. When a dose is due it *phones the patient*, has a short conversation with them, and uses the AI-generated call summary to mark the dose as taken, retrying if they don't confirm. Caregivers add medicines by snapping a photo of the prescription, and track adherence over the week.

> 🎥 **Demo video of a real phone call:** [watch Nurse Vidya call a patient](https://medp-bay.vercel.app/demo/vidya-call.mp4) (1:27, via the Bolna AI platform). It is also on the app's home screen, under the Talk to Nurse Vidya card.

## Try it

| | |
|---|---|
| **Live demo** | [medp-bay.vercel.app](https://medp-bay.vercel.app) |
| **No phone needed** | Open **Sadhna → Talk to Nurse Vidya** and have a real spoken conversation with the reminder agent in your browser – in English, Hindi or any of 11 Indian languages. Tell Vidya you took your medicine and how you feel, and watch the dose flip to **Taken** with your wellbeing report logged. |

All data lives in your own browser (`localStorage`), so every visitor gets their own sandbox with a sample patient.

## Features

- **Profiles** – manage several patients from one caregiver account.
- **Dashboard** – today's doses with Taken / Remaining counts and a live *Calling…* indicator.
- **AI Prescription Scanner** – Sarvam Vision (Doc AI extract) turns a prescription photo into structured medicines using a JSON schema. A dose taken at several times of day (e.g. `1-0-1`) becomes one entry per time, and one tap adds each to the schedule.
- **Photo Enhancer** – sharpens, brightens or boosts contrast on a blurry or dim prescription photo on the device, with no upload, before scanning it again.
- **Call history** – every reminder call with its outcome, and for Vidya calls the patient's feeling, side effects and discomfort score.
- **Vidya, the multilingual voice agent** – a full spoken conversation in the browser on Sarvam AI's stack (details below). It confirms the dose, asks about side effects and a 1–10 discomfort score, and logs a structured report for the caregiver.
- **Weekly stats** – a one-line read on progress and recovery, a 7-day adherence chart (Recharts) and dose logs.
- **Elderly-friendly UI** – large type (`elderly-text`, `elderly-title`), big tap targets, high contrast, mobile-first.

## Vidya – the in-browser voice agent (Sarvam AI)

Each turn of the conversation is one request to `/api/agent/turn`:

```
mic ──▶ voice-activity detection ──▶ Sarvam STT (saaras:v4, language auto-detect)
                                        │ transcript + language
                                        ▼
                        Sarvam chat (sarvam-105b-conversations) with the Vidya prompt
                                        │ reply (in the patient's language)
                                        ▼
speaker ◀── Sarvam TTS (bulbul:v4-flash, calm female ‘medical’ voice, language picked from the reply's script)
```

- **Multilingual:** Vidya opens in the language you pick and then answers in whatever language the patient speaks: English, Hindi, Bengali, Tamil, Telugu, Kannada, Malayalam, Marathi, Gujarati, Punjabi or Odia.
- **Hands-free:** the recording stops on its own when the patient pauses. There is also an “I'm done speaking” button, and answers can be typed when no microphone is available.
- **Ends itself:** when Vidya says goodbye, `/api/agent/outcome` turns the transcript into structured JSON (`took_medicine`, `feeling`, `side_effects`, `discomfort_score`, `language`, `follow_up_needed`, `summary`) using Sarvam's JSON-schema output.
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
                             ComplianceView, CallHistory, VoiceAgent (Vidya), ui.tsx (Notion-style building blocks)
  services/                  voiceAgentService.ts, vaidyaAgentService.ts, prescriptionService.ts (browser clients)
api/                         Vercel serverless functions – the only place API keys are used
  bolna/call.ts              POST  → api.bolna.ai/call
  bolna/status.ts            GET   → Bolna call / execution status
  sarvam/scan.ts             POST  start a Sarvam Vision extract job for a prescription photo
  sarvam/scan-status.ts      GET   poll the job → medicines
  agent/turn.ts              POST  one Vidya turn: Sarvam STT → chat → TTS
  agent/outcome.ts           POST  conversation → structured outcome (JSON schema)
server/                      shared server code (Bolna and Sarvam clients, Vidya prompt, HTTP helpers)
```

The browser never sees an API key: every Bolna and Sarvam request goes through `/api/*`.

## Run locally

```bash
npm install
cp .env.example .env     # then fill in your keys
npm run dev              # http://localhost:5173 – serves the /api routes too
```

| Variable | Used for |
|---|---|
| `BOLNA_API_KEY` | Placing reminder calls ([Bolna dashboard](https://platform.bolna.ai)) |
| `BOLNA_AGENT_ID` | The Bolna agent that conducts the reminder call |
| `SARVAM_API_KEY` | The Vidya voice agent and prescription scanning ([Sarvam dashboard](https://dashboard.sarvam.ai)) |
| `SARVAM_TTS_SPEAKER` | *Optional.* Override Vidya's voice (default: Bulbul v4 `ritu_en_medical` for English, `ritu_hi_medical` otherwise) |

`.env` is git-ignored – never commit real keys.

## Deploy to Vercel

1. Import this repository in Vercel (framework: **Vite** is detected automatically).
2. In **Project → Settings → Environment Variables**, add the variables above.
3. Deploy. Every push to `main` redeploys.

## Setting up the Bolna agent

Each call sends these variables in `user_data`: `patient_name`, `medicine_name`, `dosage`, `timing` and `time_slot`. For phone calls that behave like the browser agent, paste the Vidya prompt from [`server/vaidyaPrompt.ts`](server/vaidyaPrompt.ts) into the Bolna agent. Its placeholders are written `{{medicine_name}}`; change them to Bolna's variable syntax if it differs.

For the automatic confirmation to work, have the agent's **summary** state clearly whether the patient *took* / *confirmed* the dose or has *not taken* it.

## A note on the public demo

The `/api` routes are open so evaluators can use the app without signing in. Bolna's trial restriction limits who can be called, but anyone with the link can use your Sarvam credits. Set a usage cap in the Sarvam dashboard, and add authentication or rate-limiting before using MedPing with real patients.
