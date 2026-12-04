# KiraPoket for iOS: design

Date: 2026-12-04. Status: draft, awaiting approval.

## Intent

A native iPhone client that does what the Android client does today, against
the same Firebase project and the same data, so a person can use web, Android
and iPhone interchangeably. The owner's words: "Match android.. they should
sync with each other."

The product is derived numbers (cycle boundaries, budgets, balances, category
rollups). With three clients there are three implementations of that maths,
and the only acceptable outcome is one answer. That is the constraint every
other decision serves.

## Goals

1. **Parity with Android as of the commit that lands its `WebGlass` work**
   (committed before iOS work starts, so the baseline cannot move), screen
   for screen:
   - Google sign-in; a menu with "Signed in as" and Sign out.
   - Home: cycle header with back and forward arrows through past cycles
     (Accounts and Recent hidden on a past cycle, Due empty on one); the
     summary card; Due before payday; Accounts; Spending by category with the
     open categories remembered across launches; Recent; "View all".
   - Transactions: the cycle's list grouped by day with day totals, a detail
     sheet, edit, and delete behind a confirm dialog.
   - Add and edit: expense, income and transfer, whose money (split with
     someone else's money), date and time pickers, and the confirm step that
     shows what happens to the account and the budget.
   - Pull to refresh; plain-language messages for saved, queued offline, and
     failed.
2. **Sync.** iPhone, Android and web read and write the same Firestore
   collections with the same document shapes, the same balance updates and the
   same activity-log entries. A change made on any one shows on the others
   after a refresh, exactly as Android and web behave with each other today.
3. **One answer.** All arithmetic lives in a Swift package held to the shared
   `fixtures/*.json`, the same files `android/core` reads.
4. **Looks like the web app.** The web is the visual reference (the owner said
   so on 2026-12-04, as there was no iOS app to compare with). Tokens come from
   `fixtures/tokens.json` / `src/app/globals.css`; composition from
   `docs/ui-patterns.md`.

## Non-goals

- Anything Android does not have yet: the Report (PDF) button, the cycle-start
  banner, Budget, Debts, Categories, Accounts management, Settings, the
  assistant. They come later, on all native clients together.
- The admin panel (web only, permanently).
- Widgets, notifications, Apple Watch, iPad layouts.
- App Store release. This design ends at the app running on the simulator and
  on the owner's own iPhone; TestFlight and the store are a later decision.

## Anti-goals (failure even if it "works")

- Any total, balance or date that differs from what the web shows for the same
  data.
- Arithmetic in the app target. If a SwiftUI view needs a `reduce` or a date
  calculation, it belongs in the package with a fixture case.
- A Firestore collection scan, or reads that blow the daily quota (the web and
  Android read once and refresh only on pull).
- A write shape the web or Android does not already produce, or a Firestore
  rules change to make iOS work.
- Real salary, balance or merchant figures in any screenshot that leaves the
  machine.

## Constraints

- **Location:** `ios/` in this repo, beside `android/`, so the fixtures are one
  set of files. Same reason Android lives here (`android/README.md`).
- **Shape (copied from MariSolat's iOS app, which the owner already ships):**
  XcodeGen `project.yml`; a local Swift package for the pure logic; a SwiftUI
  app target; Firebase iOS SDK 13.2.0 and GoogleSignIn-iOS 10.1.0 pinned
  exactly, as MariSolat does.
- **Package `KiraCore`:** a port of `android/core` (Cycle, Income, Budget,
  DueDates, Balance, CycleSummary, DueBeforePayday, SpendingBreakdown, TxList,
  TxValidation, Models, Tokens). Pure Swift: no UIKit, no Firebase, no clock
  except as a default argument. Its tests read `../../fixtures/*.json` in
  place (no copies), located from the test file's own path (`#filePath` up
  to the repo root), and include the brute-force invariants the Kotlin tests
  have. `swift test` runs it on the Mac with no simulator. This departs from
  MariSolat, which bundles copies as package resources: SwiftPM cannot bundle
  files outside the package, and a copy is the drift the shared fixtures
  exist to prevent. The cost, accepted: these tests run on the Mac only.
- **Data layer:** a port of `android/app/.../data/FirestoreRepository.kt`,
  with its split exactly:
  - **Reads come from the server only** (Android's `Source.SERVER`). Offline,
    a refresh fails with an error rather than showing cached data, because a
    partial cache showed RM0 on Android. Never the SDK's cache-first default.
  - **Writes queue offline:** wait up to 4 s for the server, then report
    Queued ("Saved on this phone. It will sync when you're back online.").
  - The limit-1 query for "is there a cycle before this one".
- **Deployment target:** iOS 17, as MariSolat. On iOS 26 and later the system
  draws Liquid Glass; on 17 to 25 it draws the standard materials.
- **Bundle id:** `my.kirapoket`, matching the Android package.
- **Toolchain present:** Xcode 27.2 (via `DEVELOPER_DIR`), iOS 26.4 and 27.2
  simulators, XcodeGen.

## Decided

- Match Android, not more (owner, 2026-12-04).
- Clients must sync with each other (owner, 2026-12-04).
- The web app is the visual reference (owner, 2026-12-04).

## My calls (check these)

- **Tab bar:** the system `TabView`, so iOS draws its own Liquid Glass rather
  than an imitation; Home and Transactions as tabs. The + sits in its own
  circle on the right, which on iOS 26 is how the system draws a separated
  tab; it opens the add sheet rather than a page. Below iOS 26 it falls back
  to a floating circle over the bar.
- **Popups** use the system sheets, alerts, menus and pickers, which are
  already glass on iOS 26 and readable by design. No hand-made glass.
- **Order of work:** `KiraCore` and its fixture tests first; then sign-in and
  reads; then Home; then Transactions; then add and edit (the only writes).
  Writes come last because they are where a mistake changes real data.
- **Testing writes:** against the owner's demo account only, never the
  owner's real account, until the owner has checked one round trip by hand
  (add on iPhone, see it on web and Android; edit on web, see it on iPhone).

## Needs the owner before or during building

1. **Register an iOS app in the `kira-poket` Firebase project** (bundle
   `my.kirapoket`). This changes the project: it creates the iOS app and an
   iOS OAuth client for Google sign-in, and produces `GoogleService-Info.plist`.
   Nothing on web or Android changes.
2. **Signing in on the simulator** happens by hand, once: Google refuses
   automated sign-in.
3. **Installing on the owner's iPhone** needs the Apple developer team that
   MariSolat already uses (automatic signing).

- **Today** is the device's local date, as on Android and the web, not a
  fixed Asia/Kuala_Lumpur zone.
- **Debts:** a transaction's `settledDebtIds` is carried as is; editing or
  deleting one does not touch the debt, which is what web and Android do. A
  fix, if wanted, lands on all clients together, never on one.
- **Version:** iOS has its own `MARKETING_VERSION`, starting at 0.1.0 like
  Android; `package.json` is the web's. Nothing goes in What's new until a
  release.
- **The demo account** is a separate Google account (the one the capture
  scripts sign in as). It is signed into on the simulator by hand, and all
  writes are tested there.
- **The OAuth client** is created in `kira-poket` itself, not in MariSolat's
  project, so the same Google account gives the same Firebase uid on every
  client.

## Left to the builder

File layout inside the app target, view-model style (Observation), how the
Kotlin `sealed` types map to Swift enums, and how the tokens become a SwiftUI
theme, as long as the values match `fixtures/tokens.json`.
