using System.Globalization;
using System.Text;

namespace BidiLens;

/// <summary>
/// Grouped numbers, amounts, percentages, and ranges. Mirrors
/// addCompactNumericRanges in packages/core/src/detect.ts: each number is read
/// once, so a long separated number stays linear.
/// </summary>
internal static class NumericRanges
{
    internal static void Add(string text, List<TechnicalTokenRange> ranges)
    {
        for (var index = 0; index < text.Length;)
        {
            if (!IsDigit(text[index]))
            {
                index++;
                continue;
            }
            var signed = index > 0 && text[index - 1] is '+' or '-' && !IsWord(Before(text, index - 1));
            if (!signed && IsWord(Before(text, index)))
            {
                while (index < text.Length && IsDigit(text[index])) index++;
                continue;
            }
            var start = signed ? index - 1 : index;
            var end = NumberEnd(text, index);
            var plainEnd = BoundedEnd(text, index, end);
            if (plainEnd > index)
            {
                Add(text, start, plainEnd, ranges);
                var symbol = Before(text, start);
                if (IsSymbol(symbol) && !IsWord(Before(text, start - symbol.Utf16SequenceLength)))
                    Add(text, start - symbol.Utf16SequenceLength, plainEnd, ranges);
            }
            var after = At(text, end);
            if (IsSymbol(after) && !IsWord(At(text, end + after.Utf16SequenceLength)))
                Add(text, start, end + after.Utf16SequenceLength, ranges);
            if (after.Value is '-' or 0x2013)
            {
                var second = end + 1;
                if (second < text.Length && text[second] is '+' or '-') second++;
                if (second < text.Length && IsDigit(text[second]))
                {
                    var secondEnd = BoundedEnd(text, second, NumberEnd(text, second));
                    if (secondEnd > second) Add(text, start, secondEnd, ranges);
                }
            }
            index = end;
        }
    }

    private static void Add(string text, int start, int end, List<TechnicalTokenRange> ranges) =>
        ranges.Add(new(text[start..end], start, end, TechnicalTokenKind.Number));

    private static bool IsDigit(char value) =>
        value is >= '0' and <= '9' or >= '\u0660' and <= '\u0669' or >= '\u06f0' and <= '\u06f9';

    private static int NumberEnd(string text, int start)
    {
        var end = start;
        while (true)
        {
            while (end < text.Length && IsDigit(text[end])) end++;
            if (end + 1 >= text.Length || text[end] is not ('.' or ',' or '\u066b' or '\u066c') || !IsDigit(text[end + 1]))
                return end;
            end++;
        }
    }

    /// <summary>`1,000x` keeps `1`: a group that runs into a word is not a number.</summary>
    private static int BoundedEnd(string text, int start, int end)
    {
        if (!IsWord(At(text, end))) return end;
        var separator = text.AsSpan(start, end - start).LastIndexOfAny(".,\u066b\u066c");
        return separator < 0 ? start : start + separator;
    }

    private static Rune At(string text, int index) =>
        index < text.Length ? UnicodeClassifier.RuneAt(text, index) : default;

    private static Rune Before(string text, int index)
    {
        if (index <= 0) return default;
        var paired = index > 1 && char.IsSurrogatePair(text, index - 2);
        return UnicodeClassifier.RuneAt(text, paired ? index - 2 : index - 1);
    }

    private static bool IsSymbol(Rune value) =>
        value.Value is '%' or 0x066a || Rune.GetUnicodeCategory(value) == UnicodeCategory.CurrencySymbol;

    private static bool IsWord(Rune value) => value.Value == '_' || Rune.IsLetter(value) || Rune.IsNumber(value);
}
