package io.github.codeinscrubs.bidilens.core

import io.github.codeinscrubs.bidilens.core.generated.TechnicalCommands

private val commandPrefix = Regex("""^([a-z]+)[ \t]+('[^']*'|"[^"]*"|[^ \t]+)""")

// Group loops are possessive: java.util.regex recurses once per repetition of a
// backtracking group, so a long number or command would overflow the stack.
private val digitSequence = Regex(
    "[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*+",
)
private val boundaryQueryPatterns = listOf(
    Regex("""\\b[A-Za-z0-9_-]+\\b"""),
    Regex("""\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\]"""),
)

private fun isAttachedQueryBoundary(codePoint: Int): Boolean =
    codePoint == '\\'.code || codePoint == '_'.code || Character.isLetter(codePoint) ||
        when (Character.getType(codePoint)) {
            Character.DECIMAL_DIGIT_NUMBER.toInt(), Character.LETTER_NUMBER.toInt(),
            Character.OTHER_NUMBER.toInt() -> true
            else -> false
        }

private fun addBoundaryQueryRanges(source: String, ranges: MutableList<TechnicalTokenRange>) {
    // A JVM lookbehind can inspect only the low surrogate of an astral neighbor.
    // Inspect complete adjacent code points without changing source coordinates.
    for (pattern in boundaryQueryPatterns) {
        for (match in pattern.findAll(source)) {
            val start = match.range.first
            val end = match.range.last + 1
            if ((start > 0 && isAttachedQueryBoundary(Character.codePointBefore(source, start))) ||
                (end < source.length && isAttachedQueryBoundary(Character.codePointAt(source, end)))) continue
            ranges.addRange(source, start, end, TechnicalTokenKind.CODE)
        }
    }
}

private fun isRecognizableCommand(value: String): Boolean {
    val match = commandPrefix.find(value) ?: return false
    return TechnicalCommands.isCommandArgument(match.groupValues[1], match.groupValues[2])
}

private fun trimUrlSuffix(value: String): String {
    val balance = IntArray(3)
    for (character in value) {
        val opening = "([{".indexOf(character)
        val closing = ")]}".indexOf(character)
        if (opening >= 0) balance[opening]++
        if (closing >= 0) balance[closing]--
    }
    var end = value.length
    while (end > 0) {
        val character = value[end - 1]
        if (character in technicalTrailingPunctuation) { end--; continue }
        val closing = ")]}".indexOf(character)
        if (closing < 0 || balance[closing] >= 0) break
        balance[closing]++
        end--
    }
    return value.substring(0, end)
}

private val DEFAULT_TECHNICAL_IDENTIFIERS = setOf(
    "ai", "api", "anthropic", "chatgpt", "claude", "cli", "codex", "copilot", "cursor",
    "deepseek", "electron", "gemini", "github", "gitlab", "grok", "huggingface",
    "javascript", "json", "llama", "markdown", "mistral", "node", "npm", "openai",
    "python", "qwen", "react", "rust", "svelte", "typescript", "url", "version",
    "vscode", "vue", "web", "webpack", "yaml", "angular", "astro", "chrome", "docker",
    "esbuild", "eslint", "firefox", "kubernetes", "kubectl", "nuxt", "playwright",
    "pnpm", "preact", "remix", "rollup", "safari", "stencil", "storybook", "tailwind",
    "turbopack", "vite", "vitest",
)

private val technicalTrailingPunctuation = setOf(
    '.', ',', ';', ':', '!', '?', '\u060C', '\u061B', '\u061F', '\u3002', '\u0964', '\u06D4',
)

private fun MutableList<TechnicalTokenRange>.addRange(
    source: String,
    start: Int,
    end: Int,
    kind: TechnicalTokenKind,
) {
    if (end > start) add(TechnicalTokenRange(source.substring(start, end), start, end, kind))
}

// JVM lookbehind may see just the low surrogate. Use the same L/N classes
// as the expression, and include marks for the standalone handle rule.
private fun hasAstralWordBefore(text: String, start: Int, includeMarks: Boolean = false): Boolean {
    if (start < 2 || !text[start - 1].isLowSurrogate()) return false
    val previous = Character.codePointBefore(text, start)
    if (isAttachedQueryBoundary(previous)) return true
    return includeMarks && when (Character.getType(previous)) {
        Character.NON_SPACING_MARK.toInt(), Character.COMBINING_SPACING_MARK.toInt(),
        Character.ENCLOSING_MARK.toInt() -> true
        else -> false
    }
}

private fun MutableList<TechnicalTokenRange>.addMatches(
    source: String,
    regex: Regex,
    kind: TechnicalTokenKind,
    group: Int = 0,
    normalize: (String) -> String = { it },
    validate: (String) -> Boolean = { true },
) {
    for (match in regex.findAll(source)) {
        val groupValue = match.groups[group] ?: continue
        if ((regex === mentionPattern || regex === phonePattern) &&
            hasAstralWordBefore(source, match.range.first, regex === mentionPattern)) continue
        val original = groupValue.value
        if (!validate(original)) continue
        val value = normalize(original)
        if (value.isEmpty()) continue
        addRange(source, groupValue.range.first, groupValue.range.first + value.length, kind)
    }
}

private fun trimTechnicalPunctuation(value: String): String {
    var end = value.length
    while (end > 0 && value[end - 1] in technicalTrailingPunctuation) end -= 1
    return value.substring(0, end)
}

private fun isIpv4(value: String): Boolean {
    val parts = value.split('.')
    return parts.size == 4 && parts.all { part ->
        part.length in 1..3 && part.all(Char::isDigit) && part.toIntOrNull() in 0..255
    }
}

private fun isIpv6(value: String): Boolean {
    if (':' !in value || !value.matches(ipv6CharactersPattern)) return false
    if (value.indexOf("::") != value.lastIndexOf("::")) return false
    val compressed = "::" in value
    val groups = if (compressed) {
        value.split("::").flatMap { side -> if (side.isEmpty()) emptyList() else side.split(':') }
    } else {
        value.split(':')
    }
    if (!groups.all { it.length in 1..4 && it.matches(hexPattern) }) return false
    return if (compressed) groups.size < 8 else groups.size == 8
}

// Android's ICU engine makes `\b`, `\d`, `\w` and `\s` Unicode-aware, while the
// JVM keeps them ASCII. Spelling the classes out keeps `API` recognizable in
// `APIهای` on a device as well as in a JVM unit test.
// The lookahead comes first so that most characters fail on the cheaper test.
private const val WORD_START = "(?=[A-Za-z0-9_])(?<![A-Za-z0-9_])"
private const val WORD_END = "(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])"
private const val WHITESPACE =
    "\\u0009-\\u000D \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF"

// Compiled once: this runs for every message, and compiling dominates short text.
private val htmlPattern = Regex("</?[A-Za-z][^<>\\r\\n]*>")
private val urlPattern = Regex("$WORD_START(?:https?|ftp)://[^$WHITESPACE<>{}\"']+", RegexOption.IGNORE_CASE)
private val pathPrefix = Regex("(?=[A-Za-z./~])(?<![\\p{L}\\p{N}_])(?:[A-Za-z]:[\\\\/]|\\.{0,2}/|~/)")
private val pathBody = Regex("[^$WHITESPACE<>()\\[\\]{}\"'“”‘’«»]+")

private fun addAbsolutePathRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    var cursor = 0
    while (cursor < text.length) {
        val prefix = pathPrefix.find(text, cursor) ?: break
        val start = prefix.range.first
        // Reject only this start, not the whole path. In 𞤀../x the second
        // dot can start ./x. Do not scan the unbounded body until accepted.
        cursor = start + 1
        if (hasAstralWordBefore(text, start)) continue
        val body = pathBody.matchAt(text, prefix.range.last + 1) ?: continue
        cursor = body.range.last + 1
        val value = trimTechnicalPunctuation(text.substring(start, cursor))
        ranges.addRange(text, start, start + value.length, TechnicalTokenKind.PATH)
    }
}

private val scopedPackagePattern = Regex("(?=@)(?<![A-Za-z0-9_@])@[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*", RegexOption.IGNORE_CASE)
private val mentionPattern = Regex("""(?=@)(?<![\p{L}\p{N}\p{M}_@.+%/-])@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?""")
private val environmentPattern = Regex("(?:\\$\\{?[A-Z_][A-Z0-9_]*\\}?|%[A-Z_][A-Z0-9_]*%)")
private val commandPattern = Regex(
    "$WORD_START(?:npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)" +
        "(?:[ \\t]+(?!(?:${TechnicalCommands.PROSE_PATTERN})[.:]*(?![@./\\\\A-Za-z0-9_:=+-]))" +
        "(?:--?[A-Za-z0-9_-]+|[@./\\\\A-Za-z0-9_:=+-]+|'[^'\\r\\n]*'|\"[^\"\\r\\n]*\"))++",
)
private val ipv4Pattern = Regex("$WORD_START(?:[0-9]{1,3}\\.){3}[0-9]{1,3}$WORD_END")
private val ipv6Pattern = Regex("(?=[0-9A-Fa-f:])(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![0-9A-Fa-f:])")
private val phonePattern = Regex("(?=[+0-9])(?<![\\p{L}\\p{N}_])\\+?[0-9][0-9 ()-]{6,}[0-9](?![\\p{L}\\p{N}_])")
private val datePattern = Regex(
    "$WORD_START[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}(?:[T ][0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?" +
        "(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?$WORD_END",
)
private val timePattern = Regex("$WORD_START[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:[$WHITESPACE]?[AP]M)?$WORD_END", RegexOption.IGNORE_CASE)
private val hashPattern = Regex("$WORD_START[0-9a-f]{7,40}$WORD_END", RegexOption.IGNORE_CASE)
private val numberedLabelPattern = Regex("$WORD_START[A-Z]{1,4}[$WHITESPACE]+(?:[IVXLCDM]{1,8}|[0-9]{1,3})$WORD_END")
private val slashLabelPattern = Regex("$WORD_START[A-Z]{1,4}/[A-Z]{1,4}$WORD_END")
private val formulaLabelPattern = Regex("$WORD_START[A-Z]$WORD_END(?=[$WHITESPACE]*(?:=|:|\u2192|->))")
private val customIdentifierPattern = Regex("^[A-Za-z][A-Za-z0-9_.-]*$")
private val identifierPattern = Regex("$WORD_START[A-Za-z][A-Za-z0-9_.-]*$WORD_END")
private val prosePattern = Regex("$WORD_START[A-Za-z]{2,}$WORD_END")
private val camelCasePattern = Regex("[a-z][A-Z]")
private val capitalsPattern = Regex("^[A-Z]{2,}$")
private val fenceOpenerPattern = Regex("^ {0,3}(`{3,}|~{3,})(.*)$")
private val fenceCloserPattern = Regex("^ {0,3}(`+|~+)[ \\t]*$")
private val lineBreakPattern = Regex("\\r\\n|\\r|\\n")
private val opaqueKinds = setOf(
    TechnicalTokenKind.CODE,
    TechnicalTokenKind.URL,
    TechnicalTokenKind.EMAIL,
    TechnicalTokenKind.PATH,
    TechnicalTokenKind.COMMAND,
    TechnicalTokenKind.MATH,
    TechnicalTokenKind.HTML,
)
private val ipv6EndpointPattern = Regex("\\[[0-9A-Fa-f:]+\\](?::[0-9]{1,5}(?![0-9]))?")
private val ipv6CharactersPattern = Regex("^[0-9A-Fa-f:]+$")
private val hexPattern = Regex("^[0-9A-Fa-f]+$")
private val versionPattern = Regex("${WORD_START}v?[0-9]+(?:\\.[0-9]+)++")

private data class Fence(val marker: Char, val length: Int, val start: Int)

private fun addCodeRanges(source: String, ranges: MutableList<TechnicalTokenRange>) {
    var fence: Fence? = null
    val closedFences = mutableListOf<IntRange>()
    var lineStart = 0
    while (lineStart < source.length) {
        var lineEnd = lineStart
        while (lineEnd < source.length && source[lineEnd] != '\r' && source[lineEnd] != '\n') lineEnd += 1
        var nextLine = lineEnd
        if (nextLine < source.length && source[nextLine] == '\r') nextLine += 1
        if (nextLine < source.length && source[nextLine] == '\n') nextLine += 1
        val line = source.substring(lineStart, lineEnd)
        val active = fence
        if (active == null) {
            val opener = fenceOpenerPattern.find(line)
            val marker = opener?.groups?.get(1)?.value
            val info = opener?.groups?.get(2)?.value.orEmpty()
            if (marker != null && !(marker[0] == '`' && '`' in info)) {
                fence = Fence(marker[0], marker.length, lineStart)
            }
        } else {
            val closer = fenceCloserPattern.find(line)?.groups?.get(1)?.value
            if (closer != null && closer[0] == active.marker && closer.length >= active.length) {
                closedFences += active.start until nextLine
                fence = null
            }
        }
        lineStart = nextLine
    }

    var hasOutsideNaturalText = false
    var fenceIndex = 0
    source.forEachCodePoint { codePoint, utf16Index, _ ->
        while (fenceIndex < closedFences.size && utf16Index > closedFences[fenceIndex].last) fenceIndex += 1
        val inside = fenceIndex < closedFences.size && utf16Index in closedFences[fenceIndex]
        if (!inside && classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL) {
            hasOutsideNaturalText = true
        }
    }
    if (hasOutsideNaturalText) {
        for (span in closedFences) {
            ranges.addRange(source, span.first, span.last + 1, TechnicalTokenKind.CODE)
        }
    }

    var offset = 0
    for (line in source.split(lineBreakPattern)) {
        val runs = mutableListOf<Pair<Int, Int>>()
        var index = 0
        while (index < line.length) {
            if (line[index] != '`') {
                index += 1
                continue
            }
            val start = index
            while (index < line.length && line[index] == '`') index += 1
            runs += start to (index - start)
        }
        val suffixMaximum = IntArray(runs.size + 1)
        for (runIndex in runs.indices.reversed()) {
            suffixMaximum[runIndex] = maxOf(runs[runIndex].second, suffixMaximum[runIndex + 1])
        }
        var runIndex = 0
        var cursor = runs.firstOrNull()?.first ?: 0
        while (runIndex < runs.size) {
            val (runStart, runLength) = runs[runIndex]
            val openerEnd = runStart + runLength
            if (cursor >= openerEnd) {
                runIndex += 1
                cursor = runs.getOrNull(runIndex)?.first ?: 0
                continue
            }
            val available = openerEnd - cursor
            val delimiterLength = minOf(
                available,
                maxOf(available / 2, suffixMaximum[runIndex + 1]),
            )
            if (delimiterLength == 0) {
                runIndex += 1
                cursor = runs.getOrNull(runIndex)?.first ?: 0
                continue
            }
            var closingRunIndex = runIndex
            var closingStart = cursor + delimiterLength
            if (available - delimiterLength < delimiterLength) {
                closingRunIndex += 1
                while (closingRunIndex < runs.size && runs[closingRunIndex].second < delimiterLength) {
                    closingRunIndex += 1
                }
                if (closingRunIndex >= runs.size) {
                    runIndex += 1
                    cursor = runs.getOrNull(runIndex)?.first ?: 0
                    continue
                }
                closingStart = runs[closingRunIndex].first
            }
            val end = closingStart + delimiterLength
            ranges.addRange(source, offset + cursor, offset + end, TechnicalTokenKind.CODE)
            runIndex = closingRunIndex
            cursor = end
        }
        offset += line.length
        if (offset < source.length && source[offset] == '\r') offset += 1
        if (offset < source.length && source[offset] == '\n') offset += 1
    }
}

/**
 * Acronyms are short. A longer all-capital word is emphasized prose, not an
 * identifier, and must keep deciding the natural-language base direction.
 */
private const val ACRONYM_MAXIMUM_LENGTH = 5

private fun isKnownTechnicalWord(value: String, custom: Set<String>): Boolean {
    val normalized = value.lowercase()
    return normalized in DEFAULT_TECHNICAL_IDENTIFIERS || normalized in custom
}

/**
 * Reports whether capitals are the block's prose style rather than an
 * identifier signal. `PLEASE READ THIS WARNING` is emphasized natural language;
 * the same `API` token inside mixed-case prose is an acronym. Code, URLs, paths
 * and formulas are not prose, so their capitals do not vote.
 */
private fun usesUppercaseProse(text: String, ranges: List<TechnicalTokenRange>): Boolean {
    val opaque = ranges.filter { it.kind in opaqueKinds }.sortedBy { it.start }
    var next = 0
    var covered = 0
    var total = 0
    var capitalized = 0
    var hasLongCapitalizedWord = false
    for (match in prosePattern.findAll(text)) {
        while (next < opaque.size && opaque[next].start <= match.range.first) {
            covered = maxOf(covered, opaque[next].end)
            next += 1
        }
        if (covered > match.range.first) continue
        total += 1
        if (match.value.all { it in 'A'..'Z' }) {
            capitalized += 1
            if (match.value.length > ACRONYM_MAXIMUM_LENGTH) hasLongCapitalizedWord = true
        }
    }
    // `HTTP API` is an acronym sequence, not proof of an uppercase prose style.
    return total >= 2 && hasLongCapitalizedWord && capitalized * 2 > total
}

private fun isTechnicalIdentifier(
    token: String,
    custom: Set<String>,
    uppercaseProse: Boolean,
): Boolean {
    if (isKnownTechnicalWord(token, custom)) return true
    // A hyphenated token is technical when a segment is itself a known technical
    // word (`react-markdown`), not merely because it is hyphenated. `well-known`
    // and `state-of-the-art` are ordinary English and stay direction evidence.
    if (token.contains('-') &&
        token.split('-').any { it.isNotEmpty() && isKnownTechnicalWord(it, custom) }
    ) {
        return true
    }
    // The hyphen is deliberately absent here: only digits, underscores, and dots
    // are structural identifier syntax.
    return token.any { it.isDigit() || it == '_' || it == '.' } ||
        camelCasePattern.containsMatchIn(token) ||
        (
            !uppercaseProse &&
                token.length <= ACRONYM_MAXIMUM_LENGTH &&
                token.matches(capitalsPattern)
            )
}

/** Forward-only math heuristic, matching the core dollar-boundary policy. */
private fun isMathWhitespace(char: Char): Boolean = char in '\u0009'..'\u000d' || char in '\u2000'..'\u200a' ||
    char in " \u00a0\u1680\u2028\u2029\u202f\u205f\u3000\ufeff"

private fun addMathRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    val scanned = mutableMapOf("$" to -1, "$$" to -1, "\\)" to -1, "\\]" to -1)
    var i = 0
    while (i < text.length) {
        val paren = text.startsWith("\\(", i)
        val bracket = text.startsWith("\\[", i)
        if (text[i] == '\\' && !paren && !bracket) { i += 2; continue }
        val delimiter = when {
            text.startsWith("$$", i) -> "$$"
            text[i] == '$' -> "$"
            paren -> "\\)"
            bracket -> "\\]"
            else -> ""
        }
        if (delimiter.isEmpty() || i < scanned.getValue(delimiter)) { i++; continue }
        if (delimiter == "$" && (i + 1 == text.length || isMathWhitespace(text[i + 1]))) { i++; continue }
        val display = delimiter == "$$" || bracket
        var end = i + if (paren || bracket) 2 else delimiter.length
        while (end < text.length && (display || (text[end] != '\r' && text[end] != '\n')) && !text.startsWith(delimiter, end)) {
            end += if (text[end] == '\\' && end + 1 < text.length && text[end + 1] != '\r' && text[end + 1] != '\n') 2 else 1
        }
        if (text.startsWith(delimiter, end) && (delimiter != "$" || end > i + 1)) {
            val next = text.getOrNull(end + 1)
            if (delimiter == "$" && (isMathWhitespace(text[end - 1]) || next in '0'..'9' || next in '\u0660'..'\u0669' || next in '\u06f0'..'\u06f9')) {
                i = end
                continue
            }
            ranges.addRange(text, i, end + delimiter.length, TechnicalTokenKind.MATH)
            i = end + delimiter.length
        } else {
            scanned[delimiter] = end
            i++
        }
    }
}

/** `1.2.3a` keeps `1.2`: a group that runs into a word is not part of the version. */
private fun addVersionRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    for (match in versionPattern.findAll(text)) {
        val start = match.range.first
        var end = match.range.last + 1
        val next = text.getOrNull(end)
        if (next != null && (next in 'A'..'Z' || next in 'a'..'z' || next in '0'..'9' || next == '_')) {
            end = text.lastIndexOf('.', end - 1)
            if (text.indexOf('.', start) >= end) continue
        }
        ranges.addRange(text, start, end, TechnicalTokenKind.VERSION)
    }
}

/** Finds technical spans that should not decide natural-language direction. */
fun findTechnicalTokenRanges(
    text: String,
    technicalIdentifiers: Set<String> = emptySet(),
): List<TechnicalTokenRange> {
    val ranges = mutableListOf<TechnicalTokenRange>()
    addCodeRanges(text, ranges)
    addBoundaryQueryRanges(text, ranges)
    ranges.addMatches(text, htmlPattern, TechnicalTokenKind.HTML)
    addMathRanges(text, ranges)

    for (match in urlPattern.findAll(text)) {
        val value = trimUrlSuffix(match.value)
        ranges.addRange(text, match.range.first, match.range.first + value.length, TechnicalTokenKind.URL)
    }

    addEmailRanges(text, ranges)
    addRelativePathRanges(text, ranges)
    addAbsolutePathRanges(text, ranges)
    ranges.addMatches(
        text,
        scopedPackagePattern,
        TechnicalTokenKind.IDENTIFIER,
    )
    ranges.addMatches(text, mentionPattern, TechnicalTokenKind.IDENTIFIER)
    ranges.addMatches(
        text,
        environmentPattern,
        TechnicalTokenKind.IDENTIFIER,
    )
    ranges.addMatches(
        text,
        commandPattern,
        TechnicalTokenKind.COMMAND,
        validate = ::isRecognizableCommand,
    )
    ranges.addMatches(
        text,
        ipv4Pattern,
        TechnicalTokenKind.NUMBER,
        validate = ::isIpv4,
    )
    ranges.addMatches(
        text,
        ipv6Pattern,
        TechnicalTokenKind.NUMBER,
        validate = ::isIpv6,
    )
    ranges.addMatches(
        text,
        ipv6EndpointPattern,
        TechnicalTokenKind.NUMBER,
        validate = { value -> isIpv6(value.substring(1, value.indexOf(']'))) },
    )
    ranges.addMatches(
        text,
        phonePattern,
        TechnicalTokenKind.NUMBER,
    )
    ranges.addMatches(
        text,
        datePattern,
        TechnicalTokenKind.NUMBER,
    )
    ranges.addMatches(
        text,
        timePattern,
        TechnicalTokenKind.NUMBER,
    )
    addVersionRanges(text, ranges)
    ranges.addMatches(
        text,
        hashPattern,
        TechnicalTokenKind.HASH,
    )
    addNumericRanges(text, ranges)
    // UAX #9 W4 keeps `10:30`, `3:1`, and `۱۴۰۵/۰۱/۰۲` as one number. Isolating
    // each side separately would reverse them in an RTL paragraph.
    ranges.addMatches(
        text,
        digitSequence,
        TechnicalTokenKind.NUMBER,
        validate = { value -> value.any { it == ':' || it == '/' || it == '\u2044' } },
    )

    // Compact labels such as `CN IX`, `API 2`, and `RNA/DNA` are one LTR unit, and
    // a capital that introduces a formula (`A:`, `X =`) is not English prose.
    ranges.addMatches(
        text,
        numberedLabelPattern,
        TechnicalTokenKind.IDENTIFIER,
    )
    ranges.addMatches(
        text,
        slashLabelPattern,
        TechnicalTokenKind.IDENTIFIER,
    )
    ranges.addMatches(
        text,
        formulaLabelPattern,
        TechnicalTokenKind.IDENTIFIER,
    )

    val custom = technicalIdentifiers
        .asSequence()
        .filter { it.matches(customIdentifierPattern) }
        .map(String::lowercase)
        .toSet()
    val uppercaseProse = usesUppercaseProse(text, ranges)
    for (match in identifierPattern.findAll(text)) {
        if (isTechnicalIdentifier(match.value, custom, uppercaseProse)) {
            ranges.addRange(text, match.range.first, match.range.last + 1, TechnicalTokenKind.IDENTIFIER)
        }
    }

    val sorted = ranges.sortedWith(compareBy<TechnicalTokenRange> { it.start }.thenByDescending { it.end })
    // Merge positions first: copying the text on every overlap is quadratic.
    val merged = mutableListOf<TechnicalTokenRange>()
    for (range in sorted) {
        val previous = merged.lastOrNull()
        if (previous != null && range.start <= previous.end) {
            if (range.end > previous.end) merged[merged.lastIndex] = previous.copy(end = range.end)
        } else {
            merged += range
        }
    }
    return merged.map { range ->
        if (range.text.length == range.end - range.start) range
        else range.copy(text = text.substring(range.start, range.end))
    }
}
