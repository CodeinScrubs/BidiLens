import Foundation

public enum BidiAnalyzer {
    private static let defaultTechnicalIdentifiers: Set<String> = [
        "ai", "api", "anthropic", "chatgpt", "claude", "cli", "codex", "copilot", "cursor",
        "deepseek", "electron", "gemini", "github", "gitlab", "grok", "huggingface", "javascript",
        "json", "llama", "markdown", "mistral", "node", "npm", "openai", "python", "qwen",
        "react", "rust", "svelte", "typescript", "url", "version", "vscode", "vue", "web",
        "webpack", "yaml", "angular", "astro", "chrome", "docker", "esbuild", "eslint",
        "firefox", "kubernetes", "kubectl", "nuxt", "playwright", "pnpm", "preact", "remix",
        "rollup", "safari", "stencil", "storybook", "tailwind", "turbopack", "vite", "vitest",
    ]

    private static let numericValue = #"[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*"#
    private static let technicalPatterns: [(String, TechnicalTokenKind, NSRegularExpression.Options)] = [
        (#"```[\s\S]*?```|~~~[\s\S]*?~~~|`+[^`\r\n]+`+"#, .code, []),
        (#"(?<![\\\p{L}\p{N}_])\\b[A-Za-z0-9_-]+\\b(?![\\\p{L}\p{N}_])"#, .code, []),
        (#"(?<![\\\p{L}\p{N}_])\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\](?![\\\p{L}\p{N}_])"#, .code, []),
        (#"</?[A-Za-z][^<>\r\n]*>"#, .html, []),
        (#"(?<![A-Za-z0-9_])(?:https?|ftp)://[^\s<>{}"']+"#, .url, [.caseInsensitive]),
        (#"(?<![A-Za-z0-9_])(?=[A-Za-z0-9_])[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}(?![A-Za-z0-9_])"#, .email, [.caseInsensitive]),
        (#"(?<![\p{L}\p{N}_])(?:[A-Za-z]:[\\/]|\.{0,2}/|~/)[^\s<>()\[\]{}"'“”‘’«»]+"#, .path, []),
        (#"(?<![A-Za-z0-9_])(?=[A-Za-z0-9_])(?:[A-Za-z0-9_.-]+[\\/])+(?:[A-Za-z0-9_.-]+)(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])"#, .path, []),
        (#"(?<![A-Za-z0-9_@])@[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*"#, .identifier, [.caseInsensitive]),
        (#"(?:\$\{?[A-Z_][A-Z0-9_]*\}?|%[A-Z_][A-Z0-9_]*%)"#, .identifier, []),
        (#"(?<![A-Za-z0-9_])(?:npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)(?:[ \t]+(?!(?:"# + TechnicalCommands.prosePattern + #")[.:]*(?![@./\\A-Za-z0-9_:=+-]))(?:--?[A-Za-z0-9_-]+|[@./\\A-Za-z0-9_:=+-]+|'[^'\r\n]*'|"[^"\r\n]*"))+"#, .command, []),
        (#"(?<![A-Za-z0-9_])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![A-Za-z0-9_])"#, .number, []),
        (#"(?<![\p{L}\p{N}_])\+?[0-9][0-9 ()-]{6,}[0-9](?![\p{L}\p{N}_])"#, .number, []),
        (#"(?<![A-Za-z0-9_])[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}(?:[T ][0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?(?![A-Za-z0-9_])"#, .number, []),
        (#"(?<![A-Za-z0-9_])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\s?[AP]M)?(?![A-Za-z0-9_])"#, .number, [.caseInsensitive]),
        (#"(?<![\p{L}\p{N}_])(?:\p{Sc}[+-]?"# + numericValue + "|[+-]?" + numericValue + #"\p{Sc})(?![\p{L}\p{N}_])"#, .number, []),
        (#"(?<![\p{L}\p{N}_])(?:[+-]?"# + numericValue + "[%٪]|[%٪][+-]?" + numericValue + #")(?![\p{L}\p{N}_])"#, .number, []),
        (#"(?<![\p{L}\p{N}_])[+-]?"# + numericValue + "[-–][+-]?" + numericValue + #"(?![\p{L}\p{N}_])"#, .number, []),
        (#"(?<![A-Za-z0-9_])v?[0-9]+(?:\.[0-9]+){1,}(?![A-Za-z0-9_])"#, .version, []),
        (#"(?<![A-Za-z0-9_])[0-9a-f]{7,40}(?![A-Za-z0-9_])"#, .hash, [.caseInsensitive]),
        (#"(?<![\p{L}\p{N}_])[+-]?"# + numericValue + #"(?![\p{L}\p{N}_])"#, .number, []),
    ]

    // UAX #9 W4 keeps `10:30`, `3:1`, and Persian or Arabic slash dates as one
    // number. Isolating each side separately reverses them in RTL paragraphs.
    private static let digitSequencePattern =
        #"[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*"#
    private static let digitSequence = try? NSRegularExpression(pattern: digitSequencePattern)
    private static let plainNumber = try? NSRegularExpression(
        pattern: #"\A[%\u066A]?"# + digitSequencePattern + #"[%\u066A]?\z"#
    )

    private static let commandPrefix = try? NSRegularExpression(pattern: #"^([a-z]+)[ \t]+('[^']*'|"[^"]*"|[^ \t]+)"#)

    public static func detectDirection(
        _ text: String,
        options: BidiOptions = BidiOptions()
    ) -> BidiDirection {
        analyze(text, options: options).direction
    }

    public static func analyze(
        _ text: String,
        options: BidiOptions = BidiOptions()
    ) -> BidiAnalysis {
        let technical = options.excludeTechnicalTokens
            ? findTechnicalTokenRanges(text, customIdentifiers: options.technicalIdentifiers)
            : []
        let adjusted = count(text, options: options, technical: technical)
        var rawOptions = options
        rawOptions.excludeTechnicalTokens = false
        let raw = count(text, options: rawOptions, technical: [])
        let direction = resolve(adjusted.counts, first: adjusted.first, options: options)
        let resolved = direction != .neutral
            ? direction
            : options.fallback != .neutral ? options.fallback : options.inheritedDirection
        let intervention = needsIntervention(text, options: options)
        return BidiAnalysis(
            text: text,
            direction: direction,
            resolvedDirection: resolved,
            firstStrong: adjusted.first,
            rawFirstStrong: rawFirstStrong(text),
            counts: adjusted.counts,
            rawCounts: raw.counts,
            confidence: confidence(adjusted.counts, direction: direction),
            mixed: raw.counts.leftToRight > 0 && raw.counts.rightToLeft > 0,
            interventionRequired: intervention,
            technicalTokens: technical,
            isolations: intervention
                ? planInlineIsolation(text, blockDirection: resolved, technical: technical)
                : [],
            security: scanSecurity(text)
        )
    }

    public static func presentation(
        _ text: String,
        alignment: BidiAlignment = .contentStart,
        options: BidiOptions = BidiOptions()
    ) -> BidiPresentation {
        let analysis = analyze(text, options: options)
        return BidiPresentation(
            analysis: analysis,
            direction: analysis.resolvedDirection,
            alignment: alignment
        )
    }

    public static func needsIntervention(
        _ text: String,
        options: BidiOptions = BidiOptions()
    ) -> Bool {
        if options.intervention == .always || containsBidiControls(text) { return true }
        var hasLTR = false
        var hasRTL = false
        for item in UnicodeClassifier.enumerate(text) {
            switch UnicodeClassifier.classifyStrong(item.scalar.value) {
            case .leftToRight: hasLTR = true
            case .rightToLeft: hasRTL = true
            case .neutral: break
            }
        }
        return hasRTL || (
            options.inheritedDirection == .rightToLeft && (hasLTR || !text.isEmpty)
        )
    }

    /// Acronyms are short. A longer all-capital word is emphasized prose, not an
    /// identifier, and must keep deciding the natural-language base direction.
    private static let acronymMaximumLength = 5

    private static func isKnownTechnicalWord(_ value: String, _ normalizedCustom: Set<String>) -> Bool {
        let lower = value.lowercased()
        return defaultTechnicalIdentifiers.contains(lower)
            || normalizedCustom.contains(lower)
    }

    /// Reports whether capitals are the block's prose style rather than an
    /// identifier signal. `PLEASE READ THIS WARNING` is emphasized natural
    /// language; the same `API` token inside mixed-case prose is an acronym.
    private static func usesUppercaseProse(_ text: String) -> Bool {
        guard let regex = try? NSRegularExpression(
            pattern: #"(?<![A-Za-z0-9_])[A-Za-z]{2,}(?![A-Za-z0-9_])"#,
            options: []
        ) else { return false }
        let string = text as NSString
        let matches = regex.matches(in: text, range: NSRange(location: 0, length: string.length))
        var capitalized = 0
        var hasLongCapitalizedWord = false
        for match in matches {
            let word = string.substring(with: match.range)
            guard word.allSatisfy({ $0.isUppercase && $0.isASCII }) else { continue }
            capitalized += 1
            if word.count > acronymMaximumLength { hasLongCapitalizedWord = true }
        }
        // `HTTP API` is an acronym sequence, not proof of uppercase prose.
        return matches.count >= 2
            && hasLongCapitalizedWord
            && capitalized * 2 > matches.count
    }

    public static func findTechnicalTokenRanges(
        _ text: String,
        customIdentifiers: Set<String> = []
    ) -> [TechnicalTokenRange] {
        let fullRange = NSRange(location: 0, length: (text as NSString).length)
        var ranges = mathRanges(text)
        let normalizedCustomIdentifiers = Set(customIdentifiers.map { $0.lowercased() })
        for (pattern, kind, options) in technicalPatterns {
            guard let regex = try? NSRegularExpression(pattern: pattern, options: options) else { continue }
            for match in regex.matches(in: text, range: fullRange) {
                if kind == .command {
                    let command = (text as NSString).substring(with: match.range) as NSString
                    guard let prefix = commandPrefix?.firstMatch(in: command as String, range: NSRange(location: 0, length: command.length)),
                          TechnicalCommands.isCommandArgument(command.substring(with: prefix.range(at: 1)), command.substring(with: prefix.range(at: 2))) else { continue }
                }
                var length = match.range.length
                if kind == .url || kind == .path {
                    let value = (text as NSString).substring(with: match.range) as NSString
                    length = trimTechnicalSuffix(value, trimUnmatchedClosers: kind == .url)
                }
                guard length > 0 else { continue }
                let range = match.range.location..<(match.range.location + length)
                let value = UnicodeClassifier.substring(text, utf16Range: range)
                let standaloneFence = kind == .code
                    && (value.hasPrefix("```") || value.hasPrefix("~~~"))
                    && !UnicodeClassifier.enumerate(text).contains {
                        ($0.utf16 < range.lowerBound || $0.utf16 >= range.upperBound)
                            && UnicodeClassifier.classifyNatural($0.scalar.value) != .neutral
                    }
                if standaloneFence {
                    addStandaloneFenceDelimiters(
                        text,
                        range: range,
                        value: value,
                        ranges: &ranges
                    )
                } else {
                    ranges.append(TechnicalTokenRange(
                        text: value,
                        utf16Range: range,
                        kind: kind
                    ))
                }
            }
        }

        for match in digitSequence?.matches(in: text, range: fullRange) ?? [] {
            let value = (text as NSString).substring(with: match.range)
            guard value.contains(where: { $0 == ":" || $0 == "/" || $0 == "\u{2044}" }) else { continue }
            ranges.append(TechnicalTokenRange(
                text: value,
                utf16Range: match.range.location..<(match.range.location + match.range.length),
                kind: .number
            ))
        }

        let uppercaseProse = usesUppercaseProse(text)
        if let regex = try? NSRegularExpression(
            pattern: #"(?<![A-Za-z0-9_])[A-Za-z][A-Za-z0-9_.-]*(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])"#,
            options: []
        ) {
            for match in regex.matches(in: text, range: fullRange) {
                let token = (text as NSString).substring(with: match.range)
                let technical = isKnownTechnicalWord(token, normalizedCustomIdentifiers)
                    // A hyphenated token is technical when a segment is itself a
                    // known technical word ("react-markdown"), not merely because
                    // it is hyphenated: "well-known" is ordinary English evidence.
                    || (token.contains("-") && token.split(separator: "-").contains {
                        !$0.isEmpty && isKnownTechnicalWord(String($0), normalizedCustomIdentifiers)
                    })
                    // Only digits, underscores, and dots are identifier syntax.
                    || token.contains(where: { $0.isNumber || $0 == "_" || $0 == "." })
                    || token.range(of: #"[a-z][A-Z]"#, options: .regularExpression) != nil
                    || (!uppercaseProse
                        && token.count >= 2
                        && token.count <= acronymMaximumLength
                        && token.allSatisfy { $0.isUppercase && $0.isASCII })
                if technical {
                    ranges.append(TechnicalTokenRange(
                        text: token,
                        utf16Range: match.range.location..<(match.range.location + match.range.length),
                        kind: .identifier
                    ))
                }
            }
        }
        ranges.sort {
            $0.utf16Range.lowerBound == $1.utf16Range.lowerBound
                ? $0.utf16Range.upperBound > $1.utf16Range.upperBound
                : $0.utf16Range.lowerBound < $1.utf16Range.lowerBound
        }
        var merged: [TechnicalTokenRange] = []
        for range in ranges {
            if let previous = merged.last, range.utf16Range.lowerBound <= previous.utf16Range.upperBound {
                let combined = previous.utf16Range.lowerBound..<max(
                    previous.utf16Range.upperBound,
                    range.utf16Range.upperBound
                )
                merged[merged.count - 1] = TechnicalTokenRange(
                    text: UnicodeClassifier.substring(text, utf16Range: combined),
                    utf16Range: combined,
                    kind: previous.kind
                )
            } else {
                merged.append(range)
            }
        }
        return merged
    }

    private static func addStandaloneFenceDelimiters(
        _ text: String,
        range: Range<Int>,
        value: String,
        ranges: inout [TechnicalTokenRange]
    ) {
        let units = Array(value.utf16)
        let firstMarkerLength = units.prefix { $0 == 0x60 || $0 == 0x7e }.count
        let firstCodeLength = 2 * (firstMarkerLength / 2)
        if firstCodeLength > 0 {
            let codeRange = range.lowerBound..<(range.lowerBound + firstCodeLength)
            ranges.append(TechnicalTokenRange(
                text: UnicodeClassifier.substring(text, utf16Range: codeRange),
                utf16Range: codeRange,
                kind: .code
            ))
        }

        let closingStart = (units.lastIndex(of: 0x0a).map { $0 + 1 }) ?? 0
        var closingMarkerLength = 0
        while closingStart + closingMarkerLength < units.count
                && (units[closingStart + closingMarkerLength] == 0x60
                    || units[closingStart + closingMarkerLength] == 0x7e) {
            closingMarkerLength += 1
        }
        let closingCodeLength = 2 * (closingMarkerLength / 2)
        if closingCodeLength > 0 {
            let start = range.lowerBound + closingStart
            let codeRange = start..<(start + closingCodeLength)
            ranges.append(TechnicalTokenRange(
                text: UnicodeClassifier.substring(text, utf16Range: codeRange),
                utf16Range: codeRange,
                kind: .code
            ))
        }
    }

    public static func formatForDisplay(_ analysis: BidiAnalysis) -> String {
        guard analysis.interventionRequired, !analysis.isolations.isEmpty else {
            return analysis.text
        }
        let source = analysis.text as NSString
        var output = ""
        var cursor = 0
        for isolation in analysis.isolations.sorted(by: {
            $0.utf16Range.lowerBound < $1.utf16Range.lowerBound
        }) where isolation.utf16Range.lowerBound >= cursor {
            output += source.substring(with: NSRange(
                location: cursor,
                length: isolation.utf16Range.lowerBound - cursor
            ))
            output.append(isolation.direction == .rightToLeft ? "\u{2067}" : "\u{2066}")
            output += source.substring(with: NSRange(
                location: isolation.utf16Range.lowerBound,
                length: isolation.utf16Range.count
            ))
            output.append("\u{2069}")
            cursor = isolation.utf16Range.upperBound
        }
        output += source.substring(from: cursor)
        return output
    }

    private static func trimTechnicalSuffix(_ value: NSString, trimUnmatchedClosers: Bool) -> Int {
        let opening: [UInt16] = [0x28, 0x5b, 0x7b]
        let closing: [UInt16] = [0x29, 0x5d, 0x7d]
        var balance = [0, 0, 0]
        if trimUnmatchedClosers {
            for index in 0..<value.length {
                let character = value.character(at: index)
                if let slot = opening.firstIndex(of: character) { balance[slot] += 1 }
                if let slot = closing.firstIndex(of: character) { balance[slot] -= 1 }
            }
        }
        let trailing = CharacterSet(charactersIn: ".,;:!?،؛؟。।۔")
        var length = value.length
        while length > 0 {
            let character = value.character(at: length - 1)
            if let scalar = UnicodeScalar(UInt32(character)), trailing.contains(scalar) {
                length -= 1
                continue
            }
            guard trimUnmatchedClosers, let slot = closing.firstIndex(of: character), balance[slot] < 0 else { break }
            balance[slot] += 1
            length -= 1
        }
        return length
    }

    private static func count(
        _ text: String,
        options: BidiOptions,
        technical: [TechnicalTokenRange]
    ) -> (counts: StrongCharacterCounts, first: BidiDirection) {
        var ltr = 0
        var rtl = 0
        var first: BidiDirection = .neutral
        var technicalIndex = 0
        let strict = options.strategy == .firstStrong || options.strategy == .strictUAX9
        var isolateDepth = 0
        for item in UnicodeClassifier.enumerate(text) {
            if options.strategy == .strictUAX9 {
                switch item.scalar.value {
                case 0xa, 0xd, 0x85, 0x1c, 0x1d, 0x1e, 0x2029: isolateDepth = 0
                case 0x2066, 0x2067, 0x2068: isolateDepth += 1; continue
                case 0x2069: isolateDepth = max(0, isolateDepth - 1); continue
                default: if isolateDepth > 0 { continue }
                }
            }
            while technicalIndex < technical.count,
                  item.utf16 >= technical[technicalIndex].utf16Range.upperBound {
                technicalIndex += 1
            }
            if technicalIndex < technical.count,
               technical[technicalIndex].utf16Range.contains(item.utf16) {
                continue
            }
            let direction = strict
                ? UnicodeClassifier.classifyStrong(item.scalar.value)
                : UnicodeClassifier.classifyNatural(item.scalar.value)
            if direction == .leftToRight { ltr += 1 }
            if direction == .rightToLeft { rtl += 1 }
            if first == .neutral, direction != .neutral { first = direction }
        }
        return (StrongCharacterCounts(leftToRight: ltr, rightToLeft: rtl), first)
    }

    private static func resolve(
        _ counts: StrongCharacterCounts,
        first: BidiDirection,
        options: BidiOptions
    ) -> BidiDirection {
        switch options.strategy {
        case .leftToRight: return .leftToRight
        case .rightToLeft: return .rightToLeft
        case .inherit: return options.inheritedDirection
        case .firstStrong, .strictUAX9:
            if counts.total < options.minimumStrongCharacters { return options.fallback }
            return first == .neutral ? options.fallback : first
        case .contentMajority:
            if counts.total < options.minimumStrongCharacters { return options.fallback }
            if counts.rightToLeft > counts.leftToRight,
               Double(counts.rightToLeft) / Double(counts.total) >= options.majorityThreshold {
                return .rightToLeft
            }
            if counts.leftToRight > counts.rightToLeft,
               Double(counts.leftToRight) / Double(counts.total) >= options.majorityThreshold {
                return .leftToRight
            }
            return first == .neutral ? options.fallback : first
        }
    }

    private static func confidence(
        _ counts: StrongCharacterCounts,
        direction: BidiDirection
    ) -> Double {
        guard counts.total > 0, direction != .neutral else { return 0 }
        let matching = direction == .rightToLeft ? counts.rightToLeft : counts.leftToRight
        return (Double(matching) / Double(counts.total) * 10_000).rounded() / 10_000
    }

    private static func rawFirstStrong(_ text: String) -> BidiDirection {
        for item in UnicodeClassifier.enumerate(text) {
            let direction = UnicodeClassifier.classifyStrong(item.scalar.value)
            if direction != .neutral { return direction }
        }
        return .neutral
    }

    private static func planInlineIsolation(
        _ text: String,
        blockDirection: BidiDirection,
        technical recognized: [TechnicalTokenRange]
    ) -> [BidiIsolation] {
        let runs = segmentDirectionalRuns(text)
        let technical = blockDirection == .leftToRight
            ? withoutEnclosedNumbers(text, technical: recognized, runs: runs)
            : recognized
        var result = technical.map { range in
            BidiIsolation(
                text: range.text,
                direction: .leftToRight,
                utf16Range: range.utf16Range,
                codePointRange: UnicodeClassifier.codePointOffset(
                    text,
                    utf16Offset: range.utf16Range.lowerBound
                )..<UnicodeClassifier.codePointOffset(
                    text,
                    utf16Offset: range.utf16Range.upperBound
                ),
                kind: BidiIsolationKind(rawValue: range.kind.rawValue) ?? .identifier
            )
        }
        var technicalIndex = 0
        for run in runs
        where run.direction != .neutral && run.direction != blockDirection {
            while technicalIndex < technical.count,
                  technical[technicalIndex].utf16Range.upperBound <= run.range.lowerBound {
                technicalIndex += 1
            }
            var cursor = run.range.lowerBound
            var index = technicalIndex
            while index < technical.count {
                let technicalRange = technical[index].utf16Range
                if technicalRange.upperBound <= cursor {
                    index += 1
                    continue
                }
                if technicalRange.lowerBound >= run.range.upperBound { break }
                let partEnd = min(technicalRange.lowerBound, run.range.upperBound)
                if cursor < partEnd {
                    addOppositeRun(
                        text,
                        result: &result,
                        direction: run.direction,
                        originalRange: cursor..<partEnd
                    )
                }
                cursor = max(cursor, technicalRange.upperBound)
                if cursor >= run.range.upperBound { break }
                index += 1
            }
            if cursor < run.range.upperBound {
                addOppositeRun(
                    text,
                    result: &result,
                    direction: run.direction,
                    originalRange: cursor..<run.range.upperBound
                )
            }
        }
        return normalizeIsolationPlan(text, isolations: result)
    }

    /// Drops plain numbers that an RTL phrase encloses. In an LTR block,
    /// isolating them would cut one RTL phrase into siblings laid out left to
    /// right.
    private static func withoutEnclosedNumbers(
        _ text: String,
        technical: [TechnicalTokenRange],
        runs: [DirectionalRun]
    ) -> [TechnicalTokenRange] {
        let strongOffsets = UnicodeClassifier.enumerate(text).filter {
            UnicodeClassifier.classifyNatural($0.scalar.value) == .rightToLeft
        }.map { $0.utf16 }
        var runIndex = 0
        var strongIndex = 0
        return technical.filter { token in
            let range = token.utf16Range
            while runIndex < runs.count, runs[runIndex].range.upperBound <= range.lowerBound {
                runIndex += 1
            }
            while strongIndex < strongOffsets.count, strongOffsets[strongIndex] < range.lowerBound {
                strongIndex += 1
            }
            let full = NSRange(location: 0, length: (token.text as NSString).length)
            guard runIndex < runs.count,
                  runs[runIndex].direction == .rightToLeft,
                  range.upperBound <= runs[runIndex].range.upperBound,
                  plainNumber?.firstMatch(in: token.text, range: full) != nil
            else { return true }
            // A plain number contains no strong character, so the neighbors of
            // `strongIndex` are the nearest RTL letters on each side.
            let run = runs[runIndex].range
            let before = strongIndex > 0 && strongOffsets[strongIndex - 1] >= run.lowerBound
            let after = strongIndex < strongOffsets.count
                && strongOffsets[strongIndex] < run.upperBound
            return !(before && after)
        }
    }

    private struct DirectionalRun {
        var direction: BidiDirection
        var range: Range<Int>
    }

    private static func segmentDirectionalRuns(_ text: String) -> [DirectionalRun] {
        let items = UnicodeClassifier.enumerate(text)
        guard let firstItem = items.first else { return [] }
        var raw: [DirectionalRun] = []
        var currentDirection = UnicodeClassifier.classifyNatural(firstItem.scalar.value)
        var currentStart = firstItem.utf16
        var currentEnd = firstItem.utf16 + (firstItem.scalar.value > 0xffff ? 2 : 1)

        for item in items.dropFirst() {
            let direction = UnicodeClassifier.classifyNatural(item.scalar.value)
            let end = item.utf16 + (item.scalar.value > 0xffff ? 2 : 1)
            if direction == currentDirection {
                currentEnd = end
            } else {
                raw.append(DirectionalRun(
                    direction: currentDirection,
                    range: currentStart..<currentEnd
                ))
                currentDirection = direction
                currentStart = item.utf16
                currentEnd = end
            }
        }
        raw.append(DirectionalRun(
            direction: currentDirection,
            range: currentStart..<currentEnd
        ))

        var previous = Array(repeating: BidiDirection.neutral, count: raw.count)
        var next = Array(repeating: BidiDirection.neutral, count: raw.count)
        var seen = BidiDirection.neutral
        for index in raw.indices {
            previous[index] = seen
            if raw[index].direction != .neutral { seen = raw[index].direction }
        }
        seen = .neutral
        for index in raw.indices.reversed() {
            next[index] = seen
            if raw[index].direction != .neutral { seen = raw[index].direction }
        }

        var merged: [DirectionalRun] = []
        for index in raw.indices {
            var run = raw[index]
            if run.direction == .neutral {
                run.direction = previous[index] != .neutral ? previous[index] : next[index]
            }
            if let last = merged.last, last.direction == run.direction {
                merged[merged.count - 1].range = last.range.lowerBound..<run.range.upperBound
            } else {
                merged.append(run)
            }
        }
        return merged
    }

    private static func trimNeutralBoundaries(
        _ text: String,
        range: Range<Int>
    ) -> Range<Int> {
        let items = UnicodeClassifier.enumerate(text)
        var start = range.lowerBound
        var end = range.upperBound
        while start < end,
              let item = items.first(where: { $0.utf16 == start }),
              UnicodeClassifier.classifyNatural(item.scalar.value) == .neutral,
              !UnicodeClassifier.isCombiningMark(item.scalar.value) {
            start += item.scalar.value > 0xffff ? 2 : 1
        }
        while end > start,
              let item = items.last(where: { $0.utf16 < end }),
              UnicodeClassifier.classifyNatural(item.scalar.value) == .neutral,
              !UnicodeClassifier.isCombiningMark(item.scalar.value) {
            end = item.utf16
        }
        return start..<end
    }

    private static func addOppositeRun(
        _ text: String,
        result: inout [BidiIsolation],
        direction: BidiDirection,
        originalRange: Range<Int>
    ) {
        let range = trimNeutralBoundaries(text, range: originalRange)
        guard !range.isEmpty else { return }
        result.append(BidiIsolation(
            text: UnicodeClassifier.substring(text, utf16Range: range),
            direction: direction,
            utf16Range: range,
            codePointRange: UnicodeClassifier.codePointOffset(
                text,
                utf16Offset: range.lowerBound
            )..<UnicodeClassifier.codePointOffset(text, utf16Offset: range.upperBound),
            kind: .oppositeDirectionRun
        ))
    }

    /// RTL punctuation separates LTR fragments of an RTL sentence. ASCII
    /// punctuation inside a natural phrase stays in it, as in UAX #9.
    private static let hardFragmentSeparators: Set<UInt32> = [0x060c, 0x061b, 0x061f, 0x7c]

    private static func normalizeIsolationPlan(
        _ text: String,
        isolations: [BidiIsolation]
    ) -> [BidiIsolation] {
        var split: [BidiIsolation] = []
        for isolation in isolations {
            // An RTL phrase in an LTR block is never split; its own order is RTL.
            guard isolation.kind == .oppositeDirectionRun, isolation.direction != .rightToLeft else {
                split.append(isolation)
                continue
            }
            var pieceStart = isolation.utf16Range.lowerBound
            for item in UnicodeClassifier.enumerate(text)
            where isolation.utf16Range.contains(item.utf16) {
                let end = item.utf16 + (item.scalar.value > 0xffff ? 2 : 1)
                if hardFragmentSeparators.contains(item.scalar.value) {
                    addNormalizedPiece(
                        text,
                        split: &split,
                        template: isolation,
                        originalRange: pieceStart..<item.utf16
                    )
                    pieceStart = end
                }
            }
            addNormalizedPiece(
                text,
                split: &split,
                template: isolation,
                originalRange: pieceStart..<isolation.utf16Range.upperBound
            )
        }

        var merged: [BidiIsolation] = []
        for isolation in split.sorted(by: {
            $0.utf16Range.lowerBound == $1.utf16Range.lowerBound
                ? $0.utf16Range.upperBound < $1.utf16Range.upperBound
                : $0.utf16Range.lowerBound < $1.utf16Range.lowerBound
        }) {
            if let previous = merged.last {
                let nonOverlapping = previous.utf16Range.upperBound <= isolation.utf16Range.lowerBound
                let gap: String? = nonOverlapping ? UnicodeClassifier.substring(
                    text,
                    utf16Range: previous.utf16Range.upperBound..<isolation.utf16Range.lowerBound
                ) : nil
                let orderedGap = gap.map {
                    $0.allSatisfy(\.isWhitespace) || (previous.direction == .leftToRight
                        && $0.trimmingCharacters(in: CharacterSet(charactersIn: " \t")) == "+")
                } ?? false
                if previous.direction == isolation.direction && orderedGap {
                    let range = previous.utf16Range.lowerBound..<isolation.utf16Range.upperBound
                    merged[merged.count - 1] = BidiIsolation(
                        text: UnicodeClassifier.substring(text, utf16Range: range),
                        direction: previous.direction,
                        utf16Range: range,
                        codePointRange: (
                            previous.codePointRange.lowerBound
                        )..<UnicodeClassifier.codePointOffset(
                                text,
                                utf16Offset: range.upperBound
                            ),
                        kind: previous.kind == isolation.kind
                            ? previous.kind
                            : .oppositeDirectionRun
                    )
                    continue
                }
            }
            merged.append(isolation)
        }
        let units = Array(text.utf16)
        var paragraphs: [BidiIsolation] = []
        for isolation in merged {
            var start = isolation.utf16Range.lowerBound
            func append(_ end: Int) {
                guard start < end else { return }
                paragraphs.append(BidiIsolation(
                    text: UnicodeClassifier.substring(text, utf16Range: start..<end),
                    direction: isolation.direction,
                    utf16Range: start..<end,
                    codePointRange: UnicodeClassifier.codePointOffset(text, utf16Offset: start)..<UnicodeClassifier.codePointOffset(text, utf16Offset: end),
                    kind: isolation.kind
                ))
            }
            for index in isolation.utf16Range {
                if [0x0a, 0x0d, 0x85, 0x1c, 0x1d, 0x1e, 0x2029].contains(units[index]) {
                    append(index)
                    start = index + 1
                }
            }
            if start == isolation.utf16Range.lowerBound {
                paragraphs.append(isolation)
            } else {
                append(isolation.utf16Range.upperBound)
            }
        }
        return paragraphs
    }

    private static func addNormalizedPiece(
        _ text: String,
        split: inout [BidiIsolation],
        template: BidiIsolation,
        originalRange: Range<Int>
    ) {
        let range = trimNeutralBoundaries(text, range: originalRange)
        guard !range.isEmpty else { return }
        split.append(BidiIsolation(
            text: UnicodeClassifier.substring(text, utf16Range: range),
            direction: template.direction,
            utf16Range: range,
            codePointRange: UnicodeClassifier.codePointOffset(
                text,
                utf16Offset: range.lowerBound
            )..<UnicodeClassifier.codePointOffset(text, utf16Offset: range.upperBound),
            kind: template.kind
        ))
    }

}
