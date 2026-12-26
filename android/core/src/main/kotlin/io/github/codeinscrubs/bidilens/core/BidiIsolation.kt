package io.github.codeinscrubs.bidilens.core

private fun TechnicalTokenKind.toIsolationKind(): BidiIsolationKind = when (this) {
    TechnicalTokenKind.CODE -> BidiIsolationKind.CODE
    TechnicalTokenKind.URL -> BidiIsolationKind.URL
    TechnicalTokenKind.EMAIL -> BidiIsolationKind.EMAIL
    TechnicalTokenKind.PATH -> BidiIsolationKind.PATH
    TechnicalTokenKind.VERSION -> BidiIsolationKind.VERSION
    TechnicalTokenKind.HASH -> BidiIsolationKind.HASH
    TechnicalTokenKind.IDENTIFIER -> BidiIsolationKind.IDENTIFIER
    TechnicalTokenKind.NUMBER -> BidiIsolationKind.NUMBER
    TechnicalTokenKind.COMMAND -> BidiIsolationKind.COMMAND
    TechnicalTokenKind.MATH -> BidiIsolationKind.MATH
    TechnicalTokenKind.HTML -> BidiIsolationKind.HTML
}

private fun resolveNeutralRuns(runs: List<DirectionalRun>): List<DirectionalRun> {
    val previous = MutableList(runs.size) { BidiDirection.NEUTRAL }
    val next = MutableList(runs.size) { BidiDirection.NEUTRAL }
    var direction = BidiDirection.NEUTRAL
    for (index in runs.indices) {
        previous[index] = direction
        if (runs[index].direction != BidiDirection.NEUTRAL) direction = runs[index].direction
    }
    direction = BidiDirection.NEUTRAL
    for (index in runs.indices.reversed()) {
        next[index] = direction
        if (runs[index].direction != BidiDirection.NEUTRAL) direction = runs[index].direction
    }
    return runs.mapIndexed { index, run ->
        if (run.direction != BidiDirection.NEUTRAL) return@mapIndexed run
        val before = previous[index]
        val after = next[index]
        run.copy(
            direction = when {
                before == after && before != BidiDirection.NEUTRAL -> before
                before != BidiDirection.NEUTRAL -> before
                else -> after
            },
        )
    }
}

fun segmentDirectionalRuns(text: String): List<DirectionalRun> {
    if (text.isEmpty()) return emptyList()
    val raw = mutableListOf<DirectionalRun>()
    var currentDirection: BidiDirection? = null
    var currentStart = 0
    var currentEnd = 0
    text.forEachCodePoint { codePoint, utf16Index, _ ->
        val direction = classifyNaturalCodePoint(codePoint)
        val charEnd = utf16Index + Character.charCount(codePoint)
        if (currentDirection == null) {
            currentDirection = direction
            currentStart = utf16Index
            currentEnd = charEnd
        } else if (currentDirection == direction) {
            currentEnd = charEnd
        } else {
            raw += DirectionalRun(
                text.substring(currentStart, currentEnd),
                currentDirection,
                currentStart,
                currentEnd,
            )
            currentDirection = direction
            currentStart = utf16Index
            currentEnd = charEnd
        }
    }
    raw += DirectionalRun(text.substring(currentStart, currentEnd), currentDirection!!, currentStart, currentEnd)
    // Merge positions first: joining the text on every step is quadratic.
    val merged = mutableListOf<DirectionalRun>()
    for (run in resolveNeutralRuns(raw)) {
        val last = merged.lastOrNull()
        if (last != null && last.direction == run.direction) {
            merged[merged.lastIndex] = last.copy(end = run.end)
        } else {
            merged += run
        }
    }
    return merged.map { run ->
        if (run.text.length == run.end - run.start) run else run.copy(text = text.substring(run.start, run.end))
    }
}

/**
 * Trims neutral characters, but keeps a bracket or quote whose partner is
 * inside: `f(x)` is one term. A pair around the whole range stays outside.
 */
private fun trimNeutralBoundaries(text: String, from: Int, to: Int, pairs: IntArray?): IntRange {
    var range = trimOnce(text, from, to, pairs)
    while (pairs != null && range.last > range.first && pairs[range.first] == range.last) {
        range = trimOnce(text, range.first + 1, range.last, pairs)
    }
    return range
}

/**
 * A combining mark stays or goes with its base, so `❤️` is trimmed like `✅`
 * but `مثلاً` keeps its tanwin. A mark whose base is outside the range stays.
 */
private fun trimOnce(text: String, originalStart: Int, originalEnd: Int, pairs: IntArray?): IntRange {
    var start = originalStart
    var end = originalEnd
    while (start < end) {
        if (pairs != null && pairs[start] > start && pairs[start] < end) break
        val codePoint = Character.codePointAt(text, start)
        if (classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL ||
            (start == originalStart && isCombiningMarkCodePoint(codePoint))
        ) break
        start += Character.charCount(codePoint)
    }
    while (end > start) {
        if (pairs != null && pairs[end - 1] >= start && pairs[end - 1] < end) break
        var codePoint = Character.codePointBefore(text, end)
        var base = end - Character.charCount(codePoint)
        while (base > start && isCombiningMarkCodePoint(codePoint)) {
            codePoint = Character.codePointBefore(text, base)
            base -= Character.charCount(codePoint)
        }
        if (classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL ||
            isCombiningMarkCodePoint(codePoint)
        ) break
        end = base
    }
    return start until end
}

/**
 * Planning works on UTF-16 positions only. Text and code point offsets are
 * filled in once at the end, so a long message stays linear.
 */
private data class IsolationSpan(
    val direction: BidiDirection,
    val start: Int,
    val end: Int,
    val kind: BidiIsolationKind,
)

/** Spans are ordered and disjoint, so one pass finds every code point offset. */
private fun materialize(text: String, spans: List<IsolationSpan>): List<BidiIsolation> {
    var utf16 = 0
    var codePoints = 0
    fun offsetAt(target: Int): Int {
        codePoints += text.codePointCount(utf16, target)
        utf16 = target
        return codePoints
    }
    return spans.map { span ->
        val codePointStart = offsetAt(span.start)
        BidiIsolation(
            text = text.substring(span.start, span.end),
            direction = span.direction,
            start = span.start,
            end = span.end,
            sourceRange = BidiSourceRange(
                utf16Start = span.start,
                utf16End = span.end,
                codePointStart = codePointStart,
                codePointEnd = offsetAt(span.end),
            ),
            kind = span.kind,
        )
    }
}

private fun MutableList<IsolationSpan>.addOppositeRun(
    text: String,
    direction: BidiDirection,
    start: Int,
    end: Int,
    pairs: IntArray?,
) {
    val trimmed = trimNeutralBoundaries(text, start, end, pairs)
    if (!trimmed.isEmpty()) {
        this += IsolationSpan(direction, trimmed.first, trimmed.last + 1, BidiIsolationKind.OPPOSITE_DIRECTION_RUN)
    }
}

private const val HARD_FRAGMENT_SEPARATORS = "\u060C\u061B\u061F|"

/** Digits joined only by separators that UAX #9 W4 keeps in one number. */
private val plainNumber = Regex(
    "[%\u066A]?[0-9\u0660-\u0669\u06F0-\u06F9]+" +
        "(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*[%\u066A]?",
)

/**
 * Drops plain numbers that an RTL phrase encloses. In an LTR block, isolating
 * them would cut one RTL phrase into siblings laid out left to right.
 */
private fun withoutEnclosedNumbers(
    text: String,
    technical: List<TechnicalTokenRange>,
    runs: List<DirectionalRun>,
): List<TechnicalTokenRange> {
    var runIndex = 0
    var measured = -1
    var first = 0
    var last = 0
    return technical.filter { range ->
        while (runIndex < runs.size && runs[runIndex].end <= range.start) runIndex += 1
        val run = runs.getOrNull(runIndex)
        if (run == null || run.direction != BidiDirection.RTL || range.end > run.end ||
            !plainNumber.matches(range.text)
        ) return@filter true
        if (measured != runIndex) {
            measured = runIndex
            first = run.end
            last = run.start
            run.text.forEachCodePoint { codePoint, utf16Index, _ ->
                if (classifyNaturalCodePoint(codePoint) == BidiDirection.RTL) {
                    first = minOf(first, run.start + utf16Index)
                    last = run.start + utf16Index
                }
            }
        }
        first >= range.start || last < range.end
    }
}

/**
 * Keeps an LTR phrase in source order while leaving RTL punctuation between
 * independently ordered fragments outside the isolates. ASCII punctuation
 * inside a natural phrase stays in it, as in UAX #9. A bracket that closes
 * beyond a run encloses both directions and stays outside too.
 */
private fun normalizeIsolationPlan(
    text: String,
    isolations: List<IsolationSpan>,
    blockDirection: BidiDirection,
    pairs: IntArray?,
): List<IsolationSpan> {
    val split = mutableListOf<IsolationSpan>()
    for (isolation in isolations) {
        if (isolation.kind != BidiIsolationKind.OPPOSITE_DIRECTION_RUN) {
            split += isolation
            continue
        }
        var pieceStart = isolation.start
        for (cursor in isolation.start until isolation.end) {
            val partner = pairs?.get(cursor) ?: -1
            val crosses = partner >= 0 && (partner < isolation.start || partner >= isolation.end)
            if (!crosses &&
                (isolation.direction == BidiDirection.RTL || text[cursor] !in HARD_FRAGMENT_SEPARATORS)
            ) continue
            split.addOppositeRun(text, isolation.direction, pieceStart, cursor, pairs)
            pieceStart = cursor + 1
        }
        split.addOppositeRun(text, isolation.direction, pieceStart, isolation.end, pairs)
    }

    val ordered = split.sortedWith(compareBy<IsolationSpan> { it.start }.thenBy { it.end }).toMutableList()
    val wholeTerms = blockDirection == BidiDirection.RTL
    if (wholeTerms) {
        for ((index, isolation) in ordered.withIndex()) {
            if (isolation.direction != BidiDirection.LTR) continue
            val from = ordered.getOrNull(index - 1)?.end ?: 0
            val limit = ordered.getOrNull(index + 1)?.start ?: text.length
            var term = termStart(text, isolation.start, from) until termEnd(text, isolation.end, limit)
            if (pairs != null) term = includeBrackets(text, term, pairs, from, limit)
            ordered[index] = isolation.copy(start = term.first, end = term.last + 1)
        }
    }

    val phrases = mutableListOf<IsolationSpan>()
    for (isolation in ordered) {
        val previous = phrases.lastOrNull()
        if (previous != null && previous.direction == isolation.direction && previous.end <= isolation.start &&
            joinsPhrase(text, previous.end, isolation.start, previous.direction, wholeTerms)
        ) {
            phrases[phrases.lastIndex] = absorb(previous, isolation)
        } else {
            phrases += isolation
        }
    }
    val merged = if (pairs == null) phrases else joinPairedPhrases(text, phrases, pairs, wholeTerms)

    val paragraphs = mutableListOf<IsolationSpan>()
    for (isolation in merged) {
        var start = isolation.start
        for (index in isolation.start until isolation.end) {
            if (text[index] !in PARAGRAPH_BREAKS) continue
            if (start < index) paragraphs += isolation.copy(start = start, end = index)
            start = index + 1
        }
        if (start < isolation.end) paragraphs += isolation.copy(start = start)
    }
    return paragraphs
}

/** Whitespace, and an operator between LTR terms, keep two isolates in one phrase. */
private fun joinsPhrase(text: String, start: Int, end: Int, direction: BidiDirection, wholeTerms: Boolean): Boolean {
    val gap = text.substring(start, end)
    if (gap.all(Char::isWhitespace)) return true
    if (direction != BidiDirection.LTR) return false
    return if (wholeTerms) joinsTerms(text, start, end) else gap.trim(' ', '\t') == "+"
}

private fun absorb(previous: IsolationSpan, next: IsolationSpan): IsolationSpan = previous.copy(
    end = next.end,
    kind = if (previous.kind == next.kind) previous.kind else BidiIsolationKind.OPPOSITE_DIRECTION_RUN,
)

/**
 * Joins a phrase to a bracketed or quoted neighbor of the same direction:
 * `GPT-4 (Turbo)`. The pair moves inside, so both marks face the right way.
 */
private fun joinPairedPhrases(
    text: String,
    phrases: List<IsolationSpan>,
    pairs: IntArray,
    wholeTerms: Boolean,
): List<IsolationSpan> {
    fun enclosed(phrase: IsolationSpan): Boolean =
        phrase.start > 0 && phrase.end < text.length && pairs[phrase.start - 1] == phrase.end
    val merged = mutableListOf<IsolationSpan>()
    for ((index, phrase) in phrases.withIndex()) {
        merged += phrase
        while (merged.size > 1) {
            var next = merged[merged.lastIndex]
            var previous = merged[merged.lastIndex - 1]
            if (previous.direction != next.direction || previous.end > next.start) break
            val closes = enclosed(previous)
            val opens = enclosed(next)
            var from = previous.end + (if (closes) 1 else 0)
            val to = next.start - (if (opens) 1 else 0)
            if (opens && text.getOrNull(from) == '.') from += 1
            if (from > to || !joinsPhrase(text, from, to, previous.direction, wholeTerms)) break
            if (closes) previous = previous.copy(start = previous.start - 1)
            if (opens) {
                next = next.copy(end = next.end + 1)
                if (wholeTerms && next.direction == BidiDirection.LTR) {
                    val limit = phrases.getOrNull(index + 1)?.start ?: text.length
                    next = next.copy(end = termEnd(text, next.end, limit))
                }
            }
            merged.removeAt(merged.lastIndex)
            merged[merged.lastIndex] = absorb(previous, next)
        }
    }
    return merged
}

private const val PARAGRAPH_BREAKS = "\r\n\u0085\u001c\u001d\u001e\u2029"

/** Widens isolates to whole graphemes. Mirrors graphemeSafePlan in the web core. */
private fun graphemeSafePlan(text: String, plan: List<IsolationSpan>): List<IsolationSpan> {
    val result = mutableListOf<IsolationSpan>()
    var conflictedEnd = -1
    for (isolation in plan) {
        var start = isolation.start
        var end = isolation.end
        while (start > 0) {
            val before = Character.codePointBefore(text, start)
            val first = Character.codePointAt(text, start)
            if (isGraphemeControl(before)) break
            if (!extendsGrapheme(first) && (!prependsGrapheme(before) || isGraphemeControl(first))) break
            start -= Character.charCount(before)
        }
        while (end < text.length) {
            val codePoint = Character.codePointAt(text, end)
            if (!extendsGrapheme(codePoint)) break
            end += Character.charCount(codePoint)
        }
        if (start < conflictedEnd) {
            conflictedEnd = maxOf(conflictedEnd, end)
            continue
        }
        val previous = result.lastOrNull()
        if (previous != null && start < previous.end && previous.direction != isolation.direction) {
            // Never impose two directions on parts of one grapheme.
            result.removeAt(result.lastIndex)
            conflictedEnd = maxOf(previous.end, end)
            continue
        }
        if (previous != null && previous.direction == isolation.direction && start <= previous.end) {
            result[result.lastIndex] = previous.copy(end = maxOf(previous.end, end))
        } else {
            result += isolation.copy(start = start, end = end)
        }
    }
    return result
}

fun planInlineIsolation(
    text: String,
    blockDirection: BidiDirection,
    options: BidiOptions = BidiOptions(),
): List<BidiIsolation> {
    require(blockDirection != BidiDirection.NEUTRAL)
    if (!needsBidiIntervention(text, options.copy(inheritedDirection = blockDirection))) return emptyList()
    return planInlineIsolation(text, blockDirection, findTechnicalTokenRanges(text, options.technicalIdentifiers))
}

/** Plans a block whose technical tokens are already known. */
internal fun planInlineIsolation(
    text: String,
    blockDirection: BidiDirection,
    recognized: List<TechnicalTokenRange>,
): List<BidiIsolation> {
    require(blockDirection != BidiDirection.NEUTRAL)
    val runs = segmentDirectionalRuns(text)
    val pairs = pairedMarks(text)
    val technical = if (blockDirection == BidiDirection.LTR) {
        withoutEnclosedNumbers(text, recognized, runs)
    } else {
        recognized
    }
    val isolations = technical.mapTo(mutableListOf()) { range ->
        IsolationSpan(BidiDirection.LTR, range.start, range.end, range.kind.toIsolationKind())
    }

    var technicalIndex = 0
    for (run in runs) {
        if (run.direction == BidiDirection.NEUTRAL || run.direction == blockDirection) continue
        while (technicalIndex < technical.size && technical[technicalIndex].end <= run.start) {
            technicalIndex += 1
        }
        var cursor = run.start
        var index = technicalIndex
        while (index < technical.size) {
            val range = technical[index]
            if (range.end <= cursor) {
                index += 1
                continue
            }
            if (range.start >= run.end) break
            isolations.addOppositeRun(text, run.direction, cursor, minOf(range.start, run.end), pairs)
            cursor = maxOf(cursor, range.end)
            if (cursor >= run.end) break
            index += 1
        }
        isolations.addOppositeRun(text, run.direction, cursor, run.end, pairs)
    }
    return materialize(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations, blockDirection, pairs)))
}

/** Isolates end with their paragraph (UAX #9), so every non-empty paragraph gets its own pair. */
fun isolateText(
    text: String,
    direction: BidiDirection = BidiDirection.NEUTRAL,
): String {
    val opener = when (direction) {
        BidiDirection.LTR -> BidiControls.LRI
        BidiDirection.RTL -> BidiControls.RLI
        BidiDirection.NEUTRAL -> BidiControls.FSI
    }
    if (text.isEmpty()) return "$opener${BidiControls.PDI}"
    val output = StringBuilder(text.length + 2)
    var start = 0
    for (index in 0..text.length) {
        if (index < text.length && text[index] !in PARAGRAPH_BREAKS) continue
        if (start < index) output.append(opener).append(text, start, index).append(BidiControls.PDI)
        if (index < text.length) output.append(text[index])
        start = index + 1
    }
    return output.toString()
}

/**
 * The isolates to draw, ordered by start; one can lie inside another.
 *
 * A value such as `10-20` splits an RTL phrase of an LTR block into neighbors
 * that the block lays out from left to right. Here the phrase stays whole, and
 * the value follows it in the list, inside its range.
 */
fun nestedIsolations(analysis: BidiAnalysis): List<BidiIsolation> {
    val text = analysis.text
    val flat = analysis.isolations
    val result = mutableListOf<BidiIsolation>()
    var index = 0
    while (index < flat.size) {
        var phrase = flat[index]
        index += 1
        if (phrase.direction != BidiDirection.RTL) {
            result += phrase
            continue
        }
        while (index + 1 < flat.size) {
            val value = flat[index]
            val next = flat[index + 1]
            val isValue = value.kind == BidiIsolationKind.NUMBER || value.kind == BidiIsolationKind.VERSION
            if (!isValue || next.direction != BidiDirection.RTL ||
                !isNeutralGap(text, phrase.end, value.start) || !isNeutralGap(text, value.end, next.start)
            ) break
            phrase = phrase.copy(
                text = text.substring(phrase.start, next.end),
                end = next.end,
                sourceRange = phrase.sourceRange.copy(
                    utf16End = next.sourceRange.utf16End,
                    codePointEnd = next.sourceRange.codePointEnd,
                ),
            )
            index += 2
        }
        result += phrase
        if (phrase.text.none(Char::isDigit)) continue
        val values = planInlineIsolation(phrase.text, BidiDirection.RTL, findTechnicalTokenRanges(phrase.text))
        for (child in values) {
            if (plainNumber.matches(child.text)) continue
            val range = child.sourceRange
            result += child.copy(
                start = child.start + phrase.start,
                end = child.end + phrase.start,
                sourceRange = range.copy(
                    utf16Start = range.utf16Start + phrase.sourceRange.utf16Start,
                    utf16End = range.utf16End + phrase.sourceRange.utf16Start,
                    codePointStart = range.codePointStart + phrase.sourceRange.codePointStart,
                    codePointEnd = range.codePointEnd + phrase.sourceRange.codePointStart,
                ),
            )
        }
    }
    return result
}

/** Punctuation and blanks, but no letter and no paragraph break. */
private fun isNeutralGap(text: String, start: Int, end: Int): Boolean {
    text.substring(start, end).forEachCodePoint { codePoint, _, _ ->
        if (classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL ||
            (codePoint < 0x10000 && codePoint.toChar() in PARAGRAPH_BREAKS)
        ) return false
    }
    return true
}

/**
 * Adds isolation only to a transient rendering value. Never persist this
 * result; keep [BidiAnalysis.text] as the source of truth.
 */
fun formatBidiForDisplay(
    analysis: BidiAnalysis,
): String {
    if (!analysis.interventionRequired || analysis.isolations.isEmpty()) return analysis.text
    val output = StringBuilder(analysis.text.length + analysis.isolations.size * 2)
    val open = ArrayDeque<Int>()
    var cursor = 0
    fun closeThrough(offset: Int) {
        while (open.isNotEmpty() && open.last() <= offset) {
            output.append(analysis.text, cursor, open.last()).append(BidiControls.PDI)
            cursor = open.removeAt(open.lastIndex)
        }
        output.append(analysis.text, cursor, offset)
        cursor = offset
    }
    for (isolation in nestedIsolations(analysis)) {
        if (isolation.start < cursor) continue
        closeThrough(isolation.start)
        output.append(
            when (isolation.direction) {
                BidiDirection.LTR -> BidiControls.LRI
                BidiDirection.RTL -> BidiControls.RLI
                BidiDirection.NEUTRAL -> BidiControls.FSI
            },
        )
        open.addLast(isolation.end)
    }
    closeThrough(analysis.text.length)
    return output.toString()
}
