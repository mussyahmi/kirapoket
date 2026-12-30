# KiraPoket for iOS

> Before any visible change here, read `DESIGN.md` at the repo root. It
> sets the look and voice all three clients share; iOS leads when they differ.

The native iPhone client. It does what the Android client does, against the
same Firebase project and the same data, so web, Android and iPhone can be
used interchangeably. Design: `docs/superpowers/specs/2026-12-04-ios-client-design.md`.

It lives in this repo beside `android/` for the same reason Android does: the
fixtures are one set of files, not copies.

## Layout

- `KiraCore/` is a Swift package holding the money maths and nothing else: no
  UIKit, no Firebase, no clock except as a default argument. It is a port of
  `android/core`, file for file.
- `KiraPoket/` is the SwiftUI app. It fetches, arranges and draws. If a view
  needs a `reduce` or a date calculation, that belongs in `KiraCore` with a
  fixture case.
- `KiraPoketTests/` tests the app's models (refresh failures, delete, double
  save) against fake sources.
- `project.yml` is the XcodeGen spec. The `.xcodeproj` is generated and not
  committed.

## Commands

Xcode lives outside the default developer directory on this Mac, so every
command needs `DEVELOPER_DIR`:

```bash
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
cd ios
xcodegen generate                    # after adding or removing files
(cd KiraCore && swift test)          # the maths, on the Mac, no simulator
xcodebuild test -scheme KiraPoket \
  -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath build
xcodebuild -scheme KiraPoket \
  -destination 'platform=iOS Simulator,name=iPhone 17' -derivedDataPath build build
```

Debug builds accept launch arguments for looking at screens without signing
in. `-KiraDemo` runs on made-up data and writes nothing. `-KiraTransactions`
opens on the Transactions tab, `-KiraOpenFirst` opens the first row's sheet,
`-KiraSeeAllFirst` narrows the list to the newest categorised expense's category,
`-KiraAdd` opens the form, `-KiraProfile` opens the account sheet, `-KiraPick` picks its first account and category
path and stops (never saves), `-KiraReview` fills it and opens the confirm step,
`-KiraType income` (or `transfer`) opens the form on that type,
and `-KiraScrolled` scrolls Home to the end. With `-KiraDemo`,
`-KiraEditFirst` opens the form on the newest row, and `-KiraNoBudgets` removes
every budget, to see Budget before the first one.

For a round trip on a demo account (never a real one), signed in:
`-KiraAdd -KiraReview -KiraSave` adds an expense noted "iOS round trip
test"; `-KiraEditTest -KiraReview -KiraAmount 70.00 -KiraSave` edits that row
and only that row; `-KiraTransactions -KiraDeleteTest` deletes it. The
simulator cannot be tapped from a script, so these run the real save and
delete paths in its place.

## The fixtures

`../fixtures/*.json`, read in place by `KiraCore`'s tests, located from the
test file's own path. The web generates them (`npm run fixtures`); Android and
iOS both read them. A changed expectation fails all three builds, which is the
point. Never copy a fixture into the package.

## Rules carried over from Android

- **Reads come from the server only** (`source: .server`). Offline, a refresh
  fails with a message rather than showing a partial cache, which showed RM0
  on Android.
- **Writes queue offline.** A save waits up to 4 seconds for the server, then
  says "Saved on this phone. It will sync when you're back online."
- **Read once, refresh on pull.** Every load is every category again against
  a daily quota. This phone's own writes are folded in locally, without a read.
- **The same write shapes** as web and Android: the transaction, the balance
  increments and the activity line in one batch. No Firestore rules change is
  needed or wanted.
- `KiraCore.Transaction` and `KiraCore.Category` must be qualified in the app:
  they clash with Firestore's and Objective-C's.

## Done, and not yet

Done: Google sign-in, Home (cycle arrows, summary, due before payday,
accounts, spending by category, recent), Transactions with the detail sheet
and delete, and add or edit for expense, income and transfer with the confirm
step.

Budget edits item budgets and expected income; Categories and Accounts are
managed in the app too.

Not yet, on any native client: the Report button, the cycle-start banner and
Settings. They come to Android and iOS together.

## On a real iPhone

Automatic signing with team `CHB6S726U8`, set in `project.yml`. It is a free
Personal Team, so an install opens for 7 days and then needs installing again.
Connect the phone (Developer Mode on), then:

```bash
xcodebuild -scheme KiraPoket -configuration Debug \
  -destination 'id=<device udid>' -derivedDataPath build-device \
  -allowProvisioningUpdates build
xcrun devicectl device install app --device <device udid> \
  build-device/Build/Products/Debug-iphoneos/KiraPoket.app
```

The first install on a phone needs Settings, General, VPN & Device
Management, then Trust. The app icon is the web's LogoMark, full bleed, in
`KiraPoket/Assets.xcassets`. Google sign-in needs the
`GoogleService-Info.plist` in `KiraPoket/`, which is the public client config
for the `kira-poket` project, not a secret.

## Screenshots without touching the phone

Xcode's command line can install, launch and screenshot an iPhone, but not
tap or swipe it. `KiraPoketUITests/ScreenTour.swift` fills that gap: a UI
test that walks Home (scrolling), Transactions and the confirm step, and
keeps a screenshot of each stop. It has its own scheme, `ScreenTour`, so the
normal `KiraPoket` test run never needs a signed-in phone.

```bash
xcodebuild test -scheme ScreenTour -destination 'id=<iPhone udid>' \
  -derivedDataPath build-device -allowProvisioningUpdates -resultBundlePath tour.xcresult
xcrun xcresulttool export attachments --path tour.xcresult --output-path shots
```

The phone must be unlocked and signed in, to the demo account only: the
shots show whatever account is signed in. The confirm step comes from the
app's own `-KiraAdd -KiraReview` switches, which stop short of Save, so the
tour never writes anything.

The free Personal Team allows only three of its apps on the phone at once,
and the tour's test runner (`my.kirapoket.KiraPoketUITests.xctrunner`) counts
as one. With KiraPoket and MariSolat both installed, the two projects' tours
take turns: before a run, uninstall the other project's runner only, never
either app (`xcrun devicectl device uninstall app --device <udid> <runner id>`).
xcodebuild reinstalls its own runner on the next run.

## The home-screen widget

`KiraWidget` is a WidgetKit extension embedded in the app: "Left this cycle",
the amount and "Day N of M", with a + that opens the add form
(`kirapoket://add`). It never reads Firestore. Home writes a snapshot (left,
cycle start and end, time written) to the App Group `group.my.kirapoket`
whenever it shows the current cycle, never a past one (`HomeModel`'s
`onCurrentCycle`), and sign-out clears it (`KiraWidget/WidgetStore.swift`,
compiled into both targets). The display rule is `widgetLines` in KiraCore,
the same as Android's `WidgetLines.kt`.

The App Group works on the free Personal Team, but only with an Apple ID
signed in under Xcode > Settings > Accounts: without one,
`-allowProvisioningUpdates` fails with "No Accounts" and a profile that
"doesn't include the App Groups capability". `-KiraDemo` never writes the
snapshot, so made-up figures stay off the home screen. Home-screen widgets
follow the home screen's own Light/Dark setting (Edit > Customize), not the
system's.
