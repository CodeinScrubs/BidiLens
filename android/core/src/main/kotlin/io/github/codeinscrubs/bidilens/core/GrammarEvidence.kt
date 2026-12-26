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

    // Evidence inside an open single quote, which may be a stray apostrophe.
    private var heldRtl = 0
    private var heldLtr = 0
    private var closing = false
    private var previous = 0
    private var joined = false

    /** An opaque code point belongs to a URL, formula, or other technical token. */
    private fun push(codePoint: Int, opaque: Boolean) {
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
        var direction = classifyNaturalCodePoint(codePoint)
        if (closing) {
            closing = false
            if (direction == BidiDirection.NEUTRAL) closeQuote()
        }
        if (direction == BidiDirection.NEUTRAL) {
            boundary(codePoint, before)
            return
        }
        // Its letters stand for one foreign word, whatever script they are in.
        if (opaque) direction = BidiDirection.LTR
        if (direction != script) {
            val touches = direction == BidiDirection.RTL && script == BidiDirection.LTR
            endWord()
            script = direction
            attached = touches
            joined = joinsBefore(before)
            if (direction == BidiDirection.LTR && pendingLink) {
                count(BidiDirection.RTL)
                pendingLink = false
            }
        }
        if (opaque) joined = true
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

    private fun isSingleQuote(): Boolean = quote == '\''.code || quote == 0x2019

    private fun quoted(): Boolean = quote != 0 && !isSingleQuote()

    private fun count(direction: BidiDirection) {
        if (isSingleQuote()) {
            if (direction == BidiDirection.RTL) heldRtl += 1 else heldLtr += 1
        } else if (direction == BidiDirection.RTL) rtl += 1 else ltr += 1
    }

    private fun closeQuote() {
        quote = 0
        heldRtl = 0
        heldLtr = 0
    }

    /** Reports whether a letter with its marks, or a digit, ends here. */
    private fun endsWord(codePoint: Int): Boolean = codePoint in '0'.code..'9'.code ||
        codePoint in 0x0660..0x0669 || codePoint in 0x06f0..0x06f9 ||
        codePoint == 0x0640 || codePoint == 0x0670 || codePoint == 0x200d ||
        codePoint in 0x064b..0x065f || codePoint in 0x0591..0x05bd ||
        classifyNaturalCodePoint(codePoint) != BidiDirection.NEUTRAL

    private fun openQuote(codePoint: Int, before: Int): Int = when (codePoint) {
        // Also written inside words: `don't`, `ארה"ב`.
        '"'.code, '\''.code -> if (endsWord(before)) 0 else codePoint
        '`'.code -> codePoint
        0x201c -> 0x201d
        0x2018 -> 0x2019
        0xab -> 0xbb
        else -> 0
    }

    private fun boundary(codePoint: Int, before: Int) {
        if (joinsAfter(codePoint)) joined = true
        endWord()
        when {
            codePoint in PARAGRAPH_BOUNDARIES -> {
                rtl += heldRtl
                ltr += heldLtr
                closeQuote()
                afterLtr = false
                pendingLink = false
            }
            // An apostrophe does not close: `don’t` goes on with a letter.
            quote != 0 && codePoint == quote -> if (isSingleQuote()) closing = true else closeQuote()
            quoted() -> Unit
            quote == 0 && openQuote(codePoint, before) != 0 -> quote = openQuote(codePoint, before)
            codePoint in CLAUSE_BOUNDARIES -> {
                afterLtr = false
                pendingLink = false
            }
        }
    }

    private fun ltrWordCounts(current: String): Boolean {
        if (quoted() || joined || current == "A") return false
        val first = current[0]
        val normalized = if (first in 'A'..'Z') "${first + 32}${current.substring(1)}" else current
        return normalized in GrammarWords.LTR_FUNCTION
    }

    private fun rtlWordCounts(current: String): Boolean {
        if (quoted()) return false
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
            if (ltrWordCounts(current)) count(BidiDirection.LTR)
            afterLtr = true
        } else {
            val counts = rtlWordCounts(current)
            if (counts) count(BidiDirection.RTL)
            pendingLink = !counts && !quoted() && current in GrammarWords.RTL_LINK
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

        fun hasRtlGrammar(text: String, technical: List<TechnicalTokenRange>): Boolean {
            val evidence = GrammarEvidence()
            var range = 0
            text.forEachCodePoint { codePoint, index, _ ->
                while (range < technical.size && index >= technical[range].end) range += 1
                evidence.push(codePoint, range < technical.size && index >= technical[range].start)
            }
            evidence.endWord()
            // An unclosed single quote was an apostrophe, so what it held is prose.
            val held = if (evidence.closing) 0 else evidence.heldRtl - evidence.heldLtr
            return evidence.rtl - evidence.ltr + held > 0
        }
    }
}
