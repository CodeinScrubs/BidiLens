using System.Text;

namespace BidiLens;

public static class BidiUnicodeData
{
    public const string Version = GeneratedBidiRanges.UnicodeVersion;
    public const string BidiSha256 = GeneratedBidiRanges.BidiSha256;
    public const string GeneralCategorySha256 = GeneratedBidiRanges.GeneralCategorySha256;
}

internal static class UnicodeClassifier
{
    private static bool Contains(int[] ranges, int codePoint)
    {
        var low = 0;
        var high = ranges.Length / 2 - 1;
        while (low <= high)
        {
            var middle = (low + high) >>> 1;
            var start = ranges[middle * 2];
            var end = ranges[middle * 2 + 1];
            if (codePoint < start) high = middle - 1;
            else if (codePoint > end) low = middle + 1;
            else return true;
        }
        return false;
    }

    internal static BidiDirection ClassifyStrong(int value)
    {
        if (Contains(GeneratedBidiRanges.NonStrong, value)) return BidiDirection.Neutral;
        return Contains(GeneratedBidiRanges.Rtl, value)
            ? BidiDirection.RightToLeft
            : BidiDirection.LeftToRight;
    }

    internal static BidiDirection ClassifyNatural(int value) =>
        Contains(GeneratedBidiRanges.NaturalLetters, value)
            ? ClassifyStrong(value)
            : BidiDirection.Neutral;

    internal static bool IsCombiningMark(int value) =>
        Contains(GeneratedBidiRanges.CombiningMarks, value);

    /// <summary>Scalars that stay in the grapheme of the character before them.</summary>
    internal static bool ExtendsGrapheme(int value) =>
        value is 0x200c or 0x200d or (>= 0x1f3fb and <= 0x1f3ff) || IsCombiningMark(value);

    /// <summary>Arabic and Syriac number signs, which join the character after them.</summary>
    internal static bool PrependsGrapheme(int value) =>
        value is (>= 0x0600 and <= 0x0605) or 0x06dd or 0x070f or 0x0890 or 0x0891 or 0x08e2;

    // Mirror EnumerateRunes: malformed UTF-16 is one neutral replacement scalar
    // for classification, without replacing any code units in the source string.
    internal static Rune RuneAt(string text, int index) =>
        Rune.TryGetRuneAt(text, index, out var rune) ? rune : Rune.ReplacementChar;

    internal static IEnumerable<(Rune Rune, int Utf16Index, int CodePointIndex)> Enumerate(string text)
    {
        var utf16 = 0;
        var codePoint = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            yield return (rune, utf16, codePoint);
            utf16 += rune.Utf16SequenceLength;
            codePoint++;
        }
    }
}
