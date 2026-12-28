# MariSolat's glass on KiraPoket's phones

Agreed 2026-12-28 (owner: "both phones", "everything"). Short design.

## Why

The owner uses both apps and feels the glass is a different experience in
each. MariSolat's glass is the reference; KiraPoket's phones take it.

## What changes

**Android**
- Bottom bar capsule: MariSolat's `KapsulKaca` (`mari-solat/android/.../ui/BarKaca.kt`):
  content recorded into a graphics layer and redrawn under the capsule with
  10dp blur, saturation 1.7 and, on API 33+, an AGSL edge lens (16dp band,
  9dp pull); fill white 62% light / surfaceContainer 55% dark (94% with no
  blur); sheen, inner highlight, specular rim, hairline and two soft shadows.
  The selected-tab pill takes MariSolat's colours (white 13% / black 7%, a
  0.5dp light ring). The + circle stays solid brand colour.
- Sheets and dialogs: MariSolat's `LembaranKaca`: 88% fill with blur, 32dp
  top corners, the iPhone's 36 x 5 grab handle, scrim 22% light / 32% dark,
  24dp blur behind.
- The top bar is already MariSolat's (24dp blur, saturation 1.8, 60%).

**iPhone**
- Sheets: MariSolat's `latarHelaianKaca`: on iOS 26 the system glass sheet
  shows through, with a 45% systemBackground layer so text reads; before
  iOS 26, regularMaterial with 32pt corners.
- Top bar: frosted (ultraThinMaterial) with a hairline once content scrolls
  under it, clear at the top, as MariSolat's `PalangKepala`. Kept as the
  system navigation bar so Back and the toolbar buttons stay.
- The bottom bar is already system Liquid Glass (`glassEffect`).

## Not changing

Sizes and layout of the bars (KiraPoket's own, matched across its phones),
the web (its glass is Android's old reference, and the web is last in
precedence), colours, type.
