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

    private static let ipv4Pattern = #"(?<![A-Za-z0-9_])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![A-Za-z0-9_])"#
    private static let ipv6Pattern =
        #"(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![0-9A-Fa-f:])"#
    private static let ipv6EndpointPattern = #"\[[0-9A-Fa-f:]+\](?::[0-9]{1,5}(?![0-9]))?"#
    /// Compact labels such as `CN IX`, `API 2`, and `RNA/DNA` are one LTR unit, and
    /// a capital that introduces a formula (`A:`, `X =`) is not English prose.
    private static let labelPatterns = [
        #"(?<![A-Za-z0-9_])[A-Z]{1,4}\s+(?:[IVXLCDM]{1,8}|[0-9]{1,3})(?![A-Za-z0-9_])"#,
        #"(?<![A-Za-z0-9_])[A-Z]{1,4}/[A-Z]{1,4}(?![A-Za-z0-9_])"#,
        #"(?<![A-Za-z0-9_])[A-Z](?![A-Za-z0-9_])(?=\s*(?:=|:|→|->))"#
    ].compactMap { try? NSRegularExpression(pattern: $0) }
    /// Compiled once: this runs for every message, and compiling dominates short text.
    private static let technicalPatterns = technicalPatternSources.compactMap { source, kind, options in
        (try? NSRegularExpression(pattern: source, options: options)).map { (source, kind, $0) }
    }
    private static let technicalPatternSources: [(String, TechnicalTokenKind, NSRegularExpression.Options)] = [
        (#"(?<![\\\p{L}\p{N}_])\\b[A-Za-z0-9_-]+\\b(?![\\\p{L}\p{N}_])"#, .code, []),
        (#"(?<![\\\p{L}\p{N}_])\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\](?![\\\p{L}\p{N}_])"#, .code, []),
        (#"</?[A-Za-z][^<>\r\n]*>"#, .html, []),
        (#"(?<![A-Za-z0-9_])(?:https?|ftp)://[^\s<>{}"']+"#, .url, [.caseInsensitive]),
        (#"(?<![\p{L}\p{N}_])(?:[A-Za-z]:[\\/]|\.{0,2}/|~/)[^\s<>()\[\]{}"'“”‘’«»]+"#, .path, []),
        (#"(?<![A-Za-z0-9_@])@[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*"#, .identifier, [.caseInsensitive]),
        (#"(?<![\p{L}\p{N}\p{M}_@.+%/-])@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?"#, .identifier, []),
        (#"(?:\$\{?[A-Z_][A-Z0-9_]*\}?|%[A-Z_][A-Z0-9_]*%)"#, .identifier, []),
        (#"(?<![A-Za-z0-9_])(?:npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)(?:[ \t]+(?!(?:"# + TechnicalCommands.prosePattern + #")[.:]*(?![@./\\A-Za-z0-9_:=+-]))(?:--?[A-Za-z0-9_-]+|[@./\\A-Za-z0-9_:=+-]+|'[^'\r\n]*'|"[^"\r\n]*"))++"#, .command, []),
        (ipv4Pattern, .number, []),
        (ipv6Pattern, .number, []),
        (ipv6EndpointPattern, .number, []),
        (#"(?<![\p{L}\p{N}_])\+?[0-9][0-9 ()-]{6,}[0-9](?![\p{L}\p{N}_])"#, .number, []),
        (#"(?<![A-Za-z0-9_])[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}(?:[T ][0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?(?![A-Za-z0-9_])"#, .number, []),
        (#"(?<![A-Za-z0-9_])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\s?[AP]M)?(?![A-Za-z0-9_])"#, .number, [.caseInsensitive]),
        (#"(?<![A-Za-z0-9_])v?[0-9]+(?:\.[0-9]+){1,}(?![A-Za-z0-9_])"#, .version, []),
        (#"(?<![A-Za-z0-9_])[0-9a-f]{7,40}(?![A-Za-z0-9_])"#, .hash, [.caseInsensitive]),
    ]

    // UAX #9 W4 keeps `10:30`, `3:1`, and Persian or Arabic slash dates as one
    // number. Isolating each side separately reverses them in RTL paragraphs.
    private static let digitSequencePattern =
        #"[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*+"#
    private static let digitSequence = try? NSRegularExpression(pattern: digitSequencePattern)
    private static let plainNumber = try? NSRegularExpression(
        pattern: #"\A[%\u066A]?"# + digitSequencePattern + #"[%\u066A]?\z"#
    )

    private static let prosePattern = try? NSRegularExpression(
        pattern: #"(?<![A-Za-z0-9_])[A-Za-z]{2,}(?![A-Za-z0-9_])"#
    )
    private static let identifierPattern = try? NSRegularExpression(
        pattern: #"(?<![A-Za-z0-9_])[A-Za-z][A-Za-z0-9_.-]*(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])"#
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
        let direction = resolve(text, adjusted.counts, first: adjusted.first, options: options, technical: technical)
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
            // The option decides which letters vote, not what stays in one piece.
            isolations: intervention
                ? planInlineIsolation(text, blockDirection: resolved, technical: options.excludeTechnicalTokens
                    ? technical : findTechnicalTokenRanges(text, customIdentifiers: options.technicalIdentifiers))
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
    /// Code, URLs, paths and formulas are not prose, so their capitals do not vote.
    private static func usesUppercaseProse(_ text: String, ranges: [TechnicalTokenRange]) -> Bool {
        guard let regex = prosePattern else { return false }
        let string = text as NSString
        let opaque = ranges.filter { range in
            switch range.kind {
            case .code, .url, .email, .path, .command, .math, .html: return true
            case .version, .hash, .identifier, .number: return false
            }
        }.map(\.utf16Range).sorted { $0.lowerBound < $1.lowerBound }
        var next = 0
        var covered = 0
        var total = 0
        var capitalized = 0
        var hasLongCapitalizedWord = false
        for match in regex.matches(in: text, range: NSRange(location: 0, length: string.length)) {
            while next < opaque.count, opaque[next].lowerBound <= match.range.location {
                covered = max(covered, opaque[next].upperBound)
                next += 1
            }
            if covered > match.range.location { continue }
            total += 1
            let word = string.substring(with: match.range)
            guard word.allSatisfy({ $0.isUppercase && $0.isASCII }) else { continue }
            capitalized += 1
            if word.count > acronymMaximumLength { hasLongCapitalizedWord = true }
        }
        // `HTTP API` is an acronym sequence, not proof of uppercase prose.
        return total >= 2
            && hasLongCapitalizedWord
            && capitalized * 2 > total
    }

    public static func findTechnicalTokenRanges(
        _ text: String,
        customIdentifiers: Set<String> = []
    ) -> [TechnicalTokenRange] {
        let fullRange = NSRange(location: 0, length: (text as NSString).length)
        var ranges: [TechnicalTokenRange] = []
        CodeRanges.add(text, to: &ranges)
        ranges += mathRanges(text)
        let normalizedCustomIdentifiers = Set(customIdentifiers.map { $0.lowercased() })
        EmailAndPathRanges.add(text, to: &ranges)
        for (pattern, kind, regex) in technicalPatterns {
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
                if pattern == ipv4Pattern, !CodeRanges.isIPv4(value) { continue }
                if pattern == ipv6Pattern, !CodeRanges.isIPv6(value) { continue }
                if pattern == ipv6EndpointPattern,
                   !CodeRanges.isIPv6(String(value.dropFirst().prefix(while: { $0 != "]" }))) { continue }
                ranges.append(TechnicalTokenRange(text: value, utf16Range: range, kind: kind))
            }
        }

        NumericRanges.add(text, to: &ranges)
        for match in digitSequence?.matches(in: text, range: fullRange) ?? [] {
            let value = (text as NSString).substring(with: match.range)
            guard value.contains(where: { $0 == ":" || $0 == "/" || $0 == "\u{2044}" }) else { continue }
            ranges.append(TechnicalTokenRange(
                text: value,
                utf16Range: match.range.location..<(match.range.location + match.range.length),
                kind: .number
            ))
        }

        for regex in labelPatterns {
            for match in regex.matches(in: text, range: fullRange) {
                ranges.append(TechnicalTokenRange(
                    text: (text as NSString).substring(with: match.range),
                    utf16Range: match.range.location..<(match.range.location + match.range.length),
                    kind: .identifier
                ))
            }
        }

        let uppercaseProse = usesUppercaseProse(text, ranges: ranges)
        if let regex = identifierPattern {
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
        // Merge positions first: copying the text on every overlap is quadratic.
        var merged: [(range: Range<Int>, kind: TechnicalTokenKind)] = []
        for token in ranges {
            let range = token.utf16Range
            if let previous = merged.last?.range, range.lowerBound <= previous.upperBound {
                merged[merged.count - 1].range = previous.lowerBound..<max(previous.upperBound, range.upperBound)
            } else {
                merged.append((range, token.kind))
            }
        }
        return merged.map { token in
            TechnicalTokenRange(
                text: UnicodeClassifier.substring(text, utf16Range: token.range),
                utf16Range: token.range,
                kind: token.kind
            )
        }
    }

    public static func formatForDisplay(_ analysis: BidiAnalysis) -> String {
        guard analysis.interventionRequired, !analysis.isolations.isEmpty else {
            return analysis.text
        }
        let source = analysis.text as NSString
        var output = ""
        var open: [Int] = []
        var cursor = 0
        func append(through offset: Int) {
            output += source.substring(with: NSRange(location: cursor, length: offset - cursor))
            cursor = offset
        }
        func close(through offset: Int) {
            while let end = open.last, end <= offset {
                append(through: end)
                output.append("\u{2069}")
                open.removeLast()
            }
            append(through: offset)
        }
        for isolation in nestedIsolations(analysis) where isolation.utf16Range.lowerBound >= cursor {
            close(through: isolation.utf16Range.lowerBound)
            output.append(isolation.direction == .rightToLeft ? "\u{2067}" : "\u{2066}")
            open.append(isolation.utf16Range.upperBound)
        }
        close(through: source.length)
        return output
    }

    /// The isolates to draw, ordered by start; one can lie inside another.
    ///
    /// A value such as `10-20` splits an RTL phrase of an LTR block into neighbors
    /// that the block lays out from left to right. Here the phrase stays whole,
    /// and the value follows it in the list, inside its range.
    public static func nestedIsolations(_ analysis: BidiAnalysis) -> [BidiIsolation] {
        let source = analysis.text as NSString
        let flat = analysis.isolations.sorted { $0.utf16Range.lowerBound < $1.utf16Range.lowerBound }
        var result: [BidiIsolation] = []
        var index = 0
        while index < flat.count {
            var phrase = flat[index]
            index += 1
            guard phrase.direction == .rightToLeft else {
                result.append(phrase)
                continue
            }
            while index + 1 < flat.count {
                let value = flat[index]
                let next = flat[index + 1]
                guard value.kind == .number || value.kind == .version, next.direction == .rightToLeft,
                      isNeutralGap(source, phrase.utf16Range.upperBound, value.utf16Range.lowerBound),
                      isNeutralGap(source, value.utf16Range.upperBound, next.utf16Range.lowerBound) else { break }
                let range = phrase.utf16Range.lowerBound..<next.utf16Range.upperBound
                phrase = BidiIsolation(
                    text: source.substring(with: NSRange(location: range.lowerBound, length: range.count)),
                    direction: phrase.direction,
                    utf16Range: range,
                    codePointRange: phrase.codePointRange.lowerBound..<next.codePointRange.upperBound,
                    kind: phrase.kind
                )
                index += 2
            }
            result.append(phrase)
            guard phrase.text.contains(where: { $0.isNumber }) else { continue }
            let children = planInlineIsolation(
                phrase.text, blockDirection: .rightToLeft, technical: findTechnicalTokenRanges(phrase.text)
            )
            for child in children {
                let full = NSRange(location: 0, length: (child.text as NSString).length)
                if plainNumber?.firstMatch(in: child.text, range: full) != nil { continue }
                let offset = phrase.utf16Range.lowerBound
                let scalarOffset = phrase.codePointRange.lowerBound
                let start = child.utf16Range.lowerBound + offset
                let scalarStart = child.codePointRange.lowerBound + scalarOffset
                result.append(BidiIsolation(
                    text: child.text,
                    direction: child.direction,
                    utf16Range: start..<(start + child.utf16Range.count),
                    codePointRange: scalarStart..<(scalarStart + child.codePointRange.count),
                    kind: child.kind
                ))
            }
        }
        return result
    }

    /// Punctuation and blanks, but no letter and no paragraph break.
    private static func isNeutralGap(_ source: NSString, _ start: Int, _ end: Int) -> Bool {
        source.substring(with: NSRange(location: start, length: end - start)).unicodeScalars.allSatisfy {
            UnicodeClassifier.classifyNatural($0.value) == .neutral && !isParagraphBreak($0)
        }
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
        _ text: String,
        _ counts: StrongCharacterCounts,
        first: BidiDirection,
        options: BidiOptions,
        technical: [TechnicalTokenRange]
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
            if options.excludeTechnicalTokens, counts.rightToLeft > 0, counts.leftToRight > 0,
               GrammarEvidence.hasRTLGrammar(text, technical: technical) {
                return .rightToLeft
            }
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
        let source = ScalarSource(text)
        let runs = segmentDirectionalRuns(source.items)
        let pairs = TermSpans.pairedMarks(source.items)
        let technical = blockDirection == .leftToRight
            ? withoutEnclosedNumbers(source.items, technical: recognized, runs: runs)
            : recognized
        var spans = technical.map { token in
            IsolationSpan(
                direction: .leftToRight,
                range: source.scalarRange(token.utf16Range),
                kind: BidiIsolationKind(rawValue: token.kind.rawValue) ?? .identifier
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
            for token in technical[technicalIndex...] {
                let range = token.utf16Range
                if range.lowerBound >= run.range.upperBound || cursor >= run.range.upperBound { break }
                if cursor < range.lowerBound {
                    addOppositeRun(
                        source.items,
                        to: &spans,
                        direction: run.direction,
                        range: source.scalarRange(cursor..<range.lowerBound),
                        pairs: pairs
                    )
                }
                cursor = max(cursor, range.upperBound)
            }
            if cursor < run.range.upperBound {
                addOppositeRun(
                    source.items,
                    to: &spans,
                    direction: run.direction,
                    range: source.scalarRange(cursor..<run.range.upperBound),
                    pairs: pairs
                )
            }
        }
        let plan = normalizeIsolationPlan(
            source.items,
            spans,
            blockDirection: blockDirection,
            pairs: pairs
        )
        return graphemeSafePlan(source.items, plan).map { span in
            let range = source.utf16Range(span.range)
            return BidiIsolation(
                text: UnicodeClassifier.substring(text, utf16Range: range),
                direction: span.direction,
                utf16Range: range,
                codePointRange: span.range,
                kind: span.kind
            )
        }
    }

    /// Planning works on scalar positions only. Text and UTF-16 offsets are
    /// filled in once at the end, so a long message stays linear.
    private struct IsolationSpan {
        var direction: BidiDirection
        var range: Range<Int>
        var kind: BidiIsolationKind
    }

    /// Constant-time conversion between UTF-16 and scalar positions.
    private struct ScalarSource {
        let items: [UnicodeClassifier.Item]
        private let scalarIndex: [Int]

        init(_ text: String) {
            items = UnicodeClassifier.enumerate(text)
            var index: [Int] = []
            index.reserveCapacity(text.utf16.count + 1)
            for item in items {
                index.append(item.codePoint)
                // The middle of a surrogate pair rounds up to the next scalar.
                if item.scalar.value > 0xffff { index.append(item.codePoint + 1) }
            }
            index.append(items.count)
            scalarIndex = index
        }

        func scalarRange(_ range: Range<Int>) -> Range<Int> {
            scalarIndex[range.lowerBound]..<scalarIndex[range.upperBound]
        }

        func utf16Range(_ range: Range<Int>) -> Range<Int> {
            utf16(range.lowerBound)..<utf16(range.upperBound)
        }

        private func utf16(_ index: Int) -> Int {
            index < items.count ? items[index].utf16 : scalarIndex.count - 1
        }
    }

    /// Drops plain numbers that an RTL phrase encloses. In an LTR block,
    /// isolating them would cut one RTL phrase into siblings laid out left to
    /// right.
    private static func withoutEnclosedNumbers(
        _ items: [UnicodeClassifier.Item],
        technical: [TechnicalTokenRange],
        runs: [DirectionalRun]
    ) -> [TechnicalTokenRange] {
        let strongOffsets = items.filter {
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

    private static func segmentDirectionalRuns(_ items: [UnicodeClassifier.Item]) -> [DirectionalRun] {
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

    /// Trims neutral scalars, but keeps a bracket or quote whose partner is
    /// inside: `f(x)` is one term. A pair around the whole range stays outside.
    private static func addOppositeRun(
        _ items: [UnicodeClassifier.Item],
        to spans: inout [IsolationSpan],
        direction: BidiDirection,
        range: Range<Int>,
        pairs: [Int]?
    ) {
        func isNeutral(_ index: Int) -> Bool {
            UnicodeClassifier.classifyNatural(items[index].scalar.value) == .neutral
        }
        func isMark(_ index: Int) -> Bool {
            UnicodeClassifier.isCombiningMark(items[index].scalar.value)
        }
        var start = range.lowerBound
        var end = range.upperBound
        func isPairedInside(_ index: Int) -> Bool {
            guard let partner = pairs?[index] else { return false }
            return partner >= start && partner < end
        }
        while true {
            // A combining mark stays or goes with its base, so `❤️` is trimmed
            // like `✅` but `مثلاً` keeps its tanwin. A mark whose base is
            // outside the range stays.
            let from = start
            while start < end, !isPairedInside(start), isNeutral(start), start > from || !isMark(start) { start += 1 }
            while end > start, !isPairedInside(end - 1) {
                var base = end - 1
                while base > start, isMark(base) { base -= 1 }
                guard isNeutral(base), !isMark(base) else { break }
                end = base
            }
            guard let pairs, end - start >= 2, pairs[start] == end - 1 else { break }
            start += 1
            end -= 1
        }
        guard start < end else { return }
        spans.append(IsolationSpan(direction: direction, range: start..<end, kind: .oppositeDirectionRun))
    }

    private static func isParagraphBreak(_ scalar: UnicodeScalar) -> Bool {
        switch scalar.value {
        case 0x0a, 0x0d, 0x85, 0x1c...0x1e, 0x2029: return true
        default: return false
        }
    }

    /// RTL punctuation separates LTR fragments of an RTL sentence. ASCII
    /// punctuation inside a natural phrase stays in it, as in UAX #9.
    private static let hardFragmentSeparators: Set<UInt32> = [0x060c, 0x061b, 0x061f, 0x7c]

    private static func normalizeIsolationPlan(
        _ items: [UnicodeClassifier.Item],
        _ isolations: [IsolationSpan],
        blockDirection: BidiDirection,
        pairs: [Int]?
    ) -> [IsolationSpan] {
        var split: [IsolationSpan] = []
        for isolation in isolations {
            guard isolation.kind == .oppositeDirectionRun else {
                split.append(isolation)
                continue
            }
            var pieceStart = isolation.range.lowerBound
            for index in isolation.range {
                // A bracket that closes beyond the run encloses both directions.
                let partner = pairs?[index] ?? -1
                let crosses = partner >= 0 && !isolation.range.contains(partner)
                let separates = isolation.direction != .rightToLeft
                    && hardFragmentSeparators.contains(items[index].scalar.value)
                guard crosses || separates else { continue }
                addOppositeRun(
                    items,
                    to: &split,
                    direction: isolation.direction,
                    range: pieceStart..<index,
                    pairs: pairs
                )
                pieceStart = index + 1
            }
            addOppositeRun(
                items,
                to: &split,
                direction: isolation.direction,
                range: pieceStart..<isolation.range.upperBound,
                pairs: pairs
            )
        }
        split.sort {
            $0.range.lowerBound == $1.range.lowerBound
                ? $0.range.upperBound < $1.range.upperBound
                : $0.range.lowerBound < $1.range.lowerBound
        }

        let wholeTerms = blockDirection == .rightToLeft
        if wholeTerms {
            for index in split.indices where split[index].direction == .leftToRight {
                let range = split[index].range
                let previousEnd = index > 0 ? split[index - 1].range.upperBound : 0
                let nextStart = index + 1 < split.count ? split[index + 1].range.lowerBound : items.count
                let start = TermSpans.termStart(items, range.lowerBound, limit: previousEnd)
                let term = start..<TermSpans.termEnd(items, range.upperBound, limit: nextStart)
                split[index].range = pairs.map {
                    TermSpans.includeBrackets(items, term, pairs: $0, from: previousEnd, limit: nextStart)
                } ?? term
            }
        }

        var phrases: [IsolationSpan] = []
        for isolation in split {
            if let previous = phrases.last,
               previous.direction == isolation.direction,
               previous.range.upperBound <= isolation.range.lowerBound,
               joinsPhrase(
                   items,
                   previous.range.upperBound..<isolation.range.lowerBound,
                   previous.direction,
                   wholeTerms: wholeTerms
               ) {
                phrases[phrases.count - 1] = absorb(previous, isolation)
            } else {
                phrases.append(isolation)
            }
        }
        let merged = pairs.map {
            joinPairedPhrases(items, phrases, pairs: $0, wholeTerms: wholeTerms)
        } ?? phrases

        var paragraphs: [IsolationSpan] = []
        for isolation in merged {
            var piece = isolation
            var start = isolation.range.lowerBound
            for index in isolation.range where isParagraphBreak(items[index].scalar) {
                if start < index {
                    piece.range = start..<index
                    paragraphs.append(piece)
                }
                start = index + 1
            }
            if start < isolation.range.upperBound {
                piece.range = start..<isolation.range.upperBound
                paragraphs.append(piece)
            }
        }
        return paragraphs
    }

    /// Whitespace, and an operator between LTR terms, keep two isolates in one phrase.
    private static func joinsPhrase(
        _ items: [UnicodeClassifier.Item],
        _ range: Range<Int>,
        _ direction: BidiDirection,
        wholeTerms: Bool
    ) -> Bool {
        let gap = items[range]
        if gap.allSatisfy({ $0.scalar.properties.isWhitespace }) { return true }
        guard direction == .leftToRight else { return false }
        if wholeTerms { return TermSpans.joinsTerms(items, range.lowerBound, range.upperBound) }
        return gap.filter { $0.scalar != " " && $0.scalar != "\t" }.map(\.scalar) == ["+"]
    }

    private static func absorb(_ previous: IsolationSpan, _ next: IsolationSpan) -> IsolationSpan {
        IsolationSpan(
            direction: previous.direction,
            range: previous.range.lowerBound..<next.range.upperBound,
            kind: previous.kind == next.kind ? previous.kind : .oppositeDirectionRun
        )
    }

    /// Joins a phrase to a bracketed or quoted neighbor of the same direction:
    /// `GPT-4 (Turbo)`. The pair moves inside, so both marks face the right way.
    private static func joinPairedPhrases(
        _ items: [UnicodeClassifier.Item],
        _ phrases: [IsolationSpan],
        pairs: [Int],
        wholeTerms: Bool
    ) -> [IsolationSpan] {
        func isEnclosed(_ range: Range<Int>) -> Bool {
            range.lowerBound > 0 && range.upperBound < items.count
                && pairs[range.lowerBound - 1] == range.upperBound
        }
        var merged: [IsolationSpan] = []
        for (index, phrase) in phrases.enumerated() {
            merged.append(phrase)
            while merged.count > 1 {
                var next = merged[merged.count - 1]
                var previous = merged[merged.count - 2]
                guard previous.direction == next.direction,
                      previous.range.upperBound <= next.range.lowerBound else { break }
                let closes = isEnclosed(previous.range)
                let opens = isEnclosed(next.range)
                var from = previous.range.upperBound + (closes ? 1 : 0)
                let to = next.range.lowerBound - (opens ? 1 : 0)
                if opens, from < items.count, items[from].scalar == "." { from += 1 }
                guard from <= to,
                      joinsPhrase(items, from..<to, previous.direction, wholeTerms: wholeTerms) else { break }
                if closes {
                    previous.range = (previous.range.lowerBound - 1)..<previous.range.upperBound
                }
                if opens {
                    var end = next.range.upperBound + 1
                    if wholeTerms, next.direction == .leftToRight {
                        let limit = index + 1 < phrases.count
                            ? phrases[index + 1].range.lowerBound
                            : items.count
                        end = TermSpans.termEnd(items, end, limit: limit)
                    }
                    next.range = next.range.lowerBound..<end
                }
                merged.removeLast()
                merged[merged.count - 1] = absorb(previous, next)
            }
        }
        return merged
    }

    /// Widens isolates to whole graphemes. Mirrors graphemeSafePlan in the web core.
    private static func graphemeSafePlan(
        _ items: [UnicodeClassifier.Item],
        _ plan: [IsolationSpan]
    ) -> [IsolationSpan] {
        var result: [IsolationSpan] = []
        var conflictedEnd = -1
        for isolation in plan {
            var first = isolation.range.lowerBound
            var last = isolation.range.upperBound
            while first > 0 {
                let before = items[first - 1].scalar.value
                let current = items[first].scalar.value
                guard !UnicodeClassifier.isGraphemeControl(before),
                      UnicodeClassifier.extendsGrapheme(current)
                        || UnicodeClassifier.prependsGrapheme(before)
                        && !UnicodeClassifier.isGraphemeControl(current) else { break }
                first -= 1
            }
            while last < items.count, UnicodeClassifier.extendsGrapheme(items[last].scalar.value) { last += 1 }
            if first < conflictedEnd {
                conflictedEnd = max(conflictedEnd, last)
                continue
            }
            if let previous = result.last {
                let end = previous.range.upperBound
                if previous.direction != isolation.direction, first < end {
                    // Never impose two directions on parts of one grapheme.
                    result.removeLast()
                    conflictedEnd = max(end, last)
                    continue
                }
                if previous.direction == isolation.direction, first <= end {
                    result[result.count - 1].range = previous.range.lowerBound..<max(end, last)
                    continue
                }
            }
            result.append(IsolationSpan(direction: isolation.direction, range: first..<last, kind: isolation.kind))
        }
        return result
    }
}
