package io.github.codeinscrubs.bidilens.core

import kotlin.math.round

private data class CountResult(
    val counts: StrongCharacterCounts,
    val firstStrong: BidiDirection,
    val technicalTokens: List<TechnicalTokenRange>,
)

private fun countStrongCharacters(
    text: String,
    options: BidiOptions,
    excludeTechnicalTokens: Boolean = options.excludeTechnicalTokens,
): CountResult {
    val technical = if (excludeTechnicalTokens) {
        findTechnicalTokenRanges(text, options.technicalIdentifiers)
    } else {
        emptyList()
    }
    var ltr = 0
    var rtl = 0
    var first = BidiDirection.NEUTRAL
    var technicalIndex = 0
    val strict = options.strategy == BidiDetectionStrategy.FIRST_STRONG ||
        options.strategy == BidiDetectionStrategy.STRICT_UAX9
    var isolateDepth = 0

    text.forEachCodePoint { codePoint, utf16Index, _ ->
        if (options.strategy == BidiDetectionStrategy.STRICT_UAX9) {
            when (codePoint) {
                0x0a, 0x0d, 0x85, 0x1c, 0x1d, 0x1e, 0x2029 -> isolateDepth = 0
                0x2066, 0x2067, 0x2068 -> { isolateDepth += 1; return@forEachCodePoint }
                0x2069 -> { isolateDepth = (isolateDepth - 1).coerceAtLeast(0); return@forEachCodePoint }
                else -> if (isolateDepth > 0) return@forEachCodePoint
            }
        }
        while (technicalIndex < technical.size && utf16Index >= technical[technicalIndex].end) {
            technicalIndex += 1
        }
        val span = technical.getOrNull(technicalIndex)
        val excluded = span != null && utf16Index >= span.start && utf16Index < span.end
        if (!excluded) {
            val direction = if (strict) {
                classifyBidiStrongCodePoint(codePoint)
            } else {
                classifyNaturalCodePoint(codePoint)
            }
            when (direction) {
                BidiDirection.LTR -> ltr += 1
                BidiDirection.RTL -> rtl += 1
                BidiDirection.NEUTRAL -> Unit
            }
            if (first == BidiDirection.NEUTRAL && direction != BidiDirection.NEUTRAL) {
                first = direction
            }
        }
    }
    return CountResult(StrongCharacterCounts(ltr, rtl), first, technical)
}

private fun directionFromCounts(text: String, result: CountResult, options: BidiOptions): BidiDirection {
    return when (options.strategy) {
        BidiDetectionStrategy.LTR -> BidiDirection.LTR
        BidiDetectionStrategy.RTL -> BidiDirection.RTL
        BidiDetectionStrategy.INHERIT -> options.inheritedDirection
        BidiDetectionStrategy.FIRST_STRONG,
        BidiDetectionStrategy.STRICT_UAX9,
        -> if (result.counts.total < options.minimumStrongCharacters) {
            options.fallback
        } else if (result.firstStrong == BidiDirection.NEUTRAL) {
            options.fallback
        } else {
            result.firstStrong
        }
        BidiDetectionStrategy.CONTENT_MAJORITY -> {
            val counts = result.counts
            if (counts.total < options.minimumStrongCharacters) return options.fallback
            when {
                options.excludeTechnicalTokens && counts.rtl > 0 && counts.ltr > 0 &&
                    GrammarEvidence.hasRtlGrammar(text, result.technicalTokens) -> BidiDirection.RTL
                counts.rtl > counts.ltr &&
                    counts.rtl.toDouble() / counts.total >= options.majorityThreshold -> BidiDirection.RTL
                counts.ltr > counts.rtl &&
                    counts.ltr.toDouble() / counts.total >= options.majorityThreshold -> BidiDirection.LTR
                result.firstStrong != BidiDirection.NEUTRAL -> result.firstStrong
                else -> options.fallback
            }
        }
    }
}

private fun confidence(counts: StrongCharacterCounts, direction: BidiDirection): Double {
    if (counts.total == 0 || direction == BidiDirection.NEUTRAL) return 0.0
    val matching = if (direction == BidiDirection.RTL) counts.rtl else counts.ltr
    return round((matching.toDouble() / counts.total) * 10_000.0) / 10_000.0
}

private fun rawFirstStrong(text: String): BidiDirection {
    text.forEachCodePoint { codePoint, _, _ ->
        val direction = classifyBidiStrongCodePoint(codePoint)
        if (direction != BidiDirection.NEUTRAL) return direction
    }
    return BidiDirection.NEUTRAL
}

private fun resolvedDirection(direction: BidiDirection, options: BidiOptions): BidiDirection =
    if (direction != BidiDirection.NEUTRAL) direction
    else if (options.fallback != BidiDirection.NEUTRAL) options.fallback
    else options.inheritedDirection

fun detectDirection(text: String, options: BidiOptions = BidiOptions()): BidiDirection =
    directionFromCounts(text, countStrongCharacters(text, options), options)

private fun analyzeParagraph(
    text: String,
    start: Int,
    options: BidiOptions,
    result: CountResult,
): BidiParagraphAnalysis {
    val direction = directionFromCounts(text, result, options)
    return BidiParagraphAnalysis(
        text = text,
        utf16Start = start,
        utf16End = start + text.length,
        direction = direction,
        firstStrong = result.firstStrong,
        confidence = confidence(result.counts, direction),
        counts = result.counts,
        resolvedDirection = resolvedDirection(direction, options),
    )
}

private val defaultParagraphSeparator = Regex("\\r\\n|\\n|\\r|\\u0085|[\\u001C-\\u001E]|\\u2029")

private fun splitParagraphs(text: String): List<Pair<String, Int>> {
    val result = mutableListOf<Pair<String, Int>>()
    var start = 0
    for (match in defaultParagraphSeparator.findAll(text)) {
        result += text.substring(start, match.range.first) to start
        start = match.range.last + 1
    }
    result += text.substring(start) to start
    return result
}

/** Full immutable analysis. The source string is never rewritten. */
fun analyzeBidi(
    text: String,
    options: BidiOptions = BidiOptions(),
): BidiAnalysis {
    val result = countStrongCharacters(text, options)
    val raw = countStrongCharacters(
        text,
        options.copy(
            strategy = BidiDetectionStrategy.CONTENT_MAJORITY,
            excludeTechnicalTokens = false,
        ),
        excludeTechnicalTokens = false,
    )
    val direction = directionFromCounts(text, result, options)
    val resolved = resolvedDirection(direction, options)
    val interventionRequired = needsBidiIntervention(text, options)
    // Token scanning dominates the cost, so every step below shares one scan. A
    // single-paragraph message, the usual case, also shares it with the whole text.
    val sources = splitParagraphs(text)
    val paragraphCounts = sources.map { (paragraph, _) ->
        if (sources.size == 1) result else countStrongCharacters(paragraph, options)
    }
    val paragraphs = sources.mapIndexed { index, (paragraph, start) ->
        analyzeParagraph(paragraph, start, options, paragraphCounts[index])
    }
    return BidiAnalysis(
        text = text,
        direction = direction,
        resolvedDirection = resolved,
        firstStrong = result.firstStrong,
        rawFirstStrong = rawFirstStrong(text),
        confidence = confidence(result.counts, direction),
        counts = result.counts,
        rawCounts = raw.counts,
        paragraphs = paragraphs,
        mixed = raw.counts.ltr > 0 && raw.counts.rtl > 0,
        interventionRequired = interventionRequired,
        technicalTokens = result.technicalTokens,
        isolations = if (interventionRequired) {
            // A neighboring paragraph must not change which runs need isolation.
            val codePointOffsets = IntArray(text.length + 1)
            text.forEachCodePoint { codePoint, index, scalarIndex ->
                codePointOffsets[index] = scalarIndex
                codePointOffsets[index + Character.charCount(codePoint)] = scalarIndex + 1
            }
            paragraphs.flatMapIndexed { index, paragraph ->
                val start = paragraph.utf16Start
                val scalarStart = codePointOffsets[start]
                planInlineIsolation(
                    paragraph.text,
                    paragraph.resolvedDirection,
                    // The option decides which letters vote, not what stays in one piece.
                    if (options.excludeTechnicalTokens) {
                        paragraphCounts[index].technicalTokens
                    } else {
                        findTechnicalTokenRanges(paragraph.text, options.technicalIdentifiers)
                    },
                ).map { isolation ->
                    isolation.copy(
                        start = isolation.start + start,
                        end = isolation.end + start,
                        sourceRange = isolation.sourceRange.copy(
                            utf16Start = isolation.sourceRange.utf16Start + start,
                            utf16End = isolation.sourceRange.utf16End + start,
                            codePointStart = isolation.sourceRange.codePointStart + scalarStart,
                            codePointEnd = isolation.sourceRange.codePointEnd + scalarStart,
                        ),
                    )
                }
            }
        } else {
            emptyList()
        },
        security = scanBidiSecurity(text),
    )
}

/**
 * Shared non-interference gate. Ordinary LTR content in an LTR host is a
 * strict no-op; controls and inherited RTL contexts deliberately disable it.
 */
fun needsBidiIntervention(
    text: String,
    options: BidiOptions = BidiOptions(),
): Boolean {
    if (options.intervention == BidiIntervention.ALWAYS) return true
    if (hasBidiControls(text)) return true
    var hasLtr = false
    var hasRtl = false
    text.forEachCodePoint { codePoint, _, _ ->
        when (classifyBidiStrongCodePoint(codePoint)) {
            BidiDirection.LTR -> hasLtr = true
            BidiDirection.RTL -> hasRtl = true
            BidiDirection.NEUTRAL -> Unit
        }
    }
    if (hasRtl) return true
    return options.inheritedDirection == BidiDirection.RTL && (hasLtr || text.isNotEmpty())
}
