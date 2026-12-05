# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run dev      # Start dev server (Turbopack enabled)
npm run build    # Production build
npm run lint     # ESLint
npm test         # Node's own test runner, *.test.ts under src/
npm run fixtures # Regenerate fixtures/cycle.json from src/lib/cycle.ts
```

Tests run on Node's built-in runner, which strips the types itself, so there
is no bundler or test framework in `devDependencies`. Only the salary cycle is
covered so far (`src/lib/cycle.test.ts`).

Deployment: `firebase deploy --only hosting,firestore` (manual, no CI).

## Architecture

KiraPoket is a personal expense tracking PWA for Malaysian users, built on **Next.js App Router** with **Firebase** (Auth + Firestore) and **Tailwind CSS 4** + shadcn UI.

### Route groups

- `/` — Landing/login page (`src/app/page.tsx`)
- `/(app)/` — All protected routes; auth guard lives in `src/app/(app)/layout.tsx`
  - `home` — Dashboard showing current salary cycle summary
  - `transactions`, `transactions/new`, `transactions/edit`
  - `accounts`, `categories`, `budget`, `debts`, `settings`
  - `admin` — Read-only impersonation panel for admins
- `/whats-new` — What's new (release notes; `/changelog` 301-redirects here)

### State management

Two React Contexts are the entire data layer — no Redux, no SWR, no server actions:

- **`AuthContext`** (`src/contexts/AuthContext.tsx`) — Firebase Auth session, Google OAuth, account deletion
- **`AppContext`** (`src/contexts/AppContext.tsx`) — All user data (accounts, categories, transactions, debts, user profile). Exposes refresh/create/edit/delete for each entity plus admin impersonation (`isImpersonating`, `impersonate(uid)`).

All Firestore reads/writes are in `src/lib/firestore.ts`. Types are in `src/lib/types.ts`.

### The Android client

`android/` is a second client in this repo, not a second repo. Kotlin and
Jetpack Compose, two Gradle modules:

- `android/core` — the money maths, ported from `src/lib/`. No Android, no
  Firebase, no clock except as a default argument.
- `android/app` — Compose UI, and no arithmetic of its own.

It lives here so that `fixtures/*.json` is one file rather than two. Those
fixtures are the contract between the clients: the web implementation
generates them (`npm run fixtures`), and `android/core`'s tests read the same
files directly, so a changed expectation fails the Kotlin build too.

```bash
cd android && ./gradlew build   # compile, lint and test; needs JAVA_HOME
```

Read `android/README.md` before touching it: AGP 9 and Gradle 9 differ from
most guides, and the porting traps are written down there.

### The iOS client

`ios/` is the third client, SwiftUI with XcodeGen, built to match Android
screen for screen:

- `ios/KiraCore` — a Swift package porting `android/core`, held to the same
  `fixtures/*.json`, read in place.
- `ios/KiraPoket` — the app, with no arithmetic of its own.

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd ios && xcodegen generate && (cd KiraCore && swift test)
```

Read `ios/README.md` before touching it. A change to the money maths lands in
`src/lib/`, `android/core` and `ios/KiraCore` together, with the fixtures
regenerated.

### Data model key points

- **Salary cycle** — configurable salary day + grace days; drives the home dashboard date range
- **Categories** — 3-level hierarchy; level-1 roots are always Needs / Wants / Savings
- **Budget types** — per-category, either `cycle` (full salary period) or `daily`
- **Activity log** — every significant action is written to a Firestore `activities` collection

### Design

**Read `DESIGN.md` first, before any visible change on any client.** It sets
the genre (quiet, data-led, warm) and the rules on numbers, colour, type,
shape, categories, voice, motion and parity, with a done checklist. Below it
sit two layers of detail:

- **Tokens** — the `── Systems ──` comment block in `src/app/globals.css`:
  spacing ramp, type scale, elevation, radius roles, touch floor, opacity.
  Answers "which value".
- **Patterns** — `docs/ui-patterns.md`: how a detail sheet, a confirm dialog,
  a button row and an empty state are composed. Answers "which arrangement".

Read both before building UI. Screenshot the result and audit it against the
`refactoring-ui` skill before calling it done.

### Notable config

- Path alias `@/*` → `src/*` (tsconfig)
- `NEXT_PUBLIC_APP_VERSION` is injected from `package.json` at build time (`next.config.ts`)
- Firebase project: `kira-poket` (`.firebaserc`)
- App version lives in `package.json`; bump it before committing a release
