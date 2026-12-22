package io.github.codeinscrubs.bidilens.core

import io.github.codeinscrubs.bidilens.core.generated.GrammarWords

/**
 * Evidence that a mixed block is written in an RTL language although its LTR
 * letters outnumber the RTL ones. Mirrors packages/core/src/grammar.ts.
 */
internal class GrammarEvidence {
    private val word = StringBuilder()
    private var rtl = 0
    private var ltr = 0
    private var script = BidiDirection.NEUTRAL
    private var afterLtr = false
    private var attached = false
    private var pendingLink = false
    private var quote = 0
    private var previous = 0
    private var joined = false

    private fun push(codePoint: Int) {
        val before = previous
        previous = codePoint
        when (codePoint) {
            // Vowel points, tatweel and ZWJ do not change which word is written.
            0x0640, 0x0670, 0x200d, in 0x064b..0x065f, in 0x0591..0x05bd -> return
            0x200c -> {
                if (script == BidiDirection.RTL) append(codePoint)
                return
            }
        }
        val direction = classifyNaturalCodePoint(codePoint)
        if (direction == BidiDirection.NEUTRAL) {
            boundary(codePoint)
            return
        }
        if (direction != script) {
            val touches = direction == BidiDirection.RTL && script == BidiDirection.LTR
            endWord()
            script = direction
            attached = touches
            joined = joinsBefore(before)
            if (direction == BidiDirection.LTR && pendingLink) {
                rtl += 1
                pendingLink = false
            }
        }
        append(
            when (codePoint) {
                0x064a, 0x0649 -> 0x06cc
                0x0643 -> 0x06a9
                else -> codePoint
            },
        )
    }

    private fun append(codePoint: Int) {
        if (word.length < MAXIMUM_WORD_LENGTH) word.appendCodePoint(codePoint)
    }

    // `a` in `x.test/a`, `to` in `path_to`: part of a token, not of a sentence.
    private fun joinsBefore(codePoint: Int): Boolean =
        joinsAfter(codePoint) || codePoint == '.'.code || codePoint == '?'.code || codePoint == '%'.code

    private fun joinsAfter(codePoint: Int): Boolean =
        codePoint in '0'.code..'9'.code || (codePoint < 0x80 && codePoint.toChar() in "/\\_@=&#$-")

    private fun boundary(codePoint: Int) {
        if (joinsAfter(codePoint)) joined = true
        endWord()
        when {
            codePoint in PARAGRAPH_BOUNDARIES -> {
                quote = 0
                afterLtr = false
                pendingLink = false
            }
            quote != 0 -> if (codePoint == quote) quote = 0
            codePoint == '"'.code || codePoint == '`'.code -> quote = codePoint
            codePoint == 0x201c -> quote = 0x201d
            codePoint == 0xab -> quote = 0xbb
            codePoint in CLAUSE_BOUNDARIES -> {
                afterLtr = false
                pendingLink = false
            }
        }
    }

    private fun ltrWordCounts(current: String): Boolean {
        if (quote != 0 || joined || current == "A") return false
        val first = current[0]
        val normalized = if (first in 'A'..'Z') "${first + 32}${current.substring(1)}" else current
        return normalized in GrammarWords.LTR_FUNCTION
    }

    private fun rtlWordCounts(current: String): Boolean {
        if (quote != 0) return false
        val isVerb = (current.startsWith("\u0646\u0645\u06cc\u200c") && current.length > 4) ||
            (current.startsWith("\u0645\u06cc\u200c") && current.length > 3)
        return isVerb || current in GrammarWords.RTL_CLAUSE ||
            (afterLtr && current in GrammarWords.RTL_LINK) ||
            (attached && current in GrammarWords.RTL_SUFFIX)
    }

    private fun endWord() {
        if (script == BidiDirection.NEUTRAL) return
        val current = word.toString()
        if (script == BidiDirection.LTR) {
            if (ltrWordCounts(current)) ltr += 1
            afterLtr = true
        } else {
            val counts = rtlWordCounts(current)
            if (counts) rtl += 1
            pendingLink = !counts && quote == 0 && current in GrammarWords.RTL_LINK
            afterLtr = false
        }
        word.setLength(0)
        script = BidiDirection.NEUTRAL
        attached = false
    }

    companion object {
        /** Longer than every listed word, so a word at the limit never matches. */
        private const val MAXIMUM_WORD_LENGTH = 16
        private val PARAGRAPH_BOUNDARIES = setOf(0x0a, 0x0d, 0x85, 0x1c, 0x1d, 0x1e, 0x2029)
        private val CLAUSE_BOUNDARIES =
            setOf(0x2e, 0x3a, 0x3b, 0x21, 0x3f, 0x061b, 0x061f, 0x06d4, 0x2013, 0x2014)

        fun hasRtlGrammar(text: String): Boolean {
            val evidence = GrammarEvidence()
            text.forEachCodePoint { codePoint, _, _ -> evidence.push(codePoint) }
            evidence.endWord()
            return evidence.rtl > evidence.ltr
        }
    }
}
