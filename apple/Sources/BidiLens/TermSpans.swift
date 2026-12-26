import Foundation

/// Keeps one visible term in one isolate: `5mg`, `C++`, `37.5°C`, `f(x)`.
/// Mirrors `terms.ts` in the web core. Every position is a scalar index.
enum TermSpans {
    typealias Item = UnicodeClassifier.Item

    private static func scalars(_ text: String) -> Set<UnicodeScalar> { Set(text.unicodeScalars) }

    private static let maximumDepth = 63
    private static let openers: [UnicodeScalar: UnicodeScalar] = [
        ")": "(", "]": "[", "}": "{", "\u{201D}": "\u{201C}",
    ]
    private static let openerSet = scalars("([{\u{201C}")
    /// Symbols that hold one unspaced term together. Commas and colons do not.
    private static let symbols = scalars(
        "-\u{2010}\u{2011}\u{2013}\u{2212}+=<>\u{2264}\u{2265}\u{2260}\u{2248}~\u{B1}\u{D7}\u{F7}*^/\\\u{B0}'\u{2019}"
            + "\u{2032}\u{2033}%\u{66A}\u{2030}_.\u{B7}#$\u{20AC}\u{A3}@&\u{AE}\u{2122}\u{2190}\u{2191}\u{2192}\u{2193}\u{2194}\u{21D2}"
    )
    private static let singleOperators = scalars(
        "+=<>\u{2264}\u{2265}\u{2260}\u{2248}~\u{B1}\u{D7}\u{F7}*^\u{2212}&"
            + "/\u{2190}\u{2192}\u{2194}\u{21D0}\u{21D2}\u{21D4}\u{27F5}\u{27F6}\u{27F9}"
    )
    /// Signs that may open a term before any word, and only before a number.
    private static let wordPrefix = scalars("#@$\u{20AC}\u{A3}.\u{B0}\u{2191}\u{2193}")
    private static let numberPrefix = scalars("\u{B1}~\u{2248}<>\u{2264}\u{2265}+\u{2212}-")
    /// Signs that also open a number after a space, as in `< 5 MB`.
    private static let spacedPrefix = scalars("\u{B1}~\u{2248}<>\u{2264}\u{2265}")
    private static let comparisons = scalars("=<>\u{2264}\u{2265}\u{2248}")
    /// How far to look around a spaced sign.
    private static let context = 24
    private static let suffix = scalars(
        "+\u{2212}\u{B0}\u{2032}\u{2033}%\u{66A}\u{2030}#\u{AE}\u{2122}$\u{20AC}\u{A3}\u{2191}\u{2193}"
    )

    /// Partner index of every bracket and quotation mark within a paragraph,
    /// or -1. Returns nil when the text has no pair.
    static func pairedMarks(_ items: [Item]) -> [Int]? {
        var partner: [Int]?
        func link(_ open: Int, _ close: Int) {
            if partner == nil { partner = Array(repeating: -1, count: items.count) }
            partner?[open] = close
            partner?[close] = open
        }
        var stack: [Int] = []
        var quote = -1
        for index in items.indices {
            let mark = items[index].scalar
            if isParagraphBreak(mark) {
                stack.removeAll()
                quote = -1
            } else if mark == "\"" {
                if quote >= 0 { link(quote, index) }
                quote = quote >= 0 ? -1 : index
            } else if openerSet.contains(mark) {
                if stack.count < maximumDepth { stack.append(index) }
            } else if let opener = openers[mark] {
                guard let depth = stack.lastIndex(where: { items[$0].scalar == opener }) else { continue }
                link(stack[depth], index)
                stack.removeSubrange(depth...)
            }
        }
        return partner
    }

    /// Start of the term that `start` belongs to, with a spaced sign such as `< 5`.
    static func termStart(_ items: [Item], _ start: Int, limit: Int) -> Int {
        let first = unspacedStart(items, start, limit: limit)
        var sign = first - 1
        while sign > limit, first - sign < 3, isSpace(items[sign].scalar) { sign -= 1 }
        guard sign != first - 1, sign >= limit, spacedPrefix.contains(items[sign].scalar),
              startsNumber(items, first) else { return first }
        if sign > 0 {
            let before = items[sign - 1].scalar
            let opens = before == "(" || before == "[" || before == "{" || before == ":"
            if !isSpace(before), !isParagraphBreak(before), !opens { return first }
        }
        // A Markdown quotation: `> 5 people`.
        return items[sign].scalar == ">" && opensParagraph(items, sign) ? first : sign
    }

    /// Takes in a bracket whose partner the term already holds, as in
    /// `(021) 1234567`, and an empty argument list, as in `API()`.
    static func includeBrackets(
        _ items: [Item], _ term: Range<Int>, pairs: [Int], from: Int, limit: Int
    ) -> Range<Int> {
        var start = term.lowerBound
        var end = term.upperBound
        if start > from, (start..<end).contains(pairs[start - 1]) { start -= 1 }
        if end < limit, (start..<end).contains(pairs[end]) { end += 1 }
        while end < limit, items[end].scalar == "(" || items[end].scalar == "[" {
            let close = pairs[end]
            if close < end || close >= limit || (end..<close).contains(where: { isLetter(items, $0) }) { break }
            end = close + 1
        }
        return start..<end
    }

    private static func unspacedStart(_ items: [Item], _ start: Int, limit: Int) -> Int {
        var first = start
        while first > limit, isTight(items, first - 1) { first -= 1 }
        // The previous isolate touches this one; joining them settles the gap.
        if first == start || (first == limit && limit > 0) { return start }
        if !isLetter(items, first - 1), opensTerm(items, first) { return first }
        while first < start, !isDigit(items, first) { first += 1 }
        if first == start { return start }
        var digits = first
        while digits < start, isDigit(items, digits) { digits += 1 }
        return digits == start - 1 && endsListMarker(items, digits) ? start : first
    }

    /// End of the unspaced term that `end` belongs to.
    static func termEnd(_ items: [Item], _ end: Int, limit: Int) -> Int {
        var last = end
        while last < limit, isTight(items, last) { last += 1 }
        if last == end || (last == limit && limit < items.count) { return end }
        while last > end {
            if isDigit(items, last - 1)
                || (suffix.contains(items[last - 1].scalar) && !isLetter(items, last)) { return last }
            last -= 1
        }
        return end
    }

    /// Reports whether the text between two LTR isolates is part of one expression.
    static func joinsTerms(_ items: [Item], _ start: Int, _ end: Int) -> Bool {
        var first = start
        var last = end
        while first < last, isBlank(items[first].scalar) { first += 1 }
        while last > first, isBlank(items[last - 1].scalar) { last -= 1 }
        if last - first == 1, singleOperators.contains(items[first].scalar) { return true }
        if last - first == 2 {
            switch (items[first].scalar, items[last - 1].scalar) {
            case ("=", "="), ("<", "="), (">", "="), ("!", "="), ("-", ">"), ("<", "-"), ("=", ">"),
                 ("&", "&"), ("|", "|"): return true
            default: break
            }
        }
        if last - first == 1, first > start, last < end {
            let mark = items[first].scalar
            if mark == "-" || mark == "\u{2013}" || mark == ":" { return joinsOperands(items, start, end, mark) }
        }
        // `example.com/path?x=1`
        if end - start == 1, items[start].scalar == "?" { return true }
        if first != start || last != end || start == end { return false }
        if end - start == 1, endsListMarker(items, start) { return false }
        return (start..<end).allSatisfy { isTight(items, $0) }
    }

    /// `3 - 4 = -1`, `16 - 32`, `5 : 1` and `x - 1`. A spaced hyphen or colon is
    /// also prose punctuation, so both sides must be numbers or one-letter names.
    private static func joinsOperands(_ items: [Item], _ start: Int, _ end: Int, _ mark: UnicodeScalar) -> Bool {
        let isRatio = mark == ":"
        guard isRatio ? isPlainDigit(items, end) : startsNumber(items, end) || isName(items, end) else { return false }
        if !isRatio, closesCall(items, start) { return true }
        var first = start
        while isDigit(items, first - 1) { first -= 1 }
        if first == start {
            if isRatio || !isName(items, start - 1) || isLetter(items, start - 2) || isDigit(items, start - 2) { return false }
            first -= 1
        }
        // `1 - 5 people` can be item 1 of a list; `3 - 4 = -1` cannot.
        return start - first > 3 || !opensParagraph(items, first) || isCompared(items, end)
    }

    /// A name of one letter, as in `x - 1`.
    private static func isName(_ items: [Item], _ index: Int) -> Bool {
        guard items.indices.contains(index) else { return false }
        let value = items[index].scalar.value
        return ((0x41...0x5a).contains(value) || (0x61...0x7a).contains(value))
            && !isLetter(items, index + 1) && !isDigit(items, index + 1)
    }

    /// The bracket before `end` closes an argument list, as in `f(x)`.
    private static func closesCall(_ items: [Item], _ end: Int) -> Bool {
        guard end > 1, items[end - 1].scalar == ")" else { return false }
        var open = end - 2
        while open > 0, end - open < context, items[open].scalar != "(", items[open].scalar != ")",
              !isSpace(items[open].scalar), !isParagraphBreak(items[open].scalar) { open -= 1 }
        return open > 0 && items[open].scalar == "(" && (isLetter(items, open - 1) || isDigit(items, open - 1))
    }

    /// An equals sign or comparison follows the operand at `index`.
    private static func isCompared(_ items: [Item], _ index: Int) -> Bool {
        let limit = min(items.count, index + context)
        var next = index
        while next < limit, !isSpace(items[next].scalar), !isParagraphBreak(items[next].scalar) {
            if comparisons.contains(items[next].scalar) { return true }
            next += 1
        }
        while next < limit, isSpace(items[next].scalar) { next += 1 }
        return next < limit && comparisons.contains(items[next].scalar)
    }

    /// Reports whether only blanks precede `index` in its paragraph.
    private static func opensParagraph(_ items: [Item], _ index: Int) -> Bool {
        var first = index
        while first > 0, isSpace(items[first - 1].scalar) { first -= 1 }
        return first == 0 || isParagraphBreak(items[first - 1].scalar)
    }

    /// `5`, `-5`, `$5` or `-$5`.
    private static func startsNumber(_ items: [Item], _ index: Int) -> Bool {
        var first = index
        if first < items.count, ["+", "-", "\u{2212}"].contains(items[first].scalar) { first += 1 }
        if first < items.count, ["$", "\u{20AC}", "\u{A3}"].contains(items[first].scalar) { first += 1 }
        return isPlainDigit(items, first)
    }

    private static func isPlainDigit(_ items: [Item], _ index: Int) -> Bool {
        guard items.indices.contains(index) else { return false }
        let value = items[index].scalar.value
        return (0x30...0x39).contains(value) || isRtlDigit(value)
    }

    /// Also a no-break space, unlike `isBlank`.
    private static func isSpace(_ scalar: UnicodeScalar) -> Bool {
        isBlank(scalar) || scalar == "\u{A0}" || scalar == "\u{202F}"
    }

    private static func isBlank(_ scalar: UnicodeScalar) -> Bool { scalar == " " || scalar == "\t" }

    private static func isParagraphBreak(_ scalar: UnicodeScalar) -> Bool {
        switch scalar.value {
        case 0x0a, 0x0d, 0x85, 0x1c...0x1e, 0x2029: return true
        default: return false
        }
    }

    private static func isRtlDigit(_ value: UInt32) -> Bool {
        (0x660...0x669).contains(value) || (0x6f0...0x6f9).contains(value)
    }

    /// Digits, vulgar fractions, superscripts and subscripts.
    private static func isDigit(_ items: [Item], _ index: Int) -> Bool {
        guard items.indices.contains(index) else { return false }
        let value = items[index].scalar.value
        switch value {
        case 0x30...0x39, 0xb2, 0xb3, 0xb9, 0xbc...0xbe, 0x2070...0x209c, 0x2150...0x215f: return true
        default: return isRtlDigit(value)
        }
    }

    /// `1,000` and `10:30` hold together; a comma or colon elsewhere separates.
    private static func isTight(_ items: [Item], _ index: Int) -> Bool {
        let scalar = items[index].scalar
        if symbols.contains(scalar) || isDigit(items, index) { return true }
        switch scalar.value {
        case 0x2c, 0x3a, 0x66b, 0x66c: return isDigit(items, index - 1) && isDigit(items, index + 1)
        default: return false
        }
    }

    private static func isLetter(_ items: [Item], _ index: Int) -> Bool {
        items.indices.contains(index)
            && UnicodeClassifier.classifyNatural(items[index].scalar.value) != .neutral
    }

    /// `1.API` or `۱-API` at the start of a paragraph is a list item, not one term.
    private static func endsListMarker(_ items: [Item], _ mark: Int) -> Bool {
        let isDot = items[mark].scalar == "."
        guard isDot || items[mark].scalar == "-" else { return false }
        var index = mark
        while index > 0, mark - index < 3,
              isDot ? isDigit(items, index - 1) : isRtlDigit(items[index - 1].scalar.value) { index -= 1 }
        if index == mark { return false }
        var blanks = 0
        while index > 0, blanks < 3, isBlank(items[index - 1].scalar) {
            index -= 1
            blanks += 1
        }
        return index == 0 || isParagraphBreak(items[index - 1].scalar)
    }

    private static func opensTerm(_ items: [Item], _ index: Int) -> Bool {
        let mark = items[index].scalar
        if wordPrefix.contains(mark) { return isDigit(items, index + 1) || isLetter(items, index + 1) }
        guard numberPrefix.contains(mark), index + 1 < items.count else { return false }
        let next = items[index + 1].scalar
        return isDigit(items, index + 1) || next == "="
            || (numberPrefix.contains(next) && (next == mark || isDigit(items, index + 2)))
    }
}
