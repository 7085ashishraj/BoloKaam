# Validation record

Finale preparation: 4 December 2026. All evaluation records are fictional.

## Completed locally

- 109 automated checks passed. Coverage includes the interpreter, HTTP routes, request replay, exact monetary arithmetic, backups, workshop details, session isolation, actual file persistence and the speech adapter.
- Production Vite build passed without model keys or a configuration file.
- Real HTTP smoke passed against local file storage: main screen, create/correct/confirm, repeat confirmation, lookup, received payment, repeat payment, collection guard, explicit credit, workshop details, backup restore and repeat restore.
- A real file-store restart retained the payment and safe retry receipt. A malformed existing file was refused without being overwritten.
- Browser UI: unpunctuated Aditya intake separated name and complaint; corrected parts from INR 1,200 to INR 1,000; confirmed BK-1004 in practice.
- Browser UI: reviewed INR 500 UPI received, confirmed once, observed INR 800 recorded paid and INR 400 due.
- Browser UI: collection of Ravi's INR 450 unpaid repair was blocked; reviewed payment and collection together; observed Collected with INR 0 due.
- Browser UI: downloaded a backup and restored four jobs and two additional payments after explicit replacement review.
- Browser UI: workshop identity survived reload; practice changes did not appear in the empty real workshop.
- Browser UI: Hindi text with “कल” required a calendar date and kept confirmation disabled.
- Desktop at 1440 px and mobile at 390 px were inspected, including list and board views. The mobile DOM width was within the viewport. No browser error/warning logs were observed in the checked flow.

Text-driven and mocked-adapter checks **do not measure speech recognition accuracy**.

## Container verification

The submitted Round 2 baseline passed [GitHub Actions run 46119710562](https://github.com/7085ashishraj/BoloKaam/actions/runs/46119710562), including 45 tests, fresh Docker Compose startup and the HTTP workflow against MongoDB.

The upgrade passed [GitHub Actions run 47319649217](https://github.com/7085ashishraj/BoloKaam/actions/runs/47319649217) on 4 December 2026 for implementation commit `fb0b3fe68ef2bd5287ec138619b31e44050b12f8`. It repeated all 109 checks and the production build, built and started fresh Docker Compose containers without secrets or `.env`, and passed the extended HTTP workflow. Health and smoke logs reported `storage: mongodb`. Local Docker is unavailable; this container verification ran on GitHub.

## Pending

- Human microphone and genuine Wispr Flow dictation on the presentation laptop.
- Hindi TTS availability and English/Hinglish/Hindi trials with realistic room noise.
- A physical-phone check; responsive browser inspection does not establish phone microphone support.
- Trials with repair workers. No interviews, adoption, measured time savings or real business outcomes have been claimed.
- Finale-specific judging, permitted preparation and presentation constraints from the organizers.

## Human voice record

For each trial record: date, device/browser, speech path, language, intended fields, actual received transcript, corrections, committed fields, total task time and assistance. Count failed attempts and all clarification time.

Use matched tasks in alternating order for any comparison with the existing process. Report raw observations and sample size. A rehearsal with the creator or a friend is a usability rehearsal, not repair-worker validation.
