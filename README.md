# BoloKaam

A voice-first repair register for neighborhood appliance workshops in India.
Speak the repair, check the read-back, confirm the card, and keep its pickup promise and received payments together.

Finale preparation is on **finale-upgrade**. The submitted Round 2 version remains on **main**.

## Start

With Docker Desktop running:

```sh
docker compose up --build
```

Open **http://localhost:3000**. Compose starts the app and MongoDB with persistent storage. No API keys, application account or `.env` file are required. The database port is not published. See the [Windows setup guide](docs/WINDOWS-DOCKER.md).

Without Docker, install Node.js 22.13 or newer:

```sh
npm ci
npm run build
npm start
```

Open **http://localhost:3000**. This edition stores records atomically in `.data/workshops.json`. Keep that folder when updating. For development, `npm run dev` starts Express on port 3100 and Vite on port 5173.

## Try a complete repair

Open **http://localhost:3000/?practice=1** for the separate practice workshop. Starter jobs and any jobs created there are fictional. Practice uses its own browser database; reset affects only practice.

Use the browser microphone or dictate with Wispr Flow into **Your words**. Select the corresponding language in both BoloKaam and Flow. Optional **Flow auto-send** submits completed text after a 1.8-second pause. Wait for read-back before confirming.

1. Say: “Create a mixer repair for Aditya motor is not running parts 1200 rupees labour 200 rupees advance received 300 rupees pickup tomorrow.”
2. Check the card: estimate INR 1,400; received INR 300; balance INR 1,100. It is still a draft.
3. Say: “Change parts to 1000; labour stays the same.” The balance becomes INR 900.
4. Say: “Confirm this card.” Note the saved job ID.
5. Say: “Record payment 500 rupees for [job ID] UPI.” Review INR 900 becoming INR 400, then say “Confirm payment.”
6. Say: “Mark [job ID] ready.” Review and confirm the status.
7. Say: “Mark [job ID] collected.” The outstanding balance requires clarification. Record received money or explicitly collect on credit. Collection alone never settles the balance.
8. Open **Money** or ask “Today’s report.” Open a job to copy or print its repair card.

Replace [job ID] with the actual ID; practice already contains three jobs. Example controls load text into the composer. They do not simulate recorded speech.

Hindi/Hinglish:

> सीमा का मिक्सर, मोटर नहीं चल रही। पार्ट्स बारह सौ रुपये, मजदूरी दो सौ रुपये, एडवांस तीन सौ रुपये, पिकअप 13 दिसंबर 2026।

“Kal” / “कल” requires an explicit date. Hindi spoken replies need a Hindi device voice; the text reply remains available.

## Included

- English/Hindi intake, unpunctuated names and faults, exact rupee/paise amounts, clarification and corrections.
- Explicit confirmation, revision checks, request receipts and safe retries.
- Received payments separate from the initial advance; overpayment and unpaid-collection guards.
- Due, overdue, ready and unpaid views; search, list and board layouts.
- Daily receipts and outstanding balances, including repairs collected on credit.
- Workshop name/contact on copyable and printable repair cards; change history.
- Validated backup export and reviewed restore, including payments and workshop details.
- Separate fictional practice workshop and microphone/storage checks.

## Records and dependencies

The interpreter is a bounded local English/Hindi grammar. Read-back and confirmation help catch mistakes; they do not guarantee speech accuracy. The browser microphone uses the Web Speech API and may send audio to its speech provider. Wispr Flow is a separate user-installed service with its own availability and terms. BoloKaam stores received text and changes, not audio recordings.

Docker uses MongoDB. Node without `MONGODB_URI` uses a local file. A static edition uses IndexedDB in the current browser. Modes do not sync automatically. Download a backup, switch modes, and restore the reviewed file to move saved records.

This is a single-workshop pilot with session-cookie isolation, without user accounts, team sync, refunds or automatic bank verification. Payments are manual received-money records. Repair cards are estimates, not tax invoices. Use fictional data when evaluating. Keep backups before clearing browser data or replacing a workshop.

## Verify

```sh
npm run check
# With the app running:
node scripts/smoke.mjs
```

The current suite has **109 automated behavior, API, persistence and voice-adapter checks**. The smoke workflow checks real HTTP persistence, payment retries, collection on credit, workshop details and backup restore. See [validation](docs/VALIDATION.md) for completed checks and pending human voice trials.

The [verified GitHub run](https://github.com/7085ashishraj/BoloKaam/actions/runs/47319649217) repeated all 109 checks, built fresh Docker containers without secrets, and passed the HTTP workflow against MongoDB.

See [finale rehearsal and validation](docs/FINALE.md) for the short demo and evidence to collect.

## Configuration

See `.env.example`. `PORT` defaults to 3000; `DATA_FILE` changes the local data path. Compose sets `MONGODB_URI`. A `.env` file is not loaded automatically.

Copyright 2026 Ashish Raj. Third-party packages retain their own licenses.
