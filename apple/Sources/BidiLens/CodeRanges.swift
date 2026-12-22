/// Markdown-style code spans. Mirrors `addCodeRanges` in packages/core/src/detect.ts.
enum CodeRanges {
    private static let backtick: UInt16 = 0x60
    private static let tilde: UInt16 = 0x7e

    static func add(_ text: String, to ranges: inout [TechnicalTokenRange]) {
        let units = Array(text.utf16)
        let fences = closedFences(units)
        if !fences.isEmpty, hasNaturalText(text, outside: fences) {
            for fence in fences { append(text, fence, to: &ranges) }
        }
        var lineStart = 0
        while lineStart < units.count {
            let lineEnd = self.lineEnd(units, from: lineStart)
            addInlineSpans(text, units, line: lineStart..<lineEnd, to: &ranges)
            lineStart = lineEnd + 1
        }
    }

    static func isIPv4(_ value: String) -> Bool {
        let parts = value.split(separator: ".", omittingEmptySubsequences: false)
        return parts.count == 4 && parts.allSatisfy { UInt8($0) != nil }
    }

    static func isIPv6(_ value: String) -> Bool {
        let scalars = Array(value.unicodeScalars)
        let compressions = zip(scalars, scalars.dropFirst()).filter { $0 == ":" && $1 == ":" }.count
        guard compressions <= 1 else { return false }
        let groups = value.split(separator: ":", omittingEmptySubsequences: false)
        let filled = groups.filter { !$0.isEmpty }.count
        if compressions == 0 { return groups.count == 8 && filled == 8 }
        // Only `::` may leave a group empty; a lone colon at either end is invalid.
        let looseStart = value.hasPrefix(":") && !value.hasPrefix("::")
        let looseEnd = value.hasSuffix(":") && !value.hasSuffix("::")
        return !looseStart && !looseEnd && filled < 8
    }

    private static func append(_ text: String, _ range: Range<Int>, to ranges: inout [TechnicalTokenRange]) {
        ranges.append(TechnicalTokenRange(
            text: UnicodeClassifier.substring(text, utf16Range: range),
            utf16Range: range,
            kind: .code
        ))
    }

    private static func lineEnd(_ units: [UInt16], from start: Int) -> Int {
        var end = start
        while end < units.count, units[end] != 0x0d, units[end] != 0x0a { end += 1 }
        return end
    }

    private static func closedFences(_ units: [UInt16]) -> [Range<Int>] {
        var closed: [Range<Int>] = []
        var marker: UInt16?
        var length = 0
        var fenceStart = 0
        var lineStart = 0
        while lineStart < units.count {
            let end = lineEnd(units, from: lineStart)
            var next = end
            if next < units.count, units[next] == 0x0d { next += 1 }
            if next < units.count, units[next] == 0x0a { next += 1 }
            var index = lineStart
            while index < end, index - lineStart < 3, units[index] == 0x20 { index += 1 }
            let runStart = index
            let candidate = index < end && (units[index] == backtick || units[index] == tilde)
                ? units[index]
                : nil
            while index < end, let candidate, units[index] == candidate { index += 1 }
            let run = index - runStart
            let rest = units[index..<end]
            if let active = marker {
                if candidate == active, run >= length, rest.allSatisfy({ $0 == 0x20 || $0 == 0x09 }) {
                    closed.append(fenceStart..<next)
                    marker = nil
                }
            } else if run >= 3, !(candidate == backtick && rest.contains(backtick)) {
                marker = candidate
                length = run
                fenceStart = lineStart
            }
            lineStart = next
        }
        return closed
    }

    private static func hasNaturalText(_ text: String, outside fences: [Range<Int>]) -> Bool {
        var fence = 0
        for item in UnicodeClassifier.enumerate(text) {
            while fence < fences.count, item.utf16 >= fences[fence].upperBound { fence += 1 }
            let inside = fence < fences.count && item.utf16 >= fences[fence].lowerBound
            if !inside, UnicodeClassifier.classifyNatural(item.scalar.value) != .neutral { return true }
        }
        return false
    }

    private static func addInlineSpans(
        _ text: String,
        _ units: [UInt16],
        line: Range<Int>,
        to ranges: inout [TechnicalTokenRange]
    ) {
        var runs: [(start: Int, length: Int)] = []
        var index = line.lowerBound
        while index < line.upperBound {
            guard units[index] == backtick else {
                index += 1
                continue
            }
            let start = index
            while index < line.upperBound, units[index] == backtick { index += 1 }
            runs.append((start, index - start))
        }
        guard let first = runs.first else { return }
        var suffixMaximum = [Int](repeating: 0, count: runs.count + 1)
        for index in runs.indices.reversed() {
            suffixMaximum[index] = max(runs[index].length, suffixMaximum[index + 1])
        }
        var runIndex = 0
        var cursor = first.start
        while runIndex < runs.count {
            let available = runs[runIndex].start + runs[runIndex].length - cursor
            let delimiter = min(available, max(available / 2, suffixMaximum[runIndex + 1]))
            var closingRun = runIndex
            var closingStart = cursor + delimiter
            if delimiter > 0, available - delimiter < delimiter {
                closingRun += 1
                while closingRun < runs.count, runs[closingRun].length < delimiter { closingRun += 1 }
                if closingRun < runs.count { closingStart = runs[closingRun].start }
            }
            if delimiter <= 0 || closingRun >= runs.count {
                runIndex += 1
                if runIndex < runs.count { cursor = runs[runIndex].start }
                continue
            }
            let end = closingStart + delimiter
            append(text, cursor..<end, to: &ranges)
            runIndex = closingRun
            cursor = end
        }
    }
}
