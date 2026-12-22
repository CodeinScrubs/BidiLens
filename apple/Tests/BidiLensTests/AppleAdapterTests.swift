#if canImport(SwiftUI) && canImport(UIKit)
import SwiftUI
import UIKit
import XCTest
@testable import BidiLens

final class AppleAdapterTests: XCTestCase {
    // These stand-ins exercise the adapter's marked-text gate deterministically.
    // They do not simulate a real IME or claim keyboard compatibility.
    private final class CompositionTextView: UITextView {
        var compositionActive = false

        override var markedTextRange: UITextRange? {
            compositionActive ? selectedTextRange : super.markedTextRange
        }
    }

    private final class CompositionTextField: UITextField {
        var compositionActive = false

        override var markedTextRange: UITextRange? {
            compositionActive ? selectedTextRange : super.markedTextRange
        }
    }

    @MainActor
    func testImperativeLabelSourceReplacementRestoresOwnedAlignment() {
        let label = UILabel()
        label.text = "سلام دنیا"
        label.textAlignment = .center
        BidiUIKit.apply(to: label)
        XCTAssertEqual(label.textAlignment, .right)
        label.text = "Hello world"
        BidiUIKit.apply(to: label)
        XCTAssertEqual(label.text, "Hello world")
        XCTAssertEqual(label.textAlignment, .center)
        let paragraph = label.attributedText?.attribute(
            .paragraphStyle, at: 0, effectiveRange: nil
        ) as? NSParagraphStyle
        XCTAssertEqual(paragraph?.baseWritingDirection ?? .natural, .natural)
    }

    @MainActor
    func testReplacementLabelSourceKeepsDifferentHostDirectionAndAttributes() throws {
        let label = UILabel()
        label.text = "سلام دنیا"
        BidiUIKit.apply(to: label)
        let hostStyle = NSMutableParagraphStyle()
        hostStyle.baseWritingDirection = .leftToRight
        hostStyle.alignment = .center
        label.attributedText = NSAttributedString(
            string: "Hi", attributes: [
                .paragraphStyle: hostStyle,
                .foregroundColor: UIColor.systemPurple,
            ]
        )
        BidiUIKit.apply(to: label)
        let restored = try XCTUnwrap(label.attributedText)
        let paragraph = try XCTUnwrap(restored.attribute(
            .paragraphStyle, at: 0, effectiveRange: nil
        ) as? NSParagraphStyle)
        XCTAssertEqual(restored.string, "Hi")
        XCTAssertEqual(paragraph.baseWritingDirection, .leftToRight)
        XCTAssertEqual(paragraph.alignment, .center)
        XCTAssertEqual(restored.attribute(
            .foregroundColor, at: 0, effectiveRange: nil
        ) as? UIColor, UIColor.systemPurple)
    }

    @MainActor
    func testLabelRestorePreservesHostPerParagraphAlignment() throws {
        let label = UILabel()
        let first = "سلام دنیا"
        let source = first + "\n" + first
        label.text = source
        label.textAlignment = .left
        BidiUIKit.apply(to: label)

        let secondStart = (first as NSString).length + 1
        let hostUpdate = NSMutableAttributedString(
            attributedString: try XCTUnwrap(label.attributedText)
        )
        let originalSecond = try XCTUnwrap(hostUpdate.attribute(
            .paragraphStyle, at: secondStart, effectiveRange: nil
        ) as? NSParagraphStyle)
        let secondStyle = try XCTUnwrap(originalSecond.mutableCopy() as? NSMutableParagraphStyle)
        secondStyle.alignment = .center
        hostUpdate.addAttribute(
            .paragraphStyle, value: secondStyle,
            range: NSRange(location: secondStart, length: hostUpdate.length - secondStart)
        )
        label.attributedText = hostUpdate
        BidiUIKit.restore(label)

        let restored = try XCTUnwrap(label.attributedText)
        let firstStyle = try XCTUnwrap(restored.attribute(
            .paragraphStyle, at: 0, effectiveRange: nil
        ) as? NSParagraphStyle)
        let restoredSecond = try XCTUnwrap(restored.attribute(
            .paragraphStyle, at: secondStart, effectiveRange: nil
        ) as? NSParagraphStyle)
        XCTAssertEqual(restored.string, source)
        XCTAssertEqual(firstStyle.alignment, .left)
        XCTAssertEqual(restoredSecond.alignment, .center)
        XCTAssertEqual(firstStyle.baseWritingDirection, .natural)
        XCTAssertEqual(restoredSecond.baseWritingDirection, .natural)
    }

    @MainActor
    func testLabelAlignmentHandoffStillRestoresOwnedParagraphDirection() throws {
        let label = UILabel()
        label.text = "سلام دنیا"
        BidiUIKit.apply(to: label)
        label.textAlignment = .left
        BidiUIKit.restore(label)
        XCTAssertEqual(label.textAlignment, .left)
        let paragraph = try XCTUnwrap(label.attributedText?.attribute(
            .paragraphStyle, at: 0, effectiveRange: nil
        ) as? NSParagraphStyle)
        XCTAssertEqual(paragraph.baseWritingDirection, .natural)
    }

    private let rtl = "React یک کتابخانه جاوااسکریپت بسیار محبوب است."
    private let ltr = "React is a popular JavaScript library."

    @MainActor
    func testSwiftUIBridgeKeepsDirectionAndPhysicalAlignmentIndependent() throws {
        let label = UILabel()
        label.textAlignment = .center
        var configurationCalls = 0

        let analysis = BidiSwiftUIBridge.update(
            label,
            text: rtl,
            options: BidiOptions(),
            alignment: .physicalLeft
        ) {
            configurationCalls += 1
            $0.numberOfLines = 3
            $0.accessibilityIdentifier = "message-body"
        }

        XCTAssertEqual(configurationCalls, 1)
        XCTAssertEqual(analysis.direction, .rightToLeft)
        XCTAssertEqual(analysis.resolvedDirection, .rightToLeft)
        XCTAssertTrue(analysis.interventionRequired)
        XCTAssertEqual(label.text, rtl)
        XCTAssertEqual(label.attributedText?.string, rtl)
        XCTAssertEqual(label.textAlignment, .left)
        XCTAssertEqual(label.numberOfLines, 3)
        XCTAssertEqual(label.accessibilityIdentifier, "message-body")

        let paragraph = try XCTUnwrap(
            label.attributedText?.attribute(
                .paragraphStyle,
                at: 0,
                effectiveRange: nil
            ) as? NSParagraphStyle
        )
        XCTAssertEqual(paragraph.baseWritingDirection, .rightToLeft)
        XCTAssertEqual(paragraph.alignment, .left)
    }

    @MainActor
    func testContentStartFollowsParagraphDirectionWithoutMirroringTheView() throws {
        let label = UILabel()
        label.semanticContentAttribute = .forceLeftToRight

        let analysis = BidiSwiftUIBridge.update(
            label,
            text: rtl,
            options: BidiOptions(),
            alignment: .contentStart,
            configure: { _ in }
        )

        XCTAssertEqual(analysis.resolvedDirection, .rightToLeft)
        XCTAssertEqual(label.textAlignment, .right)
        XCTAssertEqual(label.semanticContentAttribute, .forceLeftToRight)
        XCTAssertEqual(label.effectiveUserInterfaceLayoutDirection, .leftToRight)
        XCTAssertEqual(label.text, rtl)

        let paragraph = try XCTUnwrap(
            label.attributedText?.attribute(
                .paragraphStyle,
                at: 0,
                effectiveRange: nil
            ) as? NSParagraphStyle
        )
        XCTAssertEqual(paragraph.baseWritingDirection, .rightToLeft)
        XCTAssertEqual(paragraph.alignment, .right)
    }

    @MainActor
    func testPureLTRUpdateLeavesConfiguredDirectionPropertiesUntouched() throws {
        let label = UILabel()

        let analysis = BidiSwiftUIBridge.update(
            label,
            text: ltr,
            options: BidiOptions(),
            alignment: .physicalRight
        ) {
            $0.textAlignment = .center
            $0.semanticContentAttribute = .forceRightToLeft
        }

        XCTAssertEqual(analysis.direction, .leftToRight)
        XCTAssertFalse(analysis.interventionRequired)
        XCTAssertEqual(label.text, ltr)
        XCTAssertEqual(label.textAlignment, .center)
        XCTAssertEqual(label.semanticContentAttribute, .forceRightToLeft)
        let paragraph = try XCTUnwrap(
            label.attributedText?.attribute(
                .paragraphStyle,
                at: 0,
                effectiveRange: nil
            ) as? NSParagraphStyle
        )
        XCTAssertEqual(paragraph.baseWritingDirection, .natural)
    }

    @MainActor
    func testTransitionBackToLTRRestoresStateBeforeCallerConfiguration() throws {
        let label = UILabel()
        label.textAlignment = .natural

        let rtlAnalysis = BidiSwiftUIBridge.update(
            label,
            text: rtl,
            options: BidiOptions(),
            alignment: .physicalLeft,
            configure: { $0.textAlignment = .center }
        )
        XCTAssertTrue(rtlAnalysis.interventionRequired)
        XCTAssertEqual(label.textAlignment, .left)
        XCTAssertNotNil(label.attributedText)

        let ltrAnalysis = BidiSwiftUIBridge.update(
            label,
            text: ltr,
            options: BidiOptions(),
            alignment: .physicalRight
        ) {
            $0.textAlignment = .center
            $0.accessibilityLabel = "English message"
        }

        XCTAssertFalse(ltrAnalysis.interventionRequired)
        XCTAssertEqual(label.text, ltr)
        XCTAssertEqual(label.textAlignment, .center)
        XCTAssertEqual(label.accessibilityLabel, "English message")
        let paragraph = try XCTUnwrap(
            label.attributedText?.attribute(
                .paragraphStyle,
                at: 0,
                effectiveRange: nil
            ) as? NSParagraphStyle
        )
        XCTAssertEqual(paragraph.baseWritingDirection, .natural)
    }

    @MainActor
    func testUILabelRestorationSurvivesUIKitAttributedTextCopying() throws {
        let label = UILabel()
        label.text = rtl
        label.textAlignment = .center

        let first = BidiUIKit.apply(
            to: label,
            alignment: .physicalLeft
        )
        XCTAssertEqual(first.resolvedDirection, .rightToLeft)
        XCTAssertEqual(label.textAlignment, .left)

        let second = BidiUIKit.apply(
            to: label,
            alignment: .physicalRight
        )
        XCTAssertEqual(second.resolvedDirection, .rightToLeft)
        XCTAssertEqual(label.textAlignment, .right)

        let hostColor = UIColor.systemPurple
        let hostUpdate = NSMutableAttributedString(
            attributedString: try XCTUnwrap(label.attributedText)
        )
        hostUpdate.addAttribute(
            .foregroundColor,
            value: hostColor,
            range: NSRange(location: 0, length: hostUpdate.length)
        )
        label.attributedText = hostUpdate

        BidiUIKit.restore(label)
        XCTAssertEqual(label.textAlignment, .center)
        XCTAssertEqual(label.attributedText?.string, rtl)
        XCTAssertEqual(
            label.attributedText?.attribute(
                .foregroundColor,
                at: 0,
                effectiveRange: nil
            ) as? UIColor,
            hostColor
        )
        let paragraph = try XCTUnwrap(
            label.attributedText?.attribute(
                .paragraphStyle,
                at: 0,
                effectiveRange: nil
            ) as? NSParagraphStyle
        )
        XCTAssertEqual(paragraph.baseWritingDirection, .natural)
        XCTAssertEqual(paragraph.alignment, .center)
    }

    @MainActor
    func testUIKitTextInputsPreserveSourceAndSelection() {
        let textView = UITextView()
        textView.text = rtl
        textView.selectedRange = NSRange(location: 5, length: 3)

        let viewAnalysis = BidiUIKit.apply(
            to: textView,
            alignment: .physicalLeft
        )
        XCTAssertEqual(viewAnalysis.resolvedDirection, .rightToLeft)
        XCTAssertEqual(textView.text, rtl)
        XCTAssertEqual(textView.selectedRange, NSRange(location: 5, length: 3))
        XCTAssertEqual(textView.textAlignment, .left)

        let textField = UITextField()
        textField.text = rtl
        let start = textField.beginningOfDocument
        let position = textField.position(from: start, offset: 5)
        textField.selectedTextRange = position.flatMap {
            textField.textRange(from: $0, to: $0)
        }
        let selection = textField.selectedTextRange

        let fieldAnalysis = BidiUIKit.apply(
            to: textField,
            alignment: .physicalLeft
        )
        XCTAssertEqual(fieldAnalysis.resolvedDirection, .rightToLeft)
        XCTAssertEqual(textField.text, rtl)
        XCTAssertEqual(textField.textAlignment, .left)
        XCTAssertEqual(textField.selectedTextRange, selection)
    }

    @MainActor
    func testMarkedTextDefersInitialApplyForBothInputTypes() throws {
        let textView = CompositionTextView()
        textView.text = rtl
        textView.textAlignment = .center
        textView.selectedRange = NSRange(location: 5, length: 3)
        let viewSource = NSAttributedString(
            attributedString: try XCTUnwrap(textView.attributedText)
        )
        let viewDirection = textView.baseWritingDirection(
            for: textView.beginningOfDocument, in: .forward
        )
        textView.compositionActive = true
        XCTAssertNotNil(textView.markedTextRange)

        let viewAnalysis = BidiUIKit.apply(to: textView, alignment: .physicalRight)

        XCTAssertTrue(viewAnalysis.interventionRequired)
        XCTAssertEqual(textView.text, rtl)
        XCTAssertEqual(textView.textAlignment, .center)
        XCTAssertEqual(textView.selectedRange, NSRange(location: 5, length: 3))
        XCTAssertEqual(textView.baseWritingDirection(
            for: textView.beginningOfDocument, in: .forward
        ), viewDirection)
        XCTAssertTrue(try XCTUnwrap(textView.attributedText).isEqual(to: viewSource))

        textView.compositionActive = false
        BidiUIKit.apply(to: textView, alignment: .physicalRight)
        XCTAssertEqual(textView.textAlignment, .right)

        let textField = CompositionTextField()
        textField.text = rtl
        textField.textAlignment = .center
        let caret = try XCTUnwrap(textField.position(
            from: textField.beginningOfDocument, offset: 5
        ))
        let fieldSelection = try XCTUnwrap(textField.textRange(from: caret, to: caret))
        textField.selectedTextRange = fieldSelection
        let fieldDirection = textField.baseWritingDirection(
            for: textField.beginningOfDocument, in: .forward
        )
        textField.compositionActive = true
        XCTAssertNotNil(textField.markedTextRange)

        let fieldAnalysis = BidiUIKit.apply(to: textField, alignment: .physicalRight)

        XCTAssertTrue(fieldAnalysis.interventionRequired)
        XCTAssertEqual(textField.text, rtl)
        XCTAssertEqual(textField.textAlignment, .center)
        XCTAssertEqual(textField.selectedTextRange, fieldSelection)
        XCTAssertEqual(textField.baseWritingDirection(
            for: textField.beginningOfDocument, in: .forward
        ), fieldDirection)

        textField.compositionActive = false
        BidiUIKit.apply(to: textField, alignment: .physicalRight)
        XCTAssertEqual(textField.textAlignment, .right)
    }

    @MainActor
    func testLatestRequestRunsWhenCompositionEnds() {
        let center = NotificationCenter.default
        let textView = CompositionTextView()
        textView.text = "hello"
        textView.textAlignment = .center
        textView.compositionActive = true
        BidiUIKit.apply(to: textView, alignment: .physicalLeft)
        BidiUIKit.apply(to: textView, alignment: .physicalRight)
        textView.text = rtl
        center.post(name: UITextView.textDidChangeNotification, object: textView)
        XCTAssertEqual(textView.textAlignment, .center)

        textView.compositionActive = false
        center.post(name: UITextView.textDidChangeNotification, object: textView)
        XCTAssertEqual(textView.textAlignment, .right)
        XCTAssertEqual(textView.text, rtl)

        // A finished request must not run again over a later host change.
        textView.textAlignment = .center
        center.post(name: UITextView.textDidChangeNotification, object: textView)
        XCTAssertEqual(textView.textAlignment, .center)

        let textField = CompositionTextField()
        textField.text = rtl
        textField.textAlignment = .center
        BidiUIKit.apply(to: textField, alignment: .physicalRight)
        textField.compositionActive = true
        BidiUIKit.apply(to: textField, alignment: .physicalLeft)
        BidiUIKit.restore(textField)
        XCTAssertEqual(textField.textAlignment, .right)
        textField.compositionActive = false
        center.post(name: UITextField.textDidEndEditingNotification, object: textField)
        XCTAssertEqual(textField.textAlignment, .center)
    }

    @MainActor
    func testDeferredRequestDoesNotRetainTheControl() {
        weak var released: UITextView?
        autoreleasepool {
            let textView = CompositionTextView()
            textView.text = rtl
            textView.compositionActive = true
            BidiUIKit.apply(to: textView)
            released = textView
        }
        XCTAssertNil(released)
    }

    @MainActor
    func testMarkedTextDefersRestoreWithoutDiscardingManagedState() throws {
        let textView = CompositionTextView()
        textView.text = rtl
        textView.textAlignment = .center
        BidiUIKit.apply(to: textView, alignment: .physicalLeft)
        textView.selectedRange = NSRange(location: 5, length: 3)
        let viewSource = NSAttributedString(
            attributedString: try XCTUnwrap(textView.attributedText)
        )
        let viewDirection = textView.baseWritingDirection(
            for: textView.beginningOfDocument, in: .forward
        )
        textView.compositionActive = true
        XCTAssertNotNil(textView.markedTextRange)

        BidiUIKit.restore(textView)

        XCTAssertEqual(textView.textAlignment, .left)
        XCTAssertEqual(textView.selectedRange, NSRange(location: 5, length: 3))
        XCTAssertEqual(textView.baseWritingDirection(
            for: textView.beginningOfDocument, in: .forward
        ), viewDirection)
        XCTAssertTrue(try XCTUnwrap(textView.attributedText).isEqual(to: viewSource))

        textView.compositionActive = false
        BidiUIKit.restore(textView)
        XCTAssertEqual(textView.textAlignment, .center)

        let textField = CompositionTextField()
        textField.text = rtl
        textField.textAlignment = .center
        BidiUIKit.apply(to: textField, alignment: .physicalLeft)
        let caret = try XCTUnwrap(textField.position(
            from: textField.beginningOfDocument, offset: 5
        ))
        let fieldSelection = try XCTUnwrap(textField.textRange(from: caret, to: caret))
        textField.selectedTextRange = fieldSelection
        let fieldDirection = textField.baseWritingDirection(
            for: textField.beginningOfDocument, in: .forward
        )
        textField.compositionActive = true
        XCTAssertNotNil(textField.markedTextRange)

        BidiUIKit.restore(textField)

        XCTAssertEqual(textField.text, rtl)
        XCTAssertEqual(textField.textAlignment, .left)
        XCTAssertEqual(textField.selectedTextRange, fieldSelection)
        XCTAssertEqual(textField.baseWritingDirection(
            for: textField.beginningOfDocument, in: .forward
        ), fieldDirection)

        textField.compositionActive = false
        BidiUIKit.restore(textField)
        XCTAssertEqual(textField.textAlignment, .center)
    }

    @MainActor
    func testMarkedTextDefersPureLTRCleanupForBothInputTypes() throws {
        let textView = CompositionTextView()
        textView.text = rtl
        textView.textAlignment = .center
        BidiUIKit.apply(to: textView, alignment: .physicalLeft)
        textView.text = ltr
        textView.selectedRange = NSRange(location: 5, length: 3)
        let viewSource = NSAttributedString(
            attributedString: try XCTUnwrap(textView.attributedText)
        )
        textView.compositionActive = true
        XCTAssertNotNil(textView.markedTextRange)

        let viewAnalysis = BidiUIKit.apply(to: textView)

        XCTAssertFalse(viewAnalysis.interventionRequired)
        XCTAssertEqual(textView.textAlignment, .left)
        XCTAssertEqual(textView.selectedRange, NSRange(location: 5, length: 3))
        XCTAssertTrue(try XCTUnwrap(textView.attributedText).isEqual(to: viewSource))

        textView.compositionActive = false
        BidiUIKit.apply(to: textView)
        XCTAssertEqual(textView.textAlignment, .center)
        XCTAssertEqual(textView.text, ltr)

        let textField = CompositionTextField()
        textField.text = rtl
        textField.textAlignment = .center
        BidiUIKit.apply(to: textField, alignment: .physicalLeft)
        textField.text = ltr
        let caret = try XCTUnwrap(textField.position(
            from: textField.beginningOfDocument, offset: 5
        ))
        let fieldSelection = try XCTUnwrap(textField.textRange(from: caret, to: caret))
        textField.selectedTextRange = fieldSelection
        textField.compositionActive = true
        XCTAssertNotNil(textField.markedTextRange)

        let fieldAnalysis = BidiUIKit.apply(to: textField)

        XCTAssertFalse(fieldAnalysis.interventionRequired)
        XCTAssertEqual(textField.textAlignment, .left)
        XCTAssertEqual(textField.selectedTextRange, fieldSelection)

        textField.compositionActive = false
        BidiUIKit.apply(to: textField)
        XCTAssertEqual(textField.textAlignment, .center)
        XCTAssertEqual(textField.text, ltr)
    }

    @MainActor
    func testPureLTRTextInputLeavesDistinctParagraphStateUntouched() throws {
        let textView = UITextView()
        let attributed = NSMutableAttributedString(string: "First\nSecond")
        let firstParagraph = NSMutableParagraphStyle()
        firstParagraph.alignment = .center
        firstParagraph.baseWritingDirection = .leftToRight
        let secondParagraph = NSMutableParagraphStyle()
        secondParagraph.alignment = .justified
        secondParagraph.baseWritingDirection = .rightToLeft
        attributed.addAttribute(
            .paragraphStyle,
            value: firstParagraph,
            range: NSRange(location: 0, length: 6)
        )
        attributed.addAttribute(
            .paragraphStyle,
            value: secondParagraph,
            range: NSRange(location: 6, length: 6)
        )
        textView.attributedText = attributed
        textView.textAlignment = .center
        textView.selectedRange = NSRange(location: 7, length: 2)
        let authored = NSAttributedString(
            attributedString: try XCTUnwrap(textView.attributedText)
        )

        let analysis = BidiUIKit.apply(to: textView, alignment: .physicalRight)

        XCTAssertFalse(analysis.interventionRequired)
        XCTAssertEqual(textView.textAlignment, .center)
        XCTAssertEqual(textView.selectedRange, NSRange(location: 7, length: 2))
        let rendered = try XCTUnwrap(textView.attributedText)
        XCTAssertTrue(rendered.isEqual(to: authored))
    }

    @MainActor
    func testUIKitTextInputAdoptsHostPropertiesWhileManaged() throws {
        let textView = UITextView()
        textView.text = rtl
        textView.textAlignment = .left
        BidiUIKit.apply(to: textView, alignment: .contentStart)
        XCTAssertEqual(textView.textAlignment, .right)
        let managedDirection = textView.baseWritingDirection(
            for: textView.beginningOfDocument,
            in: .forward
        )
        XCTAssertEqual(managedDirection, .rightToLeft)

        textView.textAlignment = .center
        let end = try XCTUnwrap(
            textView.position(
                from: textView.beginningOfDocument,
                offset: (rtl as NSString).length
            )
        )
        let range = try XCTUnwrap(
            textView.textRange(from: textView.beginningOfDocument, to: end)
        )
        textView.setBaseWritingDirection(.leftToRight, for: range)
        let authoredDirection = textView.baseWritingDirection(
            for: textView.beginningOfDocument,
            in: .forward
        )
        XCTAssertEqual(authoredDirection, .leftToRight)
        XCTAssertNotEqual(authoredDirection, managedDirection)
        BidiUIKit.apply(to: textView, alignment: .preserve)
        XCTAssertEqual(textView.textAlignment, .center)
        XCTAssertEqual(
            textView.baseWritingDirection(for: textView.beginningOfDocument, in: .forward),
            managedDirection
        )

        textView.text = ltr
        BidiUIKit.apply(to: textView)
        XCTAssertEqual(textView.textAlignment, .center)
        XCTAssertEqual(
            textView.baseWritingDirection(for: textView.beginningOfDocument, in: .forward),
            authoredDirection
        )
    }
}
#endif
