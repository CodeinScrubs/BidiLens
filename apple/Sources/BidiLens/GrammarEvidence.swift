/// Evidence that a mixed block is written in an RTL language although its LTR
/// letters outnumber the RTL ones. Mirrors packages/core/src/grammar.ts.
struct GrammarEvidence {
    /// Longer than every listed word, so a word at the limit never matches.
    private static let maximumWordLength = 16
    private var word: [UnicodeScalar] = []
    private var rtl = 0
    private var ltr = 0
    private var script: BidiDirection = .neutral
    private var afterLTR = false
    private var attached = false
    private var pendingLink = false
    private var quote: UInt32 = 0
    /// Evidence inside an open single quote, which may be a stray apostrophe.
    private var heldRTL = 0
    private var heldLTR = 0
    private var closing = false
    private var previous: UInt32 = 0
    private var joined = false

    static func hasRTLGrammar(_ text: String, technical: [TechnicalTokenRange]) -> Bool {
        var evidence = GrammarEvidence()
        var index = 0
        var range = 0
        for scalar in text.unicodeScalars {
            while range < technical.count, index >= technical[range].utf16Range.upperBound { range += 1 }
            let opaque = range < technical.count && index >= technical[range].utf16Range.lowerBound
            evidence.push(scalar, opaque: opaque)
            index += scalar.value > 0xffff ? 2 : 1
        }
        evidence.endWord()
        // An unclosed single quote was an apostrophe, so what it held is prose.
        let held = evidence.closing ? 0 : evidence.heldRTL - evidence.heldLTR
        return evidence.rtl - evidence.ltr + held > 0
    }

    /// An opaque scalar belongs to a URL, formula, or other technical token.
    private mutating func push(_ scalar: UnicodeScalar, opaque: Bool) {
        let before = previous
        previous = scalar.value
        switch scalar.value {
        // Vowel points, tatweel and ZWJ do not change which word is written.
        case 0x0640, 0x0670, 0x200d, 0x064b...0x065f, 0x0591...0x05bd:
            return
        case 0x200c:
            if script == .rightToLeft { append(scalar) }
            return
        default:
            break
        }
        var direction = UnicodeClassifier.classifyNatural(scalar.value)
        if closing {
            closing = false
            if direction == .neutral { closeQuote() }
        }
        if direction == .neutral {
            boundary(scalar.value, before: before)
            return
        }
        // Its letters stand for one foreign word, whatever script they are in.
        if opaque { direction = .leftToRight }
        if direction != script {
            let touches = direction == .rightToLeft && script == .leftToRight
            endWord()
            script = direction
            attached = touches
            joined = Self.joinsBefore(before)
            if direction == .leftToRight, pendingLink {
                count(.rightToLeft)
                pendingLink = false
            }
        }
        if opaque { joined = true }
        switch scalar.value {
        case 0x064a, 0x0649: append("\u{06cc}")
        case 0x0643: append("\u{06a9}")
        default: append(scalar)
        }
    }

    private mutating func append(_ scalar: UnicodeScalar) {
        if word.count < Self.maximumWordLength { word.append(scalar) }
    }

    /// `a` in `x.test/a`, `to` in `path_to`: part of a token, not of a sentence.
    private static func joinsBefore(_ value: UInt32) -> Bool {
        joinsAfter(value) || value == 0x2e || value == 0x3f || value == 0x25
    }

    private static func joinsAfter(_ value: UInt32) -> Bool {
        switch value {
        // Digits and / \ _ @ = & # $ -
        case 0x30...0x39, 0x2f, 0x5c, 0x5f, 0x40, 0x3d, 0x26, 0x23, 0x24, 0x2d: return true
        default: return false
        }
    }

    private var isSingleQuote: Bool { quote == 0x27 || quote == 0x2019 }

    private var quoted: Bool { quote != 0 && !isSingleQuote }

    private mutating func count(_ direction: BidiDirection) {
        switch (isSingleQuote, direction == .rightToLeft) {
        case (true, true): heldRTL += 1
        case (true, false): heldLTR += 1
        case (false, true): rtl += 1
        case (false, false): ltr += 1
        }
    }

    private mutating func closeQuote() {
        quote = 0
        heldRTL = 0
        heldLTR = 0
    }

    /// Reports whether a letter with its marks, or a digit, ends here.
    private static func endsWord(_ value: UInt32) -> Bool {
        switch value {
        case 0x30...0x39, 0x0660...0x0669, 0x06f0...0x06f9,
             0x0640, 0x0670, 0x200d, 0x064b...0x065f, 0x0591...0x05bd: return true
        default: return UnicodeClassifier.classifyNatural(value) != .neutral
        }
    }

    private static func closingQuote(_ value: UInt32, before: UInt32) -> UInt32 {
        switch value {
        // Also written inside words: `don't`, and Hebrew abbreviations.
        case 0x22, 0x27: return endsWord(before) ? 0 : value
        case 0x60: return value
        case 0x201c: return 0x201d
        case 0x2018: return 0x2019
        case 0xab: return 0xbb
        default: return 0
        }
    }

    private mutating func boundary(_ value: UInt32, before: UInt32) {
        if Self.joinsAfter(value) { joined = true }
        endWord()
        let opened = quote == 0 ? Self.closingQuote(value, before: before) : 0
        switch value {
        case 0x0a, 0x0d, 0x85, 0x1c, 0x1d, 0x1e, 0x2029:
            rtl += heldRTL
            ltr += heldLTR
            closeQuote()
            afterLTR = false
            pendingLink = false
        case _ where quote != 0 && value == quote:
            // An apostrophe does not close: `don’t` goes on with a letter.
            if isSingleQuote { closing = true } else { closeQuote() }
        case _ where quoted:
            break
        case _ where opened != 0:
            quote = opened
        case 0x2e, 0x3a, 0x3b, 0x21, 0x3f, 0x061b, 0x061f, 0x06d4, 0x2013, 0x2014:
            afterLTR = false
            pendingLink = false
        default:
            break
        }
    }

    private func ltrWordCounts(_ current: String) -> Bool {
        guard !quoted, !joined, current != "A", let first = word.first else { return false }
        guard (0x41...0x5a).contains(first.value), let lower = UnicodeScalar(first.value + 32) else {
            return GrammarWords.ltrFunction.contains(current)
        }
        var scalars = String.UnicodeScalarView()
        scalars.append(lower)
        scalars.append(contentsOf: word.dropFirst())
        return GrammarWords.ltrFunction.contains(String(scalars))
    }

    private func rtlWordCounts(_ current: String) -> Bool {
        guard !quoted else { return false }
        let values = word.map(\.value)
        let isVerb = (values.starts(with: [0x0646, 0x0645, 0x06cc, 0x200c]) && values.count > 4)
            || (values.starts(with: [0x0645, 0x06cc, 0x200c]) && values.count > 3)
        return isVerb
            || GrammarWords.rtlClause.contains(current)
            || (afterLTR && GrammarWords.rtlLink.contains(current))
            || (attached && GrammarWords.rtlSuffix.contains(current))
    }

    private mutating func endWord() {
        guard script != .neutral else { return }
        var scalars = String.UnicodeScalarView()
        scalars.append(contentsOf: word)
        let current = String(scalars)
        if script == .leftToRight {
            if ltrWordCounts(current) { count(.leftToRight) }
            afterLTR = true
        } else {
            let counts = rtlWordCounts(current)
            if counts { count(.rightToLeft) }
            pendingLink = !counts && !quoted && GrammarWords.rtlLink.contains(current)
            afterLTR = false
        }
        word.removeAll(keepingCapacity: true)
        script = .neutral
        attached = false
    }
}
