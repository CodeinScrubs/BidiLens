# BidiLens for Apple platforms

The Swift package provides the same offline Unicode direction analysis used by
the web and Android integrations. It supports iOS 15+ and macOS 12+ at the core
API level, with native UIKit adapters for `UILabel`, `UITextView`, and
`UITextField` plus a UIKit-backed SwiftUI `BidiText` view.

For SwiftUI AI output and other read-only message text:

```swift
import BidiLens
import SwiftUI

struct MessageBody: View {
    let message: String

    var body: some View {
        BidiText(message, alignment: .physicalLeft) { label in
            label.font = .preferredFont(forTextStyle: .body)
            label.textColor = .label
            label.numberOfLines = 0
        }
        .frame(maxWidth: .infinity)
    }
}
```

`BidiText` keeps its source string unchanged, applies direction only to its
private `UILabel`, and does not change SwiftUI's surrounding
`layoutDirection`. The optional configuration closure runs before BidiLens
assigns the source, so it can style the label but cannot replace the logical
value. Unicode combining marks remain inside their neighboring isolate, and
pure LTR text in an LTR context receives no BidiLens paragraph attributes.

For editable UIKit controls:

```swift
import BidiLens

let analysis = BidiUIKit.apply(
    to: textView,
    alignment: .physicalLeft
)
```

This keeps an RTL Persian paragraph physically aligned to the left while its
base writing direction remains RTL. Source text and editable selection are
preserved.

Editable UIKit adapters adopt observable host changes to `textAlignment` and,
while the source text is unchanged, base writing direction between calls. They
then restore those authored values when intervention ends. UIKit reports base
direction through text positions, so call `BidiUIKit.restore(...)` before
changing text and authored direction together, or before intentionally taking
ownership with the same value BidiLens is already rendering. When no
intervention is required, editable UIKit paragraph state is left untouched.

Add the repository as a Swift Package in Xcode and select the `BidiLens`
library. The package intentionally does not force the layout direction of a
screen or mirror unrelated controls.

Run the core example on macOS with:

```bash
swift run BidiLensExample
```

## Current boundary

SwiftUI has a first-class read-only `BidiText` renderer. It deliberately uses a
private UIKit label because SwiftUI's leading/trailing alignment is
environment-relative, while the UIKit paragraph model can keep exact
physical-left alignment independent from RTL direction. A generic editable
SwiftUI wrapper is not claimed yet: marked-text composition, dictation,
selection, and third-party IMEs require dedicated validation. Use the UIKit
`UITextView` and `UITextField` adapters only within those same validation
boundaries. In particular, the current UIKit adapters resolve one base for the
whole control; they do not independently resolve mixed-direction paragraphs or
fully restore distinct authored input paragraph styles. For read-only chat
output, render separate blocks in separate controls until that gap is repaired.

When an editable control has a non-nil `markedTextRange`, `apply` returns its
analysis without changing direction, alignment, selection, or managed state;
`restore` also leaves the control and managed state unchanged. The returned
`interventionRequired` describes the analyzed source, not whether this call
actually applied a change. The adapter keeps only the latest request and runs
it on the current text at the first text-change or end-editing notification
after composition ends. Tests drive this with a simulated composition, so it is
not an IME compatibility guarantee.
Third-party keyboard, dictation, VoiceOver, and physical-device validation
remain required before a broad production recommendation.

Native isolation widens to whole graphemes with the Unicode 17 Extend, Prepend
and Control sets. Its ranges match the JavaScript core for every single-line
official `GraphemeBreakTest` vector in the shared parity table. The package does
not expose a general grapheme-segmentation API.
See the [audit repair status](../docs/audit-repair-status.md) for the remaining
source repairs and release gates.

The source core exposes `BidiAnalyzer.scanSecurity(text, mode: .warn)` for
control inventory, paragraph-scoped balance checks, hidden-character
diagnostics, UTF-16/code-point ranges, and advisory blocking decisions. See the
[native security guide](../docs/NATIVE_SECURITY.md) for modes and limitations.
UIKit adapters set block direction and alignment; `formatForDisplay` is an explicit,
display-only inline-isolation option and must never be persisted.
