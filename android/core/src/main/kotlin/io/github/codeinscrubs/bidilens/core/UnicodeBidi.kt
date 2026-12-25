package io.github.codeinscrubs.bidilens.core

import io.github.codeinscrubs.bidilens.core.generated.COMBINING_MARK_RANGES
import io.github.codeinscrubs.bidilens.core.generated.NATURAL_LETTER_RANGES
import io.github.codeinscrubs.bidilens.core.generated.NON_STRONG_BIDI_RANGES
import io.github.codeinscrubs.bidilens.core.generated.RTL_BIDI_RANGES
import io.github.codeinscrubs.bidilens.core.generated.UNICODE_BIDI_SHA256
import io.github.codeinscrubs.bidilens.core.generated.UNICODE_BIDI_VERSION
import io.github.codeinscrubs.bidilens.core.generated.UNICODE_GENERAL_CATEGORY_SHA256

object BidiUnicodeData {
    const val version: String = UNICODE_BIDI_VERSION
    const val bidiSha256: String = UNICODE_BIDI_SHA256
    const val generalCategorySha256: String = UNICODE_GENERAL_CATEGORY_SHA256
}

internal fun IntArray.containsCodePoint(codePoint: Int): Boolean {
    var low = 0
    var high = size / 2 - 1
    while (low <= high) {
        val middle = (low + high) ushr 1
        val start = this[middle * 2]
        val end = this[middle * 2 + 1]
        when {
            codePoint < start -> high = middle - 1
            codePoint > end -> low = middle + 1
            else -> return true
        }
    }
    return false
}

/** Unicode Bidi_Class strong direction, including LRM/RLM/ALM. */
fun classifyBidiStrongCodePoint(codePoint: Int): BidiDirection {
    if (NON_STRONG_BIDI_RANGES.containsCodePoint(codePoint)) return BidiDirection.NEUTRAL
    return if (RTL_BIDI_RANGES.containsCodePoint(codePoint)) {
        BidiDirection.RTL
    } else {
        BidiDirection.LTR
    }
}

/** Natural-language letters only; numbers, punctuation and symbols are neutral. */
fun classifyNaturalCodePoint(codePoint: Int): BidiDirection {
    if (!NATURAL_LETTER_RANGES.containsCodePoint(codePoint)) return BidiDirection.NEUTRAL
    return classifyBidiStrongCodePoint(codePoint)
}

/** Unicode combining marks stay attached to their surrounding grapheme. */
internal fun isCombiningMarkCodePoint(codePoint: Int): Boolean =
    COMBINING_MARK_RANGES.containsCodePoint(codePoint)

// The three sets below equal the Unicode 17 Grapheme_Cluster_Break values
// Extend/SpacingMark/ZWJ, Prepend, and Control/CR/LF.

/** Scalars that stay in the grapheme of the character before them. */
internal fun extendsGrapheme(codePoint: Int): Boolean = when (codePoint) {
        in 0x200C..0x200D, 0x0E33, 0x0EB3, in 0xFF9E..0xFF9F, in 0x1F3FB..0x1F3FF, in 0xE0020..0xE007F -> true
        in 0x102B..0x102C, 0x1038, in 0x1062..0x1064, in 0x1067..0x106D, 0x1083, in 0x1087..0x108C, 0x108F,
        in 0x109A..0x109C, 0x1A61, in 0x1A63..0x1A64, 0xAA7B, 0xAA7D, in 0x11720..0x11721 -> false
    else -> isCombiningMarkCodePoint(codePoint)
}

/** Scalars that join the character after them, such as Arabic number signs. */
internal fun prependsGrapheme(codePoint: Int): Boolean = when (codePoint) {
        in 0x0600..0x0605, 0x06DD, 0x070F, in 0x0890..0x0891, 0x08E2, 0x0D4E, 0x110BD, 0x110CD,
        in 0x111C2..0x111C3, 0x113D1, 0x1193F, 0x11941, in 0x11A84..0x11A89, 0x11D46, 0x11F02 -> true
    else -> false
}

/** Controls, which never share a grapheme with a neighbor. */
internal fun isGraphemeControl(codePoint: Int): Boolean = when (codePoint) {
        in 0x0000..0x001F, in 0x007F..0x009F, 0x00AD, 0x061C, 0x180E, 0x200B, in 0x200E..0x200F,
        in 0x2028..0x202E, in 0x2060..0x206F, 0xFEFF, in 0xFFF0..0xFFFB, in 0x13430..0x1343F,
        in 0x1BCA0..0x1BCA3, in 0x1D173..0x1D17A, in 0xE0000..0xE001F, in 0xE0080..0xE00FF,
        in 0xE01F0..0xE0FFF -> true
    else -> false
}

internal inline fun String.forEachCodePoint(
    action: (codePoint: Int, utf16Index: Int, codePointIndex: Int) -> Unit,
) {
    var utf16Index = 0
    var codePointIndex = 0
    while (utf16Index < length) {
        val codePoint = Character.codePointAt(this, utf16Index)
        action(codePoint, utf16Index, codePointIndex)
        utf16Index += Character.charCount(codePoint)
        codePointIndex += 1
    }
}
