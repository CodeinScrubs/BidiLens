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

private fun trimNeutralBoundaries(text: String, originalStart: Int, originalEnd: Int): IntRange {
    var start = originalStart
    var end = originalEnd
    while (start < end) {
        val codePoint = Character.codePointAt(text, start)
        if (classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL ||
            isCombiningMarkCodePoint(codePoint)
        ) break
        start += Character.charCount(codePoint)
    }
    while (end > start) {
        val codePoint = Character.codePointBefore(text, end)
        if (classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL ||
            isCombiningMarkCodePoint(codePoint)
        ) break
        end -= Character.charCount(codePoint)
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

private fun MutableList<IsolationSpan>.addOppositeRun(text: String, direction: BidiDirection, start: Int, end: Int) {
    val trimmed = trimNeutralBoundaries(text, start, end)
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
 * Keeps whitespace-separated LTR phrases in source order while leaving RTL
 * punctuation between independently ordered fragments outside the isolates.
 * ASCII punctuation inside a natural phrase stays in it, as in UAX #9, and an
 * RTL phrase in an LTR block is never split.
 */
private fun normalizeIsolationPlan(
    text: String,
    isolations: List<IsolationSpan>,
): List<IsolationSpan> {
    val split = mutableListOf<IsolationSpan>()
    for (isolation in isolations) {
        if (isolation.kind != BidiIsolationKind.OPPOSITE_DIRECTION_RUN ||
            isolation.direction == BidiDirection.RTL
        ) {
            split += isolation
            continue
        }
        var pieceStart = isolation.start
        for (cursor in isolation.start until isolation.end) {
            if (text[cursor] !in HARD_FRAGMENT_SEPARATORS) continue
            split.addOppositeRun(text, isolation.direction, pieceStart, cursor)
            pieceStart = cursor + 1
        }
        split.addOppositeRun(text, isolation.direction, pieceStart, isolation.end)
    }

    val merged = mutableListOf<IsolationSpan>()
    for (isolation in split.sortedWith(compareBy<IsolationSpan> { it.start }.thenBy { it.end })) {
        val previous = merged.lastOrNull()
        if (previous != null && previous.direction == isolation.direction && previous.end <= isolation.start &&
            isOrderedGap(text.substring(previous.end, isolation.start), previous.direction)
        ) {
            merged[merged.lastIndex] = previous.copy(
                end = isolation.end,
                kind = if (previous.kind == isolation.kind) {
                    previous.kind
                } else {
                    BidiIsolationKind.OPPOSITE_DIRECTION_RUN
                },
            )
        } else {
            merged += isolation
        }
    }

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

/** Whitespace, or a `+` between LTR terms, keeps two isolates in one phrase. */
private fun isOrderedGap(gap: String, direction: BidiDirection): Boolean = gap.all(Char::isWhitespace) ||
    (direction == BidiDirection.LTR && gap.trim(' ', '\t') == "+")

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
            if (text[start - 1] in PARAGRAPH_BREAKS) break
            if (!extendsGrapheme(Character.codePointAt(text, start)) && !prependsGrapheme(before)) break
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
    val recognized = if (options.excludeTechnicalTokens) {
        findTechnicalTokenRanges(text, options.technicalIdentifiers)
    } else {
        emptyList()
    }
    return planInlineIsolation(text, blockDirection, recognized)
}

/** Plans a block whose technical tokens are already known. */
internal fun planInlineIsolation(
    text: String,
    blockDirection: BidiDirection,
    recognized: List<TechnicalTokenRange>,
): List<BidiIsolation> {
    require(blockDirection != BidiDirection.NEUTRAL)
    val runs = segmentDirectionalRuns(text)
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
            isolations.addOppositeRun(text, run.direction, cursor, minOf(range.start, run.end))
            cursor = maxOf(cursor, range.end)
            if (cursor >= run.end) break
            index += 1
        }
        isolations.addOppositeRun(text, run.direction, cursor, run.end)
    }
    return materialize(text, graphemeSafePlan(text, normalizeIsolationPlan(text, isolations)))
}

fun isolateText(
    text: String,
    direction: BidiDirection = BidiDirection.NEUTRAL,
): String {
    val opener = when (direction) {
        BidiDirection.LTR -> BidiControls.LRI
        BidiDirection.RTL -> BidiControls.RLI
        BidiDirection.NEUTRAL -> BidiControls.FSI
    }
    return "$opener$text${BidiControls.PDI}"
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
    var cursor = 0
    for (isolation in analysis.isolations) {
        if (isolation.start < cursor) continue
        output.append(analysis.text, cursor, isolation.start)
        output.append(
            when (isolation.direction) {
                BidiDirection.LTR -> BidiControls.LRI
                BidiDirection.RTL -> BidiControls.RLI
                BidiDirection.NEUTRAL -> BidiControls.FSI
            },
        )
        output.append(analysis.text, isolation.start, isolation.end)
        output.append(BidiControls.PDI)
        cursor = isolation.end
    }
    output.append(analysis.text, cursor, analysis.text.length)
    return output.toString()
}
