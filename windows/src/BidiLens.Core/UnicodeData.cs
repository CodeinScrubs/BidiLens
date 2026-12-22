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

    // The three sets below equal the Unicode 17 Grapheme_Cluster_Break values
    // Extend/SpacingMark/ZWJ, Prepend, and Control/CR/LF.

    /// <summary>Scalars that stay in the grapheme of the character before them.</summary>
    internal static bool ExtendsGrapheme(int value) =>
        value is
            (>= 0x200c and <= 0x200d) or 0x0e33 or 0x0eb3 or (>= 0xff9e and <= 0xff9f) or
            (>= 0x1f3fb and <= 0x1f3ff) or (>= 0xe0020 and <= 0xe007f)
        || IsCombiningMark(value) && value is not (
            (>= 0x102b and <= 0x102c) or 0x1038 or (>= 0x1062 and <= 0x1064) or (>= 0x1067 and <= 0x106d) or
            0x1083 or (>= 0x1087 and <= 0x108c) or 0x108f or (>= 0x109a and <= 0x109c) or 0x1a61 or
            (>= 0x1a63 and <= 0x1a64) or 0xaa7b or 0xaa7d or (>= 0x11720 and <= 0x11721));

    /// <summary>Scalars that join the character after them, such as Arabic number signs.</summary>
    internal static bool PrependsGrapheme(int value) =>
        value is
            (>= 0x0600 and <= 0x0605) or 0x06dd or 0x070f or (>= 0x0890 and <= 0x0891) or 0x08e2 or 0x0d4e or
            0x110bd or 0x110cd or (>= 0x111c2 and <= 0x111c3) or 0x113d1 or 0x1193f or 0x11941 or
            (>= 0x11a84 and <= 0x11a89) or 0x11d46 or 0x11f02;

    /// <summary>Controls, which never share a grapheme with a neighbor.</summary>
    internal static bool IsGraphemeControl(int value) =>
        value is
            (>= 0x0000 and <= 0x001f) or (>= 0x007f and <= 0x009f) or 0x00ad or 0x061c or 0x180e or 0x200b or
            (>= 0x200e and <= 0x200f) or (>= 0x2028 and <= 0x202e) or (>= 0x2060 and <= 0x206f) or 0xfeff or
            (>= 0xfff0 and <= 0xfffb) or (>= 0x13430 and <= 0x1343f) or (>= 0x1bca0 and <= 0x1bca3) or
            (>= 0x1d173 and <= 0x1d17a) or (>= 0xe0000 and <= 0xe001f) or (>= 0xe0080 and <= 0xe00ff) or
            (>= 0xe01f0 and <= 0xe0fff);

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
