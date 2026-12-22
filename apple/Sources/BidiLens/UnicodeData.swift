import Foundation

public enum BidiUnicodeData {
    public static let version = GeneratedBidiRanges.unicodeVersion
    public static let bidiSHA256 = GeneratedBidiRanges.bidiSHA256
    public static let generalCategorySHA256 = GeneratedBidiRanges.generalCategorySHA256
}
enum UnicodeClassifier {
    static func contains(_ ranges: [UInt32], _ scalar: UInt32) -> Bool {
        var low = 0
        var high = ranges.count / 2 - 1
        while low <= high {
            let middle = (low + high) / 2
            let start = ranges[middle * 2]
            let end = ranges[middle * 2 + 1]
            if scalar < start {
                high = middle - 1
            } else if scalar > end {
                low = middle + 1
            } else {
                return true
            }
        }
        return false
    }

    static func classifyStrong(_ scalar: UInt32) -> BidiDirection {
        if contains(GeneratedBidiRanges.nonStrong, scalar) { return .neutral }
        return contains(GeneratedBidiRanges.rtl, scalar) ? .rightToLeft : .leftToRight
    }

    static func classifyNatural(_ scalar: UInt32) -> BidiDirection {
        contains(GeneratedBidiRanges.naturalLetters, scalar) ? classifyStrong(scalar) : .neutral
    }

    static func isCombiningMark(_ scalar: UInt32) -> Bool {
        contains(GeneratedBidiRanges.combiningMarks, scalar)
    }

    /// Scalars that stay in the grapheme of the character before them.
    static func extendsGrapheme(_ scalar: UInt32) -> Bool {
        scalar == 0x200c || scalar == 0x200d || (0x1f3fb...0x1f3ff).contains(scalar)
            || isCombiningMark(scalar)
    }

    /// Arabic and Syriac number signs, which join the character after them.
    static func prependsGrapheme(_ scalar: UInt32) -> Bool {
        switch scalar {
        case 0x0600...0x0605, 0x06dd, 0x070f, 0x0890, 0x0891, 0x08e2: return true
        default: return false
        }
    }

    typealias Item = (scalar: UnicodeScalar, utf16: Int, codePoint: Int)

    static func enumerate(_ text: String) -> [Item] {
        var utf16 = 0
        var result: [Item] = []
        result.reserveCapacity(text.unicodeScalars.count)
        for (codePoint, scalar) in text.unicodeScalars.enumerated() {
            result.append((scalar, utf16, codePoint))
            utf16 += scalar.value > 0xffff ? 2 : 1
        }
        return result
    }

    static func substring(_ text: String, utf16Range: Range<Int>) -> String {
        (text as NSString).substring(with: NSRange(
            location: utf16Range.lowerBound,
            length: utf16Range.count
        ))
    }
}
