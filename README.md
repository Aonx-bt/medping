# MedPing 💊📞

**Voice-first medication adherence for elderly patients and their caregivers.**

MedPing isn't just a reminder app – it's an autonomous agent. When a dose is due it *phones the patient*, has a short conversation with them, and uses the AI-generated call summary to mark the dose as taken, retrying if they don't confirm. Caregivers add medicines by snapping a photo of the prescription, and track adherence over the week.

> 🎥 **Demo video of a real phone call:** _add link here_

## Try it

| | |
|---|---|
| **Live demo** | _add your Vercel URL here_ |
| **No phone needed** | Open **John Doe → Schedule a Reminder → “No phone? Try it in your browser”** to have the reminder conversation through your mic and speakers. Say *“Yes, I took it”* and watch the dose flip to **Taken**. |
| **Real phone call** | Enter your number and press **Get call**. The voice agent runs on a Bolna trial account, which can only call whitelisted numbers – unverified numbers get a clear message and the browser option instead. |

All data lives in your own browser (`localStorage`), so every visitor gets their own sandbox with a sample patient.

## Features

- **Profiles** – manage several patients from one caregiver account.
- **Dashboard** – today's doses with Taken / Remaining counts and a live *Calling…* indicator.
- **AI Prescription Scanner** – Gemini (`gemini-3-flash-preview`) turns a prescription photo into structured medicines with a strict JSON schema; one tap adds each to the schedule.
- **AI Photo Enhancer** – Gemini image editing (`gemini-2.5-flash-image`) sharpens, brightens or boosts contrast on blurry prescriptions before scanning.
- **Voice Hub** – trigger a real Bolna reminder call, watch the outcome arrive, and browse the call log.
- **Browser call** – the same conversation in the browser, voiced by Gemini TTS (`gemini-2.5-flash-preview-tts`, voice *Kore*) with speech recognition, falling back to the browser's built-in voice and tap-to-answer buttons.
- **Compliance stats** – 7-day adherence chart (Recharts) and a dose history log.
- **Elderly-friendly UI** – large type (`elderly-text`, `elderly-title`), big tap targets, high contrast, mobile-first.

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
                             ComplianceView, VoiceHub, BrowserCall
  services/                  voiceAgentService.ts, geminiService.ts (browser clients)
api/                         Vercel serverless functions – the only place API keys are used
  bolna/call.ts              POST  → api.bolna.ai/call
  bolna/status.ts            GET   → Bolna call / execution status
  gemini/parse.ts            POST  prescription photo → medicines (JSON schema)
  gemini/edit.ts             POST  image enhancement
  gemini/tts.ts              POST  text → 24 kHz PCM speech
server/                      shared server code (Bolna + Gemini clients, HTTP helpers)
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

`.env` is git-ignored – never commit real keys.

## Deploy to Vercel

1. Import this repository in Vercel (framework: **Vite** is detected automatically).
2. In **Project → Settings → Environment Variables**, add the three variables above.
3. Deploy. Every push to `main` redeploys.

## Setting up the Bolna agent

Each call sends these variables in `user_data`, so you can reference them in the agent's prompt as `{medicine_name}`, `{dosage}`, `{timing}`, `{time_slot}` and `{patient_name}`. A prompt that works well:

> You are MedPing, a warm, patient medication reminder assistant calling **{patient_name}**, an elderly person. Speak slowly and simply. Remind them it is time for their **{medicine_name} {dosage}** ({timing}, {time_slot}). Ask whether they have taken it. If yes, thank them. If not, gently encourage them to take it now with water. Keep the call under a minute.

For the auto-confirmation to work, have the agent's **summary** state clearly whether the patient *took* / *confirmed* the dose or has *not taken* it.

## A note on the public demo

The `/api` routes are open so evaluators can use the app without signing in. Bolna's trial restriction limits who can be called, but anyone with the link can use your Gemini quota. Set a usage cap in Google AI Studio, and add authentication or rate-limiting before using MedPing with real patients.
