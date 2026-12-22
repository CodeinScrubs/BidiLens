using System.Net;
using System.Net.Sockets;

namespace BidiLens;

/// <summary>Markdown-style code spans. Mirrors addCodeRanges in packages/core/src/detect.ts.</summary>
internal static class CodeRanges
{
    internal static void Add(string text, List<TechnicalTokenRange> ranges)
    {
        var fences = ClosedFences(text);
        if (fences.Count > 0 && HasNaturalTextOutside(text, fences))
        {
            foreach (var (start, end) in fences) AddRange(text, start, end, ranges);
        }
        for (var lineStart = 0; lineStart < text.Length;)
        {
            var lineEnd = LineEnd(text, lineStart);
            AddInlineSpans(text, lineStart, lineEnd, ranges);
            lineStart = lineEnd + 1;
        }
    }

    internal static bool IsIpv4(string value) =>
        value.Split('.') is { Length: 4 } parts && parts.All(part => part.Length <= 3 && int.Parse(part) <= 255);

    internal static bool IsIpv6(string value) =>
        IPAddress.TryParse(value, out var address) && address.AddressFamily == AddressFamily.InterNetworkV6;

    private static void AddRange(string text, int start, int end, List<TechnicalTokenRange> ranges) =>
        ranges.Add(new(text[start..end], start, end, TechnicalTokenKind.Code));

    private static int LineEnd(string text, int start)
    {
        var end = text.AsSpan(start).IndexOfAny('\r', '\n');
        return end < 0 ? text.Length : start + end;
    }

    private static List<(int Start, int End)> ClosedFences(string text)
    {
        var closed = new List<(int, int)>();
        var marker = '\0';
        var length = 0;
        var fenceStart = 0;
        for (var lineStart = 0; lineStart < text.Length;)
        {
            var lineEnd = LineEnd(text, lineStart);
            var next = lineEnd;
            if (next < text.Length && text[next] == '\r') next++;
            if (next < text.Length && text[next] == '\n') next++;
            var index = lineStart;
            while (index < lineEnd && index - lineStart < 3 && text[index] == ' ') index++;
            var runStart = index;
            var candidate = index < lineEnd && text[index] is '`' or '~' ? text[index] : '\0';
            while (candidate != '\0' && index < lineEnd && text[index] == candidate) index++;
            var run = index - runStart;
            var rest = text.AsSpan(index, lineEnd - index);
            if (marker == '\0')
            {
                if (run >= 3 && !(candidate == '`' && rest.Contains('`')))
                {
                    marker = candidate;
                    length = run;
                    fenceStart = lineStart;
                }
            }
            else if (candidate == marker && run >= length && rest.Trim(" \t").IsEmpty)
            {
                closed.Add((fenceStart, next));
                marker = '\0';
            }
            lineStart = next;
        }
        return closed;
    }

    private static bool HasNaturalTextOutside(string text, List<(int Start, int End)> fences)
    {
        var fence = 0;
        foreach (var (rune, index, _) in UnicodeClassifier.Enumerate(text))
        {
            while (fence < fences.Count && index >= fences[fence].End) fence++;
            var inside = fence < fences.Count && index >= fences[fence].Start;
            if (!inside && UnicodeClassifier.ClassifyNatural(rune.Value) != BidiDirection.Neutral) return true;
        }
        return false;
    }

    private static void AddInlineSpans(string text, int lineStart, int lineEnd, List<TechnicalTokenRange> ranges)
    {
        var runs = new List<(int Start, int Length)>();
        for (var index = lineStart; index < lineEnd;)
        {
            if (text[index] != '`')
            {
                index++;
                continue;
            }
            var start = index;
            while (index < lineEnd && text[index] == '`') index++;
            runs.Add((start, index - start));
        }
        if (runs.Count == 0) return;
        var suffixMaximum = new int[runs.Count + 1];
        for (var index = runs.Count - 1; index >= 0; index--)
            suffixMaximum[index] = Math.Max(runs[index].Length, suffixMaximum[index + 1]);
        var runIndex = 0;
        var cursor = runs[0].Start;
        while (runIndex < runs.Count)
        {
            var openerEnd = runs[runIndex].Start + runs[runIndex].Length;
            var available = openerEnd - cursor;
            var delimiter = Math.Min(available, Math.Max(available / 2, suffixMaximum[runIndex + 1]));
            var closingRun = runIndex;
            var closingStart = cursor + delimiter;
            if (delimiter > 0 && available - delimiter < delimiter)
            {
                closingRun++;
                while (closingRun < runs.Count && runs[closingRun].Length < delimiter) closingRun++;
                if (closingRun < runs.Count) closingStart = runs[closingRun].Start;
            }
            if (delimiter <= 0 || closingRun >= runs.Count)
            {
                runIndex++;
                if (runIndex < runs.Count) cursor = runs[runIndex].Start;
                continue;
            }
            var end = closingStart + delimiter;
            AddRange(text, cursor, end, ranges);
            runIndex = closingRun;
            cursor = end;
        }
    }
}
