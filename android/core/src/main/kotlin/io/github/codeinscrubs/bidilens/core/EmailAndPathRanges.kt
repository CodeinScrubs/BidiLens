package io.github.codeinscrubs.bidilens.core

// Each lexical run is read once. A greedy pattern that fails at a missing `@`
// or path separator restarts at every word, which is quadratic on `a-a-a-`.

private fun isAsciiLetter(char: Char): Boolean = char in 'A'..'Z' || char in 'a'..'z'

private fun isAsciiWord(char: Char): Boolean = isAsciiLetter(char) || char in '0'..'9' || char == '_'

private fun isEmailLocal(char: Char): Boolean = isAsciiWord(char) || char in ".%+-"

private fun isEmailDomain(char: Char): Boolean = isAsciiLetter(char) || char in '0'..'9' || char in ".-"

private fun isPathCharacter(char: Char): Boolean = isAsciiWord(char) || char in ".-/\\"

private inline fun String.forEachRun(accepts: (Char) -> Boolean, action: (start: Int, end: Int) -> Unit) {
    var start = 0
    while (start < length) {
        if (!accepts(this[start])) {
            start += 1
            continue
        }
        var end = start + 1
        while (end < length && accepts(this[end])) end += 1
        action(start, end)
        start = end
    }
}

internal fun addEmailRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    text.forEachRun({ isEmailLocal(it) || it == '@' }) { runStart, runEnd ->
        var localStart = runStart
        var at = runStart
        while (at < runEnd) {
            if (text[at] != '@') {
                at += 1
                continue
            }
            while (localStart < at &&
                (!isAsciiWord(text[localStart]) || (localStart > 0 && isAsciiWord(text[localStart - 1])))
            ) localStart += 1
            var cursor = at + 1
            var dot = -1
            var candidate = -1
            var alphabetic = false
            while (cursor < runEnd && isEmailDomain(text[cursor])) {
                val char = text[cursor]
                if (char == '.') {
                    dot = cursor
                    alphabetic = true
                } else if (!isAsciiLetter(char)) {
                    alphabetic = false
                }
                cursor += 1
                if (alphabetic && dot > at + 1 && cursor - dot - 1 >= 2 &&
                    (cursor == text.length || !isAsciiWord(text[cursor]))
                ) candidate = cursor
            }
            val matched = localStart < at && candidate > 0
            if (matched) {
                ranges += TechnicalTokenRange(
                    text.substring(localStart, candidate), localStart, candidate, TechnicalTokenKind.EMAIL,
                )
            }
            // A matched domain is consumed. A failed one may start a later local part.
            localStart = if (matched) candidate else at + 1
            at = cursor
        }
    }
}

internal fun addRelativePathRanges(text: String, ranges: MutableList<TechnicalTokenRange>) {
    fun add(from: Int, to: Int) {
        var start = from
        var end = to
        while (start < end && !isAsciiWord(text[start])) start += 1
        while (end > start && !isAsciiWord(text[end - 1])) end -= 1
        if ((start until end).any { text[it] == '/' || text[it] == '\\' }) {
            ranges += TechnicalTokenRange(text.substring(start, end), start, end, TechnicalTokenKind.PATH)
        }
    }
    text.forEachRun(::isPathCharacter) { runStart, runEnd ->
        // An empty segment (`a//b`) separates two paths.
        var start = runStart
        for (index in runStart until runEnd) {
            if (text[index] != '/' && text[index] != '\\') continue
            if (index == start || text[index - 1] == '/' || text[index - 1] == '\\') {
                add(start, index)
                start = index + 1
            }
        }
        add(start, runEnd)
    }
}
