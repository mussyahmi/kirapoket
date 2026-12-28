# Phone Accounts Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Android and iPhone Accounts screens edit everything the website's Accounts page does: add, edit, archive, delete with an all-time linked check, reorder, and open an account's transactions from all time.

**Architecture:** A shared account-form rule (web `src/lib/accountRules.ts`, `:core` `AccountRules.kt`, KiraCore `AccountRules.swift`) is held to `fixtures/money.json` (`accountRules`). Each phone gets repository writes, a widened all-time scope (category or account), and sheets copied from the phone Categories screens.

**Tech Stack:** Next.js/TypeScript (node:test), Kotlin/Compose (JUnit5), SwiftUI/XcodeGen (XCTest, swift test), Firestore.

**Spec:** `docs/superpowers/specs/2026-12-28-phone-accounts-editing-design.md`

## Global Constraints

- Copy is the website's, verbatim, as listed in the spec (titles, labels, hints, toasts, confirm paragraphs).
- Account types and labels: `bank` Bank, `cash` Cash, `ewallet` E-wallet, `credit` Credit card, `savings` Savings, `other` Other. Default `bank`.
- Balance is parsed strictly (`"12abc"`, `"1,200"` refused); negative allowed (credit cards); written rounded to 2 dp.
- Activity entries: `account_add` `Added account "<name>"`, `account_delete` `Deleted account "<name>"`, `account_archive` `Archived account "<name>"` / `Unarchived account "<name>"`, with `platform`. Edit and reorder log nothing.
- Writes return `SaveOutcome` through the existing `commit()`; Cancel disabled while a write runs.
- No commits: work stays in the working tree until the owner says "okay commit it".
- Demo account only for writes on devices; check light and dark on both phones.

## Review Focus

1. A transfer *into* the account (`toAccountId`) must count in the delete check and appear in the all-time list, once, newest first. Pinned by `mergeAccountRows` tests (Tasks 4, 7).
2. A balance typed as "1,200.50" or "RM50" is refused with "Please enter a valid balance."; "-150.25" is accepted. Pinned by fixture forms (Task 1).
3. Deleting an archived account that has transactions: blocked, with no "Archive instead" and no archiving paragraph. Pinned by `accountDeleteState` fixture cases (Task 1).
4. Reorder with archived accounts present writes `sortOrder` for the active list only, 0..n-1, as the web. Device check (Tasks 6, 9).
5. An edit that only flips "Money already set aside" saves (no other field changed). Fixture form "earmark only" (Task 1).

---

### Task 1: Shared account rule, web adoption, fixtures

**Files:**
- Create: `src/lib/accountRules.ts`, `src/lib/accountRules.test.ts`
- Modify: `scripts/gen-money-fixtures.ts` (add `accountRules` section), `fixtures/money.json` (regenerated), `src/app/(app)/accounts/page.tsx` (`handleSave` and the delete dialog use the rule), `src/contexts/AppContext.tsx` (activity text spaces)

**Interfaces:**
- Produces:
  - `type AccountForm = { name: string; type: AccountType; balance: string; earmarked: boolean }`
  - `validateAccountForm(form: AccountForm): string | null`, returning "Account name is required." or "Please enter a valid balance.".
  - `accountWriteFields(form: AccountForm): { name: string; type: AccountType; balance: number; earmarked: boolean }`, with the name trimmed and the balance rounded to 2 dp.
  - `accountDeleteState(linkedTxCount: number | null, archived: boolean): { kind: "checking" | "blocked" | "free"; offerArchive: boolean }`. `offerArchive` is true only when blocked and not archived.
  - `ACCOUNT_TYPE_LABELS` moved here from the page.
- Fixture: `accountRules: { why, forms: [{ name, form, expect: { error, fields } }], deleteState: [{ linkedTxCount, archived, expect }] }`. `fields` is null when `error` is set.

- [ ] **Step 1: Write the failing tests** in `src/lib/accountRules.test.ts`:
  - `"blank name is refused"`: `validateAccountForm({name:"  ",type:"bank",balance:"10",earmarked:false})` returns `"Account name is required."`.
  - `"comma, currency and empty balances are refused"`: each of "1,200.50", "RM50" and "" gives `"Please enter a valid balance."`.
  - `"negative balance is valid and rounded"`: `accountWriteFields({name:" Card ",type:"credit",balance:"-150.255",earmarked:false})` deep-equals `{name:"Card",type:"credit",balance:-150.25,earmarked:false}`. That's the web's existing `Math.round(x*100)/100`, which rounds a half towards +∞. The ports must reproduce it: floor(x*100 + 0.5)/100.
  - `"delete state"`:
    - `(null,false)` gives `{kind:"checking",offerArchive:false}`;
    - `(3,false)` gives `{kind:"blocked",offerArchive:true}`;
    - `(3,true)` gives `{kind:"blocked",offerArchive:false}`;
    - `(0,true)` gives `{kind:"free",offerArchive:false}`.
- [ ] **Step 2: Run** `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --test src/lib/accountRules.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** `src/lib/accountRules.ts`. Balance parsing is the same strict `amountOf` as categoryRules: trimmed, `Number()`, empty gives NaN, must be finite.
- [ ] **Step 4: Run it.** Expected: PASS.
- [ ] **Step 5: Add the `accountRules` fixture section** after `categoryRules` in `gen-money-fixtures.ts`:
  - Forms: valid bank "3100"; credit "-150.25"; "earmark only" (name "Fuel", type ewallet, balance "200", earmarked true); blank name; "1,200.50"; "RM50"; empty balance; name " Maybank " trimmed.
  - deleteState: the four cases from Step 1.
  - Run `npm run fixtures`.
- [ ] **Step 6: Web adopts the rule.**
  - `handleSave` calls `validateAccountForm` and toasts its message, then writes `accountWriteFields(form)`.
  - The delete dialog derives checking, blocked and archive-instead from `accountDeleteState(linkedCount, deleteTarget.archived)`.
  - In AppContext, fix `Added account"` and `Deleted account"` to `Added account "` and `Deleted account "`.
- [ ] **Step 7: Run** `npm test && npx tsc --noEmit -p . && npm run build`. Expected: all pass; eslint count unchanged at 8 errors and 15 warnings.

### Task 2: `:core` port

**Files:**
- Create: `android/core/src/main/kotlin/my/kirapoket/core/AccountRules.kt`, `android/core/src/test/kotlin/my/kirapoket/core/AccountRulesFixtureTest.kt`

**Interfaces:**
- Consumes: the `accountRules` fixture (Task 1).
- Produces:
  - `data class AccountForm(val name: String, val type: String, val balance: String, val earmarked: Boolean)`
  - `fun validateAccountForm(form: AccountForm): String?`
  - `fun accountWriteFields(form: AccountForm): Map<String, Any>`, with the keys name, type, balance (Double) and earmarked.
  - `data class AccountDeleteState(val kind: String, val offerArchive: Boolean)` and `fun accountDeleteState(linkedTxCount: Int?, archived: Boolean): AccountDeleteState`.
  - `val ACCOUNT_TYPES: List<Pair<String, String>>`, in the web's order.

- [ ] **Step 1: Write the fixture test.** It follows `CategoryRulesFixtureTest`'s shape: read `fixtures/money.json`, and for every form, compare the error and the fields; for every deleteState case, compare the result.
- [ ] **Step 2: Run** `cd android && ./gradlew :core:test --tests '*AccountRulesFixtureTest'`. Expected: FAIL, unresolved references.
- [ ] **Step 3: Implement.** Strict parse: trim, refuse an empty string, then `toBigDecimalOrNull()`. That refuses "12d", which `toDoubleOrNull` would accept, and also "1,200.50" and "RM50". Round as the web: floor(x*100 + 0.5)/100, checked against the fixture.
- [ ] **Step 4: Run.** Expected: PASS.

### Task 3: KiraCore port

**Files:**
- Create: `ios/KiraCore/Sources/KiraCore/AccountRules.swift`, `ios/KiraCore/Tests/KiraCoreTests/AccountRulesFixtureTests.swift`

**Interfaces:** the same names as Task 2, Swift style:
- `public struct AccountForm`
- `public func validateAccountForm(_:) -> String?`
- `public func accountWriteFields(_:) -> [String: Any]`
- `public struct AccountDeleteState: Equatable { kind: String; offerArchive: Bool }`
- `public func accountDeleteState(linkedTxCount: Int?, archived: Bool)`
- `public let accountTypes: [(String, String)]`

- [ ] **Step 1: Write the fixture test** in the shape of `CategoryRulesFixtureTests`.
- [ ] **Step 2: Run** `cd ios/KiraCore && swift test --filter AccountRules`. Expected: FAIL.
- [ ] **Step 3: Implement.** Strict parse with `Decimal(string:locale: POSIX)`. Reject the result unless re-encoding matches the trimmed input's shape, using a regex `^-?\d+(\.\d+)?$` first.
- [ ] **Step 4: Run `swift test`.** Expected: every test passes, 118 + the new ones.

### Task 4: Android data: repository, indexes, row merge

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/data/FirestoreRepository.kt`, `firestore.indexes.json`
- Create: `android/app/src/test/kotlin/my/kirapoket/app/data/MergeAccountRowsTest.kt`

**Interfaces:**
- Produces (on `FirestoreRepository`, all with the `commit()` semantics of the category writes):
  - `suspend fun addAccount(uid: String, fields: Map<String, Any>): SaveOutcome`: one batch holding the account (with userId and createdAt) and the `account_add` activity.
  - `suspend fun updateAccount(id: String, fields: Map<String, Any>): SaveOutcome`
  - `suspend fun deleteAccount(uid: String, id: String, name: String): SaveOutcome`: one batch with the `account_delete` activity.
  - `suspend fun setAccountArchived(uid: String, id: String, name: String, archived: Boolean): SaveOutcome`: one batch with the `account_archive` activity.
  - `suspend fun reorderAccounts(ids: List<String>): SaveOutcome`
  - `suspend fun countAccountTransactions(uid: String, accountId: String): Int`: two server counts (`accountId` and `toAccountId`), summed.
  - `suspend fun loadAccountTransactions(uid: String, accountId: String): List<Transaction>`: the two queries, ordered by date desc, `Source.SERVER`, then `mergeAccountRows`.
  - `internal fun mergeAccountRows(from: List<Transaction>, to: List<Transaction>): List<Transaction>`: dedupe by id, then sort by date desc, then by id.
- Indexes: add `transactions (userId ASC, accountId ASC, date DESC)` and `(userId ASC, toAccountId ASC, date DESC)`.

- [ ] **Step 1: Write `MergeAccountRowsTest`:**
  - `aTransferIntoTheAccountIsListedOnce`: the same transfer in both lists comes out once.
  - `rowsAreNewestFirst`: dates 2026-10-01 and 2026-12-01 come out with 12-01 first.
- [ ] **Step 2: Run** `./gradlew :app:testDebugUnitTest --tests '*MergeAccountRowsTest'`. Expected: FAIL, unresolved.
- [ ] **Step 3: Implement** the repository functions and the merge. Activity entries use `activityFields(...)`.
- [ ] **Step 4: Run the app unit tests.** Expected: PASS.

### Task 5: Android all-time scope, widened

**Files:**
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/transactions/TransactionsScreen.kt`, `android/app/src/main/kotlin/my/kirapoket/app/MainActivity.kt`, `android/app/src/test/kotlin/my/kirapoket/app/transactions/AllTimeScopeTest.kt`

**Interfaces:**
- Produces:
  - `enum class ScopeKind { CATEGORY, ACCOUNT }`
  - `data class AllTimeScope(val kind: ScopeKind, val id: String, val transactions: List<Transaction>?, val failed: Boolean = false)`
  - `suspend fun loadAllTimeScope(kind: ScopeKind, id: String, load: suspend () -> List<Transaction>): AllTimeScope`, which still rethrows cancellation.
  - MainActivity holds `allTimeKey: Pair<ScopeKind, String>?` (saveable as two strings) in place of `allTimeId`, and loads with the category or account loader.
- TransactionsScreen with an ACCOUNT scope:
  - list = scope rows, unfiltered;
  - chip `"<account name> · All time"`, which clears the scope;
  - no headline card, since the account's rows mix money in, out and transfers;
  - period word "all time", and no cycle pills.
  - An unknown account id shows no chip, the same as an unknown category.

- [ ] **Step 1: Update `AllTimeScopeTest`** to the new signature, and add `anAccountScopeKeepsItsKind`: loading `ScopeKind.ACCOUNT, "bank"` with an empty list gives `kind == ACCOUNT` and `id == "bank"`.
- [ ] **Step 2: Run.** Expected: FAIL, compile errors on the old signature.
- [ ] **Step 3: Implement**, and update every Categories call site to `ScopeKind.CATEGORY`.
- [ ] **Step 4: Run** `./gradlew :app:testDebugUnitTest :app:compileDebugKotlin`. Expected: PASS.

### Task 6: Android Accounts UI

**Files:**
- Create: `android/app/src/main/kotlin/my/kirapoket/app/accounts/AccountSheets.kt`, `android/app/src/main/kotlin/my/kirapoket/app/ui/Reorderable.kt`
- Modify: `android/app/src/main/kotlin/my/kirapoket/app/accounts/AccountsScreen.kt`, `.../categories/CategoriesScreen.kt` (moves `Reorderable` out, now `internal fun <T> Reorderable(items: List<T>, key: (T) -> String, onReorder: (List<String>) -> Unit, row: @Composable (T, Modifier) -> Unit)`), `.../categories/CategorySheets.kt` (`ConfirmFrame`, `Buttons`, `Title`, `Body` and `Small` become `internal`, for reuse), `MainActivity.kt` (passes `uid`, `repository`, `onSaved` and `onOpenTransactions` to AccountsScreen, plus the top-bar + "Add account" on the Accounts page)

**Interfaces:**
- Consumes: Tasks 2, 4 and 5.
- Produces:
  - `AccountSheet(account, onTransactions, onEdit, onArchive, onDelete, onDismiss)`
  - `AccountFormSheet(editing: Account?, onSave: suspend (Map<String, Any>) -> SaveOutcome, onDismiss)`
  - `ArchiveAccountDialog(target, onConfirm, onDismiss)`
  - `DeleteAccountDialog(target, count: suspend () -> Int, onConfirm, onArchiveInstead, onViewLinked, onDismiss)`
  - All copy is from the spec. Messages after a save: "Account created.", "Account updated.", "Account deleted.". Archive and unarchive say nothing, as the web.

- [ ] **Step 1: Move `Reorderable`, generic over `T`,** and check that Categories still compiles: `./gradlew :app:compileDebugKotlin`.
- [ ] **Step 2: Build the sheets and wire up AccountsScreen:**
  - a tap on a row opens AccountSheet;
  - active rows get the grip;
  - archived rows have no grip, as the web;
  - Unarchive from the sheet writes at once.
- [ ] **Step 3: Run** `./gradlew build`. Expected: exit 0.
- [ ] **Step 4: Device check** on the Infinix, release build, demo account, dark then light:
  - add "Test Wallet" (ewallet, 12.50); edit it to 15 and set aside; reorder it twice;
  - delete it. With no transactions, the "Delete this account?" path should run.
  - Delete Maybank: blocked, with a count, then View linked transactions opens the all-time list with the chip, and Archive instead opens the confirm.
  - Archive and unarchive a test account.
  - Restore the demo state.
  - Record the result in the ledger.

### Task 7: iOS data: store, demo, merge

**Files:**
- Modify: `ios/KiraPoket/Data/FirestoreRepository.swift` (an `AccountStore` protocol, with FirestoreRepository conforming), `ios/KiraPoket/Shell/DemoSource.swift` (conforms; writes are no-ops returning `.saved`)
- Create: `ios/KiraPoketTests/MergeAccountRowsTests.swift`

**Interfaces:** the same names and semantics as Task 4, Swift style.
- `protocol AccountStore: Sendable` with `addAccount(uid:fields:)`, `updateAccount(id:fields:)`, `deleteAccount(uid:id:name:)`, `setAccountArchived(uid:id:name:archived:)`, `reorderAccounts(_:)`, `countAccountTransactions(uid:accountId:)` and `loadAccountTransactions(uid:accountId:)`.
- `func mergeAccountRows(_ from: [Transaction], _ to: [Transaction]) -> [Transaction]`

- [ ] **Step 1: Write the tests:** `testATransferIntoTheAccountIsListedOnce` and `testRowsAreNewestFirst`, the same cases as Task 4.
- [ ] **Step 2: Run** the KiraPoketTests on the simulator. Expected: FAIL, the function can't be found.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS, with 13 + 2 tests.

### Task 8: iOS all-time scope, widened

**Files:** `ios/KiraPoket/Transactions/TransactionsView.swift`, `ios/KiraPoket/Shell/RootView.swift`

**Interfaces:**
- `enum ScopeKind: String { case category, account }`
- `struct AllTimeScope: Equatable { let kind: ScopeKind; let id: String; var transactions: [Transaction]?; var failed = false }`
- RootView loads by kind. The TransactionsView behaviour for an ACCOUNT scope is the same as Task 5's.

- [ ] **Step 1: Implement**, and update the Categories call sites.
- [ ] **Step 2: Run the build and the KiraPoketTests.** Expected: PASS.

### Task 9: iOS Accounts UI and tour

**Files:**
- Create: `ios/KiraPoket/Accounts/AccountSheets.swift`
- Modify:
  - `ios/KiraPoket/Accounts/AccountsView.swift`: a tap opens the sheet; the grip on active rows; a store, plus `onOpenTransactions`.
  - `ios/KiraPoket/Categories/CategoriesView.swift`: `Reorderable` becomes internal and generic over Identifiable.
  - `CategorySheets.swift`: `ConfirmFrame`, `OutlineButton`, `SolidButton`, `Panel` and `Caps` become internal.
  - `RootView.swift`: the + "Add account" in the Accounts toolbar, and the wiring.
  - `ios/KiraPoketUITests/ScreenTour.swift`: `testAccounts`, which taps through.
- Debug flags: `-KiraAccounts` opens Accounts, as `-KiraCategories` does.

**Interfaces:** the same sheet set as Task 6, in Swift: `AccountSheet`, `AccountFormSheet`, `ArchiveAccountSheet` and `DeleteAccountSheet`.

- [ ] **Step 1: Build the sheets and the wiring**, with the copy from the spec.
- [ ] **Step 2: Write `testAccounts`**, which taps the way a person does. In light and dark:
  - open Maybank's details and shoot them;
  - Edit opens with "Edit account", then Cancel;
  - Archive opens "Archive account", then Cancel;
  - Delete opens "Can't delete this account", then View linked transactions shows the `"Maybank · All time"` chip;
  - the + opens "Add account", then Cancel.
  - Nothing is saved.
- [ ] **Step 3: Run** the build, the KiraPoketTests, `swift test`, and on the iPhone `ScreenTour/testAccounts` and `ScreenTour/testCategoryTapThrough`, as a regression check of the moved pieces. Expected: all pass. Look at every screenshot.

### Task 10: Whole check

- [ ] `npm test`, `./gradlew build`, iOS app tests, `swift test`, `npm run build`: all green. Then the final whole-change review and the fix pass, per executing-plans.
