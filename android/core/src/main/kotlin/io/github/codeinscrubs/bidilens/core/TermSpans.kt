package io.github.codeinscrubs.bidilens.core

// Keeps one visible term in one isolate: `5mg`, `C++`, `37.5°C`, `f(x)`.
// Mirrors terms.ts in the web core.

private const val TERM_PARAGRAPH_BREAKS = "\r\n\u0085\u001c\u001d\u001e\u2029"
private const val OPENERS = "([{\u201C"
private const val CLOSERS = ")]}\u201D"
private const val MAXIMUM_DEPTH = 63

private const val SYMBOLS =
    "-\u2010\u2011\u2013\u2212+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^/\\\u00B0'\u2019\u2032\u2033%\u066A\u2030" +
        "_.\u00B7#$\u20AC\u00A3@&\u00AE\u2122\u2190\u2191\u2192\u2193\u2194\u21D2"
private const val SINGLE_OPERATORS =
    "+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^\u2212&/\u2190\u2192\u2194\u21D0\u21D2\u21D4\u27F5\u27F6\u27F9"
private const val WORD_PREFIX = "#@$\u20AC\u00A3.\u00B0\u2191\u2193"
private const val NUMBER_PREFIX = "\u00B1~\u2248<>\u2264\u2265+\u2212-"
private const val SUFFIX = "+\u2212\u00B0\u2032\u2033%\u066A\u2030#\u00AE\u2122$\u20AC\u00A3\u2191\u2193"
/** Signs that also open a number after a space, as in `< 5 MB` and `\u2248 38`. */
private const val SPACED_PREFIX = "\u00B1~\u2248<>\u2264\u2265"
private const val COMPARISONS = "=<>\u2264\u2265\u2248"
private const val BLANKS = " \t\u00A0\u202F"

/** How far to look around a spaced sign. */
private const val CONTEXT = 24
private val DOUBLE_OPERATORS = setOf("==", "<=", ">=", "!=", "->", "<-", "=>", "&&", "||")

/**
 * Partner index of every bracket and quotation mark within a paragraph, or -1.
 * Returns null when the text has no pair.
 */
internal fun pairedMarks(text: String): IntArray? {
    var partner: IntArray? = null
    fun link(open: Int, close: Int) {
        val marks = partner ?: IntArray(text.length) { -1 }.also { partner = it }
        marks[open] = close
        marks[close] = open
    }
    val stack = ArrayDeque<Int>()
    var quote = -1
    for (index in text.indices) {
        val mark = text[index]
        when (mark) {
            in TERM_PARAGRAPH_BREAKS -> {
                stack.clear()
                quote = -1
            }
            '"' -> {
                if (quote >= 0) link(quote, index)
                quote = if (quote >= 0) -1 else index
            }
            in OPENERS -> if (stack.size < MAXIMUM_DEPTH) stack.addLast(index)
            in CLOSERS -> {
                val opener = OPENERS[CLOSERS.indexOf(mark)]
                val depth = stack.indexOfLast { text[it] == opener }
                if (depth >= 0) {
                    link(stack[depth], index)
                    while (stack.size > depth) stack.removeAt(stack.lastIndex)
                }
            }
        }
    }
    return partner
}

private fun isRtlDigit(value: Char): Boolean = value in '\u0660'..'\u0669' || value in '\u06F0'..'\u06F9'

/** Digits, vulgar fractions, superscripts and subscripts. */
private fun isTermDigit(value: Char?): Boolean = value != null && (
    value in '0'..'9' || isRtlDigit(value) || value in "\u00B2\u00B3\u00B9" || value in '\u00BC'..'\u00BE' ||
        value in '\u2070'..'\u209C' || value in '\u2150'..'\u215F'
    )

/** `1,000` and `10:30` hold together; a comma or colon elsewhere separates. */
private fun isTight(text: String, index: Int): Boolean = text[index] in SYMBOLS || isTermDigit(text[index]) ||
    (
        text[index] in ",:\u066B\u066C" && isTermDigit(text.getOrNull(index - 1)) &&
            isTermDigit(text.getOrNull(index + 1))
        )

private fun letterBefore(text: String, index: Int): Boolean =
    index > 0 && classifyNaturalCodePoint(Character.codePointBefore(text, index)) != BidiDirection.NEUTRAL

private fun letterAt(text: String, index: Int): Boolean =
    index < text.length && classifyNaturalCodePoint(Character.codePointAt(text, index)) != BidiDirection.NEUTRAL

/** `1.API` or `۱-API` at the start of a paragraph is a list item, not one term. */
private fun endsListMarker(text: String, mark: Int): Boolean {
    if (text[mark] != '.' && text[mark] != '-') return false
    var index = mark
    while (index > 0 && mark - index < 3 &&
        (if (text[mark] == '.') isTermDigit(text[index - 1]) else isRtlDigit(text[index - 1]))
    ) index -= 1
    if (index == mark) return false
    var blanks = 0
    while (index > 0 && blanks < 3 && text[index - 1] in " \t") {
        index -= 1
        blanks += 1
    }
    return index == 0 || text[index - 1] in TERM_PARAGRAPH_BREAKS
}

private fun opensTerm(text: String, index: Int): Boolean {
    val mark = text[index]
    val next = text.getOrNull(index + 1)
    if (mark in WORD_PREFIX) return isTermDigit(next) || letterAt(text, index + 1)
    if (mark !in NUMBER_PREFIX || next == null) return false
    return isTermDigit(next) || next == '=' ||
        (next in NUMBER_PREFIX && (next == mark || isTermDigit(text.getOrNull(index + 2))))
}

private fun isBlank(value: Char?): Boolean = value != null && value in BLANKS

private fun isBreak(value: Char?): Boolean = value != null && value in TERM_PARAGRAPH_BREAKS

private fun isPlainDigit(value: Char?): Boolean = value != null && (value in '0'..'9' || isRtlDigit(value))

/** Reports whether only blanks precede [index] in its paragraph. */
private fun opensParagraph(text: String, index: Int): Boolean {
    var first = index
    while (first > 0 && isBlank(text[first - 1])) first -= 1
    return first == 0 || isBreak(text[first - 1])
}

/** `5`, `-5`, `$5` or `-$5`. */
private fun startsNumber(text: String, index: Int): Boolean {
    var first = index
    if (first < text.length && text[first] in "+-\u2212") first += 1
    if (first < text.length && text[first] in "\$\u20AC\u00A3") first += 1
    return isPlainDigit(text.getOrNull(first))
}

/** Start of the term that [start] belongs to, with a spaced sign such as `< 5`. */
internal fun termStart(text: String, start: Int, limit: Int): Int {
    val first = unspacedStart(text, start, limit)
    var sign = first - 1
    while (sign > limit && first - sign < 3 && isBlank(text[sign])) sign -= 1
    if (sign == first - 1 || sign < limit || text[sign] !in SPACED_PREFIX || !startsNumber(text, first)) return first
    val before = text.getOrNull(sign - 1)
    if (before != null && !isBlank(before) && !isBreak(before) && before !in "([{:") return first
    // A Markdown quotation: `> 5 people`.
    return if (text[sign] == '>' && opensParagraph(text, sign)) first else sign
}

private fun unspacedStart(text: String, start: Int, limit: Int): Int {
    var first = start
    while (first > limit && isTight(text, first - 1)) first -= 1
    // The previous isolate touches this one; joining them settles the gap.
    if (first == start || (first == limit && limit > 0)) return start
    if (!letterBefore(text, first) && opensTerm(text, first)) return first
    while (first < start && !isTermDigit(text[first])) first += 1
    if (first == start) return start
    var digits = first
    while (digits < start && isTermDigit(text[digits])) digits += 1
    return if (digits == start - 1 && endsListMarker(text, digits)) start else first
}

/** End of the unspaced term that [end] belongs to. */
internal fun termEnd(text: String, end: Int, limit: Int): Int {
    var last = end
    while (last < limit && isTight(text, last)) last += 1
    if (last == end || (last == limit && limit < text.length)) return end
    while (last > end) {
        val mark = text[last - 1]
        if (isTermDigit(mark) || (mark in SUFFIX && !letterAt(text, last))) return last
        last -= 1
    }
    return end
}

/** A name of one letter, as in `x - 1`. */
private fun isName(text: String, index: Int): Boolean {
    val value = text.getOrNull(index) ?: return false
    return (value in 'a'..'z' || value in 'A'..'Z') && !letterAt(text, index + 1) &&
        !isTermDigit(text.getOrNull(index + 1))
}

/** The bracket before [end] closes an argument list, as in `f(x)`. */
private fun closesCall(text: String, end: Int): Boolean {
    if (text.getOrNull(end - 1) != ')') return false
    var open = end - 2
    while (open > 0 && end - open < CONTEXT && text[open] !in "()" && !isBlank(text[open]) && !isBreak(text[open])) {
        open -= 1
    }
    return open > 0 && text[open] == '(' && (letterBefore(text, open) || isTermDigit(text[open - 1]))
}

/** An equals sign or comparison follows the operand at [index]. */
private fun isCompared(text: String, index: Int): Boolean {
    val limit = minOf(text.length, index + CONTEXT)
    var next = index
    while (next < limit && !isBlank(text[next]) && !isBreak(text[next])) {
        if (text[next] in COMPARISONS) return true
        next += 1
    }
    while (next < limit && isBlank(text[next])) next += 1
    return next < limit && text[next] in COMPARISONS
}

/**
 * `3 - 4 = -1`, `16 - 32`, `5 : 1` and `x - 1`. A spaced hyphen or colon is also
 * prose punctuation, so both sides must be numbers or one-letter names.
 */
private fun joinsOperands(text: String, start: Int, end: Int, mark: Char): Boolean {
    if (if (mark == ':') !isPlainDigit(text.getOrNull(end)) else !startsNumber(text, end) && !isName(text, end)) {
        return false
    }
    if (mark != ':' && closesCall(text, start)) return true
    var first = start
    while (first > 0 && isTermDigit(text[first - 1])) first -= 1
    if (first == start) {
        if (mark == ':' || start == 0 || !isName(text, start - 1) || letterBefore(text, start - 1) ||
            isTermDigit(text.getOrNull(start - 2))
        ) return false
        first -= 1
    }
    // `1 - 5 people` can be item 1 of a list; `3 - 4 = -1` cannot.
    return start - first > 3 || !opensParagraph(text, first) || isCompared(text, end)
}

/**
 * Takes in a bracket whose partner the term already holds, as in
 * `(021) 1234567`, and an empty argument list, as in `API()`.
 */
internal fun includeBrackets(text: String, term: IntRange, pairs: IntArray, from: Int, limit: Int): IntRange {
    var start = term.first
    var end = term.last + 1
    if (start > from && pairs[start - 1] in start until end) start -= 1
    if (end < limit && pairs[end] in start until end) end += 1
    while (end < limit && text[end] in "([") {
        val close = pairs[end]
        if (close < end || close >= limit || (end until close).any { letterAt(text, it) }) break
        end = close + 1
    }
    return start until end
}

/** Reports whether the text between two LTR isolates belongs to one expression. */
internal fun joinsTerms(text: String, start: Int, end: Int): Boolean {
    var first = start
    var last = end
    while (first < last && text[first] in " \t") first += 1
    while (last > first && text[last - 1] in " \t") last -= 1
    if (last - first == 1 && text[first] in SINGLE_OPERATORS) return true
    if (last - first == 2 && text.substring(first, last) in DOUBLE_OPERATORS) return true
    if (last - first == 1 && first > start && last < end && text[first] in "-\u2013:") {
        return joinsOperands(text, start, end, text[first])
    }
    // `example.com/path?x=1`
    if (end - start == 1 && text[start] == '?') return true
    if (first != start || last != end || start == end) return false
    if (end - start == 1 && endsListMarker(text, start)) return false
    return (start until end).all { isTight(text, it) }
}
