using BidiLens;

internal static class TokenBoundaryTests
{
    internal static int Run()
    {
        var assertions = 0;
        void Equal(IEnumerable<string> actual, params string[] expected)
        {
            assertions++;
            if (!actual.SequenceEqual(expected)) throw new InvalidOperationException($"Token boundaries: {string.Join(", ", actual)} != {string.Join(", ", expected)}");
        }
        foreach (var literal in new[] { @"\bTB\b", "[[:<:]]TB[[:>:]]" })
        {
            var source = $"برای جستجوی واژه، {literal} را وارد کنید.";
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Code).Select(range => range.Text), literal);
            Equal(BidiAnalyzer.Analyze(source).Isolations.Select(range => range.Text), literal);
        }
        foreach (var literal in new[] { @"\bTB", @"\bTB\bSuffix", @"prefix\bTB\b", @"\\bTB\b", "[[:<:]]TB", "[[:<:]]TB[[:>:]]Suffix" })
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(literal).Where(range => range.Kind == TechnicalTokenKind.Code).Select(range => range.Text));
        Equal(BidiAnalyzer.Analyze("دفاع IgM + complement مهم است.").Isolations.Select(range => range.Text), "IgM + complement");
        Equal(BidiAnalyzer.Analyze("دفاع IgM → complement مهم است.").Isolations.Select(range => range.Text), "IgM → complement");
        foreach (var literal in new[] { @"\bTB\b", "[[:<:]]TB[[:>:]]" })
            foreach (var word in new[] { "é", "ش", "²", "Ⅳ", "𝒜", "𐒠" })
                foreach (var source in new[] { word + literal, literal + word })
                    Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Code).Select(range => range.Text));
        foreach (var separator in new[] { ": ", ", ", "\n+ ", "\u2029+ " })
            Equal(BidiAnalyzer.Analyze($"دفاع IgM{separator}complement مهم است.").Isolations.Where(range => range.Text.Contains(separator)).Select(range => range.Text));
        Equal(BidiAnalyzer.Analyze(@"Use \bTB\b + complement").Isolations.Select(range => range.Text));
        foreach (var token in new[] { "$10", "€12.50", "£25", "۱۰€", "10-20", "10–20", "-10--2", "۱۰-۲۰", "١٠-٢٠", "1,000,000", "۱٬۰۰۰٬۰۰۰", "۱۲۳٫۴۵", "۱۲٫۵", "١٢٫٥٠", "12.5", "-۱۲٫۵", "۱٬۲۳۴٫۵", "+۱۲٫۵٪", "€۱۲٫۵", "۱۲٫۵–۱۵٫۵", "50%", "۵۰٪", "%50", "٪۵۰" })
        {
            var source = $"👋 مقدار {token} است.";
            var ranges = BidiAnalyzer.Analyze(source).Isolations;
            Equal(ranges.Select(range => range.Text), token);
            Equal(ranges.Select(range => source[range.Utf16Start..range.Utf16End]), token);
        }
        foreach (var quote in new[] { "\"", "'", "“", "”", "«", "»" })
            Equal(BidiAnalyzer.FindTechnicalTokenRanges($"مسیر {quote}/usr/local/bin{quote} است.").Select(range => range.Text), "/usr/local/bin");
        // "[" opens an RTL isolate and "{" an LTR one.
        foreach (var phrase in new[]
        {
            "[مدت {10-20} دقیقه]",
            "[سلام {-5} دنیا]",
            "[مرحبا {12:30 PM} يا عالم]",
            "[سلام {5 + 7} دنیا]",
            "[از {10-20} تا {30-40} دقیقه]",
            "[مدت 10 دقیقه]",
            "[سلام] and {10-20} [دنیا]",
            "[سلام] {API} [دنیا]",
            "😀 [مدت {10-20} دقیقه]",
        })
        {
            var expected = $"Meeting notes say {phrase} this morning.";
            var source = string.Concat(expected.Where(character => !"[]{}".Contains(character)));
            var analysis = BidiAnalyzer.Analyze(source);
            Equal(new[] { BidiAnalyzer.FormatForDisplay(analysis) }, expected
                .Replace('[', '\u2067').Replace('{', '\u2066').Replace(']', '\u2069').Replace('}', '\u2069'));
            foreach (var isolation in BidiAnalyzer.NestedIsolations(analysis))
            {
                Equal(new[] { source[isolation.Utf16Start..isolation.Utf16End] }, isolation.Text);
                Equal(new[] { source[..isolation.Utf16Start].EnumerateRunes().Count().ToString() }, isolation.CodePointStart.ToString());
            }
        }
        foreach (var token in new[] { "1\uFE0F\u20E3", "1\u20E3", "React\u0301", "10\uFE0F\u20E3" })
        {
            var source = $"فارسی {token}";
            var analysis = BidiAnalyzer.Analyze(source);
            Equal(analysis.Isolations.Select(range => range.Text), token);
            Equal(new[] { BidiAnalyzer.FormatForDisplay(analysis) }, $"فارسی \u2066{token}\u2069");
            foreach (var range in analysis.Isolations)
            {
                Equal(new[] { source[range.Utf16Start..range.Utf16End] }, range.Text);
                Equal(new[] { source.EnumerateRunes().Skip(range.CodePointStart).Take(range.CodePointEnd - range.CodePointStart)
                    .Aggregate(string.Empty, (value, rune) => value + rune) }, range.Text);
            }
        }
        foreach (var math in new[] { "$$\nx = y\n$$", "$$\r\nx = y\r\n$$", "\\[\nx = y\n\\]", "\\[x = y\\]" })
        {
            var source = $"سلام {math} تمام";
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text), math);
            foreach (var isolation in BidiAnalyzer.Analyze(source).Isolations)
            {
                Equal(new[] { source[isolation.Utf16Start..isolation.Utf16End] }, isolation.Text);
                Equal(isolation.Text.Where(character => character is '\r' or '\n').Select(character => character.ToString()));
            }
        }
        foreach (var source in new[] { "$x\ny$", "\\(x\ny\\)", "\\\\[x\\]", "\\[x", "$$\nx" })
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text));
        foreach (var source in new[] { "$ x$", "$x $", "$10 and $20", "\\$x\\$" })
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text));
        foreach (var space in new[] { "\ufeff", "\u00a0", "\u202f" })
            foreach (var source in new[] { $"${space}x$", $"$x{space}$" })
                Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text));
        foreach (var content in new[] { "\u0085", "\u001c" })
        {
            var source = $"${content}x$";
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text), source);
        }
        Equal(BidiAnalyzer.FindTechnicalTokenRanges("هزینه این کتاب $10 و آن یکی $20 است.").Select(range => range.Text), "$10", "$20");
        foreach (var (source, expected) in new[] { ("قیمت $10 است و $x+1$ درست است.", "$x+1$"), ("$x\\$y$", "$x\\$y$") })
            Equal(BidiAnalyzer.FindTechnicalTokenRanges(source).Where(range => range.Kind == TechnicalTokenKind.Math).Select(range => range.Text), expected);
        return assertions;
    }
}
