# BoloKaam

A voice-first repair job register for neighborhood appliance workshops in India.
Speak a job, clarify the details, hear the card, correct it, confirm once, and retrieve the saved record.

Built during the Scaler x Wispr hackathon window, starting 28 November 2026. AI-assisted implementation in Codex.

## Run with one command

```sh
docker compose up --build
```

Open **http://localhost:3000**. The app and MongoDB start together. You do not need an API key, an account, a `.env` file, or a paid AI model.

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

You can use text or the clearly labeled **Use example text** controls to inspect the same grammar. Those actions are not proof of speech recognition. **Explore sample workshop** adds three explicitly fictional jobs to an empty workshop only.

### Hindi / Hinglish example

“Seema ji ka mixer repair, motor nahi chal rahi. Parts barah sau rupaye, labour do sau, advance teen sau, pickup tees November 2026.”

“सीमा का मिक्सर, मोटर नहीं चल रही। पार्ट्स बारह सौ रुपये, मजदूरी दो सौ रुपये, एडवांस तीन सौ रुपये, पिकअप 30 नवंबर 2026”

Hindi replies require a Hindi speech-synthesis voice installed on the device. If unavailable, the app shows the Hindi text and explains the limitation. English speech remains an alternative.

## What works

- Job creation through a completed transcript, including common English, Romanized Hindi and Devanagari Hindi forms.
- One question at a time for missing or conflicting fields.
- Exact paise arithmetic, parts/labour separation, received advance and expected balance.
- Spoken and visual read-back, corrections, cancellation, and confirmation bound to the current card revision.
- Saved-record lookup by name, appliance, job ID or due date, plus confirmed status updates.
- Duplicate-name disambiguation, idempotent retry receipts and optimistic revision checks.
- Export, printable job cards, received-text history and isolated browser-session workshops.

## Dependencies and limits

The interpreter is an explicit local grammar, not an LLM. It has a bounded vocabulary and can ask for repetition or a simpler description. An unsupported phrase must not be treated as an accurate interpretation. The source includes no API credentials and no model calls.

The microphone uses the browser Web Speech API. Availability and recognition quality vary by browser, language, accent, device and connection. Browser speech may send audio to the browser vendor's recognition service. Wispr Flow dictation is a separate user-installed service. Neither path guarantees accurate recognition or offline speech. The app does not record audio.

The optional static hosted edition uses the same React interface and shared interpreter with browser-local IndexedDB storage. It does not sync across devices. The Docker edition persists in MongoDB through Express. A missing or failing server does not silently replace server records with browser-local data.

This is a single-workshop prototype, not a production accounting or authentication system. A session cookie isolates workshop records. Use fictional customer details or aliases for evaluation. A recorded advance is a user-entered statement, not verified payment. Job cards are estimates, not GST invoices. Network failure retains the input; retrying the same request checks the saved receipt rather than creating a second job.

## Verification

```sh
npm test
npm run build
# With the app already running:
node scripts/smoke.mjs
```

The automated suite contains 45 behavior/API checks. It verifies text interpretation, corrections, ambiguous dates and totals, identity selection, cancellation, session isolation, stale revisions, storage failures and lost acknowledgments. These checks do not establish real audio accuracy, customer adoption or time savings.

[GitHub verification run](https://github.com/7085ashishraj/BoloKaam/actions/runs/46119710562) passed on 28 November 2026: 45 tests, the production build, a fresh Docker Compose startup without secrets or `.env`, and the full HTTP workflow against MongoDB. The tested implementation commit is `0640fce7185d5f9063d0e980c6e3d3ad1035e402`.

`docs/VALIDATION.md` records completed checks and the remaining manual voice, phone-layout and user-study work. The proposed 30% speed improvement and five-shop pilot are targets, not measured outcomes.

## Environment variables

See `.env.example`. `PORT` defaults to 3000. `MONGODB_URI` is optional outside Docker and set automatically by Compose. `DATA_FILE` is an optional path for the local file edition. The app never needs a real API key.

## Code structure

- `shared/language.mjs`: numbers, dates, labels and vocabulary.
- `shared/workshop.mjs`: draft, clarification, confirmation, queries and state transitions.
- `server/`: Express API, session isolation, file and MongoDB persistence.
- `src/`: React interface, microphone/Flow composer, speech output and static-edition persistence.
- `test/`: behavior and HTTP integration checks.
- `scripts/smoke.mjs`: a new-session end-to-end check for a running app.

## Hackathon submission

Keep this repository public throughout evaluation, and until the finale ends if shortlisted. Include a public/unlisted YouTube demonstration of at most three minutes and the text-readable pitch PDF. The optional public live URL must show this prototype. The current organizer deadline is **30 November 2026, 11:59 pm IST**. Submit only after every required asset passes its checks.

Copyright 2026 Ashish Raj. Third-party packages retain their own licenses.
