using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace BidiLens;

public static partial class BidiAnalyzer
{
    private static readonly HashSet<string> DefaultTechnicalIdentifiers = new(StringComparer.OrdinalIgnoreCase)
    {
        "ai", "api", "anthropic", "chatgpt", "claude", "cli", "codex", "copilot", "cursor",
        "deepseek", "electron", "gemini", "github", "gitlab", "grok", "huggingface", "javascript",
        "json", "llama", "markdown", "mistral", "node", "npm", "openai", "python", "qwen",
        "react", "rust", "svelte", "typescript", "url", "version", "vscode", "vue", "web",
        "webpack", "yaml", "angular", "astro", "chrome", "docker", "esbuild", "eslint",
        "firefox", "kubernetes", "kubectl", "nuxt", "playwright", "pnpm", "preact", "remix",
        "rollup", "safari", "stencil", "storybook", "tailwind", "turbopack", "vite", "vitest",
    };

    private static readonly Regex Ipv4 = Pattern(@"(?<![A-Za-z0-9_])(?:[0-9]{1,3}\.){3}[0-9]{1,3}(?![A-Za-z0-9_])");
    private static readonly Regex Ipv6 = Pattern(@"(?<![0-9A-Fa-f:])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![0-9A-Fa-f:])");

    private static readonly Regex Ipv6Endpoint = Pattern(@"\[[0-9A-Fa-f:]+\](?::[0-9]{1,5}(?![0-9]))?");

    private static readonly Regex PathPrefix = Pattern(@"(?<![\p{L}\p{N}_])(?:[A-Za-z]:[\\/]|\.{0,2}/|~/)");
    private static readonly Regex PathBody = Pattern(@"\G[^\s<>()\[\]{}""'“”‘’«»]+");
    private static readonly Regex Mention = Pattern(@"(?<![\p{L}\p{N}\p{M}_@.+%/-])@[A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?");
    private static readonly Regex Phone = Pattern(@"(?<![\p{L}\p{N}_])\+?[0-9][0-9 ()-]{6,}[0-9](?![\p{L}\p{N}_])");

    private static readonly (Regex Regex, TechnicalTokenKind Kind)[] TechnicalPatterns =
    [
        (Pattern(@"(?<![\\\p{L}\p{N}_])\\b[A-Za-z0-9_-]+\\b(?![\\\p{L}\p{N}_])"), TechnicalTokenKind.Code),
        (Pattern(@"(?<![\\\p{L}\p{N}_])\[\[:<:\]\][A-Za-z0-9_-]+\[\[:>:\]\](?![\\\p{L}\p{N}_])"), TechnicalTokenKind.Code),
        (Pattern(@"</?[A-Za-z][^<>\r\n]*>"), TechnicalTokenKind.Html),
        (Pattern(@"(?<![A-Za-z0-9_])(?:https?|ftp)://[^\s<>{}""']+", RegexOptions.IgnoreCase), TechnicalTokenKind.Url),
        (Pattern(@"(?<![A-Za-z0-9_@])@[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._-]*", RegexOptions.IgnoreCase), TechnicalTokenKind.Identifier),
        (Mention, TechnicalTokenKind.Identifier),
        (Pattern(@"(?:\$\{?[A-Z_][A-Z0-9_]*\}?|%[A-Z_][A-Z0-9_]*%)"), TechnicalTokenKind.Identifier),
        (Pattern(@"(?<![A-Za-z0-9_])(?:npm|pnpm|yarn|npx|git|pip|python|node|cargo|go|docker|kubectl)(?:[ \t]+(?!(?:" + TechnicalCommands.ProsePattern + @")[.:]*(?![@./\\A-Za-z0-9_:=+-]))(?:--?[A-Za-z0-9_-]+|[@./\\A-Za-z0-9_:=+-]+|'[^'\r\n]*'|""[^""\r\n]*""))+"), TechnicalTokenKind.Command),
        (Ipv4, TechnicalTokenKind.Number),
        (Ipv6, TechnicalTokenKind.Number),
        (Ipv6Endpoint, TechnicalTokenKind.Number),
        (Phone, TechnicalTokenKind.Number),
        (Pattern(@"(?<![A-Za-z0-9_])[0-9]{4}[-/][0-9]{1,2}[-/][0-9]{1,2}(?:[T ][0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)?(?![A-Za-z0-9_])"), TechnicalTokenKind.Number),
        (Pattern(@"(?<![A-Za-z0-9_])[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?(?:\s?[AP]M)?(?![A-Za-z0-9_])", RegexOptions.IgnoreCase), TechnicalTokenKind.Number),
        (Pattern(@"(?<![A-Za-z0-9_])v?[0-9]+(?:\.[0-9]+){1,}(?![A-Za-z0-9_])"), TechnicalTokenKind.Version),
        (Pattern(@"(?<![A-Za-z0-9_])[0-9a-f]{7,40}(?![A-Za-z0-9_])", RegexOptions.IgnoreCase), TechnicalTokenKind.Hash),
    ];

    // Compact labels such as "CN IX", "API 2", and "RNA/DNA" are one LTR unit, and
    // a capital that introduces a formula ("A:", "X =") is not English prose.
    private static readonly Regex[] LabelPatterns =
    [
        Pattern(@"(?<![A-Za-z0-9_])[A-Z]{1,4}\s+(?:[IVXLCDM]{1,8}|[0-9]{1,3})(?![A-Za-z0-9_])"),
        Pattern(@"(?<![A-Za-z0-9_])[A-Z]{1,4}/[A-Z]{1,4}(?![A-Za-z0-9_])"),
        Pattern(@"(?<![A-Za-z0-9_])[A-Z](?![A-Za-z0-9_])(?=\s*(?:=|:|→|->))"),
    ];

    // UAX #9 W4 keeps "10:30", "3:1", and Persian or Arabic slash dates as one
    // number. Isolating each side separately reverses them in RTL paragraphs.
    private static readonly Regex DigitSequence = Pattern(
        @"[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*");
    private static readonly Regex PlainNumber = Pattern(
        @"\A[%\u066A]?[0-9\u0660-\u0669\u06F0-\u06F9]+(?:[.,:/\u2044\u066B\u066C][0-9\u0660-\u0669\u06F0-\u06F9]+)*[%\u066A]?\z");

    private static Regex Pattern(string value, RegexOptions options = RegexOptions.None) =>
        new(value, options | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
    private static readonly Regex CommandPrefix = Pattern(@"^([a-z]+)[ \t]+('[^']*'|""[^""]*""|[^ \t]+)");

    public static BidiDirection DetectDirection(string text, BidiOptions? options = null) =>
        Analyze(text, options).Direction;

    public static BidiAnalysis Analyze(string text, BidiOptions? options = null)
    {
        ArgumentNullException.ThrowIfNull(text);
        options ??= new BidiOptions();
        options.Validate();
        var technical = options.ExcludeTechnicalTokens
            ? FindTechnicalTokenRanges(text, options.TechnicalIdentifiers)
            : [];
        var adjusted = Count(text, options, technical);
        var raw = Count(text, options with { ExcludeTechnicalTokens = false }, []);
        var direction = Resolve(text, adjusted.Counts, adjusted.First, options, technical);
        var resolved = direction != BidiDirection.Neutral
            ? direction
            : options.Fallback != BidiDirection.Neutral ? options.Fallback : options.InheritedDirection;
        var intervention = NeedsIntervention(text, options);
        return new BidiAnalysis(
            text,
            direction,
            resolved,
            adjusted.First,
            RawFirstStrong(text),
            adjusted.Counts,
            raw.Counts,
            Confidence(adjusted.Counts, direction),
            raw.Counts.LeftToRight > 0 && raw.Counts.RightToLeft > 0,
            intervention,
            technical,
            // The option decides which letters vote, not what stays in one piece.
            intervention
                ? PlanInlineIsolation(text, resolved, options, options.ExcludeTechnicalTokens
                    ? technical : FindTechnicalTokenRanges(text, options.TechnicalIdentifiers))
                : [],
            ScanSecurity(text));
    }

    public static BidiPresentation Present(
        string text,
        BidiAlignment alignment = BidiAlignment.ContentStart,
        BidiOptions? options = null)
    {
        var analysis = Analyze(text, options);
        return new BidiPresentation(analysis, analysis.ResolvedDirection, alignment);
    }

    public static bool NeedsIntervention(string text, BidiOptions? options = null)
    {
        options ??= new BidiOptions();
        options.Validate();
        if (options.Intervention == BidiIntervention.Always || ContainsBidiControls(text)) return true;
        var hasLtr = false;
        var hasRtl = false;
        foreach (var (rune, _, _) in UnicodeClassifier.Enumerate(text))
        {
            switch (UnicodeClassifier.ClassifyStrong(rune.Value))
            {
                case BidiDirection.LeftToRight: hasLtr = true; break;
                case BidiDirection.RightToLeft: hasRtl = true; break;
            }
        }
        return hasRtl || (options.InheritedDirection == BidiDirection.RightToLeft && (hasLtr || text.Length > 0));
    }

    public static IReadOnlyList<TechnicalTokenRange> FindTechnicalTokenRanges(
        string text,
        IReadOnlySet<string>? customIdentifiers = null)
    {
        var ranges = new List<TechnicalTokenRange>();
        CodeRanges.Add(text, ranges);
        AddMathRanges(text, ranges);
        AddEmailAndRelativePathRanges(text, ranges);
        AddAbsolutePathRanges(text, ranges);
        var normalizedCustomIdentifiers = customIdentifiers is null
            ? null
            : new HashSet<string>(customIdentifiers, StringComparer.OrdinalIgnoreCase);
        foreach (var (regex, kind) in TechnicalPatterns)
        {
            foreach (Match match in regex.Matches(text))
            {
                // .NET regex Unicode classes operate on UTF-16 code units.
                // Check full adjacent scalars for these ASCII query forms so
                // astral letters/numbers cannot masquerade as word boundaries.
                if (kind == TechnicalTokenKind.Code
                    && (match.Value.StartsWith(@"\b", StringComparison.Ordinal)
                        || match.Value.StartsWith("[[:<:]]", StringComparison.Ordinal))
                    && (HasAttachedQueryBoundary(text, match.Index, before: true)
                        || HasAttachedQueryBoundary(text, match.Index + match.Length, before: false)))
                    continue;
                if ((regex == Phone || regex == Mention) && HasAstralWordBefore(text, match.Index, regex == Mention))
                    continue;
                if (kind == TechnicalTokenKind.Command)
                {
                    var prefix = CommandPrefix.Match(match.Value);
                    if (!prefix.Success || !TechnicalCommands.IsCommandArgument(prefix.Groups[1].Value, prefix.Groups[2].Value)) continue;
                }
                var length = match.Length;
                if (kind == TechnicalTokenKind.Url) length = TrimTechnicalSuffix(match.Value, true);
                if (length <= 0) continue;
                if (regex == Ipv4 && !CodeRanges.IsIpv4(match.Value)) continue;
                if (regex == Ipv6 && !CodeRanges.IsIpv6(match.Value)) continue;
                if (regex == Ipv6Endpoint && !CodeRanges.IsIpv6(match.Value[1..match.Value.IndexOf(']')])) continue;
                var value = text.Substring(match.Index, length);
                ranges.Add(new(value, match.Index, match.Index + length, kind));
            }
        }
        NumericRanges.Add(text, ranges);
        foreach (Match match in DigitSequence.Matches(text))
        {
            if (match.Value.AsSpan().IndexOfAny(':', '/', '\u2044') >= 0)
                ranges.Add(new(match.Value, match.Index, match.Index + match.Length, TechnicalTokenKind.Number));
        }
        foreach (var pattern in LabelPatterns)
            foreach (Match match in pattern.Matches(text))
                ranges.Add(new(match.Value, match.Index, match.Index + match.Length, TechnicalTokenKind.Identifier));
        var uppercaseProse = UsesUppercaseProse(text, ranges);
        foreach (Match match in IdentifierPattern().Matches(text))
        {
            var token = match.Value;
            var technical = IsKnownTechnicalWord(token, normalizedCustomIdentifiers)
                // A hyphenated token is technical when a segment is itself a known
                // technical word ("react-markdown"), not merely because it is
                // hyphenated: "well-known" is ordinary English direction evidence.
                || (token.Contains('-') && token.Split('-').Any(segment =>
                    segment.Length > 0 && IsKnownTechnicalWord(segment, normalizedCustomIdentifiers)))
                // Only digits, underscores, and dots are structural identifier syntax.
                || token.Any(character => char.IsDigit(character) || character is '_' or '.')
                || Regex.IsMatch(token, "[a-z][A-Z]", RegexOptions.CultureInvariant)
                || (!uppercaseProse
                    && token.Length >= 2
                    && token.Length <= AcronymMaximumLength
                    && token.All(character => character is >= 'A' and <= 'Z'));
            if (technical) ranges.Add(new(token, match.Index, match.Index + match.Length, TechnicalTokenKind.Identifier));
        }
        // LINQ ordering is stable, so equal ranges keep the first recognizer's kind.
        // Merge positions first: copying the text on every overlap is quadratic.
        var merged = new List<(int Start, int End, TechnicalTokenKind Kind)>();
        foreach (var range in ranges.OrderBy(value => value.Start).ThenByDescending(value => value.End))
        {
            if (merged.Count > 0 && range.Start <= merged[^1].End)
                merged[^1] = merged[^1] with { End = Math.Max(merged[^1].End, range.End) };
            else merged.Add((range.Start, range.End, range.Kind));
        }
        return merged.ConvertAll(range =>
            new TechnicalTokenRange(text[range.Start..range.End], range.Start, range.End, range.Kind));
    }

    private static bool HasAstralWordBefore(string text, int start, bool includeMarks = false)
    {
        if (start < 2 || !char.IsSurrogatePair(text, start - 2)) return false;
        if (HasAttachedQueryBoundary(text, start, before: true)) return true;
        return includeMarks && Rune.GetUnicodeCategory(UnicodeClassifier.RuneAt(text, start - 2)) is
            UnicodeCategory.NonSpacingMark or UnicodeCategory.SpacingCombiningMark or UnicodeCategory.EnclosingMark;
    }

    private static void AddAbsolutePathRanges(string text, List<TechnicalTokenRange> ranges)
    {
        var cursor = 0;
        while (cursor < text.Length)
        {
            var prefix = PathPrefix.Match(text, cursor);
            if (!prefix.Success) break;
            var start = prefix.Index;
            // A UTF-16 lookbehind can miss an astral letter. Reject just the
            // first dot of 𞤀../x and let ./x match, without rescanning long tails.
            cursor = start + 1;
            if (HasAstralWordBefore(text, start)) continue;
            var body = PathBody.Match(text, start + prefix.Length);
            if (!body.Success) continue;
            cursor = body.Index + body.Length;
            var end = start + TrimTechnicalSuffix(text[start..cursor], false);
            if (end > start) ranges.Add(new(text[start..end], start, end, TechnicalTokenKind.Path));
        }
    }

    private static bool HasAttachedQueryBoundary(string text, int index, bool before)
    {
        if (before)
        {
            if (index == 0) return false;
            index--;
            if (index > 0 && char.IsLowSurrogate(text[index]) && char.IsHighSurrogate(text[index - 1]))
                index--;
        }
        else if (index >= text.Length) return false;
        var rune = UnicodeClassifier.RuneAt(text, index);
        return rune.Value is '\\' or '_'
            || Rune.GetUnicodeCategory(rune) is UnicodeCategory.UppercaseLetter
                or UnicodeCategory.LowercaseLetter or UnicodeCategory.TitlecaseLetter
                or UnicodeCategory.ModifierLetter or UnicodeCategory.OtherLetter
                or UnicodeCategory.DecimalDigitNumber or UnicodeCategory.LetterNumber
                or UnicodeCategory.OtherNumber;
    }

    private static bool IsAsciiWord(char value) => value is >= 'A' and <= 'Z' or >= 'a' and <= 'z'
        or >= '0' and <= '9' or '_';

    // .NET's invariant ASCII ignore-case ranges also include Kelvin sign, but
    // do not include long s. Keep the former regex's native compatibility.
    private static bool IsEmailLetter(char value) => value is >= 'A' and <= 'Z' or >= 'a' and <= 'z' or '\u212a';
    private static bool IsEmailWord(char value) => IsEmailLetter(value) || value is >= '0' and <= '9' or '_';
    private static bool IsEmailLocal(char value) => IsEmailWord(value) || value is '.' or '%' or '+' or '-';
    private static bool IsEmailDomain(char value) => IsEmailLetter(value) || value is >= '0' and <= '9' or '.' or '-';
    private static bool IsRelativePathCharacter(char value) => IsAsciiWord(value) || value is '.' or '-' or '/' or '\\';

    private static void AddEmailAndRelativePathRanges(string text, List<TechnicalTokenRange> ranges)
    {
        // Consume each lexical run once. A missing @ or path separator must not
        // restart a greedy failed suffix search at every dot in untrusted prose.
        var runStart = 0;
        while (runStart < text.Length)
        {
            if (!IsEmailLocal(text[runStart]) && text[runStart] != '@') { runStart++; continue; }
            var runEnd = runStart + 1;
            while (runEnd < text.Length && (IsEmailLocal(text[runEnd]) || text[runEnd] == '@')) runEnd++;
            var localStart = runStart;
            for (var at = runStart; at < runEnd; at++)
            {
                if (text[at] != '@') continue;
                while (localStart < at && (!IsEmailWord(text[localStart])
                    || localStart > 0 && IsEmailWord(text[localStart - 1]))) localStart++;
                var cursor = at + 1;
                var dot = -1;
                var candidate = -1;
                var alphabetic = false;
                while (cursor < runEnd && IsEmailDomain(text[cursor]))
                {
                    var character = text[cursor];
                    if (character == '.') { dot = cursor; alphabetic = true; }
                    else if (!IsEmailLetter(character)) alphabetic = false;
                    cursor++;
                    if (alphabetic && dot > at + 1 && cursor - dot - 1 >= 2
                        && (cursor == text.Length || !IsEmailWord(text[cursor]))) candidate = cursor;
                }
                var matched = localStart < at && candidate > 0;
                if (matched) ranges.Add(new(text[localStart..candidate], localStart, candidate, TechnicalTokenKind.Email));
                // A successful domain is already consumed. Failed candidates
                // may become a later local part, matching legacy non-overlap.
                localStart = matched ? candidate : at + 1;
                at = cursor - 1;
            }
            runStart = runEnd;
        }

        runStart = 0;
        while (runStart < text.Length)
        {
            if (!IsRelativePathCharacter(text[runStart])) { runStart++; continue; }
            var runEnd = runStart + 1;
            while (runEnd < text.Length && IsRelativePathCharacter(text[runEnd])) runEnd++;
            var start = runStart;
            void Append(int end)
            {
                while (start < end && !IsAsciiWord(text[start])) start++;
                while (end > start && !IsAsciiWord(text[end - 1])) end--;
                var separator = start;
                while (separator < end && text[separator] is not ('/' or '\\')) separator++;
                if (separator < end) ranges.Add(new(text[start..end], start, end, TechnicalTokenKind.Path));
            }
            for (var index = runStart; index < runEnd; index++)
            {
                if (text[index] is not ('/' or '\\')) continue;
                if (index == start || text[index - 1] is '/' or '\\')
                {
                    Append(index);
                    start = index + 1;
                }
            }
            Append(runEnd);
            runStart = runEnd;
        }
    }

    private static int TrimTechnicalSuffix(string value, bool trimUnmatchedClosers)
    {
        var balance = new int[3];
        if (trimUnmatchedClosers)
            foreach (var character in value)
            {
                var opening = "([{".IndexOf(character);
                var closing = ")]}".IndexOf(character);
                if (opening >= 0) balance[opening]++;
                if (closing >= 0) balance[closing]--;
            }
        var length = value.Length;
        while (length > 0)
        {
            var character = value[length - 1];
            if (".,;:!?،؛؟。।۔".Contains(character)) { length--; continue; }
            var closing = ")]}".IndexOf(character);
            if (!trimUnmatchedClosers || closing < 0 || balance[closing] >= 0) break;
            balance[closing]++;
            length--;
        }
        return length;
    }

    public static string FormatForDisplay(BidiAnalysis analysis)
    {
        if (!analysis.InterventionRequired || analysis.Isolations.Count == 0) return analysis.Text;
        var output = new StringBuilder(analysis.Text.Length + analysis.Isolations.Count * 2);
        var open = new Stack<int>();
        var cursor = 0;
        void CloseThrough(int offset)
        {
            while (open.Count > 0 && open.Peek() <= offset)
            {
                output.Append(analysis.Text, cursor, open.Peek() - cursor).Append('\u2069');
                cursor = open.Pop();
            }
            output.Append(analysis.Text, cursor, offset - cursor);
            cursor = offset;
        }

        foreach (var isolation in NestedIsolations(analysis))
        {
            if (isolation.Utf16Start < cursor) continue;
            CloseThrough(isolation.Utf16Start);
            output.Append(isolation.Direction == BidiDirection.RightToLeft ? '\u2067' : '\u2066');
            open.Push(isolation.Utf16End);
        }
        CloseThrough(analysis.Text.Length);
        return output.ToString();
    }

    /// <summary>
    /// The isolates to draw, ordered by start; one can lie inside another. A value
    /// such as "10-20" splits an RTL phrase of an LTR block into neighbors that the
    /// block lays out from left to right. Here the phrase stays whole, and the
    /// value follows it in the list, inside its range.
    /// </summary>
    public static IReadOnlyList<BidiIsolation> NestedIsolations(BidiAnalysis analysis)
    {
        ArgumentNullException.ThrowIfNull(analysis);
        var text = analysis.Text;
        var flat = analysis.Isolations.OrderBy(value => value.Utf16Start).ToList();
        var result = new List<BidiIsolation>(flat.Count);
        for (var index = 0; index < flat.Count; index++)
        {
            var phrase = flat[index];
            if (phrase.Direction != BidiDirection.RightToLeft)
            {
                result.Add(phrase);
                continue;
            }
            while (index + 2 < flat.Count)
            {
                var value = flat[index + 1];
                var next = flat[index + 2];
                if (value.Kind is not (BidiIsolationKind.Number or BidiIsolationKind.Version)
                    || next.Direction != BidiDirection.RightToLeft
                    || !IsNeutralGap(text, phrase.Utf16End, value.Utf16Start)
                    || !IsNeutralGap(text, value.Utf16End, next.Utf16Start)) break;
                phrase = phrase with
                {
                    Text = text[phrase.Utf16Start..next.Utf16End],
                    Utf16End = next.Utf16End,
                    CodePointEnd = next.CodePointEnd,
                };
                index += 2;
            }
            result.Add(phrase);
            if (!phrase.Text.Any(char.IsDigit)) continue;
            foreach (var child in PlanInlineIsolation(
                phrase.Text, BidiDirection.RightToLeft, new BidiOptions(), FindTechnicalTokenRanges(phrase.Text)))
            {
                if (PlainNumber.IsMatch(child.Text)) continue;
                result.Add(child with
                {
                    Utf16Start = child.Utf16Start + phrase.Utf16Start,
                    Utf16End = child.Utf16End + phrase.Utf16Start,
                    CodePointStart = child.CodePointStart + phrase.CodePointStart,
                    CodePointEnd = child.CodePointEnd + phrase.CodePointStart,
                });
            }
        }
        return result;
    }

    /// <summary>Punctuation and blanks, but no letter and no paragraph break.</summary>
    private static bool IsNeutralGap(string text, int start, int end)
    {
        for (var index = start; index < end;)
        {
            var rune = UnicodeClassifier.RuneAt(text, index);
            if (UnicodeClassifier.ClassifyNatural(rune.Value) != BidiDirection.Neutral || IsParagraphBreak(text[index])) return false;
            index += rune.Utf16SequenceLength;
        }
        return true;
    }

    private static (StrongCharacterCounts Counts, BidiDirection First) Count(
        string text,
        BidiOptions options,
        IReadOnlyList<TechnicalTokenRange> technical)
    {
        var ltr = 0;
        var rtl = 0;
        var first = BidiDirection.Neutral;
        var technicalIndex = 0;
        var strict = options.Strategy is BidiDetectionStrategy.FirstStrong or BidiDetectionStrategy.StrictUax9;
        var isolateDepth = 0;
        foreach (var (rune, utf16Index, _) in UnicodeClassifier.Enumerate(text))
        {
            if (options.Strategy == BidiDetectionStrategy.StrictUax9)
            {
                if (rune.Value is 0x0a or 0x0d or 0x85 or 0x1c or 0x1d or 0x1e or 0x2029) isolateDepth = 0;
                else if (rune.Value is 0x2066 or 0x2067 or 0x2068) { isolateDepth++; continue; }
                else if (rune.Value == 0x2069) { isolateDepth = Math.Max(0, isolateDepth - 1); continue; }
                else if (isolateDepth > 0) continue;
            }
            while (technicalIndex < technical.Count && utf16Index >= technical[technicalIndex].End) technicalIndex++;
            var range = technicalIndex < technical.Count ? technical[technicalIndex] : null;
            if (range is not null && utf16Index >= range.Start && utf16Index < range.End) continue;
            var direction = strict
                ? UnicodeClassifier.ClassifyStrong(rune.Value)
                : UnicodeClassifier.ClassifyNatural(rune.Value);
            if (direction == BidiDirection.LeftToRight) ltr++;
            if (direction == BidiDirection.RightToLeft) rtl++;
            if (first == BidiDirection.Neutral && direction != BidiDirection.Neutral) first = direction;
        }
        return (new(ltr, rtl), first);
    }

    private static BidiDirection Resolve(
        string text, StrongCharacterCounts counts, BidiDirection first, BidiOptions options, IReadOnlyList<TechnicalTokenRange> technical)
    {
        if (options.Strategy == BidiDetectionStrategy.LeftToRight) return BidiDirection.LeftToRight;
        if (options.Strategy == BidiDetectionStrategy.RightToLeft) return BidiDirection.RightToLeft;
        if (options.Strategy == BidiDetectionStrategy.Inherit) return options.InheritedDirection;
        if (counts.Total < options.MinimumStrongCharacters) return options.Fallback;
        if (options.Strategy is BidiDetectionStrategy.FirstStrong or BidiDetectionStrategy.StrictUax9)
            return first == BidiDirection.Neutral ? options.Fallback : first;
        if (options.ExcludeTechnicalTokens && counts.RightToLeft > 0 && counts.LeftToRight > 0
            && GrammarEvidence.HasRtlGrammar(text, technical))
            return BidiDirection.RightToLeft;
        if (counts.RightToLeft > counts.LeftToRight && (double)counts.RightToLeft / counts.Total >= options.MajorityThreshold)
            return BidiDirection.RightToLeft;
        if (counts.LeftToRight > counts.RightToLeft && (double)counts.LeftToRight / counts.Total >= options.MajorityThreshold)
            return BidiDirection.LeftToRight;
        return first == BidiDirection.Neutral ? options.Fallback : first;
    }

    private static double Confidence(StrongCharacterCounts counts, BidiDirection direction)
    {
        if (counts.Total == 0 || direction == BidiDirection.Neutral) return 0;
        var matching = direction == BidiDirection.RightToLeft ? counts.RightToLeft : counts.LeftToRight;
        return Math.Round((double)matching / counts.Total, 4, MidpointRounding.AwayFromZero);
    }

    private static BidiDirection RawFirstStrong(string text)
    {
        foreach (var (rune, _, _) in UnicodeClassifier.Enumerate(text))
        {
            var direction = UnicodeClassifier.ClassifyStrong(rune.Value);
            if (direction != BidiDirection.Neutral) return direction;
        }
        return BidiDirection.Neutral;
    }

    private static IReadOnlyList<BidiIsolation> PlanInlineIsolation(
        string text,
        BidiDirection blockDirection,
        BidiOptions options,
        IReadOnlyList<TechnicalTokenRange> technical)
    {
        var runs = SegmentDirectionalRuns(text);
        var pairs = TermSpans.PairedMarks(text);
        if (blockDirection == BidiDirection.LeftToRight) technical = WithoutEnclosedNumbers(text, technical, runs);
        var result = technical.Select(range => new IsolationSpan(
            BidiDirection.LeftToRight,
            range.Start,
            range.End,
            Enum.Parse<BidiIsolationKind>(range.Kind.ToString())))
            .ToList();

        var technicalIndex = 0;
        foreach (var run in runs)
        {
            if (run.Direction is BidiDirection.Neutral || run.Direction == blockDirection) continue;
            while (technicalIndex < technical.Count && technical[technicalIndex].End <= run.Start)
                technicalIndex++;
            var cursor = run.Start;
            var index = technicalIndex;
            while (index < technical.Count)
            {
                var range = technical[index];
                if (range.End <= cursor)
                {
                    index++;
                    continue;
                }
                if (range.Start >= run.End) break;
                AddOppositeRun(text, result, run.Direction, cursor, Math.Min(range.Start, run.End), pairs);
                cursor = Math.Max(cursor, range.End);
                if (cursor >= run.End) break;
                index++;
            }
            AddOppositeRun(text, result, run.Direction, cursor, run.End, pairs);
        }
        return Materialize(text, GraphemeSafePlan(text, NormalizeIsolationPlan(text, result, blockDirection, pairs)));
    }

    /// <summary>
    /// Planning works on UTF-16 positions only. Text and code point offsets are
    /// filled in once at the end, so a long message stays linear.
    /// </summary>
    private readonly record struct IsolationSpan(BidiDirection Direction, int Start, int End, BidiIsolationKind Kind);

    /// <summary>Spans are ordered and disjoint, so one pass finds every code point offset.</summary>
    private static List<BidiIsolation> Materialize(string text, List<IsolationSpan> spans)
    {
        var utf16 = 0;
        var codePoints = 0;
        int OffsetAt(int target)
        {
            while (utf16 < target)
            {
                utf16 += UnicodeClassifier.RuneAt(text, utf16).Utf16SequenceLength;
                codePoints++;
            }
            return codePoints;
        }
        var result = new List<BidiIsolation>(spans.Count);
        foreach (var (direction, start, end, kind) in spans)
        {
            var codePointStart = OffsetAt(start);
            result.Add(new(text[start..end], direction, start, end, codePointStart, OffsetAt(end), kind));
        }
        return result;
    }

    /// <summary>Widens isolates to whole graphemes. Mirrors graphemeSafePlan in the web core.</summary>
    private static List<IsolationSpan> GraphemeSafePlan(string text, List<IsolationSpan> plan)
    {
        var result = new List<IsolationSpan>(plan.Count);
        var conflictedEnd = -1;
        foreach (var isolation in plan)
        {
            var start = isolation.Start;
            var end = isolation.End;
            while (start > 0)
            {
                var before = start - (start > 1 && char.IsSurrogatePair(text, start - 2) ? 2 : 1);
                var previousRune = UnicodeClassifier.RuneAt(text, before).Value;
                var first = UnicodeClassifier.RuneAt(text, start).Value;
                if (UnicodeClassifier.IsGraphemeControl(previousRune)
                    || !UnicodeClassifier.ExtendsGrapheme(first)
                    && (!UnicodeClassifier.PrependsGrapheme(previousRune) || UnicodeClassifier.IsGraphemeControl(first)))
                    break;
                start = before;
            }
            while (end < text.Length)
            {
                var rune = UnicodeClassifier.RuneAt(text, end);
                if (!UnicodeClassifier.ExtendsGrapheme(rune.Value)) break;
                end += rune.Utf16SequenceLength;
            }
            if (start < conflictedEnd)
            {
                conflictedEnd = Math.Max(conflictedEnd, end);
                continue;
            }
            if (result.Count > 0)
            {
                var previous = result[^1];
                if (start < previous.End && previous.Direction != isolation.Direction)
                {
                    // Never impose two directions on parts of one grapheme.
                    result.RemoveAt(result.Count - 1);
                    conflictedEnd = Math.Max(previous.End, end);
                    continue;
                }
                if (start <= previous.End && previous.Direction == isolation.Direction)
                {
                    result[^1] = previous with { End = Math.Max(previous.End, end) };
                    continue;
                }
            }
            result.Add(isolation with { Start = start, End = end });
        }
        return result;
    }

    private static bool IsParagraphBreak(char value) =>
        value is '\r' or '\n' or '\u0085' or >= '\u001c' and <= '\u001e' or '\u2029';

    /// <summary>
    /// Drops plain numbers that an RTL phrase encloses. In an LTR block, isolating
    /// them would cut one RTL phrase into siblings laid out left to right.
    /// </summary>
    private static IReadOnlyList<TechnicalTokenRange> WithoutEnclosedNumbers(
        string text,
        IReadOnlyList<TechnicalTokenRange> technical,
        IReadOnlyList<DirectionalRun> runs)
    {
        var kept = new List<TechnicalTokenRange>(technical.Count);
        var runIndex = 0;
        var measured = -1;
        var first = 0;
        var last = 0;
        foreach (var range in technical)
        {
            while (runIndex < runs.Count && runs[runIndex].End <= range.Start) runIndex++;
            var run = runIndex < runs.Count ? runs[runIndex] : null;
            if (run is null || run.Direction != BidiDirection.RightToLeft || range.End > run.End
                || !PlainNumber.IsMatch(range.Text))
            {
                kept.Add(range);
                continue;
            }
            if (measured != runIndex)
            {
                measured = runIndex;
                first = run.End;
                last = run.Start;
                for (var index = run.Start; index < run.End;)
                {
                    var rune = UnicodeClassifier.RuneAt(text, index);
                    if (UnicodeClassifier.ClassifyNatural(rune.Value) == BidiDirection.RightToLeft)
                    {
                        first = Math.Min(first, index);
                        last = index;
                    }
                    index += rune.Utf16SequenceLength;
                }
            }
            if (first >= range.Start || last < range.End) kept.Add(range);
        }
        return kept;
    }

    private sealed record DirectionalRun(BidiDirection Direction, int Start, int End);

    private static IReadOnlyList<DirectionalRun> SegmentDirectionalRuns(string text)
    {
        if (text.Length == 0) return [];
        var raw = new List<DirectionalRun>();
        BidiDirection? currentDirection = null;
        var currentStart = 0;
        var currentEnd = 0;
        foreach (var (rune, utf16Index, _) in UnicodeClassifier.Enumerate(text))
        {
            var direction = UnicodeClassifier.ClassifyNatural(rune.Value);
            var end = utf16Index + rune.Utf16SequenceLength;
            if (currentDirection is null)
            {
                currentDirection = direction;
                currentStart = utf16Index;
                currentEnd = end;
            }
            else if (currentDirection == direction)
            {
                currentEnd = end;
            }
            else
            {
                raw.Add(new(currentDirection.Value, currentStart, currentEnd));
                currentDirection = direction;
                currentStart = utf16Index;
                currentEnd = end;
            }
        }
        raw.Add(new(currentDirection!.Value, currentStart, currentEnd));

        var previous = new BidiDirection[raw.Count];
        var next = new BidiDirection[raw.Count];
        var seen = BidiDirection.Neutral;
        for (var index = 0; index < raw.Count; index++)
        {
            previous[index] = seen;
            if (raw[index].Direction != BidiDirection.Neutral) seen = raw[index].Direction;
        }
        seen = BidiDirection.Neutral;
        for (var index = raw.Count - 1; index >= 0; index--)
        {
            next[index] = seen;
            if (raw[index].Direction != BidiDirection.Neutral) seen = raw[index].Direction;
        }

        var merged = new List<DirectionalRun>();
        for (var index = 0; index < raw.Count; index++)
        {
            var run = raw[index];
            if (run.Direction == BidiDirection.Neutral)
            {
                var resolved = previous[index] != BidiDirection.Neutral
                    ? previous[index]
                    : next[index];
                run = run with { Direction = resolved };
            }
            if (merged.LastOrDefault() is { } last && last.Direction == run.Direction)
                merged[^1] = last with { End = run.End };
            else
                merged.Add(run);
        }
        return merged;
    }

    /// <summary>
    /// Trims neutral characters, but keeps a bracket or quote whose partner is
    /// inside: <c>f(x)</c> is one term. A pair around the whole range stays outside.
    /// </summary>
    private static (int Start, int End) TrimNeutralBoundaries(string text, int start, int end, int[]? pairs)
    {
        while (true)
        {
            (start, end) = TrimOnce(text, start, end, pairs);
            if (pairs is null || end - start < 2 || pairs[start] != end - 1) return (start, end);
            start++;
            end--;
        }
    }

    /// <summary>
    /// A combining mark stays or goes with its base, so `❤️` is trimmed like `✅`
    /// but `مثلاً` keeps its tanwin. A mark whose base is outside the range stays.
    /// </summary>
    private static (int Start, int End) TrimOnce(string text, int from, int end, int[]? pairs)
    {
        var start = from;
        while (start < end)
        {
            if (pairs is not null && pairs[start] > start && pairs[start] < end) break;
            var rune = UnicodeClassifier.RuneAt(text, start);
            if (UnicodeClassifier.ClassifyNatural(rune.Value) != BidiDirection.Neutral
                || start == from && UnicodeClassifier.IsCombiningMark(rune.Value))
                break;
            start += rune.Utf16SequenceLength;
        }
        while (end > start)
        {
            if (pairs is not null && pairs[end - 1] >= start && pairs[end - 1] < end) break;
            var runeStart = PreviousRuneStart(text, end);
            var rune = UnicodeClassifier.RuneAt(text, runeStart);
            while (runeStart > start && UnicodeClassifier.IsCombiningMark(rune.Value))
            {
                runeStart = PreviousRuneStart(text, runeStart);
                rune = UnicodeClassifier.RuneAt(text, runeStart);
            }
            if (UnicodeClassifier.ClassifyNatural(rune.Value) != BidiDirection.Neutral
                || UnicodeClassifier.IsCombiningMark(rune.Value))
                break;
            end = runeStart;
        }
        return (start, end);
    }

    private static int PreviousRuneStart(string text, int index) =>
        index - (index > 1 && char.IsSurrogatePair(text, index - 2) ? 2 : 1);

    private static void AddOppositeRun(
        string text,
        List<IsolationSpan> result,
        BidiDirection direction,
        int originalStart,
        int originalEnd,
        int[]? pairs)
    {
        var (start, end) = TrimNeutralBoundaries(text, originalStart, originalEnd, pairs);
        if (start < end) result.Add(new(direction, start, end, BidiIsolationKind.OppositeDirectionRun));
    }

    private static List<IsolationSpan> NormalizeIsolationPlan(
        string text,
        List<IsolationSpan> isolations,
        BidiDirection blockDirection,
        int[]? pairs)
    {
        var split = new List<IsolationSpan>();
        foreach (var isolation in isolations)
        {
            if (isolation.Kind != BidiIsolationKind.OppositeDirectionRun)
            {
                split.Add(isolation);
                continue;
            }
            // RTL punctuation separates LTR fragments of an RTL sentence, and a
            // bracket that closes beyond the run encloses both directions. ASCII
            // punctuation inside a natural phrase stays in it, as in UAX #9.
            var pieceStart = isolation.Start;
            for (var cursor = isolation.Start; cursor < isolation.End; cursor++)
            {
                var partner = pairs is null ? -1 : pairs[cursor];
                var crosses = partner >= 0 && (partner < isolation.Start || partner >= isolation.End);
                if (!crosses && (isolation.Direction == BidiDirection.RightToLeft
                    || text[cursor] is not ('\u060c' or '\u061b' or '\u061f' or '|'))) continue;
                AddOppositeRun(text, split, isolation.Direction, pieceStart, cursor, pairs);
                pieceStart = cursor + 1;
            }
            AddOppositeRun(text, split, isolation.Direction, pieceStart, isolation.End, pairs);
        }

        var ordered = split.OrderBy(value => value.Start).ThenBy(value => value.End).ToList();
        var wholeTerms = blockDirection == BidiDirection.RightToLeft;
        for (var index = 0; wholeTerms && index < ordered.Count; index++)
        {
            var isolation = ordered[index];
            if (isolation.Direction != BidiDirection.LeftToRight) continue;
            var from = index > 0 ? ordered[index - 1].End : 0;
            var limit = index + 1 < ordered.Count ? ordered[index + 1].Start : text.Length;
            var start = TermSpans.TermStart(text, isolation.Start, from);
            var end = TermSpans.TermEnd(text, isolation.End, limit);
            if (pairs is not null) (start, end) = TermSpans.IncludeBrackets(text, start, end, pairs, from, limit);
            ordered[index] = isolation with { Start = start, End = end };
        }

        var phrases = new List<IsolationSpan>();
        foreach (var isolation in ordered)
        {
            if (phrases.Count > 0 && phrases[^1] is var previous
                && previous.Direction == isolation.Direction && previous.End <= isolation.Start
                && JoinsPhrase(text, previous.End, isolation.Start, previous.Direction, wholeTerms))
                phrases[^1] = Absorb(previous, isolation);
            else phrases.Add(isolation);
        }
        var merged = pairs is null ? phrases : JoinPairedPhrases(text, phrases, pairs, wholeTerms);

        var paragraphs = new List<IsolationSpan>();
        foreach (var isolation in merged)
        {
            var start = isolation.Start;
            for (var index = isolation.Start; index < isolation.End; index++)
            {
                if (!IsParagraphBreak(text[index])) continue;
                if (start < index) paragraphs.Add(isolation with { Start = start, End = index });
                start = index + 1;
            }
            if (start < isolation.End) paragraphs.Add(isolation with { Start = start });
        }
        return paragraphs;
    }

    /// <summary>Whitespace, and an operator between LTR terms, keep two isolates in one phrase.</summary>
    private static bool JoinsPhrase(string text, int start, int end, BidiDirection direction, bool wholeTerms)
    {
        var gap = text.AsSpan(start, end - start);
        return gap.IsWhiteSpace()
            || (direction == BidiDirection.LeftToRight
                && (wholeTerms ? TermSpans.JoinsTerms(text, start, end) : gap.Trim(" \t") is "+"));
    }

    private static IsolationSpan Absorb(IsolationSpan previous, IsolationSpan next) => previous with
    {
        End = next.End,
        Kind = previous.Kind == next.Kind ? previous.Kind : BidiIsolationKind.OppositeDirectionRun,
    };

    /// <summary>
    /// Joins a phrase to a bracketed or quoted neighbor of the same direction:
    /// <c>GPT-4 (Turbo)</c>. The pair moves inside, so both marks face the right way.
    /// </summary>
    private static List<IsolationSpan> JoinPairedPhrases(
        string text,
        List<IsolationSpan> phrases,
        int[] pairs,
        bool wholeTerms)
    {
        bool Enclosed(IsolationSpan phrase) =>
            phrase.Start > 0 && phrase.End < text.Length && pairs[phrase.Start - 1] == phrase.End;
        var merged = new List<IsolationSpan>();
        for (var index = 0; index < phrases.Count; index++)
        {
            merged.Add(phrases[index]);
            while (merged.Count > 1)
            {
                var next = merged[^1];
                var previous = merged[^2];
                if (previous.Direction != next.Direction || previous.End > next.Start) break;
                var closes = Enclosed(previous);
                var opens = Enclosed(next);
                var from = previous.End + (closes ? 1 : 0);
                var to = next.Start - (opens ? 1 : 0);
                if (opens && from < text.Length && text[from] == '.') from++;
                if (from > to || !JoinsPhrase(text, from, to, previous.Direction, wholeTerms)) break;
                if (closes) previous = previous with { Start = previous.Start - 1 };
                if (opens)
                {
                    next = next with { End = next.End + 1 };
                    if (wholeTerms && next.Direction == BidiDirection.LeftToRight)
                    {
                        var limit = index + 1 < phrases.Count ? phrases[index + 1].Start : text.Length;
                        next = next with { End = TermSpans.TermEnd(text, next.End, limit) };
                    }
                }
                merged.RemoveAt(merged.Count - 1);
                merged[^1] = Absorb(previous, next);
            }
        }
        return merged;
    }

    /// <summary>
    /// Acronyms are short. A longer all-capital word is emphasized prose, not an
    /// identifier, and must keep deciding the natural-language base direction.
    /// </summary>
    private const int AcronymMaximumLength = 5;

    private static bool IsKnownTechnicalWord(string value, IReadOnlySet<string>? custom) =>
        DefaultTechnicalIdentifiers.Contains(value) || custom?.Contains(value) == true;

    /// <summary>
    /// Reports whether capitals are the block's prose style rather than an
    /// identifier signal. <c>PLEASE READ THIS WARNING</c> is emphasized natural
    /// language; the same <c>API</c> token inside mixed-case prose is an acronym.
    /// </summary>
    private static bool UsesUppercaseProse(string text, List<TechnicalTokenRange> ranges)
    {
        // Code, URLs, paths and formulas are not prose, so their capitals do not vote.
        var opaque = ranges.Where(range => range.Kind is TechnicalTokenKind.Code or TechnicalTokenKind.Url
            or TechnicalTokenKind.Email or TechnicalTokenKind.Path or TechnicalTokenKind.Command
            or TechnicalTokenKind.Math or TechnicalTokenKind.Html).OrderBy(range => range.Start).ToList();
        var next = 0;
        var covered = 0;
        var total = 0;
        var capitalized = 0;
        var hasLongCapitalizedWord = false;
        foreach (Match match in ProseWordPattern().Matches(text))
        {
            for (; next < opaque.Count && opaque[next].Start <= match.Index; next++) covered = Math.Max(covered, opaque[next].End);
            if (covered > match.Index) continue;
            total += 1;
            if (!match.Value.All(character => character is >= 'A' and <= 'Z')) continue;
            capitalized += 1;
            if (match.Value.Length > AcronymMaximumLength) hasLongCapitalizedWord = true;
        }
        // `HTTP API` is an acronym sequence, not proof of uppercase prose.
        return total >= 2 && hasLongCapitalizedWord && capitalized * 2 > total;
    }

    [GeneratedRegex(@"(?<![A-Za-z0-9_])[A-Za-z][A-Za-z0-9_.-]*(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])", RegexOptions.CultureInvariant)]
    private static partial Regex IdentifierPattern();

    [GeneratedRegex(@"(?<![A-Za-z0-9_])[A-Za-z]{2,}(?![A-Za-z0-9_])", RegexOptions.CultureInvariant)]
    private static partial Regex ProseWordPattern();
}
