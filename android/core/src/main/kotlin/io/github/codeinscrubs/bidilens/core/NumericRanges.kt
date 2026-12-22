package io.github.codeinscrubs.bidilens.core

/**
 * Grouped numbers, amounts, percentages, and ranges. Mirrors
 * addCompactNumericRanges in packages/core/src/detect.ts: each number is read
 * once, so a long separated number stays linear.
 */
internal fun addNumericRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    fun add(start: Int, end: Int) {
        ranges += TechnicalTokenRange(text.substring(start, end), start, end, TechnicalTokenKind.NUMBER)
    }
    var index = 0
    while (index < text.length) {
        if (!isNumericDigit(text[index])) {
            index += 1
            continue
        }
        val signed = index > 0 && text[index - 1] in "+-" && !isNumericWord(text.codePointBeforeOrZero(index - 1))
        if (!signed && isNumericWord(text.codePointBeforeOrZero(index))) {
            while (index < text.length && isNumericDigit(text[index])) index += 1
            continue
        }
        val start = if (signed) index - 1 else index
        val end = numberEnd(text, index)
        val plainEnd = boundedEnd(text, index, end)
        if (plainEnd > index) {
            add(start, plainEnd)
            val symbol = text.codePointBeforeOrZero(start)
            val symbolStart = start - Character.charCount(symbol)
            if (isNumericSymbol(symbol) && !isNumericWord(text.codePointBeforeOrZero(symbolStart))) {
                add(symbolStart, plainEnd)
            }
        }
        val after = text.codePointAtOrZero(end)
        val afterEnd = end + Character.charCount(after)
        if (isNumericSymbol(after) && !isNumericWord(text.codePointAtOrZero(afterEnd))) add(start, afterEnd)
        if (after == '-'.code || after == 0x2013) {
            var second = end + 1
            if (second < text.length && text[second] in "+-") second += 1
            if (second < text.length && isNumericDigit(text[second])) {
                val secondEnd = boundedEnd(text, second, numberEnd(text, second))
                if (secondEnd > second) add(start, secondEnd)
            }
        }
        index = end
    }
}

private const val NUMERIC_SEPARATORS = ".,\u066B\u066C"

private fun isNumericDigit(char: Char): Boolean =
    char in '0'..'9' || char in '\u0660'..'\u0669' || char in '\u06F0'..'\u06F9'

private fun numberEnd(text: String, start: Int): Int {
    var end = start
    while (true) {
        while (end < text.length && isNumericDigit(text[end])) end += 1
        if (end + 1 >= text.length || text[end] !in NUMERIC_SEPARATORS || !isNumericDigit(text[end + 1])) return end
        end += 1
    }
}

/** `1,000x` keeps `1`: a group that runs into a word is not a number. */
private fun boundedEnd(text: String, start: Int, end: Int): Int {
    if (!isNumericWord(text.codePointAtOrZero(end))) return end
    for (index in end - 1 downTo start) if (text[index] in NUMERIC_SEPARATORS) return index
    return start
}

private fun String.codePointAtOrZero(index: Int): Int =
    if (index < length) Character.codePointAt(this, index) else 0

private fun String.codePointBeforeOrZero(index: Int): Int =
    if (index > 0) Character.codePointBefore(this, index) else 0

private fun isNumericSymbol(codePoint: Int): Boolean = codePoint == '%'.code || codePoint == 0x066A ||
    Character.getType(codePoint) == Character.CURRENCY_SYMBOL.toInt()

private fun isNumericWord(codePoint: Int): Boolean = codePoint == '_'.code || Character.isLetter(codePoint) ||
    when (Character.getType(codePoint)) {
        Character.DECIMAL_DIGIT_NUMBER.toInt(), Character.LETTER_NUMBER.toInt(), Character.OTHER_NUMBER.toInt() -> true
        else -> false
    }
