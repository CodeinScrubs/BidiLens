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
    private var previous: UInt32 = 0
    private var joined = false

    static func hasRTLGrammar(_ text: String) -> Bool {
        var evidence = GrammarEvidence()
        for scalar in text.unicodeScalars { evidence.push(scalar) }
        evidence.endWord()
        return evidence.rtl > evidence.ltr
    }

    private mutating func push(_ scalar: UnicodeScalar) {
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
        let direction = UnicodeClassifier.classifyNatural(scalar.value)
        if direction == .neutral {
            boundary(scalar.value)
            return
        }
        if direction != script {
            let touches = direction == .rightToLeft && script == .leftToRight
            endWord()
            script = direction
            attached = touches
            joined = Self.joinsBefore(before)
            if direction == .leftToRight, pendingLink {
                rtl += 1
                pendingLink = false
            }
        }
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

    private mutating func boundary(_ value: UInt32) {
        if Self.joinsAfter(value) { joined = true }
        endWord()
        switch value {
        case 0x0a, 0x0d, 0x85, 0x1c, 0x1d, 0x1e, 0x2029:
            quote = 0
            afterLTR = false
            pendingLink = false
        case _ where quote != 0:
            if value == quote { quote = 0 }
        case 0x22, 0x60:
            quote = value
        case 0x201c:
            quote = 0x201d
        case 0xab:
            quote = 0xbb
        case 0x2e, 0x3a, 0x3b, 0x21, 0x3f, 0x061b, 0x061f, 0x06d4, 0x2013, 0x2014:
            afterLTR = false
            pendingLink = false
        default:
            break
        }
    }

    private func ltrWordCounts(_ current: String) -> Bool {
        guard quote == 0, !joined, current != "A", let first = word.first else { return false }
        guard (0x41...0x5a).contains(first.value), let lower = UnicodeScalar(first.value + 32) else {
            return GrammarWords.ltrFunction.contains(current)
        }
        var scalars = String.UnicodeScalarView()
        scalars.append(lower)
        scalars.append(contentsOf: word.dropFirst())
        return GrammarWords.ltrFunction.contains(String(scalars))
    }

    private func rtlWordCounts(_ current: String) -> Bool {
        guard quote == 0 else { return false }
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
            if ltrWordCounts(current) { ltr += 1 }
            afterLTR = true
        } else {
            let counts = rtlWordCounts(current)
            if counts { rtl += 1 }
            pendingLink = !counts && quote == 0 && GrammarWords.rtlLink.contains(current)
            afterLTR = false
        }
        word.removeAll(keepingCapacity: true)
        script = .neutral
        attached = false
    }
}
