# Top bar like MariSolat (all three clients)

Approved by the owner on 2026-12-29. MariSolat is KiraPoket's UI/UX
reference: see how `/Users/mustafasyahmi/development/mari-solat` does each
piece before building it.

## Why

The owner feels a different experience between KiraPoket and MariSolat and
wants KiraPoket to match. The top bar is the first batch of a wider match
(after the glass bottom bar and the account sheet).

## What changes

**Header, every screen, every client (phone layouts; the desktop web sidebar
is unchanged):**

- Left: KiraPoket's logo mark and the "KiraPoket" wordmark, tapping it goes
  Home. As MariSolat's `Header.tsx` / Android `Kerangka.kt:481-537` / iOS
  `Kerangka.swift:236-263`, with KiraPoket's own logo, Nunito and colours.
- Right: a light/dark switch (moon in light, sun in dark, a plain icon
  button, no glass circle, muted colour), then the account photo that opens
  the profile sheet (already built).
- No screen title in the bar. No back circle and no + in the bar.
- Scroll behaviour: plain page colour at the top; once content scrolls under
  it, frosted glass plus a 1px hairline at border/60, fading over 300ms
  (reduce-motion aware). As MariSolat.

**Page titles:** each screen except Home starts its content with a big
left-aligned title (Nunito bold, the `3xl` step). Home has none, because the
wordmark is there. Transactions, Debts, Budget, Accounts and Categories all
get one. A screen whose title used to come from the bar now gets it from
here.

**Inner pages** (Budget, Accounts, Categories, an all-time filtered list, and
anything else that had a back circle): a "‹ Home" link (or the name of the tab
it was opened from) in primary colour, 14/600, above the big title. As
MariSolat's `PautanKembali` / `TajukHalaman`. System back still works:
Android's back gesture, the iPhone's edge swipe (it must keep working with
the system navigation bar hidden), the browser's back.

**Page actions:** a page's own action (Accounts' add account) sits on the
right of the big title, the same glass + circle as before.

**Theme switch:**
- Web already has `next-themes`: the header switch calls `setTheme`. The dark
  mode row leaves the profile sheet.
- Android and iPhone get an in-app theme choice, persisted on the device:
  follow the phone (the default, as today), or light, or dark. The switch
  sets light or dark explicitly, as MariSolat's `ButangMod`. Android re-applies
  edge-to-edge bar styles when the theme changes. Home-screen widgets keep
  following the phone.

## Not changing

Bottom bar, profile sheet, page content below the title, fonts, colours,
the desktop web layout, money rules.

## Left to the builder

Exact spacing (MariSolat's: header padding 20 horizontal / 12 vertical, logo
about 40, wordmark about 24), whether the logo tile is the app icon or the
`LogoMark`, how the big title scrolls (it scrolls away with the content).
Screen tours and UI tests that relied on bar titles or a "Back" button must be
updated.
