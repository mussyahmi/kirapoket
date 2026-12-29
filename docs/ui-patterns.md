# UI patterns

`src/app/globals.css` already documents the **token** system: the spacing ramp,
type scale, elevation, radius roles, bar height, touch floor and opacity scale.
Read that first. It answers "which value".

This file answers the other question: **"which arrangement"**. Two screens can
use nothing but valid tokens and still look like they came from different apps,
which is what happened to the detail sheets below.

---

## Detail sheet

Opened by tapping a row in a list: an account, a category, a transaction. Same
job every time, so the same shape every time.

```
┌──────────────────────────────────────────┐
│  [mark]  Name                         ✕  │   1. identity
│                                           │
│  ┌─────────────────────────────────────┐ │
│  │ LABEL                    RM 862.26  │ │   2. the one number
│  └─────────────────────────────────────┘ │
│                                           │
│  Type                              Bank  │   3. supporting facts
│                                           │
│  [ Transactions ]   [ Edit ]             │   4. actions
│  ─────────────────────────────────────── │
│  Archive                        Delete   │   5. the way out
└──────────────────────────────────────────┘
```

**1. Identity.** A 32px `rounded-field` tile holding that entity's own mark, then
the name. Accounts put their type icon in it, transactions their direction
arrow, categories their Needs/Wants/Savings dot. The tile is tinted from the
same colour as the mark it holds.

The tile is the rule, not the mark. An earlier draft of this file said "use
whatever the entity already uses in its list", which left the category sheet
opening with a bare 10px dot while the other two opened with a 32px tile, so
one of three identical sheets had a visibly lighter header. Never invent a
second marker inside the tile.

**2. One number.** The single figure the sheet exists to show, in a tinted
panel. Balance, spend, amount. One number only: a second one in the same panel
means neither is the answer.

**3. Supporting facts.** Label left, value right, `text-sm`. The label is
supporting content, so it stays muted while the value does not. Skip a label
whenever the value speaks for itself.

**4. Actions, one row, at most two.** Exactly one is solid: the thing people
most often came to do. Everything else is `outline`. In every detail sheet so
far that primary is **Transactions** where the entity has transactions behind
it, and **Edit** where it does not.

**5. The way out, below a divider.** Archive and Delete are not peers of the
actions above them and never sit in the same row. Both are **labelled text**,
never bare icons: a lone archive box next to a lone bin asks the user to guess
which is which, on the two controls where guessing costs most. Archive is
muted, Delete uses the destructive colour.

### What this rules out

- Four buttons in one row. At 430px that is ~85px each, and it flattens
  "look at this" and "destroy this" into one undifferentiated strip.
- Bare icons for Archive or Delete.
- A sheet with no solid button, or with two.
- Destructive styling on Archive. Archiving is reversible and must not borrow
  the colour that means permanent.

---

## Buttons

| Role | Variant | How many |
|---|---|---|
| Primary | `default` (solid) | One per screen or sheet |
| Secondary | `outline` | Any |
| Tertiary | `ghost`, or link-styled | Any |
| Destructive, in a list or sheet | text or `ghost` in destructive colour | One |
| Destructive, inside its own confirm | `destructive-solid` | One |

A destructive action is only a big solid red button **inside the confirmation
step**. Before that it is secondary or tertiary, because deleting is almost
never the thing the screen is for.

`--destructive` is deliberately far from `--primary` in both hue and lightness.
They were eight degrees apart at the same lightness until 28 Nov 2026, which
made a Delete confirm and an ordinary confirm look alike. Do not move either
colour toward the other.

---

## Confirm dialogs

Title names the thing: "Archive Streaming?", not "Are you sure?".

Body is two short paragraphs, in this order:

1. **What changes**, at `text-sm`.
2. **What does not change**, at `text-xs`. This is supporting text and is
   styled as such.

The second paragraph is what makes a reversible action feel safe to try. A
confirm that only lists consequences teaches people to avoid the button.

Footer: two choices stack full width, the action solid on top and Cancel as
`outline` under it, at every screen width. `DialogFooter` does this, so list
Cancel first and the action last. Destructive actions use `destructive-solid`
here and only here.

---

## A card that opens a page

When a Home card leads to its own page (Budget, Accounts, Recent
transactions), its header says so in words: **"View all"** on the right, small
and muted, underlined on hover. Never a lone icon there: a corner icon reads as
decoration, and nobody guesses it is the way in. A card with no single page to
open (Due before payday) keeps its icon; its rows link one by one.

On the phones, the link appears once the page exists there. A link to nothing
is worse than none.

---

## Prompt cards on the dashboard

Home can show at most **one** card that asks the user for something. Two
stacked is a survey and the second gets dismissed unread. Current order, first
match wins:

1. Privacy policy notice — rare, and not a request
2. Referral question — asked once, never returns
3. Feedback pulse — returns on its own schedule

A standing signpost is not a prompt card and does not belong in this queue.
The install line at the foot of Home is one: permanent, quiet, not
dismissible, and it ends itself when the thing it points at is done.

---

## Empty states

Every list that can empty out needs a line saying why it is empty and what to
do, including the states you create yourself. A category group whose children
are all archived renders an open, silent card unless you write one.
