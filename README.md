# BoloKaam

A voice-first repair job register for neighborhood appliance workshops in India.
Speak a job, clarify the details, hear the card, correct it, confirm once, and retrieve the saved record.

## Run with one command

Install Docker Desktop with the WSL 2 backend on Windows. See the [Windows setup guide](docs/WINDOWS-DOCKER.md) for requirements, installation and troubleshooting.

From this project folder:

```sh
docker compose up --build
```

Open **http://localhost:3000**. The app and MongoDB start together. No API keys, application account or `.env` file are required. Docker supplies the Node.js runtime and database.

Docker Compose creates a persistent MongoDB volume and waits for the database health check. The app serves the actual React interface on port 3000. No database port is published.

## Run without Docker

Install Node.js 22.13 or newer, then:

```sh
npm ci
npm run build
npm start
```

Open **http://localhost:3000**. With `MONGODB_URI` unset, this version stores workshop data atomically in `.data/workshops.json`. The Docker edition uses MongoDB. No `.env` loader or file is required.

For development, `npm run dev` starts Express on port 3100 and Vite on port 5173.

## Try the whole workflow

Use the browser microphone in Chrome, or dictate with Wispr Flow into **Your words**. Select Hindi/Hinglish or English in Language settings. For Flow, select the corresponding language in Flow too. Enable **Flow auto-send** to submit the completed dictation after a 1.4-second pause. Wait for read-back before confirming.

1. Say: “Create a mixer repair for Seema. Motor is not running. Parts 1200 rupees, labour 200 rupees, advance received 300 rupees, pickup 30 November 2026.”
2. Check the draft: estimate INR 1,400, advance INR 300, expected balance INR 1,100. Nothing is saved yet.
3. Say: “Change parts to 1000; labour stays the same.” The corrected estimate is INR 1,200 and expected balance INR 900.
4. Say: “Confirm this card.” A saved job ID and receipt appear.
5. Ask: “What is pending on Seema’s mixer?” The answer comes from the committed record.
6. Say: “Mark BK-1001 ready.” Read back the proposed status, then confirm again.

The example controls use text. **Explore sample workshop** adds fictional jobs to an empty workshop.

### Hindi / Hinglish example

“Seema ji ka mixer repair, motor nahi chal rahi. Parts barah sau rupaye, labour do sau, advance teen sau, pickup tees November 2026.”

“सीमा का मिक्सर, मोटर नहीं चल रही। पार्ट्स बारह सौ रुपये, मजदूरी दो सौ रुपये, एडवांस तीन सौ रुपये, पिकअप 30 नवंबर 2026”

Hindi replies require a Hindi speech-synthesis voice installed on the device. If unavailable, the app shows the Hindi text and explains the limitation. English speech remains an alternative.

## Dependencies and limits

The interpreter uses a bounded local English/Hindi grammar. Missing or ambiguous details require clarification; corrections require fresh confirmation before saving.

Microphone input uses the browser Web Speech API. Support and accuracy vary by browser, language, accent and connection. Browser recognition may send audio to its speech provider. Wispr Flow is a separate user-installed dictation service. The app stores received transcripts, not audio.

Docker persists records in MongoDB. Running Node.js without `MONGODB_URI` uses a local file. The static edition uses browser-local IndexedDB without cross-device sync. Storage modes do not automatically migrate records between them.

This is a single-workshop prototype with session-cookie isolation. Use fictional details for evaluation. Recorded advances are user-entered amounts; job cards are estimates, not tax invoices. Retrying the same save request returns its receipt instead of creating a duplicate.

## Verification

```sh
npm test
npm run build
# With the app already running:
node scripts/smoke.mjs
```

The 45 behavior/API checks, production build, Docker Compose startup and MongoDB HTTP workflow [passed on GitHub Actions](https://github.com/7085ashishraj/BoloKaam/actions/runs/46119710562). See [validation](docs/VALIDATION.md) for scope and pending voice/device checks.

## Environment variables

See `.env.example`. `PORT` defaults to 3000. Compose sets `MONGODB_URI` automatically. `DATA_FILE` optionally changes the local file path. A `.env` file is not loaded automatically.

Copyright 2026 Ashish Raj. Third-party packages retain their own licenses.
