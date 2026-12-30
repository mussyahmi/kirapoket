# Phone Budget editing

Approved by the owner on 2026-12-30, as proposed. Short design: a small change on two clients that reuses what the phones already have.

## Intent

The phones show Budget but can't change anything on it. The parity rule says the phones must edit whatever the web can, never view only (see `feedback_ui_parity_mobile_leads`). The model is phone Accounts editing (`2026-12-28-phone-accounts-editing-design.md`).

## What the web Budget page edits

1. **An item's budget** (a level-3 category), from its edit dialog: name, amount, budget type (cycle, or daily with weekdays), due day, note and links. See `src/app/(app)/budget/page.tsx` `handleL3Save`.
2. **Expected income**: the profile field `forecastIncomeItems`, a list of `{ id, label, amount }`. On the Summary card's Expected tab you can add a line, edit its label and amount, delete it, and drag to reorder. See `handleAddItem`, `handleSaveEdit`, `handleDeleteItem` and `handleReorderItems`.
   - A new id is `Date.now().toString()`.
   - The label must not be blank, and the amount must be a number above 0.
   - Every change writes the whole list back with `saveUserProfile`.

## Design

**Budget rows.** Tapping an item row on the phone Budget screen opens the same item sheet as phone Categories (what's left, Transactions, Edit). Edit opens the existing category edit form, which shipped in 0.26.0 and already writes everything the web dialog writes. No second form, no second save path.

**Expected income.**
- On the Summary card's Expected tab, the lines become editable.
- Tapping a line opens a small sheet with its label and amount, Save, and Delete (with confirmation, per `docs/ui-patterns.md`).
- An "Add expected income" row at the end opens the same sheet, empty.
- The lines can be reordered by dragging, the same way accounts are.
- Each change writes the whole `forecastIncomeItems` list to the user document, keeping every line's `id`, exactly as the web does.
- The "Change your expected income on the website" note goes.
- The phones currently map these lines without their ids (`ForecastLine(label, amount)` on Android, and the same on iOS). The id has to be read, and kept on every write. A line without an id, written by an older client, gets one when it is first saved.

**Activity log.** The web's `saveUserProfile` writes no activity entry for expected income changes, so the phones write none either. Category edits keep whatever the phone Categories form already logs.

**Both phones, one release.** Android and iOS land together, with screens matching, iOS first where they disagree. Demo mode on both gets expected income lines so the simulators can show and exercise the new screens. Demo mode writes nothing.

## Non-goals

- No change to how budgets are calculated (`src/lib`, `android/core`, `KiraCore`). This is editing only, and the fixtures are untouched.
- No change on the web.
- No new fields.

## Approaches

1. **Reuse the Categories item sheet and edit form from Budget, and add a small expected income editor** (chosen). One form for categories on the phone, the least new code, and it matches how Accounts editing was done.
2. Open the edit form straight from a Budget row, as the web does. Faster by one tap, but the phone already has an item sheet everywhere else, and skipping it here would make Budget behave differently from Categories.
3. Expected income edited in place in the card, with fields inside the rows (the web's inline style). Cramped on a phone, and unlike every other phone edit, which uses a sheet.

## Left to the builder

- The exact sheet layout, following `docs/ui-patterns.md` (detail sheet, confirm dialog, button row) and the shapes in DESIGN.md §4.
- Whether expected income reordering shares the accounts reorder helper or gets its own small one.
- Copy, in the product's voice, with no em dashes.
