# BidiLens for native Android

BidiLens Android fixes mixed Persian/Arabic/Hebrew and English text at the
native rendering boundary. It uses the same Unicode 17 data, content-majority
policy, technical-token rules, security scanner, and 948-case canonical corpus
as the JavaScript source candidate. The Maven Central release predates the
candidate's new fixtures.

The Android implementation has three small libraries:

| Module | Minimum SDK | Purpose |
|---|---:|---|
| `:core` | 21 | Pure Kotlin analysis, isolation planning, Unicode data, and control auditing |
| `:views` | 21 | Non-destructive `TextView` and `EditText` integration |
| `:compose` | 23 | `BidiText`, `BidiBasicTextField`, styles, semantics, and offset-safe visual isolation |

The `:sample` application reproduces the photographed form-field, mixed-label,
and leading-English cases. The project builds with JDK 21, Gradle 9.5.1,
Android Gradle Plugin 9.3.2, compile SDK 36, and Kotlin 2.4.21.

For toolchain updates, keep the library and Compose plugin versions in
`consumer-smoke/build.gradle.kts` aligned with the root build. Run
`pnpm run docs:check` from the repository root, then verify the wrapper,
sample, API 35 tests and Java/Kotlin CodeQL job together. An isolated plugin
bump can pass compilation but fail code analysis.

## Safety contract

- Logical source strings are never reversed.
- Unicode combining marks remain attached to their neighboring grapheme during
  inline isolation.
- Editable values never receive bidi controls.
- Compose isolation is a visual transformation with monotonic cursor offsets.
- Non-editable accessibility semantics expose the original source, not the
  display-only controls.
- Ordinary LTR text in an LTR host is an exact metadata/style no-op.
- View state is saved only when intervention is needed and restored when the
  value becomes ordinary LTR or a controller detaches.
- BidiLens changes text direction and content-edge alignment, not the
  application or screen layout direction.

## Use with Jetpack Compose

Version `0.1.2` is signed and public on Maven Central. In the application's
`settings.gradle.kts`, add any missing repositories without replacing existing
repository configuration:

```kotlin
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
```

In the app module's `build.gradle.kts`, add the dependency:

```kotlin
dependencies {
    implementation("io.github.codeinscrubs.bidilens:bidilens-android-compose:0.1.2")
}
```

The other coordinates are
`io.github.codeinscrubs.bidilens:bidilens-core:0.1.2` and
`io.github.codeinscrubs.bidilens:bidilens-android-views:0.1.2`. Choose the
surface used by the application; adapter dependencies bring in the core
transitively.

For source-checkout development, publish the current modules to Maven Local:

Source checkout version `0.1.2` matches the published release containing the
combining-mark parity and host-property ownership fixes. Maven Local is only
needed when testing your own source changes; normal consumers should use
Maven Central without a local publication step.

```bash
./android/gradlew -p android publishToMavenLocal
```

For local development only, add `mavenLocal()` to the repositories inside
`dependencyResolutionManagement` in the consumer's `settings.gradle.kts`,
before Maven Central. Use the same coordinate in its app module:

```kotlin
dependencies {
    implementation("io.github.codeinscrubs.bidilens:bidilens-android-compose:0.1.2")
}
```

Use `BidiText` for display and `BidiBasicTextField` for editable values:

```kotlin
var value by remember { mutableStateOf("از جلد سه qb، page 97") }

BidiBasicTextField(
    value = value,
    onValueChange = { value = it },
)

BidiText("React یک کتابخانه جاوااسکریپت بسیار محبوب است.")
```

### Selection and copy (next source release)

`BidiText` now defaults to `isolateRuns = false`: it preserves the exact layout
input and can safely participate in an application's `SelectionContainer`.
Paragraph direction and independent alignment still apply. This does not group
technical fragments into display isolates. For full isolation **and** native
selection/copy, use the new read-only component directly:

```kotlin
BidiSelectableText("از جلد سه qb، page 97")
```

It uses the text-field visual transformation and offset mapping; the field
value and copied substrings remain the original logical source, including any
controls the author actually supplied. It has read-only field interaction and
semantics, rather than being part of a multi-widget `SelectionContainer`.
Explicit `BidiText(isolateRuns = true)` is display-only and is excluded from
native container selection to prevent copying generated controls. These changes
are not in Maven `0.1.2`; use the next tested Android release when published.

The rest of the screen can remain LTR. Each value is analyzed independently.
For pure English content, the original `TextStyle` instance and unmodified
modifier path are retained.

Direction does not force alignment. To keep a Persian paragraph physically on
the left while still applying an RTL paragraph base:

```kotlin
BidiText(
    text = "این پاراگراف فارسی چپ‌چین می‌ماند.",
    style = TextStyle(textAlign = TextAlign.Left),
    alignToContent = false,
)
```

### Multiple paragraphs (next source release)

The source implementation analyzes each paragraph independently and applies
its resolved base through Compose `ParagraphStyle` ranges. This also works
with `isolateRuns = false`: the displayed string stays exactly equal to the
logical source, while a Persian paragraph followed by an English paragraph
receives RTL and LTR bases respectively. Neutral paragraphs use the configured
fallback or inherited direction. LF, CRLF, CR, NEL, U+001C–U+001E and U+2029
are paragraph separators; U+2028 is a line separator, not a new base paragraph.

Authored paragraph styles are split at those boundaries. Direction is managed;
other style fields, including physical-left alignment, are retained. Span,
link, TTS and custom annotations retain their payloads and mapped ranges.
Paragraph ranges include generated boundary controls to avoid phantom empty
layout paragraphs. No-op LTR input retains the exact `AnnotatedString` instance.

These changes are not in Maven `0.1.2`. Unit tests and compilation are separate
from native rendering, IME and clipboard acceptance; run the instrumentation
suite before releasing a new Android artifact. Native isolation currently
retains combining marks but is not yet equivalent to the JavaScript core's
complete pinned Unicode 17 extended-grapheme implementation.

## Use with Android Views

Android Views require the normal application-level RTL capability flag. Add
this once to the host application's manifest:

```xml
<application
    android:supportsRtl="true"
    ... />
```

BidiLens does not merge that flag from its library manifest because it can
affect unrelated layouts. Apps can verify their configuration with
`context.supportsBidiLensRtl()`.

For a displayed value:

```kotlin
titleTextView.text = source
titleTextView.applyBidiLens()
```

To preserve an authored physical-left alignment:

```kotlin
titleTextView.gravity = Gravity.LEFT
titleTextView.applyBidiLens(alignToContent = false)
```

Switching `alignToContent` from `true` to `false` restores the original
alignment/gravity immediately while retaining the detected text direction.
Observable application changes to direction, alignment, or gravity made while
a view is managed become its new authored state. Before deliberately taking
ownership with the same value BidiLens is currently rendering, call
`titleTextView.restoreBidiLens()` and then apply the application value.

For an editable field:

```kotlin
val controller = BidiEditTextController.attach(editText)

// Dispose with the view/lifecycle owner.
controller.detach()
```

`applyBidiLens()` sets one paragraph-base heuristic on the whole View. It does
not assign independent bases to multiple paragraphs, and it does not add inline
isolation controls. For a mixed prose/formula/code response, use one read-only
`TextView` per structural block or the source Compose paragraph renderer above.
Use a dedicated LTR code view for arbitrary query syntax. Do not force the
whole application layout RTL to solve a message's text direction.

`applyBidiLens()` never changes `TextView.text`. When a display-only string
needs explicit inline isolation, use `setBidiDisplayText(source)` and continue
to persist/search the original `source`.

For labels assembled from separate semantic values:

```kotlin
val label = BidiTextBuilder(BidiDirection.LTR)
    .appendLiteral("Next: ")
    .appendFragment("۷ مرداد ۱۴۰۵")
    .toString()
```

## Direction policy

The default is content majority after excluding recognized technical tokens.
That deliberately differs from Android/Compose first-strong behavior:

```text
React یک کتابخانه جاوااسکریپت بسیار محبوب است.
```

The paragraph resolves RTL and `React` remains an isolated LTR fragment.
First-strong, strict UAX #9 base selection, inherited, explicit LTR/RTL,
threshold, fallback, and caller-specific identifier options are also exposed
through `BidiOptions`.

In this source checkout, `withStrategy` applies the new strategy’s default
when you omit the second argument or pass `null`. Only content majority
excludes technical tokens by default. Supply `true` or `false` to choose the
policy explicitly. All other settings carry over.

```kotlin
val options = BidiOptions()
val firstStrong = options.withStrategy(BidiDetectionStrategy.FIRST_STRONG)
val custom = options.withStrategy(BidiDetectionStrategy.FIRST_STRONG, excludeTechnicalTokens = true)
```

The published Android 0.1.2 API and this checkout both retain the Kotlin
data-class behavior of `copy()`. It keeps the previous Boolean even when
the strategy changes. In 0.1.2 set both fields explicitly.

```kotlin
val firstStrong = options.copy(
    strategy = BidiDetectionStrategy.FIRST_STRONG,
    excludeTechnicalTokens = false,
)
```

## Verification

```bash
pnpm run corpus:check
pnpm run android:check
./android/gradlew -p android \
  :views:connectedDebugAndroidTest \
  :compose:connectedDebugAndroidTest
```

The historical 941-case audit recorded the following results.

- all 941 canonical direction fixtures and declared isolation plans in Kotlin;
- 39 core, 13 Views/Robolectric, and 13 Compose JVM tests;
- compilation of the independent-paragraph/physical-left Compose layout tests;
- hosted API 35 execution of all 7 Compose and 4 Views UI tests at audit source
  `4a22ece`, including real clipboard copying, with no failures or skips on the
  fresh-runner rerun. The initial Quickstep startup ANR and evidence are recorded
  in the [repair ledger](../docs/audit-repair-status.md).

The disposable CI emulator additionally uses a bounded launcher-readiness
preflight. It can restart only the evidenced cold-boot launcher ANR once;
unrelated/persistent ANRs and test failures are never suppressed or retried.
Its command-failure contracts can be checked without an Android device:

```bash
bash scripts/check-android-ui-readiness.sh
```

These mocked command probes do not replace the real instrumentation tests.

Earlier published-source validation included the following gates; it does not
establish that the newer audit-branch paragraph changes pass them:

- 3 Views and 3 Compose UI tests on an Android 16/API 36.1 emulator;
- release AAR assembly, sample APK assembly, and Android lint;
- an isolated consumer build against the generated Maven-local coordinates;
- CI builds plus an API 35 hardware-accelerated emulator gate.

## Distribution status

Version `0.1.2` is publicly available from Maven Central as three signed
modules. After publication, all 15 primary artifacts were downloaded and
matched byte-for-byte against the protected workflow outputs; all detached
signatures and published checksums verified; and a clean Gradle consumer with
an empty Maven Local resolved all three coordinates and built successfully.
The immutable
[`android-v0.1.2` GitHub release](https://github.com/CodeinScrubs/BidiLens/releases/tag/android-v0.1.2)
retains the individual AARs, sample APK, Maven repository, public Central
evidence, public signing key, and SHA-256 checksums. The `0.1.1` release remains
the immutable first-Central archive. The older
[`android-v0.1.0` GitHub release](https://github.com/CodeinScrubs/BidiLens/releases/tag/android-v0.1.0)
remains available only as the immutable pre-Central archive. Source checkout
and `publishToMavenLocal` remain supported. The npm packages are a separate
JavaScript/web distribution.

The sample APK is a debug/demo build, not a production application. The Maven
documentation jars are minimal publication-compatibility artifacts, not a
complete generated API reference; use this guide and the version-tagged source.
Physical OEM-device, IME, TalkBack, and downstream production validation remain
separate rollout requirements.

See the repository [limitations](../docs/LIMITATIONS.md), [architecture](../docs/ARCHITECTURE.md),
and [security policy](../SECURITY.md) before production rollout.
