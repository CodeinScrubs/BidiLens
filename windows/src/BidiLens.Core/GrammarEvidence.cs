using System.Text;

namespace BidiLens;

/// <summary>
/// Evidence that a mixed block is written in an RTL language although its LTR
/// letters outnumber the RTL ones. Mirrors packages/core/src/grammar.ts.
/// </summary>
internal sealed class GrammarEvidence
{
    // Longer than every listed word, so a word at the limit never matches.
    private const int MaximumWordLength = 16;
    private readonly StringBuilder word = new();
    private int rtl;
    private int ltr;
    private BidiDirection script = BidiDirection.Neutral;
    private bool afterLtr;
    private bool attached;
    private bool pendingLink;
    private int quote;

    // Evidence inside an open single quote, which may be a stray apostrophe.
    private int heldRtl;
    private int heldLtr;
    private bool closing;
    private int previous;
    private bool joined;

    internal static bool HasRtlGrammar(string text, IReadOnlyList<TechnicalTokenRange> technical)
    {
        var evidence = new GrammarEvidence();
        var range = 0;
        var index = 0;
        foreach (var (rune, _, _) in UnicodeClassifier.Enumerate(text))
        {
            while (range < technical.Count && index >= technical[range].End) range++;
            evidence.Push(rune, range < technical.Count && index >= technical[range].Start);
            index += rune.Utf16SequenceLength;
        }
        evidence.EndWord();
        // An unclosed single quote was an apostrophe, so what it held is prose.
        var held = evidence.closing ? 0 : evidence.heldRtl - evidence.heldLtr;
        return evidence.rtl - evidence.ltr + held > 0;
    }

    /// <summary>An opaque rune belongs to a URL, formula, or other technical token.</summary>
    private void Push(Rune rune, bool opaque)
    {
        var value = rune.Value;
        var before = previous;
        previous = value;
        // Vowel points, tatweel and ZWJ do not change which word is written.
        if (value is 0x0640 or 0x0670 or 0x200d or (>= 0x064b and <= 0x065f) or (>= 0x0591 and <= 0x05bd)) return;
        if (value == 0x200c)
        {
            if (script == BidiDirection.RightToLeft) Append(rune);
            return;
        }
        var direction = UnicodeClassifier.ClassifyNatural(value);
        if (closing)
        {
            closing = false;
            if (direction == BidiDirection.Neutral) CloseQuote();
        }
        if (direction == BidiDirection.Neutral)
        {
            Boundary(value, before);
            return;
        }
        // Its letters stand for one foreign word, whatever script they are in.
        if (opaque) direction = BidiDirection.LeftToRight;
        if (direction != script)
        {
            var touches = direction == BidiDirection.RightToLeft && script == BidiDirection.LeftToRight;
            EndWord();
            script = direction;
            attached = touches;
            joined = JoinsBefore(before);
            if (direction == BidiDirection.LeftToRight && pendingLink)
            {
                Count(BidiDirection.RightToLeft);
                pendingLink = false;
            }
        }
        if (opaque) joined = true;
        Append(value switch
        {
            0x064a or 0x0649 => new Rune(0x06cc),
            0x0643 => new Rune(0x06a9),
            _ => rune
        });
    }

    private void Append(Rune rune)
    {
        if (word.Length < MaximumWordLength) word.Append(rune.ToString());
    }

    // "a" in "x.test/a", "to" in "path_to": part of a token, not of a sentence.
    private static bool JoinsBefore(int value) => JoinsAfter(value) || value is '.' or '?' or '%';

    private static bool JoinsAfter(int value) =>
        value is >= '0' and <= '9' or '/' or '\\' or '_' or '@' or '=' or '&' or '#' or '$' or '-';

    private bool IsSingleQuote => quote is '\'' or 0x2019;

    private bool Quoted => quote != 0 && !IsSingleQuote;

    private void Count(BidiDirection direction)
    {
        var right = direction == BidiDirection.RightToLeft;
        if (IsSingleQuote)
        {
            if (right) heldRtl++;
            else heldLtr++;
        }
        else if (right) rtl++;
        else ltr++;
    }

    private void CloseQuote()
    {
        quote = 0;
        heldRtl = 0;
        heldLtr = 0;
    }

    /// <summary>Reports whether a letter with its marks, or a digit, ends here.</summary>
    private static bool EndsWord(int value) =>
        value is >= '0' and <= '9' or >= 0x0660 and <= 0x0669 or >= 0x06f0 and <= 0x06f9
            or 0x0640 or 0x0670 or 0x200d or >= 0x064b and <= 0x065f or >= 0x0591 and <= 0x05bd
        || UnicodeClassifier.ClassifyNatural(value) != BidiDirection.Neutral;

    private static int OpenQuote(int value, int before) => value switch
    {
        // Also written inside words: "don't", and Hebrew abbreviations.
        '"' or '\'' => EndsWord(before) ? 0 : value,
        '`' => value,
        0x201c => 0x201d,
        0x2018 => 0x2019,
        0xab => 0xbb,
        _ => 0,
    };

    private void Boundary(int value, int before)
    {
        if (JoinsAfter(value)) joined = true;
        EndWord();
        if (value is 0x0a or 0x0d or 0x85 or 0x1c or 0x1d or 0x1e or 0x2029)
        {
            rtl += heldRtl;
            ltr += heldLtr;
            CloseQuote();
            afterLtr = false;
            pendingLink = false;
        }
        else if (quote != 0 && value == quote)
        {
            // An apostrophe does not close: "don’t" goes on with a letter.
            if (IsSingleQuote) closing = true;
            else CloseQuote();
        }
        else if (Quoted)
        {
            return;
        }
        else if (quote == 0 && OpenQuote(value, before) is var opened and not 0)
        {
            quote = opened;
        }
        else if (value is '.' or ':' or ';' or '!' or '?' or 0x061b or 0x061f or 0x06d4 or 0x2013 or 0x2014)
        {
            afterLtr = false;
            pendingLink = false;
        }
    }

    private bool LtrWordCounts(string current) =>
        !Quoted && !joined && current != "A"
            && GrammarWords.LtrFunction.Contains(
                current[0] is >= 'A' and <= 'Z' ? (char)(current[0] + 32) + current[1..] : current);

    private bool RtlWordCounts(string current)
    {
        if (Quoted) return false;
        var verb = current.StartsWith("\u0646\u0645\u06cc\u200c", StringComparison.Ordinal) ? 4
            : current.StartsWith("\u0645\u06cc\u200c", StringComparison.Ordinal) ? 3 : 0;
        return GrammarWords.RtlClause.Contains(current)
            || (verb > 0 && current.Length > verb)
            || (afterLtr && GrammarWords.RtlLink.Contains(current))
            || (attached && GrammarWords.RtlSuffix.Contains(current));
    }

    private void EndWord()
    {
        if (script == BidiDirection.Neutral) return;
        var current = word.ToString();
        if (script == BidiDirection.LeftToRight)
        {
            if (LtrWordCounts(current)) Count(BidiDirection.LeftToRight);
            afterLtr = true;
        }
        else
        {
            var counts = RtlWordCounts(current);
            if (counts) Count(BidiDirection.RightToLeft);
            pendingLink = !counts && !Quoted && GrammarWords.RtlLink.Contains(current);
            afterLtr = false;
        }
        word.Clear();
        script = BidiDirection.Neutral;
        attached = false;
    }
}
