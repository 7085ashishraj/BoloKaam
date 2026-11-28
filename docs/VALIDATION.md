# Validation record

Build date: 28 November 2026. Use fictional data for every test.

## Completed

- `npm run check`: 45 of 45 behavior/API tests passed; production Vite build passed.
- [GitHub Actions run 46119710562](https://github.com/7085ashishraj/BoloKaam/actions/runs/46119710562) succeeded on 28 November 2026 for implementation commit `0640fce7185d5f9063d0e980c6e3d3ad1035e402`. It repeated the 45 tests and build, built and started fresh Docker Compose containers without secrets or `.env`, and passed the real HTTP workflow against MongoDB. The health and smoke logs explicitly reported `storage: mongodb`.
- Public source is available at https://github.com/7085ashishraj/BoloKaam .
- `node scripts/smoke.mjs`: the running local server passed main-screen, keyless startup, draft/correction/confirmation, duplicate-retry and retrieval checks using file storage. This does not verify Docker/MongoDB startup.
- Browser UI: created a complete Seema mixer draft, corrected parts from INR 1,200 to INR 1,000, verified the INR 900 expected balance, confirmed and saved BK-1001.
- Browser UI: retrieved the corrected job, reloaded the page and observed persistent records.
- Browser UI: staged a Ready status update, confirmed it, and observed the saved status in the jobs table.
- Browser UI: automatic composer submission processed a text-filled test instruction. This was a text-driven UI test, not a genuine Flow audio test.
- Desktop layout inspected at 1440 CSS pixels. A narrow layout was inspected at 390 CSS pixels. Final overflow hardening was rendered in the available 674-pixel browser panel; the tool did not retain a 390-pixel override, so a final physical-phone check is still pending.

## Pending, do not claim as completed

- End-to-end microphone and genuine Wispr Flow dictation with a human speaker and actual audio.
- Hindi TTS availability on the user's device and real accented / noisy speech trials.
- Tests with real repair workers, comparative task timing, repeat use or customer interviews.
- Public/unlisted YouTube demonstration and verified competition submission.
- A final physical-phone layout check after the overflow hardening.

The earlier 40-case preparation JSON is a scenario design pack. It is not a report of executed cases. This implementation's 45 tests are a separate, executed suite.

## Manual voice checklist

Record the device/browser, speech path, selected language, intended fields, received transcript, corrections, final stored fields and total task time.

1. A complete English job, correction, confirmation and lookup.
2. The same job in Hinglish and Devanagari Hindi dictation.
3. A name or amount misheard on purpose, followed by a correction.
4. Silence / realistic workshop noise, a retry, then keyboard recovery.
5. Two jobs for Seema and a disambiguated status change.
6. “Advance nahi mila,” “do not save,” and cancellation.
7. A network interruption and safe retry. Confirm exactly one job exists.

## Planned user study

Recruit five workers with permission. Compare matched create/correct/retrieve tasks against their existing process and alternate the order. Count failed tasks and assistance, and time all clarification and correction. Targets: at least 30% lower median creation time, four of five independent completions of all task types, and zero incorrect critical fields committed in the observed tests. Report sample sizes and limits. No observed results exist yet.
