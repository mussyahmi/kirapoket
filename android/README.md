# KiraPoket for Android

> Before any visible change here, read `DESIGN.md` at the repo root. It
> sets the look and voice all three clients share; iOS leads when they differ.

The native Android client. Step 3 of the native plan, after the web client's
money maths were extracted into pure modules (step 1) and pinned with golden
fixtures (step 2).

It lives inside the web repo rather than beside it, which is the point of the
next two sections. Open `android/` as the project root in Android Studio; the
Gradle build is rooted here, not at the repo root.

## Why `:core` is a separate module

`:core` holds the money maths and nothing else: no Android, no Firebase, no
clock except as a default argument. That is not tidiness, it is the whole
safety argument for shipping a second client.

KiraPoket's product is derived numbers. Cycle boundaries, per-cycle and
per-weekday budgets, three-level category rollups, paid state derived from
transactions rather than stored, instalments, income sources where only two
count as income, and expenses split with someone else's money. There will be
three implementations of that arithmetic: TypeScript on the web, Kotlin here,
Swift later. If Android says RM2,285.92 where the web app says RM2,340.18, the
problem is not a bug in one of them. It is that there are two answers, and
nobody should trust an app with their money twice.

So `:core` is held to the web client's own fixtures, and because it has no
Android dependencies, that check runs as a plain JVM test with no emulator and
no device.

```
./gradlew :core:test
```

`:app` contains no arithmetic of its own. If you find yourself adding a
`.reduce` or a date calculation in a composable, it belongs in `:core` with a
fixture case.

## The fixtures

`../fixtures/*.json`, read directly. There is no copy in this directory and no
sync step, because a contract that exists as two files drifts the first time
someone regenerates one and forgets the other.

The web implementation is the author (`npm run fixtures` at the repo root);
`core/build.gradle.kts` wires that directory into this module's test resources
and marks it an input, so regenerating them re-runs these tests. Change an
expectation and both clients fail in the same commit, which is the entire
reason the Android app is in this repo.

The fixture test has two halves. The cases replay exact answers, so a port
cannot drift silently. The invariants state what must hold for any answer at
all, brute-forced over all 31 salary days and every month of 2026, so a port
is not merely copying a table.

To confirm the comparison still has teeth, break something in `Cycle.kt` on
purpose and watch `:core:test` fail. It has been checked that way, and so has
the other direction: editing `../fixtures/money.json` turns this build red.

## Toolchain

Versions were resolved from Google's and Maven Central's own metadata, newest
stable as of 2026-12-02, not from memory. Re-check before bumping rather than
guessing:

```bash
stable() { curl -s "$1/$2/maven-metadata.xml" | grep -o "<version>[^<]*" \
  | sed 's/<version>//' | grep -viE "alpha|beta|rc|snapshot" | tail -1; }
stable https://dl.google.com/dl/android/maven2 com/android/tools/build/gradle
```

Three things about this setup that are not what older guides say:

- **No `org.jetbrains.kotlin.android` plugin.** AGP 9 has built-in Kotlin
  support and refuses to apply alongside it.
- **`compileSdkMinor`.** The AndroidX versions here need SDK 37.1 or later, so
  `compileSdk = 37` alone is rejected. Minor SDK versions are real now.
- **No `jvmToolchain`.** This machine has JBR 25 and Homebrew 27 and no 17. A
  toolchain Gradle has to download is a worse dependency than a target
  version, so `:core` targets Java 17 bytecode using whichever JDK runs Gradle.

`local.properties` points at the SDK and is not committed (`android/.gitignore`
covers this directory's build output on top of the repo's own):

```
sdk.dir=/opt/homebrew/share/android-commandlinetools
```

Gradle needs a JDK on `JAVA_HOME`. The one bundled with Android Studio works:

```bash
export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
```

## Building and running

```bash
./gradlew build                 # compile, lint and test everything
./gradlew :app:assembleDebug    # APK only
```

Run `./gradlew build` rather than `assembleDebug` before believing anything.
Lint is part of it for a reason: the first manifest here packaged a perfectly
valid APK that pointed at a `MainActivity` class which did not exist, and only
lint said so. `assembleDebug` was happy to ship a crash.

On an emulator:

```bash
emulator -avd <name> -no-audio -no-boot-anim &
adb wait-for-device
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n my.kirapoket/my.kirapoket.app.MainActivity
```

## Demo mode

A debug build can show the signed-in app on made-up data, with no Google
sign-in and nothing written anywhere. For screenshots and layout checks:

```bash
adb shell am start -S -n my.kirapoket/my.kirapoket.app.MainActivity --ez KiraDemo true
```

`-S` stops a running copy first; the extra is read when the app starts. The
data is in `app/src/debug/kotlin/my/kirapoket/app/Demo.kt`, the same rows as
iOS's `DemoSource.swift`. Release builds compile `app/src/release/.../Demo.kt`
instead, which is always off.

## Release builds

```bash
./gradlew :app:assembleRelease   # app/build/outputs/apk/release/app-release.apk
./gradlew :app:bundleRelease     # .aab, what Play takes
```

Release builds are shrunk by R8 (`isMinifyEnabled`, `isShrinkResources`);
the rules R8 cannot infer are in `app/proguard-rules.pro`. Test a release
build on a phone before trusting it: shrinking breaks things by reflection
that the debug build never exercises. Sign-in, the dashboard, the list and
the form were checked on a release build when this was set up.

**The upload key is not in this repo.** It is `~/.kirapoket/upload.jks`,
and its passwords are in `~/.gradle/gradle.properties` as
`KIRAPOKET_UPLOAD_*`. `app/build.gradle.kts` reads them from there; without
them the release still builds, unsigned. Back both files up somewhere other
than this laptop. With Play App Signing a lost upload key can be reset
through Play support, but it is days of waiting, not a minute.

**Google sign-in checks the signing key.** Every key that signs a build
people install has to have its SHA-1 (and SHA-256) on the Firebase Android
app, or sign-in fails with a generic error. Registered so far: the debug key
and the upload key. Play App Signing re-signs builds with Google's own key,
so once the app is on Play, copy that key's fingerprints from Play Console
(Test and release, App integrity) into Firebase too:

```bash
firebase apps:android:sha:create 1:438330924079:android:776413346711479c81fada <sha>
```

Installing a release build over a debug one fails, because the keys differ:
`adb uninstall my.kirapoket` first, and sign in again.

## Where this is up to

Done: the project, and the whole money layer ported into `:core` and passing
the web client's fixtures.

| Kotlin | ported from | pinned by |
| --- | --- | --- |
| `Cycle.kt` | `src/lib/cycle.ts` | `fixtures/cycle.json` |
| `Income.kt` | `src/lib/income.ts` | `fixtures/money.json` |
| `Budget.kt` | `src/lib/budget.ts` | `fixtures/money.json` |
| `DueDates.kt` | `src/lib/dueDates.ts` | `fixtures/money.json` |
| `Models.kt` | `src/lib/types.ts` | parses both |

33 tests, no emulator needed. `:app` has a first screen showing which cycle
today falls in, and no arithmetic of its own.

Not done yet, roughly in order: Firebase Auth with Google sign-in via
Credential Manager, Firestore reads, then the real screens. `txFilters.ts` and
`report.ts` have no fixtures on the web side yet, so they are not ported.

Not planned: the admin panel, which stays on the web.
