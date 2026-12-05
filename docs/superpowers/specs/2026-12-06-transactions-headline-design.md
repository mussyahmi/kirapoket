# Transactions leads with its answer

Date: 2026-12-06. Batch 3, part 1 of the DESIGN.md audit. The owner opted out
of the design questions ("just dive in") and gave the four uses below; the
rest are calls made from them.

## Why

DESIGN.md says every screen answers one question first. Transactions opened
with a title, filters and a muted count line. The owner uses it to:

1. check whether today's RM15 lunch money was already given;
2. see the transaction added last, to carry on from there;
3. see how much one item cost last cycle;
4. see how many times one item was bought in a cycle, and how much each.

So the question is "what did I spend, and where did I leave off?", answered
by the top of the screen, not by a chart (Home's Spending by category already
answers "where did my money go").

## What the screen shows

```
 Transactions
 ┌──────────────────────────────────────────┐
 │ LAST ADDED                                │   unfiltered
 │ Lunch money            RM 15.00           │
 │ Today, 12:10 PM · Maybank                 │
 └──────────────────────────────────────────┘
 Today                               -RM 15.00
   Lunch money ...
 Yesterday                           -RM 42.00
 Wed, 3 December 2026 ...

 ┌──────────────────────────────────────────┐
 │ RM 345.00                                 │   filtered to one thing
 │ on Groceries · this cycle                 │
 │ 6 times · RM 57.50 on average             │
 └──────────────────────────────────────────┘
```

- **Day headings** read "Today" and "Yesterday" (`relativeDay`), the client's
  own date wording otherwise.
- **Unfiltered:** a "Last added" card: the transaction with the newest
  `createdAt` (`lastAdded`), its title, amount, its own date and time, and
  account. Tapping it opens that transaction, as a row does. Hidden when no
  transaction has a `createdAt`.
- **Filtered to one category/item or a search:** a headline card instead:
  the total in the hero style (largest text on the screen), "on <name>" and
  the period, then `itemSummary().label`. Hidden when `itemSummary` is null
  (no expenses in the filter): the list and its count line say enough.
- The existing count line ("19 transactions · RM out · RM in") stays, under
  the card, as supporting text.

## The shared maths (src/lib/txList.ts, ported file for file)

- `relativeDay(date, today) -> "Today" | "Yesterday" | null`
- `itemSummary(txs) -> {count, total, average, label} | null`: expenses only,
  your share (`amount - othersAmount`; `forOthers` and zero shares skipped),
  rounded to cents; label "Once" or "N times · RM X on average".
- `lastAdded(txs, createdMs) -> T | null`: newest createdMs, first wins a tie,
  rows without one skipped.

Pinned by `fixtures/balance.json` → `list.relativeDays`, `list.itemSummaries`,
`list.lastAdded`. Android `:core` and iOS `KiraCore` read those cases.

## Per client

- **Web:** filters already exist. Add the card above the list; Today/Yesterday
  headings. A "single thing" means the category filter narrowed to one
  category (any level) or a non-empty search.
- **Android and iOS:** the list shows the current cycle only and has no
  filters. Add:
  - a **This cycle / Last cycle** switch at the top (two pills). Both cycles
    are already loaded for Home's comparisons (`prevTxs`), so no new reads.
  - **"See all <name>"** in the transaction detail sheet for an expense with
    a category: filters the list to that category (L3 item, else its L2/L1),
    in the chosen cycle. A removable chip "<name> ×" at the top shows the
    filter; × clears it.
  - the Last added card (unfiltered) or the headline card (filtered), and
    Today/Yesterday headings.
  - `createdAt` on the Transaction model (ms since epoch, nullable), mapped
    from Firestore.

## Rules that apply (DESIGN.md)

Sentence case; "Last added" is a tiny caps label with tracking like "Left this
cycle"; amounts RM with tabular figures; no grey text on tinted panels; one
main action; light and dark both checked; parity, iOS leads.

## Not now

All-time on phones (needs new reads); search on phones; charts.
