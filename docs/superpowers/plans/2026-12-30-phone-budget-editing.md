# Phone Budget Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android and iPhone can edit everything the web Budget page edits: an item's budget (through the existing Categories item sheet and form) and the expected income lines (add, edit, delete, reorder).

**Architecture:** The list operations on expected income (ids, add, update, delete, move, validation) are pure functions in `android/core` and `ios/KiraCore`, with unit tests on each side. Each app reads the line ids, writes the whole `forecastIncomeItems` list through one new repository call, opens the Categories `ItemSheet` from Budget rows, and adds a small expected income editor to the Budget Summary card.

**Tech Stack:** Kotlin + Jetpack Compose (AGP 9, Gradle 9), SwiftUI + XcodeGen, Firebase Firestore.

**Spec:** docs/superpowers/specs/2026-12-30-phone-budget-editing-design.md

## Global Constraints

- The wire shape is exactly the web's: `forecastIncomeItems: [{ id: String, label: String, amount: Number }]` on `users/{uid}`, and every change writes the whole list. A new id is the current time in milliseconds as a string (web: `Date.now().toString()`).
- Validation matches the web: the label is trimmed and must not be blank; the amount must parse to a number greater than 0. An invalid line is not saved.
- No change to budget maths (`src/lib`, `android/core` BudgetPage, KiraCore budget code) and no fixture change. No web change. No new fields.
- Expected income changes log no activity (the web logs none). Category edits keep the phone Categories form's existing behaviour.
- Android and iOS land in one release, screens matching, iOS first where they disagree. DESIGN.md §4 shapes (sheets 32 top corners, fields 16, cards 24, pills for buttons). Copy: second person, sentence case, no em dashes.
- Demo mode on both phones (`-KiraDemo`, `--ez KiraDemo true`) shows at least two expected income lines and writes nothing.
- Never bump, push or deploy; tasks commit locally. One heavy build at a time (Gradle and xcodebuild never in parallel).

## Review Focus

1. A line written by an older client with no `id`: editing or deleting it must change that line only, and it gets an id on the first save. (Tests in Tasks 1 and 2: `withIds`.)
2. Two lines with the same label: editing or deleting one must not touch the other, because the match is by id, not label. (Tests in Tasks 1 and 2.)
3. An amount typed with a comma or spaces ("1,200", " 50 "), or "0" or "-5": the same rule as the web, so commas are refused rather than guessed and 0 and negatives are refused. (Tests in Tasks 1 and 2: `parseForecastAmount`.)
4. A failed save (offline, rules): the sheet stays open with an error and the list on screen does not change, never a silent success.
5. Deleting the last line: the Expected tab shows its empty state with the add row, and the Summary falls back as the screen does today when there is no expected income.

---

### Task 1: Expected income list operations (android/core)

**Files:**
- Create: `android/core/src/main/kotlin/my/kirapoket/core/ForecastIncome.kt`
- Test: `android/core/src/test/kotlin/my/kirapoket/core/ForecastIncomeTest.kt`

**Interfaces:**
- Produces:
  - `data class ForecastItem(val id: String, val label: String, val amount: Double)`
  - `fun parseForecastAmount(text: String): Double?` returns the amount when the trimmed text is a plain decimal number > 0, else null. A comma means null.
  - `fun withIds(items: List<ForecastItem>, newId: () -> String): List<ForecastItem>` gives every blank id a fresh one and keeps the rest.
  - `fun addForecast(items: List<ForecastItem>, label: String, amount: Double, id: String): List<ForecastItem>` appends one line with the label trimmed.
  - `fun updateForecast(items: List<ForecastItem>, id: String, label: String, amount: Double): List<ForecastItem>`
  - `fun deleteForecast(items: List<ForecastItem>, id: String): List<ForecastItem>`
  - `fun moveForecast(items: List<ForecastItem>, from: Int, to: Int): List<ForecastItem>`
  - `fun forecastWire(items: List<ForecastItem>): List<Map<String, Any>>` returns maps with keys `id`, `label`, `amount`.

- [ ] **Step 1: Write the failing tests** (`ForecastIncomeTest`), with these assertions:
  - `parseForecastAmount("50")` is `50.0`; `" 50.5 "` is `50.5`; `"0"`, `"-5"`, `""`, `"abc"` and `"1,200"` are all null.
  - `withIds(listOf(ForecastItem("", "Salary", 3000.0), ForecastItem("a", "Side", 200.0))) { "new" }` is `[("new","Salary",3000.0), ("a","Side",200.0)]`.
  - `addForecast(emptyList(), "  Bonus ", 100.0, "9")` is `[("9","Bonus",100.0)]`.
  - Two lines both labelled "Side" with ids "a" and "b": `updateForecast(…, "b", "Side job", 250.0)` changes only "b", and `deleteForecast(…, "a")` leaves only "b".
  - `moveForecast([a,b,c], 0, 2)` is `[b,c,a]`.
  - `forecastWire(listOf(ForecastItem("a","Salary",3000.0)))` is `listOf(mapOf("id" to "a", "label" to "Salary", "amount" to 3000.0))`.
- [ ] **Step 2: Run them and watch them fail.** `cd android && ./gradlew :core:test --tests '*ForecastIncomeTest*'`. Expected: compilation fails because ForecastIncome.kt does not exist.
- [ ] **Step 3: Implement** the functions above in `ForecastIncome.kt` (pure Kotlin, no Android imports).
- [ ] **Step 4: Run them and watch them pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): expected income list operations`.

### Task 2: Expected income list operations (KiraCore)

**Files:**
- Create: `ios/KiraCore/Sources/KiraCore/ForecastIncome.swift`
- Test: `ios/KiraCore/Tests/KiraCoreTests/ForecastIncomeTests.swift`
- Modify: `ios/KiraCore/Sources/KiraCore/FirestoreMapping.swift:35-39` (`ForecastLine` gains `id`, or is replaced by `ForecastItem` everywhere it is used)

**Interfaces:**
- Produces the Swift port of Task 1 with the same names: `public struct ForecastItem: Equatable, Sendable { id, label, amount }`, `parseForecastAmount(_:) -> Double?`, `withIds(_:newId:)`, `addForecast(_:label:amount:id:)`, `updateForecast(_:id:label:amount:)`, `deleteForecast(_:id:)`, `moveForecast(_:from:to:)`, `forecastWire(_:) -> [[String: Any]]`.
- The mapping reads `id` (`string(m["id"]) ?? ""`) alongside `label` and `amount`.

- [ ] **Step 1: Write the failing tests:** the same assertions as Task 1, in Swift. Add a mapping test in `FirestoreMappingTests.swift`: a doc with `forecastIncomeItems: [["id": "a", "label": "Salary", "amount": 3000]]` maps to `ForecastItem(id: "a", label: "Salary", amount: 3000)`, and one with no `id` maps with id `""`.
- [ ] **Step 2: Run them and watch them fail.** `export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; cd ios/KiraCore && swift test --filter ForecastIncome`. Expected: they fail to compile.
- [ ] **Step 3: Implement** `ForecastIncome.swift` and the mapping change. Fix every compile error where `ForecastLine` was used (app and DemoSource), changing only the type.
- [ ] **Step 4: Run them and watch them pass.** Run `swift test`, all of it. Expected: every test passes.
- [ ] **Step 5: Commit** `feat(kiracore): expected income list operations`.

### Task 3: Android Budget editing

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/data/FirestoreRepository.kt` (`ForecastLine` at :72 becomes `ForecastItem` from core; read `id` at :264-267; new interface `ProfileStore` with `suspend fun saveForecastIncome(uid: String, items: List<ForecastItem>): SaveOutcome`, implemented as a batch update of `users/{uid}` field `forecastIncomeItems` to `forecastWire(items)` committed with the existing `commit(batch, uid)`)
- Modify: `android/app/src/debug/.../DemoSource` (implements `ProfileStore` and returns saved without writing; demo profile gets two lines, "Salary" RM3,200 and "Side income" RM300)
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/budget/BudgetScreen.kt` (rows, Summary card, the line at :319 "Change your expected income on the website." removed)
- Create: `android/app/src/main/kotlin/my/kirapoket/app/budget/ForecastSheets.kt` (`ForecastLineSheet`)
- Wire the store wherever `BudgetScreen` gets its repository (the `remember { demo ?: FirestoreRepository() }` in `SignedIn`).

**Interfaces:**
- Consumes: Task 1's functions; `ItemSheet(...)` and `CategoryFormSheet(...)` from `categories/CategorySheets.kt`, called exactly as `CategoriesScreen.kt:254` does; `Reorderable` from `ui/Reorderable.kt`, used as Accounts uses it.
- Produces: `@Composable internal fun ForecastLineSheet(initial: ForecastItem?, onSave: (label: String, amount: Double) -> Unit, onDelete: (() -> Unit)?, onDismiss: () -> Unit)`. `initial == null` means add mode, which has no Delete.

- [ ] **Step 1: Budget rows.** Tapping a level-3 item row on Budget opens `ItemSheet` for that category, with Transactions, Edit (opens `CategoryFormSheet`), Archive and Delete behaving as on Categories. After a save, Budget reloads as Categories does.
- [ ] **Step 2: Expected income editor.**
  - On the Expected tab, each line is a pressable row (`rowPress`) that opens `ForecastLineSheet`.
  - An "Add expected income" row sits at the end.
  - Rows reorder with the grip.
  - Each change: run `withIds` on the current list, apply add, update, delete or move, call `saveForecastIncome`, and update the screen only on `SaveOutcome` success. On failure, keep the sheet open and show the error the way the Accounts sheets do.
  - Delete asks first, using the confirm dialog pattern from `docs/ui-patterns.md`: "Delete <label>?", with the copy "This removes RM<amount> from your expected income."
  - Sheet fields: "Name" with the placeholder "e.g. Salary, side income", and "Amount (RM)" on a decimal keyboard. Save stays disabled until `parseForecastAmount` returns a value and the name is not blank.
- [ ] **Step 3: Verify.** `cd android && ./gradlew build` passes (JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"). Run demo mode on the emulator (see android/README.md; `MariSolat_API35`, `-no-snapshot-save`, never touch MariSolat, shut it down after). Screenshot, in light and dark, into the scratchpad folder `budget-edit/`:
  - Budget with a row's ItemSheet open
  - the Expected tab with its lines
  - the add sheet, the edit sheet and the delete confirm
  - the tab after deleting every line
- [ ] **Step 4: Commit** `feat(android): edit budgets and expected income on Budget`.

### Task 4: iOS Budget editing

**Files:**
- Modify: `ios/KiraPoket/Data/FirestoreRepository.swift` (new `protocol ProfileStore: Sendable { func saveForecastIncome(uid: String, items: [ForecastItem]) async throws -> SaveOutcome }`, implemented by updating `users/{uid}` `forecastIncomeItems` with `forecastWire(items)`)
- Modify: `ios/KiraPoket/Shell/DemoSource.swift` (conforms, writes nothing; two demo lines as in Task 3)
- Modify: `ios/KiraPoket/Budget/BudgetView.swift` (rows open `CategoryItemSheet`; the Expected tab gets the editor; the website note goes)
- Create: `ios/KiraPoket/Budget/ForecastSheets.swift` (`ForecastLineSheet`)

**Interfaces:**
- Consumes: Task 2's functions; `CategoryItemSheet` and `CategoryFormSheet` from `Categories/CategorySheets.swift`, presented as `CategoriesView` presents them; the reorder used in `AccountsView`/`CategoriesView`; `PillButtonStyle`.
- Produces: `struct ForecastLineSheet: View` with `initial: ForecastItem?`, `onSave: (String, Double) async -> Bool` (true when saved), `onDelete: (() async -> Bool)?`. Same behaviour, copy and failure handling as Task 3, iOS first where they disagree: if iOS needs a different layout, Task 3's screens follow it in the final check.

- [ ] **Step 1: Budget rows** open `CategoryItemSheet` (Transactions, Edit, Archive, Delete as on Categories).
- [ ] **Step 2: The expected income editor**, as in Task 3 Step 2.
- [ ] **Step 3: Verify.** `export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; cd ios && xcodegen generate && (cd KiraCore && swift test)`, then a simulator build and `xcodebuild test -scheme KiraPoket`. Take the Task 3 screenshots in demo mode (`-KiraDemo`, light and dark), into `budget-edit/` with an `ios-` prefix. Add any new launch argument to ios/README.md.
- [ ] **Step 4: Commit** `feat(ios): edit budgets and expected income on Budget`.

### Task 5: Parity check and hand-over

- [ ] **Step 1:** Put each Android and iOS screenshot side by side. List every difference in layout, copy or behaviour, and fix the Android side to match iOS (or iOS, where it is plainly wrong).
- [ ] **Step 2:** Run the full suites again: `npm test` (web untouched, so it must still pass), `cd android && ./gradlew build`, and `cd ios/KiraCore && swift test` plus the simulator build.
- [ ] **Step 3:** Update `project_todo_backlog` (Budget editing done, Debts next), and hand over to the owner for "okay commit it". Do not push.
