# Sarman — Learn Turkish

An interactive Turkish course from A0 to C2 (all six CEFR levels complete) with an Arabic (RTL), English or Turkish interface. Turkish is always the language being learned.

**▶ Try it live: https://mo-badawi.github.io/sarman/**

The live site is the whole app built into one self-contained file. Every push to `main` tests, builds (`npm run build:single`) and publishes it with GitHub Actions (`.github/workflows/pages.yml`; **Settings → Pages → Source** must be **GitHub Actions**). Accounts and progress sync through Firebase (see below); guests keep their progress in the browser.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
npm run typecheck
npm test           # curriculum integrity + morphology + FSRS + progression checks
```

Requires Node 20+ (tests use Node's built-in TypeScript stripping, Node 22.6+).

## What's inside

| Area | Where |
|---|---|
| Curriculum: 6 levels, 24 units (one Turkish city each), 70 lessons, 24 checkpoints, 6 final exams, reading tests, writing tasks | `src/content/lessons/*`, `curriculum.ts`, `tests*.ts` |
| 862 words A1–C2 (emoji picture, AR/EN gloss, example, notes) | `src/content/vocabulary*.ts` |
| 75 grammar topics, 23 real-life scenarios, achievements | `grammar.ts`, `scenarios.ts`, `achievements.ts` |
| Exercise engine (choice, listen, match, fill, arrange, translate, type/dictation, suffix building, dialogue, speak) | `src/components/exercises/*`, `components/lesson/Player.tsx` |
| Vowel harmony / suffix engine (used by the Harmony Lab) | `src/lib/turkish.ts` |
| FSRS-inspired spaced repetition | `src/lib/fsrs.ts` |
| Assessment-gated progression, analytics | `src/lib/progress.ts` |
| State (zustand + localStorage), achievements, XP, streaks | `src/lib/store.ts` |
| UI strings (en/ar/tr, type-checked to match) | `src/i18n/*` |

Progression: lessons unlock in order; a unit's checkpoint (70%) unlocks the next destination; all of a level's checkpoints unlock its final (80%), and passing a final opens the next level. The placement test (up to 59 items, A1–C2) credits units in order when each unit's items reach 75%, and stops as soon as a unit falls below that. A lesson counts as complete at ≥60% first-try accuracy.

## Accounts and cloud sync (Firebase)

Firebase project: `sarman-app`. Google sign-in runs through Firebase's sign-in helper served from the app's own site (repository `mo-badawi.github.io`, files under `/__/auth/`; see `OWN_AUTH_HELPER` in `src/lib/cloud-config.ts`) so it also works in the iPhone home-screen app. Its Google OAuth client lists `https://mo-badawi.github.io/__/auth/handler/` (and without the slash) as authorized redirect URIs.

Without configuration, accounts live only in the browser (salted SHA-256 hashes in localStorage). With the Firebase project connected (`src/lib/cloud-config.ts`):

- sign-up with email and password or **Continue with Google**, log in, "Forgot your password?" and delete account (Settings). Firebase sends the verification and password-reset emails itself; no SMTP service is needed;
- progress is one JSON document per learner in Firestore, `learners/{uid}`, uploaded 1.5 s after each change, when the tab is hidden and when the connection returns; downloaded at start-up and when the tab becomes visible. If two devices changed things, the most recent copy wins;
- the app always works from its local copy, so lessons keep working offline;
- progress of a guest who creates an account, and of an account made on the device before sync existed, moves into the cloud account;
- security rules (`firebase/firestore.rules`): a signed-in user can read, write and delete only their own document, with a size limit and a fixed set of fields; everything else is closed.

Setup (already done for the live project):

1. Firebase console → create a project → add a **Web app** and copy its config into `src/lib/cloud-config.ts` (the config is public by design).
2. Build → Authentication → enable **Email/Password** and **Google**. Settings → Authorized domains → add the site's domain (e.g. `<user>.github.io`).
3. Build → Firestore Database → create (production mode), then **Rules** → paste `firebase/firestore.rules` → Publish.
4. Push to `main` to rebuild and publish.

Tests run against the local Firebase emulators (`firebase emulators:start --only auth,firestore --project demo-turkish-academy`, build with `NEXT_PUBLIC_FIREBASE_EMULATOR=127.0.0.1 NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-turkish-academy`): sign-up, second device, offline and reconnect, wrong password, password reset, the security rules, guest and local-account migration, and account deletion. Build with `NEXT_PUBLIC_FIREBASE_API_KEY=""` for device-only accounts.

## Quality checks

The latest full QA pass (functional, accounts, system, security, UI/UX, accessibility, performance) and how to re-run it are in [docs/QA-REPORT.md](docs/QA-REPORT.md). The extra suites live in `tests/qa/`.

## Honest limitations / future integrations

- **Audio** uses the browser's speech synthesis (tr-TR voice). If the device has no Turkish voice, the app says so. Recorded native audio or a cloud TTS service would be a future upgrade.
- **Pronunciation**: the app records you and plays it back for comparison. If the browser supports speech recognition, it also compares the transcript with the target text. That only shows whether the words were recognised; it is not a pronunciation score.
- **Writing** auto-checks only look for the target structures. A model answer is shown alongside.
- The placement test and final exams reuse items from the checkpoints; a larger item bank is planned.
- Level badges are a personal record, not an official qualification (see the TYS / TÖMER note in the oral-exam scenario).
