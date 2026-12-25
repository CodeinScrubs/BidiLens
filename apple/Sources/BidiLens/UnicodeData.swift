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

    // The three sets below equal the Unicode 17 Grapheme_Cluster_Break values
    // Extend/SpacingMark/ZWJ, Prepend, and Control/CR/LF.

    /// Scalars that stay in the grapheme of the character before them.
    static func extendsGrapheme(_ scalar: UInt32) -> Bool {
        switch scalar {
        case 0x200c...0x200d, 0x0e33, 0x0eb3, 0xff9e...0xff9f, 0x1f3fb...0x1f3ff, 0xe0020...0xe007f: return true
        case 0x102b...0x102c, 0x1038, 0x1062...0x1064, 0x1067...0x106d, 0x1083, 0x1087...0x108c, 0x108f,
             0x109a...0x109c, 0x1a61, 0x1a63...0x1a64, 0xaa7b, 0xaa7d, 0x11720...0x11721: return false
        default: return isCombiningMark(scalar)
        }
    }

    /// Scalars that join the character after them, such as Arabic number signs.
    static func prependsGrapheme(_ scalar: UInt32) -> Bool {
        switch scalar {
        case 0x0600...0x0605, 0x06dd, 0x070f, 0x0890...0x0891, 0x08e2, 0x0d4e, 0x110bd, 0x110cd,
             0x111c2...0x111c3, 0x113d1, 0x1193f, 0x11941, 0x11a84...0x11a89, 0x11d46, 0x11f02: return true
        default: return false
        }
    }

    /// Controls, which never share a grapheme with a neighbor.
    static func isGraphemeControl(_ scalar: UInt32) -> Bool {
        switch scalar {
        case 0x0000...0x001f, 0x007f...0x009f, 0x00ad, 0x061c, 0x180e, 0x200b, 0x200e...0x200f,
             0x2028...0x202e, 0x2060...0x206f, 0xfeff, 0xfff0...0xfffb, 0x13430...0x1343f, 0x1bca0...0x1bca3,
             0x1d173...0x1d17a, 0xe0000...0xe001f, 0xe0080...0xe00ff, 0xe01f0...0xe0fff: return true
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
