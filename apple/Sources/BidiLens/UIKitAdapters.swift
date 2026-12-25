#if canImport(UIKit)
import UIKit
import ObjectiveC

private var labelStateKey: UInt8 = 0
private var textViewStateKey: UInt8 = 0
private var textFieldStateKey: UInt8 = 0
private var deferredInputKey: UInt8 = 0

public enum BidiUIKit {
    private struct ParagraphState {
        let range: NSRange
        let direction: NSWritingDirection
        let alignment: NSTextAlignment
    }

    private final class LabelState: NSObject {
        let alignment: NSTextAlignment
        let source: String
        let paragraphs: [ParagraphState]
        var renderedAlignment: NSTextAlignment?
        var renderedDirection: NSWritingDirection?

        init(_ label: UILabel, source: String) {
            alignment = label.textAlignment
            self.source = source
            let attributed = label.attributedText ?? NSAttributedString(string: source)
            paragraphs = BidiUIKit.paragraphStates(attributed)
        }
    }

    private final class InputState: NSObject {
        var alignment: NSTextAlignment
        var direction: NSWritingDirection
        var renderedAlignment: NSTextAlignment?
        var renderedDirection: NSWritingDirection?
        var renderedSource: String?

        init(alignment: NSTextAlignment, direction: NSWritingDirection) {
            self.alignment = alignment
            self.direction = direction
        }
    }

    /// Holds the latest request made while an input has marked text and runs it
    /// once composition ends. The control owns this object, so both callbacks
    /// hold the control weakly.
    private final class DeferredInput: NSObject {
        private let isComposing: () -> Bool
        private let replay: () -> Void

        init(
            _ input: UIView,
            notifications: [Notification.Name],
            isComposing: @escaping () -> Bool,
            replay: @escaping () -> Void
        ) {
            self.isComposing = isComposing
            self.replay = replay
            super.init()
            for name in notifications {
                NotificationCenter.default.addObserver(
                    self, selector: #selector(inputChanged), name: name, object: input
                )
            }
        }

        @objc private func inputChanged() {
            if !isComposing() { replay() }
        }
    }

    private static func deferRequest(_ input: UITextView, replay: @escaping (UITextView) -> Void) {
        let request = DeferredInput(
            input,
            notifications: [UITextView.textDidChangeNotification, UITextView.textDidEndEditingNotification],
            isComposing: { [weak input] in input?.markedTextRange != nil },
            replay: { [weak input] in if let input { replay(input) } }
        )
        objc_setAssociatedObject(input, &deferredInputKey, request, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    }

    private static func deferRequest(_ input: UITextField, replay: @escaping (UITextField) -> Void) {
        let request = DeferredInput(
            input,
            notifications: [UITextField.textDidChangeNotification, UITextField.textDidEndEditingNotification],
            isComposing: { [weak input] in input?.markedTextRange != nil },
            replay: { [weak input] in if let input { replay(input) } }
        )
        objc_setAssociatedObject(input, &deferredInputKey, request, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    }

    private static func cancelDeferredRequest(_ input: UIView) {
        objc_setAssociatedObject(input, &deferredInputKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
    }

    /// Applies direction and alignment without changing `label.text`.
    @discardableResult
    public static func apply(
        to label: UILabel,
        options: BidiOptions = BidiOptions(),
        alignment: BidiAlignment = .contentStart
    ) -> BidiAnalysis {
        let source = label.text ?? label.attributedText?.string ?? ""
        let analysis = BidiAnalyzer.analyze(source, options: options)
        var state = objc_getAssociatedObject(label, &labelStateKey) as? LabelState
        if state != nil {
            // Reconcile scalar and paragraph ownership independently before
            // capturing a new source. Never restore an old string or its ranges.
            restore(label)
            state = nil
        }
        if !analysis.interventionRequired {
            restore(label)
            return analysis
        }
        if state == nil {
            state = LabelState(label, source: source)
            objc_setAssociatedObject(
                label,
                &labelStateKey,
                state,
                .OBJC_ASSOCIATION_RETAIN_NONATOMIC
            )
        }

        label.textAlignment = uiAlignment(
            alignment,
            direction: analysis.resolvedDirection,
            original: state?.alignment ?? label.textAlignment
        )
        let rendered = paragraphAttributedText(
            label.attributedText ?? NSAttributedString(string: source),
            source: source,
            direction: analysis.resolvedDirection,
            alignment: label.textAlignment
        )
        label.attributedText = rendered
        state?.renderedAlignment = label.textAlignment
        state?.renderedDirection = writingDirection(analysis.resolvedDirection)
        return analysis
    }

    /// Restores the label properties captured before BidiLens first intervened.
    public static func restore(_ label: UILabel) {
        guard let state = objc_getAssociatedObject(label, &labelStateKey) as? LabelState else {
            return
        }
        defer {
            objc_setAssociatedObject(label, &labelStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        }
        let currentAlignment = label.textAlignment
        let alignmentOwned = currentAlignment == state.renderedAlignment
        var restored: NSAttributedString?
        if let current = label.attributedText {
            // UIKit can carry paragraph properties into a replacement string.
            // Never reuse the old source's ranges: reset only still-owned
            // values over current ranges. A mixed old baseline has no mapping
            // onto new paragraphs, so its replacement direction is natural.
            let firstDirection = state.paragraphs.first?.direction ?? .natural
            let replacementDirection = state.paragraphs.allSatisfy {
                $0.direction == firstDirection
            } ? firstDirection : .natural
            let paragraphs = current.string == state.source ? state.paragraphs : [
                ParagraphState(
                    range: NSRange(location: 0, length: current.length),
                    direction: replacementDirection,
                    alignment: state.alignment
                )
            ]
            restored = restoringParagraphState(
                current, from: paragraphs,
                renderedDirection: state.renderedDirection,
                renderedAlignment: state.renderedAlignment
            )
        }
        // UILabel's scalar setter applies alignment to all attributed text.
        // Install the preserved per-paragraph styles after that setter, so a
        // host's independently edited paragraph alignment is not flattened.
        label.textAlignment = alignmentOwned ? state.alignment : currentAlignment
        if let restored { label.attributedText = restored }
    }


    /// Uses UITextInput's native paragraph direction API and preserves selection.
    /// During marked-text composition this only returns analysis. The latest
    /// request then runs on the current text at the first change or end-editing
    /// notification after composition ends.
    @discardableResult
    public static func apply(
        to textView: UITextView,
        options: BidiOptions = BidiOptions(),
        alignment: BidiAlignment = .contentStart
    ) -> BidiAnalysis {
        let source = textView.text ?? ""
        let analysis = BidiAnalyzer.analyze(source, options: options)
        guard textView.markedTextRange == nil else {
            deferRequest(textView) { apply(to: $0, options: options, alignment: alignment) }
            return analysis
        }
        cancelDeferredRequest(textView)
        let selection = textView.selectedRange
        if !analysis.interventionRequired {
            restore(textView)
            return analysis
        }
        let state = inputState(
            textView,
            key: &textViewStateKey,
            alignment: textView.textAlignment,
            source: source
        )

        textView.textAlignment = uiAlignment(
            alignment,
            direction: analysis.resolvedDirection,
            original: state.alignment
        )
        let start = textView.beginningOfDocument
        if let end = textView.position(from: start, offset: (source as NSString).length),
           let range = textView.textRange(from: start, to: end) {
            textView.setBaseWritingDirection(
                writingDirection(analysis.resolvedDirection),
                for: range
            )
        }
        textView.selectedRange = selection
        markInputRendered(
            textView,
            state: state,
            alignment: textView.textAlignment,
            source: source
        )
        return analysis
    }

    /// Restores authored input properties and ends the managed session.
    /// Call before an intentional same-value property ownership handoff.
    /// Marked-text composition defers restoration without discarding state. It
    /// runs after composition ends unless a later `apply` replaces it.
    public static func restore(_ textView: UITextView) {
        guard textView.markedTextRange == nil else {
            deferRequest(textView) { restore($0) }
            return
        }
        cancelDeferredRequest(textView)
        guard let state = objc_getAssociatedObject(
            textView,
            &textViewStateKey
        ) as? InputState else { return }
        let selection = textView.selectedRange
        let source = textView.text ?? ""
        reconcileInputState(
            textView,
            state: state,
            alignment: textView.textAlignment,
            source: source
        )
        textView.textAlignment = state.alignment
        setWritingDirection(state.direction, on: textView, source: source)
        textView.selectedRange = selection
        objc_setAssociatedObject(
            textView,
            &textViewStateKey,
            nil,
            .OBJC_ASSOCIATION_RETAIN_NONATOMIC
        )
    }

    /// Applies input direction and alignment without changing text or selection.
    /// During marked-text composition this only returns analysis. The latest
    /// request then runs on the current text at the first change or end-editing
    /// notification after composition ends.
    @discardableResult
    public static func apply(
        to textField: UITextField,
        options: BidiOptions = BidiOptions(),
        alignment: BidiAlignment = .contentStart
    ) -> BidiAnalysis {
        let source = textField.text ?? ""
        let analysis = BidiAnalyzer.analyze(source, options: options)
        guard textField.markedTextRange == nil else {
            deferRequest(textField) { apply(to: $0, options: options, alignment: alignment) }
            return analysis
        }
        cancelDeferredRequest(textField)
        let selection = textField.selectedTextRange
        if !analysis.interventionRequired {
            restore(textField)
            return analysis
        }
        let state = inputState(
            textField,
            key: &textFieldStateKey,
            alignment: textField.textAlignment,
            source: source
        )

        textField.textAlignment = uiAlignment(
            alignment,
            direction: analysis.resolvedDirection,
            original: state.alignment
        )
        let start = textField.beginningOfDocument
        if let end = textField.position(from: start, offset: (source as NSString).length),
           let range = textField.textRange(from: start, to: end) {
            textField.setBaseWritingDirection(
                writingDirection(analysis.resolvedDirection),
                for: range
            )
        }
        textField.selectedTextRange = selection
        markInputRendered(
            textField,
            state: state,
            alignment: textField.textAlignment,
            source: source
        )
        return analysis
    }

    /// Restores authored input properties and ends the managed session.
    /// Call before an intentional same-value property ownership handoff.
    /// Marked-text composition defers restoration without discarding state. It
    /// runs after composition ends unless a later `apply` replaces it.
    public static func restore(_ textField: UITextField) {
        guard textField.markedTextRange == nil else {
            deferRequest(textField) { restore($0) }
            return
        }
        cancelDeferredRequest(textField)
        guard let state = objc_getAssociatedObject(
            textField,
            &textFieldStateKey
        ) as? InputState else { return }
        let selection = textField.selectedTextRange
        let source = textField.text ?? ""
        reconcileInputState(
            textField,
            state: state,
            alignment: textField.textAlignment,
            source: source
        )
        textField.textAlignment = state.alignment
        setWritingDirection(state.direction, on: textField, source: source)
        textField.selectedTextRange = selection
        objc_setAssociatedObject(
            textField,
            &textFieldStateKey,
            nil,
            .OBJC_ASSOCIATION_RETAIN_NONATOMIC
        )
    }

    private static func inputState(
        _ input: UITextInput,
        key: UnsafeRawPointer,
        alignment: NSTextAlignment,
        source: String
    ) -> InputState {
        if let state = objc_getAssociatedObject(input, key) as? InputState {
            reconcileInputState(input, state: state, alignment: alignment, source: source)
            return state
        }
        let start = input.beginningOfDocument
        let state = InputState(
            alignment: alignment,
            direction: input.baseWritingDirection(for: start, in: .forward)
        )
        objc_setAssociatedObject(input, key, state, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return state
    }

    private static func reconcileInputState(
        _ input: UITextInput,
        state: InputState,
        alignment: NSTextAlignment,
        source: String
    ) {
        if let renderedAlignment = state.renderedAlignment,
           alignment != renderedAlignment {
            state.alignment = alignment
        }
        let currentDirection = input.baseWritingDirection(
            for: input.beginningOfDocument,
            in: .forward
        )
        // UITextInput direction is position/content-sensitive. A changed source
        // can therefore alter the reported value without an authored property
        // handoff, so only reconcile it within the source we rendered.
        if state.renderedSource == source,
           let renderedDirection = state.renderedDirection,
           currentDirection != renderedDirection {
            state.direction = currentDirection
        }
    }

    private static func markInputRendered(
        _ input: UITextInput,
        state: InputState,
        alignment: NSTextAlignment,
        source: String
    ) {
        state.renderedAlignment = alignment
        state.renderedDirection = input.baseWritingDirection(
            for: input.beginningOfDocument,
            in: .forward
        )
        state.renderedSource = source
    }

    private static func setWritingDirection(
        _ direction: NSWritingDirection,
        on input: UITextInput,
        source: String
    ) {
        let start = input.beginningOfDocument
        if let end = input.position(from: start, offset: (source as NSString).length),
           let range = input.textRange(from: start, to: end) {
            input.setBaseWritingDirection(direction, for: range)
        }
    }

    private static func writingDirection(_ direction: BidiDirection) -> NSWritingDirection {
        direction == .rightToLeft ? .rightToLeft : .leftToRight
    }

    private static func uiAlignment(
        _ alignment: BidiAlignment,
        direction: BidiDirection,
        original: NSTextAlignment
    ) -> NSTextAlignment {
        switch alignment {
        case .preserve: return original
        case .contentStart: return direction == .rightToLeft ? .right : .left
        case .physicalLeft: return .left
        case .physicalRight: return .right
        case .center: return .center
        case .justified: return .justified
        }
    }

    private static func paragraphStates(
        _ attributed: NSAttributedString
    ) -> [ParagraphState] {
        guard attributed.length > 0 else { return [] }
        var states: [ParagraphState] = []
        attributed.enumerateAttribute(
            .paragraphStyle,
            in: NSRange(location: 0, length: attributed.length)
        ) { value, range, _ in
            let paragraph = value as? NSParagraphStyle
            states.append(
                ParagraphState(
                    range: range,
                    direction: paragraph?.baseWritingDirection ?? .natural,
                    alignment: paragraph?.alignment ?? .natural
                )
            )
        }
        return states
    }

    private static func restoringParagraphState(
        _ attributed: NSAttributedString,
        from states: [ParagraphState],
        renderedDirection: NSWritingDirection?,
        renderedAlignment: NSTextAlignment?
    ) -> NSAttributedString {
        let restored = NSMutableAttributedString(attributedString: attributed)
        for state in states where NSMaxRange(state.range) <= restored.length {
            var updates: [(NSRange, NSMutableParagraphStyle)] = []
            restored.enumerateAttribute(.paragraphStyle, in: state.range) { value, range, _ in
                let paragraph = ((value as? NSParagraphStyle)?.mutableCopy()
                    as? NSMutableParagraphStyle) ?? NSMutableParagraphStyle()
                if paragraph.baseWritingDirection == renderedDirection {
                    paragraph.baseWritingDirection = state.direction
                }
                if paragraph.alignment == renderedAlignment {
                    paragraph.alignment = state.alignment
                }
                updates.append((range, paragraph))
            }
            for (range, paragraph) in updates {
                restored.addAttribute(.paragraphStyle, value: paragraph, range: range)
            }
        }
        return restored
    }

    private static func paragraphAttributedText(
        _ base: NSAttributedString,
        source: String,
        direction: BidiDirection,
        alignment: NSTextAlignment
    ) -> NSAttributedString {
        let attributed = NSMutableAttributedString(
            attributedString: base.string == source ? base : NSAttributedString(string: source)
        )
        let fullRange = NSRange(location: 0, length: attributed.length)
        if fullRange.length == 0 { return attributed }
        var updates: [(NSRange, NSMutableParagraphStyle)] = []
        attributed.enumerateAttribute(.paragraphStyle, in: fullRange) { value, range, _ in
            let paragraph = ((value as? NSParagraphStyle)?.mutableCopy() as? NSMutableParagraphStyle)
                ?? NSMutableParagraphStyle()
            paragraph.baseWritingDirection = writingDirection(direction)
            paragraph.alignment = alignment
            updates.append((range, paragraph))
        }
        if updates.isEmpty {
            let paragraph = NSMutableParagraphStyle()
            paragraph.baseWritingDirection = writingDirection(direction)
            paragraph.alignment = alignment
            updates.append((fullRange, paragraph))
        }
        for (range, paragraph) in updates {
            attributed.addAttribute(.paragraphStyle, value: paragraph, range: range)
        }
        return attributed
    }
}
#endif
