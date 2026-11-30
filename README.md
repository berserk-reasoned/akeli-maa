# Akeli Maa (अकेली माँ)

A voice-first daily companion for elderly mothers (65–80) living alone in India, paired with a calm **Family Care Pulse** for her adult child in another city. Built for the **India Runs on Voice | Scaler × Wispr Flow Hackathon** (Round 2).

## Quick Start (One Command, Zero Secret Keys)

```bash
docker compose up --build
```

Open **`http://localhost:3000`** in Chrome or Edge.

- **No `.env` file required** — starts immediately with safe defaults.
- **No API keys required** — core Hindi/Hinglish/Bhojpuri dialogue, masked-distress extraction, zero-key neural Hindi voice (`hi-IN-SwaraNeural` via `msedge-tts` with automatic browser speech fallback), and real-time SSE Family Care Pulse all work out of the box.
- **Optional cloud keys** (`OPENAI_API_KEY`, `GEMINI_API_KEY`, `SARVAM_API_KEY`) are documented in `.env.example` and cleanly report `"key not set"` in `/api/health` and the Provider Status drawer when unset.

### Run Locally Without Docker

```bash
npm install
npm test
npm start
```

## What You See at `http://localhost:3000`

- **Left (Maa's Phone — "फ़ोन की मेज़"):** 100% pure, clutter-free elderly voice interface on unbleached khadi cotton paper (`#F6F1E7`) with WCAG AAA mineral inks, a 5-reed **Analog Brass Voice Reed** (no glowing AI orbs), physical Bakelite push-buttons, 3.5–4.5s elderly pause tolerance, acoustic echo-tail protection, and a warm 2-step SOS confirmation.
- **Right (Son/Daughter's View — "घर की चिट्ठी"):** A calm morning postcard that updates live via Server-Sent Events (`GET /api/events`) whenever Maa mentions missed medicine, joint pain, loneliness, or masked distress (*"Main theek hoon, beta, tu kaam kar"*), complete with a natural *"Baat karne ka bahana"* conversation starter.
- **Top External Demo Bar (outside Maa's screen):** Lets judges switch to Pure Maa Fullscreen or trigger **3 one-click Hindi voice scenarios** (Masked Pain, Evening Loneliness, Gentle SOS) even if a test machine has no microphone.

## Voice Workflow & Engine Clarity

- **Wispr Flow:** Used as our hands-free voice-first build and ideation workflow during the hackathon.
- **Runtime STT / TTS:** Browser Web Speech API (`hi-IN`) for live prototype mic input (with automatic no-mic fallback) and zero-key **`hi-IN-SwaraNeural`** neural Hindi TTS via `msedge-tts` (with browser `speechSynthesis` offline fallback).

## Project Structure

```
akeli-maa/
├── Dockerfile              # node:20-alpine, 0.0.0.0:3000, non-root, HEALTHCHECK
├── docker-compose.yml      # One-command start on port 3000:3000, zero .env required
├── .env.example            # Placeholder env template
├── server/
│   ├── index.js            # Zero-dependency Node HTTP server + SSE /api/events
│   ├── providers.js        # Lazy zero-key provider checks ("key not set" contract)
│   ├── store.js            # Atomic JSON persistence + 7-day rhythm + demo reset
│   ├── nlu.js              # Hindi/Hinglish/Bhojpuri dialogue + 4 quiet signal extractors
│   └── tts.js              # Zero-key hi-IN-SwaraNeural MP3 stream + graceful fallback
├── public/
│   ├── index.html          # Dual-stage desktop shell + pure Maa mobile viewport
│   ├── styles.css          # Anti-AI "Telephone Table & Inland Letter" WCAG AAA CSS
│   └── app.js              # 9-state half-duplex voice FSM + SSE live Family Care Pulse
└── test/
    └── smoke.test.js       # Zero-key automated test suite
```
