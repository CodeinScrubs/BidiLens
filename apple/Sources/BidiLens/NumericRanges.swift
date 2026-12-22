import Foundation

/// Grouped numbers, amounts, percentages, and ranges. Mirrors
/// addCompactNumericRanges in packages/core/src/detect.ts: each number is read
/// once, so a long separated number stays linear.
enum NumericRanges {
    static func add(_ text: String, to ranges: inout [TechnicalTokenRange]) {
        let items = UnicodeClassifier.enumerate(text)
        let length = text.utf16.count
        func scalar(_ index: Int) -> UnicodeScalar? {
            items.indices.contains(index) ? items[index].scalar : nil
        }
        func append(_ start: Int, _ end: Int) {
            let upper = end < items.count ? items[end].utf16 : length
            let range = items[start].utf16..<upper
            ranges.append(TechnicalTokenRange(
                text: UnicodeClassifier.substring(text, utf16Range: range),
                utf16Range: range,
                kind: .number
            ))
        }
        func numberEnd(_ start: Int) -> Int {
            var end = start
            while true {
                while isDigit(scalar(end)) { end += 1 }
                guard isSeparator(scalar(end)), isDigit(scalar(end + 1)) else { return end }
                end += 1
            }
        }
        /// `1,000x` keeps `1`: a group that runs into a word is not a number.
        func boundedEnd(_ start: Int, _ end: Int) -> Int {
            guard isWord(scalar(end)) else { return end }
            return (start..<end).last { isSeparator(scalar($0)) } ?? start
        }

        var index = 0
        while index < items.count {
            guard isDigit(scalar(index)) else {
                index += 1
                continue
            }
            let signed = isSign(scalar(index - 1)) && !isWord(scalar(index - 2))
            if !signed, isWord(scalar(index - 1)) {
                while isDigit(scalar(index)) { index += 1 }
                continue
            }
            let start = signed ? index - 1 : index
            let end = numberEnd(index)
            let plainEnd = boundedEnd(index, end)
            if plainEnd > index {
                append(start, plainEnd)
                if isSymbol(scalar(start - 1)), !isWord(scalar(start - 2)) { append(start - 1, plainEnd) }
            }
            if isSymbol(scalar(end)), !isWord(scalar(end + 1)) { append(start, end + 1) }
            if let after = scalar(end), after == "-" || after == "\u{2013}" {
                let second = isSign(scalar(end + 1)) ? end + 2 : end + 1
                if isDigit(scalar(second)) {
                    let secondEnd = boundedEnd(second, numberEnd(second))
                    if secondEnd > second { append(start, secondEnd) }
                }
            }
            index = end
        }
    }

    private static func isDigit(_ scalar: UnicodeScalar?) -> Bool {
        switch scalar?.value {
        case .some(0x30...0x39), .some(0x0660...0x0669), .some(0x06f0...0x06f9): return true
        default: return false
        }
    }

    private static func isSeparator(_ scalar: UnicodeScalar?) -> Bool {
        scalar == "." || scalar == "," || scalar == "\u{066b}" || scalar == "\u{066c}"
    }

    private static func isSign(_ scalar: UnicodeScalar?) -> Bool { scalar == "+" || scalar == "-" }

    private static func isSymbol(_ scalar: UnicodeScalar?) -> Bool {
        guard let scalar else { return false }
        return scalar == "%" || scalar == "\u{066a}" || scalar.properties.generalCategory == .currencySymbol
    }

    private static func isWord(_ scalar: UnicodeScalar?) -> Bool {
        guard let scalar else { return false }
        switch scalar.properties.generalCategory {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter,
             .decimalNumber, .letterNumber, .otherNumber:
            return true
        default:
            return scalar == "_"
        }
    }
}
