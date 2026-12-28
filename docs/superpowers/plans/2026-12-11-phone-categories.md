# Categories on the phones: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android and iPhone get the website's whole Categories page (tree, detail sheet, add/edit, archive, delete, reorder, show archived), plus an all-time list of one category's transactions, in one release.

**Architecture:** The rules that decide what is allowed and what is written move from `src/app/(app)/categories/page.tsx` into `src/lib/categoryRules.ts`, held to a new `categoryRules` section of `fixtures/money.json` and ported to `android/core` and `ios/KiraCore`. Each phone's repository gains category writes and two queries (all-time list, count). Each phone gets a Categories screen built from its existing Budget/Debts screens, opened from the profile menu.

**Tech Stack:** Next.js + Firestore web SDK; Kotlin/Compose + Firebase Android; SwiftUI + Firebase iOS; Node test runner, JUnit (kotlin.test), XCTest.

**Spec:** `docs/superpowers/specs/2026-12-11-phone-categories-design.md`

## Global Constraints

- Parity: every behaviour lands on Android and iPhone in the same pass; web, `android/core`, `ios/KiraCore` read the same `fixtures/money.json` (CLAUDE.md).
- Copy is the website's, word for word (listed in Task 1). No em dashes in new copy.
- Read DESIGN.md and docs/ui-patterns.md before any screen; screenshot light and dark on both phones; audit with the refactoring-ui skill.
- Demo account only for writes and screenshots. The Infinix stays in dark mode afterwards; ask the MariSolat session before using the Infinix or the iPhone.
- **No commits, version bumps, pushes or deploys.** The owner releases with "okay commit it". Commit steps in this plan are replaced by "leave in the working tree"; the ledger records task completion by test run instead of commit range.
- One heavy build at a time (Gradle, xcodebuild, next build never in parallel).
- Builds: `npm test`, `npm run lint`; `cd android && ./gradlew build` (JAVA_HOME set); `export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer; cd ios && xcodegen generate && (cd KiraCore && swift test)` then the app build in ios/README.md.

## Review Focus

1. An item whose only transactions are older than the loaded cycles: delete must still be blocked (count query, not loaded list). Pinned by Task 1 `deleteBlockReason` cases with `linkedTxCount` and by the repository count in Tasks 4/5/7 (manual check on the demo account in Task 9).
2. Clearing a budget, due day, note or links on edit must delete the field in Firestore, not write `null`. Pinned by Task 1 `categoryEditFields` case "cleared budget" and the repositories' null → `FieldValue.delete()` mapping (Tasks 4/7, mapping test).
3. Per-day weekdays picked out of order (`[5,1,3]`) are saved sorted with `budgetDays` counted for the current cycle. Task 1 payload case.
4. An archived group hides its items, and its budget leaves the card subtotal; an archived item leaves its group subtotal. Task 1 subtotal case.
5. Decimal typed with a comma (`12,50`, common on Malaysian Android keyboards) is rejected with "Please enter a valid budget amount." rather than saved wrong. Task 1 validation case; phones use a decimal keyboard.

---

### Task 1: Shared category rules (web) and fixture

**Files:**
- Create: `src/lib/categoryRules.ts`, `src/lib/categoryRules.test.ts`
- Modify: `scripts/gen-money-fixtures.ts` (new `categoryRules` section), `fixtures/money.json` (regenerated)

**Interfaces:**
- Produces:
  - `PROTECTED_GROUPS = ["Debt Repayment", "Money Lent"]`, `AUTO_ITEM_GROUPS = ["Money Lent"]`
  - `type CategoryActions = { addItem: boolean; rename: boolean; archive: boolean; delete: boolean }`
  - `categoryActions(c: Category): CategoryActions` — level 1: all false; level 2: `addItem = !AUTO_ITEM_GROUPS.includes(name)`, the other three `= !PROTECTED_GROUPS.includes(name)`; level 3: addItem false, rest true.
  - `deleteBlockReason(target: Category, categories: Category[], linkedTxCount: number): string | null` — exact strings:
    - protected group: `This is a system category and cannot be deleted.`
    - group with n level-3 children (archived included): `This subcategory has ${n} item${n > 1 ? "s" : ""} inside it. Delete all items first.`
    - item with n > 0 linked: `${n} transaction${n > 1 ? "s are" : " is"} linked to this item. Reassign or delete them first.`
  - `categorySubtotals(categories: Category[], range: CycleRange): Record<string, number>` — keyed by level-2 and level-1 id; group = sum of `effectiveCatBudget` of its non-archived items; root = sum of its non-archived groups' subtotals.
  - `type CategoryForm = { name: string; budgetType: "cycle" | "daily"; budget: string; budgetWeekdays: number[]; dueDay: string; note: string; links: string[]; color: string }`
  - `validateCategoryForm(form: CategoryForm): string | null` — in this order: `Category name is required.` (trimmed empty); `Please enter a valid budget amount.` (trimmed non-empty and `Number(x)` not finite or < 0); `Due day must be a day of the month, 1 to 31.` (trimmed non-empty and not an integer 1..31); `Pick at least one day for this budget.` (budget given, daily, no weekdays).
  - `categoryEditFields(form: CategoryForm, range: CycleRange): Record<string, unknown>` — keys `name, budget, budgetType, budgetDays, budgetWeekdays, budgetSelectedDates, dueDay, note, links, color`; `null` means delete the field. budgetType only when a budget is given; weekdays sorted, only when daily; `budgetDays = countWeekdays(weekdays, range)` only when daily; `budgetSelectedDates` always null; note/color trimmed, empty → null; links trimmed-non-empty, none → null.
  - `categoryCreateFields(form, ctx: { level: 1|2|3; parentId: string | null; type?: string }, range): Record<string, unknown>` — the edit fields plus `level, parentId, type`, with every null key removed (and no `budgetSelectedDates`).

- [ ] **Step 1: Write the failing tests** in `src/lib/categoryRules.test.ts`, reading `fixtures/money.json` `categoryRules` the way `budgetPage.test.ts` reads its section, plus direct cases:
  - `categoryActions` for Needs (L1), Debt Repayment, Money Lent, Groceries (L2), an item → the table above.
  - `deleteBlockReason`: Money Lent → system sentence; group with 1 child → "1 item"; with 2 → "2 items"; item with count 1 → "1 transaction is linked…"; 3 → "3 transactions are linked…"; item with 0 → null.
  - `categorySubtotals`: a root with an active group (items 100 cycle, 10/day on weekdays), an archived group (50), and an archived item (30) → archived amounts excluded.
  - `validateCategoryForm`: `""` name; budget `"12,50"`; budget `"-1"`; due `"0"`, `"32"`, `"1.5"`; daily with `[]` → each message; valid form → null.
  - `categoryEditFields`: daily `[5,1,3]` → `budgetWeekdays [1,3,5]`, `budgetDays` = fixture count; cleared budget → `budget, budgetType, budgetDays, budgetWeekdays` all null, `budgetSelectedDates` null.
  - `categoryCreateFields`: no null keys; carries level/parentId/type.
- [ ] **Step 2: Run** `npm test` — Expected: FAIL, module `./categoryRules.ts` not found.
- [ ] **Step 3: Implement** `src/lib/categoryRules.ts` with the interfaces above, using `effectiveCatBudget` and `countWeekdays` from `./budget.ts`.
- [ ] **Step 4: Add the `categoryRules` section** to `scripts/gen-money-fixtures.ts` (inputs and expected outputs for every case in Step 1, nulls written as JSON `null`), run `npm run fixtures:money`.
- [ ] **Step 5: Run** `npm test` — Expected: PASS, all suites.
- [ ] **Step 6:** Leave in the working tree.

### Task 2: android/core port

**Files:**
- Create: `android/core/src/main/kotlin/my/kirapoket/core/CategoryRules.kt`, `android/core/src/test/kotlin/my/kirapoket/core/CategoryRulesFixtureTest.kt`
- Modify: `android/core/src/main/kotlin/my/kirapoket/core/Models.kt` (Category gains `note: String? = null`, `links: List<String>? = null`, `color: String? = null`, `archived: Boolean = false`)

**Interfaces:**
- Consumes: the `categoryRules` fixture from Task 1.
- Produces: `PROTECTED_GROUPS`, `AUTO_ITEM_GROUPS`, `data class CategoryActions(addItem, rename, archive, delete: Boolean)`, `fun categoryActions(c: Category): CategoryActions`, `fun deleteBlockReason(target: Category, categories: List<Category>, linkedTxCount: Int): String?`, `fun categorySubtotals(categories: List<Category>, range: CycleRange): Map<String, Double>`, `data class CategoryForm(...)` (same fields; `budgetWeekdays: List<Int>`), `fun validateCategoryForm(form: CategoryForm): String?`, `fun categoryEditFields(form: CategoryForm, range: CycleRange): Map<String, Any?>` (null = delete), `fun categoryCreateFields(form: CategoryForm, level: Int, parentId: String?, type: String?, range: CycleRange): Map<String, Any>`.
- Number parsing matches JS `Number(trimmed)`: `toDoubleOrNull()` on the trimmed string, empty handled before.

- [ ] **Step 1:** Write `CategoryRulesFixtureTest` asserting every fixture case (pattern: `BudgetPageFixtureTest`).
- [ ] **Step 2:** `cd android && ./gradlew :core:test` — Expected: FAIL to compile (unresolved `categoryActions`).
- [ ] **Step 3:** Implement `CategoryRules.kt` and the Models fields.
- [ ] **Step 4:** `./gradlew :core:test` — Expected: PASS.
- [ ] **Step 5:** Leave in the working tree.

### Task 3: ios/KiraCore port

**Files:**
- Create: `ios/KiraCore/Sources/KiraCore/CategoryRules.swift`, `ios/KiraCore/Tests/KiraCoreTests/CategoryRulesFixtureTests.swift`
- Modify: `ios/KiraCore/Sources/KiraCore/Models.swift` (Category gains `note`, `links`, `color`, `archived: Bool = false`, init defaults), `FirestoreMapping.swift` (map the four fields)

**Interfaces:** the Swift spellings of Task 2's (`categoryActions(_:)`, `deleteBlockReason(_:_:linkedTxCount:)`, `categorySubtotals(_:_:) -> [String: Double]`, `CategoryForm`, `validateCategoryForm(_:) -> String?`, `categoryEditFields(_:_:) -> [String: Any?]`, `categoryCreateFields(_:level:parentId:type:_:) -> [String: Any]`). Number parsing: `Double(trimmed)` (rejects `12,50`, as JS does).

- [ ] **Step 1:** Write `CategoryRulesFixtureTests` over the fixture (pattern: `BudgetPageFixtureTests.swift`), and a `FirestoreMappingTests` case mapping `note/links/color/archived`.
- [ ] **Step 2:** `cd ios/KiraCore && swift test` — Expected: FAIL to compile.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `swift test` — Expected: PASS.
- [ ] **Step 5:** Leave in the working tree.

### Task 4: Web uses the shared rules; count query; index

**Files:**
- Modify: `src/app/(app)/categories/page.tsx` (replace `PROTECTED_L2_NAMES`, `AUTO_ITEM_L2_NAMES`, `deleteBlockReason`, `l2Subtotal`/`l1Subtotal`, `handleSave` validation and payloads with Task 1's functions); `src/lib/firestore.ts` (add `countCategoryTransactions`); `firestore.indexes.json`

**Interfaces:**
- Produces: `countCategoryTransactions(userId: string, categoryId: string): Promise<number>` via `getCountFromServer` on `transactions` where `userId ==` and `categoryId ==`.
- Index: `{ collectionGroup: "transactions", queryScope: "COLLECTION", fields: [userId ASC, categoryId ASC, date DESC] }`.

- [ ] **Step 1:** Swap the page onto Task 1's functions; the delete sheet fetches the count when it opens (shows "Checking…" on the Delete button, disabled, until it arrives; on failure the sheet shows "Couldn't check this item's transactions. Check your connection and try again." and offers only Cancel).
- [ ] **Step 2:** `npm test && npm run lint && npm run build` — Expected: all pass.
- [ ] **Step 3:** Manual on the demo account (dev server): rename, per-day edit, archive, delete blocked and allowed. Screenshots light and dark show no visible change except the delete check.
- [ ] **Step 4:** Leave in the working tree.

### Task 5: Android data layer

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/data/FirestoreRepository.kt`

**Interfaces:**
- Consumes: `categoryEditFields`, `categoryCreateFields` (Task 2).
- Produces on `FirestoreRepository`:
  - `suspend fun addCategory(uid: String, fields: Map<String, Any>): String` (adds `userId`, returns id)
  - `suspend fun updateCategory(id: String, fields: Map<String, Any?>)` (null → `FieldValue.delete()`)
  - `suspend fun deleteCategory(id: String)`
  - `suspend fun reorderCategories(ids: List<String>)` (batch, `sortOrder` = index)
  - `suspend fun setCategoryArchived(uid: String, id: String, name: String, archived: Boolean)` (batch: `archived` + an `activities` doc `{userId, type: "category_archive", description: "Archived category \"<name>\"" | "Unarchived category \"<name>\"", timestamp: Timestamp.now()}`)
  - `suspend fun countCategoryTransactions(uid: String, categoryId: String): Int` (count aggregate, `Source.SERVER`)
  - `suspend fun loadCategoryTransactions(uid: String, categoryId: String): List<Transaction>` (newest first)
  - `toCategory()` maps `note`, `links`, `color`, `archived`.

- [ ] **Step 1:** Implement; `./gradlew build` — Expected: PASS.
- [ ] **Step 2:** Leave in the working tree.

### Task 6: Android Transactions, all time for one category

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/transactions/TransactionsScreen.kt`, `MainActivity.kt`

**Interfaces:**
- Produces: `TransactionsScreen(..., categoryScope: String?, onClearScope: () -> Unit)`. When `categoryScope` is set the screen loads `loadCategoryTransactions`, shows the tag `"<category name> · All time"` with the existing FilterTag clear, hides the cycle pager, and clearing returns to the normal list.

- [ ] **Step 1:** Implement; `./gradlew build` — Expected: PASS.
- [ ] **Step 2:** Leave in the working tree.

### Task 7: Android Categories screen

**Files:**
- Create: `android/app/src/main/kotlin/my/kirapoket/app/categories/CategoriesScreen.kt`, `CategorySheets.kt` (detail, form, archive confirm, delete confirm), `WeekdayPicker.kt` if Budget has none to reuse (grep first)
- Modify: `MainActivity.kt` (`Page.CATEGORIES`, title "Categories", profile-menu row "Categories" with a tag icon after Budget, scroll state)

**Interfaces:**
- Consumes: Tasks 2, 5, 6.
- Behaviour: spec Goals 1 to 10, copy from the website (dialog titles: "Add subcategory", "Add item", "Edit subcategory", "Edit item"; buttons "Add"/"Save"/"Saving..."; toasts "Category created.", "Category updated.", "Category deleted."; archive and delete copy as in `page.tsx`). Errors use the website's messages. Reorder by long-press drag. After every write, reload the data.

- [ ] **Step 1:** Grep the app for existing sheets, chips, weekday picker and drag code; reuse.
- [ ] **Step 2:** Build the screen; `./gradlew build` — Expected: PASS.
- [ ] **Step 3:** On the Infinix (ask MariSolat first), demo account: every action once; screenshots light (`adb shell cmd uimode night no`) and dark, then `night yes`.
- [ ] **Step 4:** Audit against refactoring-ui and DESIGN.md; fix.
- [ ] **Step 5:** Leave in the working tree.

### Task 8: iOS data layer and Transactions all-time

**Files:**
- Modify: `ios/KiraPoket/Data/FirestoreRepository.swift`, `ios/KiraPoket/Transactions/TransactionsView.swift`, `ios/KiraPoket/Shell/RootView.swift`

**Interfaces:** Swift spellings of Task 5 (`addCategory`, `updateCategory` with nil → `FieldValue.delete()`, `deleteCategory`, `reorderCategories`, `setCategoryArchived`, `countCategoryTransactions`, `loadCategoryTransactions`) and Task 6 (`categoryScope: String?` on the Transactions view, same tag text).

- [ ] **Step 1:** Implement; build per ios/README.md — Expected: succeeds.
- [ ] **Step 2:** Leave in the working tree.

### Task 9: iOS Categories screen

**Files:**
- Create: `ios/KiraPoket/Categories/CategoriesView.swift`, `CategorySheets.swift`
- Modify: `ios/KiraPoket/Shell/RootView.swift` (`HomeRoute.categories`, title "Categories", menu `Button("Categories", systemImage: "tag")` after Budget, `-KiraCategories` launch argument for the screen tour), `ios/project.yml` only if new folders need listing.

**Interfaces:** same behaviour and copy as Task 7. Reorder with `onMove` in edit mode or long-press drag, matching Android's gesture as closely as SwiftUI allows.

- [ ] **Step 1:** Build the screen; build — Expected: succeeds.
- [ ] **Step 2:** Screen tour on the iPhone (ask MariSolat first), light and dark; every action once on the demo account.
- [ ] **Step 3:** Audit; fix. Compare side by side with Android; iOS wins any difference, Android follows.
- [ ] **Step 4:** Full check: `npm test`, `./gradlew build`, `swift test`. Leave in the working tree and report to the owner, who says "okay commit it" to release (the index deploys with `firebase deploy --only hosting,firestore`).
