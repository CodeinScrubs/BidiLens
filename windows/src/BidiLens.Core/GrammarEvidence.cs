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
    private int previous;
    private bool joined;

    internal static bool HasRtlGrammar(string text)
    {
        var evidence = new GrammarEvidence();
        foreach (var (rune, _, _) in UnicodeClassifier.Enumerate(text)) evidence.Push(rune);
        evidence.EndWord();
        return evidence.rtl > evidence.ltr;
    }

    private void Push(Rune rune)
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
        if (direction == BidiDirection.Neutral)
        {
            Boundary(value);
            return;
        }
        if (direction != script)
        {
            var touches = direction == BidiDirection.RightToLeft && script == BidiDirection.LeftToRight;
            EndWord();
            script = direction;
            attached = touches;
            joined = JoinsBefore(before);
            if (direction == BidiDirection.LeftToRight && pendingLink)
            {
                rtl++;
                pendingLink = false;
            }
        }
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

    private void Boundary(int value)
    {
        if (JoinsAfter(value)) joined = true;
        EndWord();
        if (value is 0x0a or 0x0d or 0x85 or 0x1c or 0x1d or 0x1e or 0x2029)
        {
            quote = 0;
            afterLtr = false;
            pendingLink = false;
        }
        else if (quote != 0)
        {
            if (value == quote) quote = 0;
        }
        else if (value is '"' or '`' or 0x201c or 0xab)
        {
            quote = value switch { 0x201c => 0x201d, 0xab => 0xbb, _ => value };
        }
        else if (value is '.' or ':' or ';' or '!' or '?' or 0x061b or 0x061f or 0x06d4 or 0x2013 or 0x2014)
        {
            afterLtr = false;
            pendingLink = false;
        }
    }

    private bool LtrWordCounts(string current) =>
        quote == 0 && !joined && current != "A"
            && GrammarWords.LtrFunction.Contains(
                current[0] is >= 'A' and <= 'Z' ? (char)(current[0] + 32) + current[1..] : current);

    private bool RtlWordCounts(string current)
    {
        if (quote != 0) return false;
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
            if (LtrWordCounts(current)) ltr++;
            afterLtr = true;
        }
        else
        {
            var counts = RtlWordCounts(current);
            if (counts) rtl++;
            pendingLink = !counts && quote == 0 && GrammarWords.RtlLink.Contains(current);
            afterLtr = false;
        }
        word.Clear();
        script = BidiDirection.Neutral;
        attached = false;
    }
}
