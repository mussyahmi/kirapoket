# KiraPoket iOS Client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An iPhone app with Android's screens and behaviour, on the same Firebase data, whose every number comes from a Swift package held to the shared fixtures.

**Architecture:** `ios/` beside `android/`. `ios/KiraCore` is a Swift package porting `android/core` file for file, tested against `fixtures/*.json` read in place. `ios/KiraPoket` is a SwiftUI app (XcodeGen) porting `android/app`: Firebase Auth + Google sign-in, a Firestore repository, and the Home, Transactions and Add screens.

**Tech Stack:** Swift 6 toolchain (language mode 5), SwiftUI, Observation, XcodeGen, firebase-ios-sdk 13.2.0, GoogleSignIn-iOS 10.1.0, Xcode 27.2, iOS 17 deployment target.

**Spec:** `docs/superpowers/specs/2026-12-04-ios-client-design.md`

## Global Constraints

- Every Xcode command is prefixed `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer`.
- Deployment target iOS 17.0; bundle id `my.kirapoket`; `MARKETING_VERSION` 0.1.0; iPhone only.
- firebase-ios-sdk `exactVersion: 13.2.0`; GoogleSignIn-iOS `exactVersion: 10.1.0`.
- Firebase iOS app id `1:438330924079:ios:4140ac1d063ffb7481fada`; config at `ios/KiraPoket/GoogleService-Info.plist` (committed, as Android's `google-services.json` is).
- `KiraCore` imports Foundation only. No UIKit, SwiftUI, Firebase. No clock except as a default argument.
- No arithmetic or date maths in the app target. A `reduce`, sum or date step in a view or model belongs in `KiraCore` with a fixture case.
- Fixtures are read from the repo's `fixtures/` via `#filePath`; never copied.
- Swift names mirror the Kotlin names (`salaryCycleRange`, `balanceEffect`, `cycleFigures` …) so the two ports can be read side by side.
- Firestore reads use `source: .server` only. Writes are one `WriteBatch` per action, wait at most 4 s, then report `.queued`.
- Writes go to the same collections and fields Android writes (`transactions`, `accounts.balance` via `FieldValue.increment`, `activities` with `transaction_add|transaction_edit|transaction_delete`). No new fields, no rules change.
- User-facing copy is Android's copy, word for word. No em dashes.
- Screenshots that leave the machine use the demo account only. Never screenshot the menu (it shows the email).
- Simulator: `iPhone 17` on the iOS 26.4 runtime.

## Review Focus

1. **Offline refresh** must show an error, never zeros. Test in Task 8: a repository whose server read throws yields `HomeState.error`, and the previously loaded figures stay on screen.
2. **Double tap on Save** must write once. Test in Task 12: calling `save()` twice before the first completes produces one batch.
3. **Salary day 29, 30 or 31 in February** must give the same cycle as the web. Covered by the brute-force invariants in Task 2, over all 31 salary days and every month of 2026.
4. **A transaction on an account that no longer exists** must not fail the save. Test in Task 4: `onlyKnownAccounts` drops the missing id (fixture `balance.onlyKnownAccounts`), and Task 12 passes the known ids.
5. **Midnight and time zone**: "today" is `LocalDate.today(in: .current)`. Test in Task 1: a `Date` just after midnight in Asia/Kuala_Lumpur maps to that day, not the UTC day before.

---

### Task 1: Scaffold `ios/`, `LocalDate`, the models and the fixture loader

**Files:**
- Create: `ios/project.yml`, `ios/README.md`, `ios/.gitignore` (`build/`, `*.xcodeproj`, `.build/`)
- Create: `ios/KiraPoket/App.swift` (a placeholder `Text("KiraPoket")`), `ios/KiraPoket/GoogleService-Info.plist`
- Create: `ios/KiraCore/Package.swift` (library `KiraCore`, test target `KiraCoreTests`, swift-tools 6.0, `swiftLanguageModes: [.v5]`)
- Create: `ios/KiraCore/Sources/KiraCore/LocalDate.swift`, `Models.swift`
- Create: `ios/KiraCore/Tests/KiraCoreTests/Fixtures.swift`, `LocalDateTests.swift`

**Interfaces:**
- Produces: `struct LocalDate: Comparable, Hashable, Codable, CustomStringConvertible` with `year, month, day`, `init?(iso: String)`, `description` (yyyy-MM-dd), `plusDays(_:)`, `plusMonths(_:)` (clamps to month end as `java.time` does), `dayOfWeek` (0 = Sunday, as the web), `daysUntil(_:) -> Int`, `static func today(in: TimeZone = .current, now: Date = Date())`, `lengthOfMonth`.
- Produces: the Swift mirror of `android/core/.../Models.kt` (`Transaction`, `Category`, `TxType`, `IncomeSource`, …), `Decodable` from the fixtures' JSON.
- Produces: `enum Fixtures { static func load(_ name: String) -> [String: Any]; static func decode<T: Decodable>(_ type: T.Type, _ name: String, at path: [String]) -> T }`, resolving `../../../../fixtures/<name>.json` from `#filePath`.

- [ ] **Step 1:** Write `LocalDateTests`: `plusMonths` from 2026-01-31 by 1 is 2026-02-28; `plusDays(1)` of 2026-12-31 is 2027-01-01; `dayOfWeek` of 2026-12-04 is 5; `today(in: Asia/Kuala_Lumpur, now: 2026-12-03T16:30:00Z)` is 2026-12-04; `LocalDate(iso: "2026-02-30")` is nil.
- [ ] **Step 2:** Run `cd ios/KiraCore && swift test`. Expected: FAIL, `LocalDate` undefined.
- [ ] **Step 3:** Implement `LocalDate` with civil-from-days arithmetic on a day count (no `Calendar`, so no time zone leaks), and `Models.swift` from `Models.kt`.
- [ ] **Step 4:** Add a test that `Fixtures.load("cycle")["version"]` is an Int. Run `swift test`. Expected: PASS.
- [ ] **Step 5:** `project.yml` modelled on `mari-solat/ios/project.yml`: target `KiraPoket`, packages KiraCore (path), Firebase (FirebaseAuth, FirebaseFirestore), GoogleSignIn; the `REVERSED_CLIENT_ID` from the plist as the URL scheme. Then `cd ios && xcodegen generate && xcodebuild -scheme KiraPoket -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath build build`. Expected: `BUILD SUCCEEDED`.
- [ ] **Step 6:** Commit: `feat(ios): scaffold the iOS client and KiraCore`.

### Task 2: Cycle

**Files:** Create `ios/KiraCore/Sources/KiraCore/Cycle.swift`, `Tests/KiraCoreTests/CycleFixtureTests.swift`

**Interfaces:**
- Consumes: `LocalDate`, `Fixtures`.
- Produces: everything public in `Cycle.kt`, same names: `CycleRange`, `DEFAULT_SALARY_DAY`, `cycleKey`, `autoCycleStart`, `stepCycleStart`, `effectiveCycleStart`, `salaryCycleRange(salaryDay:referenceDate:cycleStarts:)`, `cycleReferenceDate`, `recentCycleRanges`, `previousCycleRange`, `cycleIndexOf`, `isValidManualStart`, `manualStartFor`.

- [ ] **Step 1:** Port `CycleFixtureTest.kt` to XCTest: every case in `cycle.json.cases`, and the invariants (contiguous, non-overlapping, contains its reference date) over salary days 1 to 31 and every day of 2026.
- [ ] **Step 2:** `swift test --filter CycleFixtureTests`. Expected: FAIL.
- [ ] **Step 3:** Port `Cycle.kt`.
- [ ] **Step 4:** `swift test --filter CycleFixtureTests`. Expected: PASS. Then break `monthBoundary` on purpose, see it fail, and restore it.
- [ ] **Step 5:** Commit: `feat(ios): cycle maths, held to fixtures/cycle.json`.

### Task 3: Income, Budget, DueDates

**Files:** Create `Income.swift`, `Budget.swift`, `DueDates.swift`, `Tests/.../MoneyFixtureTests.swift`

**Interfaces:**
- Produces: the public API of `Income.kt` (`ownShare`, `sumEarnedIncome`, `nonIncomeInflowBreakdown`, `HeldForOthers` …), `Budget.kt` (`countWeekdays`, `dailyBudgetDays`, `effectiveCatBudget`, `categorySubtreeIds`, `BudgetImpact`, `computeBudgetImpact`) and `DueDates.kt` (`DueState`, `DueStatus` …).

- [ ] **Step 1:** Port `MoneyFixtureTest.kt`: `shares`, `incomeTotals`, `weekdayCounts`, `budgets`, `subtrees`, `impacts`, `dueDates`, `dueThisCycle`, `splitBillNote` in `money.json`.
- [ ] **Step 2:** `swift test --filter MoneyFixtureTests`. Expected: FAIL.
- [ ] **Step 3:** Port the three files. Money compares with an epsilon of 0.005, as the Kotlin tests do.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(ios): income, budget and due dates, held to fixtures/money.json`.

### Task 4: Balance, TxValidation, TxList

**Files:** Create `Balance.swift`, `TxValidation.swift`, `TxList.swift`, `Tests/.../BalanceFixtureTests.swift`, `CanEditOnPhoneTests.swift`

**Interfaces:**
- Produces: `typealias BalanceEffect = [(String, Double)]` (ordered, as the Kotlin `linkedMapOf`), `balanceEffect`, `deleteBalanceEffect`, `editBalanceEffect`, `projectedBalance`, `onlyKnownAccounts`, `categoryPath`, `addedActivity`, `editedActivity`, `deletedActivity`, `leavesShort`, `accountsTotal`; the validation, amount-input and list-grouping API of `TxValidation.kt` and `TxList.kt`.

- [ ] **Step 1:** Port `BalanceFixtureTest.kt` and `CanEditOnPhoneTest.kt` over every section of `balance.json`. The `onlyKnownAccounts` case is Review Focus 4.
- [ ] **Step 2:** `swift test --filter BalanceFixtureTests`. Expected: FAIL.
- [ ] **Step 3:** Port the three files.
- [ ] **Step 4:** Run again. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(ios): balances, validation and the list, held to fixtures/balance.json`.

### Task 5: CycleSummary, DueBeforePayday, SpendingBreakdown

**Files:** Create `CycleSummary.swift`, `DueBeforePayday.swift`, `SpendingBreakdown.swift`, and tests `CycleSummaryFixtureTests.swift`, `DueBeforePaydayFixtureTests.swift`, `SpendingBreakdownFixtureTests.swift`

**Interfaces:**
- Produces: `summaryMoney`, `CycleFigures`, `cycleFigures`, `SpendMeterView`, `spendMeterView`, `HeroDelta`, `heroDelta`, `DeltaView`, `deltaView`, `HeldLine`, `heldLine`; `DueDebt`, `DebtDirection`, `DueRow`, `DueBeforePayday`, `dueBeforePayday`; the API of `SpendingBreakdown.kt`.

- [ ] **Step 1:** Port the three Kotlin fixture tests (`money.json` `summary`, `dueBeforePayday`, `spendingBreakdown`).
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Port the three files. `summaryMoney` rounds half-up to 2 places and formats `RM 1,234.56`, matching the fixture strings exactly.
- [ ] **Step 4:** Run the whole suite `swift test`. Expected: PASS, every test.
- [ ] **Step 5:** Commit: `feat(ios): Home's figures, held to fixtures/money.json`.

### Task 6: Tokens and the SwiftUI theme

**Files:** Create `ios/KiraCore/Sources/KiraCore/Tokens.swift`, `Tests/.../TokensFixtureTests.swift`, `ios/KiraPoket/UI/Theme.swift`, `ios/KiraPoket/UI/KiraCard.swift`

**Interfaces:**
- Produces: `Tokens` (colours light and dark as sRGB hex, spacing, type scale, radius, opacity) parsed to match `tokens.json`; in the app, `KiraTheme` with `color(_:)`, `spacing`, `type`, `radius`, and `KiraCard` (the web's Card: surface, 1px ring at onSurface 10%, e1 shadow, card radius), mirroring `android/app/.../ui/KiraCard.kt` and `Theme.kt`.

- [ ] **Step 1:** Port `TokensFixtureTest.kt`.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Port `Tokens.kt`; write `Theme.swift` reading only from `Tokens`.
- [ ] **Step 4:** `swift test` passes; the app builds.
- [ ] **Step 5:** Commit: `feat(ios): design tokens and theme from fixtures/tokens.json`.

### Task 7: Sign-in

**Files:** Create `ios/KiraPoket/Auth/AuthModel.swift`, `Auth/SignInView.swift`; modify `App.swift`

**Interfaces:**
- Produces: `@Observable final class AuthModel { var user: SignedInUser?; var busy: Bool; var error: String?; func signIn() async; func signOut() }`, `struct SignedInUser { uid: String; email: String }`. `App.swift` shows `SignInView` when `user == nil`, else `RootView` (Task 10).

- [ ] **Step 1:** Port the copy and flow of `android/app/.../auth/SignInScreen.kt` and `AuthRepository.kt` (Google credential to `Auth.auth().signIn(with:)`).
- [ ] **Step 2:** Build, boot the simulator, launch. Expected: the sign-in screen.
- [ ] **Step 3:** **Owner step:** sign in by hand with the demo Google account. Expected: the placeholder root with the demo uid logged.
- [ ] **Step 4:** Commit: `feat(ios): Google sign-in on the kira-poket project`.

### Task 8: The Firestore repository

**Files:** Create `ios/KiraPoket/Data/FirestoreRepository.swift`, `ios/KiraCore/Sources/KiraCore/FirestoreMapping.swift`, `Tests/.../FirestoreMappingTests.swift`

**Interfaces:**
- Produces in KiraCore (pure, testable): `func transaction(from: [String: Any], id: String) -> Transaction?`, `category(from:id:)`, `account(from:id:)`, `profile(from:)`, `debt(from:id:)`, and `func fields(for: Transaction) -> [String: Any?]` (nil means delete the field on update), mirroring the parsing in `FirestoreRepository.kt`, including the `IncomeSource` strings `earned|gift|returned|borrowed|withdrawn|held`.
- Produces in the app: `final class FirestoreRepository` with `loadProfile(uid:)`, `loadCycle(uid:range:) -> CycleData`, `loadTransactionsBetween(uid:start:end:)`, `hasTransactionBefore(uid:date:)`, `addTransaction(uid:fields:effect:activity:) -> SaveOutcome`, `updateTransaction(uid:id:fields:effect:activity:)`, `deleteTransaction(uid:id:effect:activity:)`; `enum SaveOutcome { case saved(id: String), queued(id: String) }`. Every query is copied from the Kotlin, same filters and order, `source: .server`.

- [ ] **Step 1:** Write `FirestoreMappingTests`: a dictionary shaped like a real `transactions` document maps to the expected `Transaction`; `fields(for:)` round-trips it; a document with an unknown `incomeSource` maps to `nil` source, as Kotlin does.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the mapping, then the repository. `commit` waits 4 s (`SERVER_WAIT_MS`), as `commit()` in Kotlin does.
- [ ] **Step 4:** `swift test` passes; the app builds; on the simulator (demo account), `loadCycle` for today logs the same transaction count the web shows.
- [ ] **Step 5:** Commit: `feat(ios): Firestore reads and writes, the same shapes as Android`.

### Task 9: Home

**Files:** Create `ios/KiraPoket/Home/HomeModel.swift`, `Home/HomeView.swift`, `Home/SummaryCard.swift`, `Home/HomeCards.swift`, `Home/CycleHeader.swift`

**Interfaces:**
- Consumes: `FirestoreRepository`, KiraCore summary, due, spending and cycle API.
- Produces: `@Observable final class HomeModel { var state: HomeState; func load(uid:) async; func refresh(uid:) async; func step(uid:by:) async; func recordAdded(_:); func recordEdited(_:_:); func recordDeleted(_:) }`, with `HomeState { data: CycleData?; cycle: CycleRange?; offset: Int; hasPrevCycle: Bool; loading: Bool; refreshing: Bool; error: String? }`, a port of `HomeViewModel.kt`.

- [ ] **Step 1:** Port `HomeViewModel.kt` to `HomeModel`. Then test Review Focus 1 through a protocol `CycleSource` the repository adopts: with a fake that throws on the second load, `refresh` sets `error`, keeps `data`, and clears `refreshing`. Put the test in an app test target `KiraPoketTests` added to `project.yml`.
- [ ] **Step 2:** Run `xcodebuild test -scheme KiraPoket -destination 'platform=iOS Simulator,name=iPhone 17'`. Expected: PASS.
- [ ] **Step 3:** Port the views card for card from `HomeScreen.kt`, `SummaryCard.kt` and `HomeCards.kt`: cycle header with arrows (forward disabled at offset 0, back disabled without a previous cycle); summary; Due before payday (empty on a past cycle); Accounts and Recent (hidden on a past cycle); Spending by category with the open roots kept in `UserDefaults` key `home.expandedL1`; "Day X of 30".
- [ ] **Step 4:** Screenshot Home on the demo account in light and dark. Compare with Android and the web on the same account: every figure identical. Audit against refactoring-ui and `docs/ui-patterns.md`.
- [ ] **Step 5:** Commit: `feat(ios): Home, card for card with Android`.

### Task 10: The shell

**Files:** Create `ios/KiraPoket/RootView.swift`, `UI/Toast.swift`

**Interfaces:**
- Produces: `RootView(auth: AuthModel)`: a system `TabView` with Home and Transactions (labels and SF Symbols `house` and `arrow.left.arrow.right`), and an Add tab drawn as the separated circle (`Tab(role: .search)` on iOS 26, with a `plus` symbol, opening the add sheet instead of a page; below iOS 26, a floating 64pt primary circle over the trailing edge). A toolbar menu with "Signed in as {email}" and "Sign out". `.refreshable` on both tabs. `Toast` for the saved, queued and failed messages, worded as Android.

- [ ] **Step 1:** Build `RootView`.
- [ ] **Step 2:** On the simulator: switching tabs keeps each tab's scroll; pulling refreshes; Sign out returns to sign-in.
- [ ] **Step 3:** Screenshot the tab bar over scrolled content on iOS 26.4 (demo account, no menu open).
- [ ] **Step 4:** Commit: `feat(ios): tab bar, menu, refresh and messages`.

### Task 11: Transactions

**Files:** Create `ios/KiraPoket/Transactions/TransactionsView.swift`, `Transactions/TransactionDetailSheet.swift`

**Interfaces:**
- Consumes: KiraCore `TxList` grouping, `HomeModel.state`, `FirestoreRepository.deleteTransaction`, `deleteBalanceEffect`, `onlyKnownAccounts`, `deletedActivity`.
- Produces: `TransactionsView(home: HomeModel, onEdit: (Transaction) -> Void)`.

- [ ] **Step 1:** Port `TransactionsScreen.kt`: header with count and totals, day groups with day totals, rows, the detail sheet (system sheet), and the delete confirm (system alert) with Android's copy.
- [ ] **Step 2:** On the demo account, delete one transaction. Expected: it disappears here, and the web and Android show it gone and the account balance restored after a refresh.
- [ ] **Step 3:** Commit: `feat(ios): Transactions with detail and delete`.

### Task 12: Add and edit

**Files:** Create `ios/KiraPoket/Expense/AddExpenseModel.swift`, `Expense/AddExpenseView.swift`, `Expense/ConfirmSheet.swift`

**Interfaces:**
- Consumes: KiraCore `TxValidation`, `balanceEffect`, `editBalanceEffect`, `onlyKnownAccounts`, `computeBudgetImpact`, `projectedBalance`, `leavesShort`, the activity strings; `FirestoreRepository.addTransaction` and `updateTransaction`.
- Produces: `@Observable final class AddExpenseModel` porting `AddExpenseViewModel.kt` (`form`, `preview`, `save() async -> SaveOutcome?`, `saving`), and `AddExpenseView(model:onClose:)`.

- [ ] **Step 1:** Test Review Focus 2 in `KiraPoketTests`: with a fake repository that suspends, two `save()` calls produce one `addTransaction` call.
- [ ] **Step 2:** Run it. Expected: FAIL, then implement `AddExpenseModel` and see it PASS.
- [ ] **Step 3:** Port `AddExpenseScreen.kt`: type switch (expense, income, transfer), amount, account, category, whose money, note, date and time (system `DatePicker`), and the confirm sheet with the account and budget impact.
- [ ] **Step 4:** Round trip on the demo account: add on iPhone and see it on web and Android; edit on the web and see it on iPhone after a refresh; edit on iPhone and see the balance right on all three.
- [ ] **Step 5:** Commit: `feat(ios): add and edit expense, income and transfer`.

### Task 13: Device install and the README

**Files:** Modify `ios/README.md`; modify `CLAUDE.md` (an "iOS client" section beside "The Android client")

- [ ] **Step 1:** Write the README: commands (xcodegen, `swift test`, build, simulator run), the fixture rule, the reads-from-server rule, and what is done and not done.
- [ ] **Step 2:** **Owner step:** connect the iPhone; build and install with automatic signing on MariSolat's team. Expected: the app runs signed in.
- [ ] **Step 3:** Commit: `docs(ios): README and CLAUDE.md`.
