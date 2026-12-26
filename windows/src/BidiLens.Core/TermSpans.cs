namespace BidiLens;

/// <summary>
/// Keeps one visible term in one isolate: <c>5mg</c>, <c>C++</c>,
/// <c>37.5°C</c>, <c>f(x)</c>. Mirrors <c>terms.ts</c> in the web core.
/// </summary>
internal static class TermSpans
{
    private const string ParagraphBreaks = "\r\n\u0085\u001C\u001D\u001E\u2029";
    private const string Openers = "([{\u201C";
    private const string Closers = ")]}\u201D";
    private const int MaximumDepth = 63;

    private const string Symbols =
        "-\u2010\u2011\u2013\u2212+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^/\\\u00B0'\u2019\u2032\u2033%\u066A\u2030_.\u00B7#$\u20AC\u00A3@&\u00AE\u2122\u2190\u2191\u2192\u2193\u2194\u21D2";
    private const string SingleOperators = "+=<>\u2264\u2265\u2260\u2248~\u00B1\u00D7\u00F7*^\u2212&/\u2190\u2192\u2194\u21D0\u21D2\u21D4\u27F5\u27F6\u27F9";
    private const string WordPrefix = "#@$\u20AC\u00A3.\u00B0\u2191\u2193";
    private const string NumberPrefix = "\u00B1~\u2248<>\u2264\u2265+\u2212-";
    /// <summary>Signs that also open a number after a space, as in <c>≈ 38</c>.</summary>
    private const string SpacedPrefix = "\u00B1~\u2248<>\u2264\u2265";
    private const string Comparisons = "=<>\u2264\u2265\u2248";

    /// <summary>How far to look around a spaced sign.</summary>
    private const int Context = 24;
    private const string Suffix = "+\u2212\u00B0\u2032\u2033%\u066A\u2030#\u00AE\u2122$\u20AC\u00A3\u2191\u2193";

    /// <summary>
    /// Partner index of every bracket and quotation mark within a paragraph, or
    /// -1. Returns null when the text has no pair.
    /// </summary>
    internal static int[]? PairedMarks(string text)
    {
        int[]? partner = null;
        void Link(int open, int close)
        {
            if (partner is null)
            {
                partner = new int[text.Length];
                Array.Fill(partner, -1);
            }
            partner[open] = close;
            partner[close] = open;
        }

        var stack = new List<int>();
        var quote = -1;
        for (var index = 0; index < text.Length; index++)
        {
            var mark = text[index];
            if (ParagraphBreaks.Contains(mark))
            {
                stack.Clear();
                quote = -1;
            }
            else if (mark == '"')
            {
                if (quote >= 0) Link(quote, index);
                quote = quote >= 0 ? -1 : index;
            }
            else if (Openers.Contains(mark))
            {
                if (stack.Count < MaximumDepth) stack.Add(index);
            }
            else if (Closers.IndexOf(mark) is var kind and >= 0)
            {
                var depth = stack.Count - 1;
                while (depth >= 0 && text[stack[depth]] != Openers[kind]) depth--;
                if (depth < 0) continue;
                Link(stack[depth], index);
                stack.RemoveRange(depth, stack.Count - depth);
            }
        }
        return partner;
    }

    /// <summary>Start of the term that <paramref name="start"/> belongs to, with a spaced sign.</summary>
    internal static int TermStart(string text, int start, int limit)
    {
        var first = UnspacedStart(text, start, limit);
        var sign = first - 1;
        while (sign > limit && first - sign < 3 && IsBlank(text[sign])) sign--;
        if (sign == first - 1 || sign < limit || !SpacedPrefix.Contains(text[sign]) || !StartsNumber(text, first)) return first;
        if (sign > 0 && text[sign - 1] is var before
            && !IsBlank(before) && !ParagraphBreaks.Contains(before) && !"([{:".Contains(before)) return first;
        // A Markdown quotation: "> 5 people".
        return text[sign] == '>' && OpensParagraph(text, sign) ? first : sign;
    }

    /// <summary>
    /// Takes in a bracket whose partner the term already holds, as in
    /// <c>(021) 1234567</c>, and an empty argument list, as in <c>API()</c>.
    /// </summary>
    internal static (int Start, int End) IncludeBrackets(string text, int start, int end, int[] pairs, int from, int limit)
    {
        if (start > from && pairs[start - 1] >= start && pairs[start - 1] < end) start--;
        if (end < limit && pairs[end] >= start && pairs[end] < end) end++;
        while (end < limit && text[end] is '(' or '[')
        {
            var close = pairs[end];
            if (close < end || close >= limit) break;
            var index = end;
            while (index < close && !LetterAt(text, index)) index++;
            if (index < close) break;
            end = close + 1;
        }
        return (start, end);
    }

    private static int UnspacedStart(string text, int start, int limit)
    {
        var first = start;
        while (first > limit && IsTight(text, first - 1)) first--;
        // The previous isolate touches this one; joining them settles the gap.
        if (first == start || (first == limit && limit > 0)) return start;
        if (!LetterBefore(text, first) && OpensTerm(text, first)) return first;
        while (first < start && !IsDigit(text, first)) first++;
        if (first == start) return start;
        var digits = first;
        while (digits < start && IsDigit(text, digits)) digits++;
        return digits == start - 1 && EndsListMarker(text, digits) ? start : first;
    }

    /// <summary>End of the unspaced term that <paramref name="end"/> belongs to.</summary>
    internal static int TermEnd(string text, int end, int limit)
    {
        var last = end;
        while (last < limit && IsTight(text, last)) last++;
        if (last == end || (last == limit && limit < text.Length)) return end;
        for (; last > end; last--)
        {
            if (IsDigit(text, last - 1) || (Suffix.Contains(text[last - 1]) && !LetterAt(text, last))) return last;
        }
        return end;
    }

    /// <summary>Reports whether the text between two LTR isolates belongs to one expression.</summary>
    internal static bool JoinsTerms(string text, int start, int end)
    {
        var first = start;
        var last = end;
        while (first < last && text[first] is (' ' or '\t')) first++;
        while (last > first && text[last - 1] is (' ' or '\t')) last--;
        if (IsOperator(text.AsSpan(first, last - first))) return true;
        if (last - first == 1 && first > start && last < end && text[first] is '-' or '\u2013' or ':')
            return JoinsOperands(text, start, end, text[first]);
        // "example.com/path?x=1"
        if (end - start == 1 && text[start] == '?') return true;
        if (first != start || last != end || start == end) return false;
        if (end - start == 1 && EndsListMarker(text, start)) return false;
        for (var index = start; index < end; index++)
        {
            if (!IsTight(text, index)) return false;
        }
        return true;
    }

    /// <summary>
    /// <c>3 - 4 = -1</c>, <c>16 - 32</c>, <c>5 : 1</c> and <c>x - 1</c>. A spaced
    /// hyphen or colon is also prose punctuation, so both sides must be numbers
    /// or one-letter names.
    /// </summary>
    private static bool JoinsOperands(string text, int start, int end, char mark)
    {
        if (mark == ':' ? !IsPlainDigit(text, end) : !StartsNumber(text, end) && !IsName(text, end)) return false;
        if (mark != ':' && ClosesCall(text, start)) return true;
        var first = start;
        while (IsDigit(text, first - 1)) first--;
        if (first == start)
        {
            if (mark == ':' || start == 0 || !IsName(text, start - 1) || LetterBefore(text, start - 1) || IsDigit(text, start - 2))
                return false;
            first--;
        }
        // "1 - 5 people" can be item 1 of a list; "3 - 4 = -1" cannot.
        return start - first > 3 || !OpensParagraph(text, first) || IsCompared(text, end);
    }

    /// <summary>A name of one letter, as in <c>x - 1</c>.</summary>
    private static bool IsName(string text, int index) =>
        index < text.Length && char.IsAsciiLetter(text[index]) && !LetterAt(text, index + 1) && !IsDigit(text, index + 1);

    /// <summary>The bracket before <paramref name="end"/> closes an argument list, as in <c>f(x)</c>.</summary>
    private static bool ClosesCall(string text, int end)
    {
        if (end < 1 || text[end - 1] != ')') return false;
        var open = end - 2;
        while (open > 0 && end - open < Context && text[open] is not ('(' or ')')
            && !IsBlank(text[open]) && !ParagraphBreaks.Contains(text[open])) open--;
        return open > 0 && text[open] == '(' && (LetterBefore(text, open) || IsDigit(text, open - 1));
    }

    /// <summary>An equals sign or comparison follows the operand at <paramref name="index"/>.</summary>
    private static bool IsCompared(string text, int index)
    {
        var limit = Math.Min(text.Length, index + Context);
        var next = index;
        for (; next < limit && !IsBlank(text[next]) && !ParagraphBreaks.Contains(text[next]); next++)
        {
            if (Comparisons.Contains(text[next])) return true;
        }
        while (next < limit && IsBlank(text[next])) next++;
        return next < limit && Comparisons.Contains(text[next]);
    }

    private static bool IsBlank(char value) => value is ' ' or '\t' or '\u00A0' or '\u202F';

    /// <summary>Reports whether only blanks precede <paramref name="index"/> in its paragraph.</summary>
    private static bool OpensParagraph(string text, int index)
    {
        while (index > 0 && IsBlank(text[index - 1])) index--;
        return index == 0 || ParagraphBreaks.Contains(text[index - 1]);
    }

    /// <summary><c>5</c>, <c>-5</c>, <c>$5</c> or <c>-$5</c>.</summary>
    private static bool StartsNumber(string text, int index)
    {
        if (index < text.Length && text[index] is '+' or '-' or '\u2212') index++;
        if (index < text.Length && text[index] is '$' or '\u20AC' or '\u00A3') index++;
        return IsPlainDigit(text, index);
    }

    private static bool IsPlainDigit(string text, int index) =>
        index < text.Length && (text[index] is >= '0' and <= '9' || IsRtlDigit(text[index]));

    private static bool IsOperator(ReadOnlySpan<char> value) => value.Length switch
    {
        1 => SingleOperators.Contains(value[0]),
        2 => value is "==" or "<=" or ">=" or "!=" or "->" or "<-" or "=>" or "&&" or "||",
        _ => false,
    };

    private static bool IsRtlDigit(char value) => value is >= '\u0660' and <= '\u0669' or >= '\u06F0' and <= '\u06F9';

    /// <summary>Digits, vulgar fractions, superscripts and subscripts.</summary>
    private static bool IsDigit(char value) =>
        value is >= '0' and <= '9' or '\u00B2' or '\u00B3' or '\u00B9' or >= '\u00BC' and <= '\u00BE'
            or >= '\u2070' and <= '\u209C' or >= '\u2150' and <= '\u215F'
        || IsRtlDigit(value);

    private static bool IsDigit(string text, int index) => index >= 0 && index < text.Length && IsDigit(text[index]);

    /// <summary><c>1,000</c> and <c>10:30</c> hold together; other commas and colons separate.</summary>
    private static bool IsTight(string text, int index) =>
        Symbols.Contains(text[index]) || IsDigit(text[index])
        || (text[index] is (',' or ':' or '\u066B' or '\u066C') && IsDigit(text, index - 1) && IsDigit(text, index + 1));

    private static bool LetterBefore(string text, int index)
    {
        if (index <= 0) return false;
        var start = index > 1 && char.IsLowSurrogate(text[index - 1]) ? index - 2 : index - 1;
        return LetterAt(text, start);
    }

    private static bool LetterAt(string text, int index) =>
        index < text.Length
        && UnicodeClassifier.ClassifyNatural(UnicodeClassifier.RuneAt(text, index).Value) != BidiDirection.Neutral;

    /// <summary><c>1.API</c> at the start of a paragraph is a list item, not one term.</summary>
    private static bool EndsListMarker(string text, int mark)
    {
        if (text[mark] is not ('.' or '-')) return false;
        var index = mark;
        while (index > 0 && mark - index < 3
            && (text[mark] == '.' ? IsDigit(text[index - 1]) : IsRtlDigit(text[index - 1]))) index--;
        if (index == mark) return false;
        for (var blanks = 0; index > 0 && blanks < 3 && text[index - 1] is (' ' or '\t'); blanks++) index--;
        return index == 0 || ParagraphBreaks.Contains(text[index - 1]);
    }

    private static bool OpensTerm(string text, int index)
    {
        if (WordPrefix.Contains(text[index])) return IsDigit(text, index + 1) || LetterAt(text, index + 1);
        if (!NumberPrefix.Contains(text[index]) || index + 1 >= text.Length) return false;
        var next = text[index + 1];
        return IsDigit(next) || next == '='
            || (NumberPrefix.Contains(next) && (next == text[index] || IsDigit(text, index + 2)));
    }
}
