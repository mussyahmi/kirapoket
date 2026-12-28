# Phone Accounts editing (Android and iPhone)

Approved 2026-12-28. Short design: the behaviour is the website's, the
patterns are the phone Categories screens' (0.26.0).

## Why

The phones must edit whatever the website can (owner's parity rule; iOS >
Android > web, every change on both phones together). The phone Accounts
screen is view only. This is the first of three: Accounts, then Budget, then
Debts.

## Goals

On Android and iPhone, the Accounts screen does everything
`src/app/(app)/accounts/page.tsx` does, with the website's copy:

- **Tap an account → details sheet** (as the web's `setDetailOpen`): name,
  balance, Type row, "Set aside" line only when on (web copy: "Set aside.
  Counted in your balance, but never counted as money …"), then
  **Transactions** (primary) and **Edit**, then a muted row with
  **Archive/Unarchive** left and **Delete** right. Layout as the phone
  Categories item sheet.
- **Add** (+ in the top bar, "Add account") and **Edit** share one form:
  - Title "Add account" / "Edit account".
  - Name (placeholder "e.g. Maybank").
  - Type: Bank, Cash, E-wallet, Credit card, Savings, Other (default Bank).
  - "Current balance (RM)", placeholder "0.00", decimal keypad.
  - Switch "Money already set aside", sub-line "An envelope you fund on
    payday, like fuel or groceries. Still counted in your balance, never
    counted as free to spend."
  - Buttons "Add" / "Save changes" ("Saving..." while saving) and Cancel,
    disabled while saving.
  - Errors "Account name is required." and "Please enter a valid balance.";
    success "Account created." / "Account updated."
- **Archive**: confirm "Archive account" with the web's two paragraphs
  (name, balance left out of total; nothing deleted). Button "Archive"
  ("Archiving..."). **Unarchive** runs straight away, no confirm. Archived
  accounts sit under "Show archived", as today.
- **Delete**: count every transaction on the account from all time, on the
  server (`accountId ==` plus `toAccountId ==`, as `countAccountTransactions`).
  - While counting: "Checking linked transactions…", Delete shown disabled.
  - Count > 0: title "Can't delete this account", "<N> transaction(s) still
    point(s) at <name>. Reassign or delete it/them first.", the archiving
    paragraph when not archived, "View linked transactions", and "Archive
    instead" (opens the archive confirm) when not archived.
  - Count 0: "Delete this account?", the web's two paragraphs, red
    "Delete" ("Deleting...").
  - Cancel disabled while a write runs (the 0.26.0 lesson).
  - Success "Account deleted."
- **Transactions / View linked transactions** open the Transactions tab
  scoped to that account, **all time**, as Categories does for a category:
  chip "<name> · All time", clearable. The list holds rows where the
  account is the source or a transfer's destination.
- **Drag to reorder** active accounts with the Categories grip (the
  0.26.0-fixed `Reorderable`, both phones). Writes `sortOrder` 0..n.
- **Activity log**, same types as the web, with `platform`:
  - `account_add` "Added account "<name>"".
  - `account_delete` "Deleted account "<name>"".
  - `account_archive` "Archived/Unarchived account "<name>"".
  - Edit writes none, as the web.

## Non-goals

- No balance-adjustment transaction on edit: editing the balance just sets
  it, as on the web.
- No onboarding "next step" modal on the phones (web only, sign-up flow).
- No change to how totals, the type split or the archived set are computed.

## Constraints

- Shared rule with fixtures (`fixtures/money.json`), held by web, `:core`
  and KiraCore: account form validation. Name trimmed and required; balance
  parsed strictly, so "12abc" is refused (same ruling as Categories, Task 1).
  The web adopts the shared rule too.
- Firestore: two new composite indexes on `transactions`:
  (userId, accountId, date desc) and (userId, toAccountId, date desc), for
  the all-time account list. They go out with `firebase deploy --only
  firestore` in the release.
- Writes go through the phones' existing `commit()` (Saved/Queued), as
  category writes do.
- Demo account only for test writes. Light and dark checked on both phones.

## Approaches

1. **Reuse the Categories pieces** (chosen): the details sheet, form sheet,
   confirm dialogs, `Reorderable` and the all-time scope widened from
   "category" to "category or account". Least new code, and matches both the
   website and the Categories screens.
2. New patterns for Accounts, or inline editing on the rows: rejected, since
   they break the match with the website and with Categories.

## My calls (owner can overrule)

- The web's activity descriptions miss a space (`Added account"X"`,
  `Deleted account"X"`). Fixed on the web, and the phones write the
  corrected text.
- Balance parsing becomes strict on the web too, via the shared rule.
  The web's input is type=number, so no web user loses anything.
- `AllTimeScope` holds a kind (category or account) and an id, rather than a
  second scope type.

## Left to the builder

File layout, how the scope kind is modelled per platform, and test names.
