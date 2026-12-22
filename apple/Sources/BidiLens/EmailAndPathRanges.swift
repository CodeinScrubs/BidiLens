import Foundation

/// Email addresses and relative paths. Each lexical run is read once: a greedy
/// pattern that fails at a missing `@` or path separator restarts at every word,
/// which is quadratic on `a-a-a-`.
enum EmailAndPathRanges {
    static func add(_ text: String, to ranges: inout [TechnicalTokenRange]) {
        let units = Array(text.utf16)
        func append(_ range: Range<Int>, _ kind: TechnicalTokenKind) {
            ranges.append(TechnicalTokenRange(
                text: UnicodeClassifier.substring(text, utf16Range: range),
                utf16Range: range,
                kind: kind
            ))
        }
        forEachRun(units, where: { isEmailLocal($0) || $0 == at }) { run in
            addEmails(units, run) { append($0, .email) }
        }
        forEachRun(units, where: isPathCharacter) { run in
            // An empty segment (`a//b`) separates two paths.
            var start = run.lowerBound
            for index in run where isSeparator(units[index]) {
                if index == start || isSeparator(units[index - 1]) {
                    if let path = trimmedPath(units, start..<index) { append(path, .path) }
                    start = index + 1
                }
            }
            if let path = trimmedPath(units, start..<run.upperBound) { append(path, .path) }
        }
    }

    private static let at: UInt16 = 0x40
    private static let dot: UInt16 = 0x2e
    private static let hyphen: UInt16 = 0x2d

    private static func isLetter(_ unit: UInt16) -> Bool {
        (0x41...0x5a).contains(unit) || (0x61...0x7a).contains(unit)
    }

    private static func isDigit(_ unit: UInt16) -> Bool { (0x30...0x39).contains(unit) }

    private static func isWord(_ unit: UInt16) -> Bool { isLetter(unit) || isDigit(unit) || unit == 0x5f }

    /// Word characters and `.`, `%`, `+`, `-`.
    private static func isEmailLocal(_ unit: UInt16) -> Bool {
        isWord(unit) || unit == dot || unit == 0x25 || unit == 0x2b || unit == hyphen
    }

    private static func isEmailDomain(_ unit: UInt16) -> Bool {
        isLetter(unit) || isDigit(unit) || unit == dot || unit == hyphen
    }

    private static func isSeparator(_ unit: UInt16) -> Bool { unit == 0x2f || unit == 0x5c }

    private static func isPathCharacter(_ unit: UInt16) -> Bool {
        isWord(unit) || unit == dot || unit == hyphen || isSeparator(unit)
    }

    private static func forEachRun(
        _ units: [UInt16],
        where accepts: (UInt16) -> Bool,
        _ action: (Range<Int>) -> Void
    ) {
        var start = 0
        while start < units.count {
            guard accepts(units[start]) else {
                start += 1
                continue
            }
            var end = start + 1
            while end < units.count, accepts(units[end]) { end += 1 }
            action(start..<end)
            start = end
        }
    }

    private static func addEmails(_ units: [UInt16], _ run: Range<Int>, _ append: (Range<Int>) -> Void) {
        var localStart = run.lowerBound
        var index = run.lowerBound
        while index < run.upperBound {
            guard units[index] == at else {
                index += 1
                continue
            }
            while localStart < index,
                  !isWord(units[localStart]) || (localStart > 0 && isWord(units[localStart - 1])) {
                localStart += 1
            }
            var cursor = index + 1
            var lastDot = -1
            var candidate: Int?
            var alphabetic = false
            while cursor < run.upperBound, isEmailDomain(units[cursor]) {
                let unit = units[cursor]
                if unit == dot {
                    lastDot = cursor
                    alphabetic = true
                } else if !isLetter(unit) {
                    alphabetic = false
                }
                cursor += 1
                if alphabetic, lastDot > index + 1, cursor - lastDot > 2,
                   cursor == units.count || !isWord(units[cursor]) {
                    candidate = cursor
                }
            }
            if localStart < index, let end = candidate {
                append(localStart..<end)
                localStart = end
            } else {
                // A failed domain may start a later local part.
                localStart = index + 1
            }
            index = cursor
        }
    }

    private static func trimmedPath(_ units: [UInt16], _ range: Range<Int>) -> Range<Int>? {
        var start = range.lowerBound
        var end = range.upperBound
        while start < end, !isWord(units[start]) { start += 1 }
        while end > start, !isWord(units[end - 1]) { end -= 1 }
        return units[start..<end].contains(where: isSeparator) ? start..<end : nil
    }
}
