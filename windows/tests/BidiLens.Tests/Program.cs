using System.IO;
using System.Text.Json;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using BidiLens;
using BidiLens.Wpf;

internal static class Program
{
    [STAThread]
    private static int Main()
    {
        var assertions = 0;
        void Equal<T>(T expected, T actual, string message)
        {
            assertions++;
            if (!EqualityComparer<T>.Default.Equals(expected, actual))
                throw new InvalidOperationException($"{message}: expected {expected}, received {actual}");
        }
        void True(bool value, string message)
        {
            assertions++;
            if (!value) throw new InvalidOperationException(message);
        }
        assertions += SecurityTests.Run();
        assertions += TokenBoundaryTests.Run();
        assertions += AuditRegressionTests.Run();
        assertions += ParagraphTests.Run();
        foreach (var threshold in new[] { double.NaN, double.PositiveInfinity, double.NegativeInfinity, 0.49, 1.01 })
        {
            var rejected = false;
            try { BidiAnalyzer.Analyze("hello", new BidiOptions { MajorityThreshold = threshold }); }
            catch (ArgumentOutOfRangeException) { rejected = true; }
            True(rejected, "invalid majority threshold must be rejected");
        }

        const string flagship = "React یک کتابخانه جاوااسکریپت بسیار محبوب است.";
        True(!BidiAnalyzer.Analyze("\u2066unfinished").Security.Safe,
            "an unclosed isolate must not be reported safe");
        foreach (var separator in new[] { "\n", "\r\n", "\r", "\u0085", "\u001c", "\u001d", "\u001e", "\u2029" })
        {
            var ranges = BidiAnalyzer.Analyze($"سلام React{separator}JavaScript").Isolations;
            True(ranges.Select(value => value.Text).SequenceEqual(new[] { "React", "JavaScript" }),
                "isolation crosses a paragraph boundary");
        }
        const string mirror = "The Persian word کتاب means book.";
        Equal(BidiDirection.RightToLeft, BidiAnalyzer.DetectDirection(flagship), "flagship direction");
        Equal(BidiDirection.LeftToRight, BidiAnalyzer.DetectDirection(mirror), "mirror direction");
        Equal(BidiDirection.Neutral, BidiAnalyzer.DetectDirection("---"), "neutral direction");
        Equal(BidiDirection.RightToLeft, BidiAnalyzer.Analyze(flagship).ResolvedDirection, "resolved direction");
        True(BidiAnalyzer.Analyze(flagship).Isolations.Any(value => value.Text == "React"), "React isolation missing");

        var combiningMarkIsolations = BidiAnalyzer.Analyze("The word مثلاً appears here.").Isolations;
        True(
            combiningMarkIsolations.Any(value =>
                value.Text == "مثلاً"
                && value.Direction == BidiDirection.RightToLeft
                && value.Kind == BidiIsolationKind.OppositeDirectionRun),
            "combining mark detached from opposite-direction isolate");

        // The same table is checked by the TypeScript, Kotlin, Rust, and Swift suites.
        foreach (var (source, direction, isolations) in new[]
        {
            ("جلسه ساعت ۱۰:۳۰ است", BidiDirection.RightToLeft, new[] { "۱۰:۳۰" }),
            ("تاریخ ۱۴۰۵/۰۱/۰۲ است", BidiDirection.RightToLeft, new[] { "۱۴۰۵/۰۱/۰۲" }),
            ("التاريخ هو ٢٠٢٦/١٢/٢٢ اليوم", BidiDirection.RightToLeft, new[] { "٢٠٢٦/١٢/٢٢" }),
            ("نسبت 3:1 و 16:9 است", BidiDirection.RightToLeft, new[] { "3:1", "16:9" }),
            ("او گفت hello, world و رفت و دوباره آمد", BidiDirection.RightToLeft, new[] { "hello, world" }),
            ("Meeting notes say שלום 10:30 שלום today", BidiDirection.LeftToRight, new[] { "שלום 10:30 שלום" }),
            ("The phrase سلام، دنیا is Persian", BidiDirection.LeftToRight, new[] { "سلام، دنیا" }),
            ("Run git status to see what changed in the project یعنی وضعیت", BidiDirection.LeftToRight, new[] { "git status", "یعنی وضعیت" }),
            ("برای نصب npm install react را اجرا کنید", BidiDirection.RightToLeft, new[] { "npm install react" }),
        })
        {
            var analysis = BidiAnalyzer.Analyze(source);
            Equal(direction, analysis.Direction, $"reading-order direction: {source}");
            Equal(
                string.Join('\n', isolations),
                string.Join('\n', analysis.Isolations.Select(range => range.Text)),
                $"reading-order isolations: {source}");
        }
        Equal(
            "npm install\npnpm test",
            string.Join('\n', BidiAnalyzer.FindTechnicalTokenRanges(
                "Run npm install and then pnpm test to check it.").Select(range => range.Text)),
            "command prose boundary");

        const string compounds = "The well-known state-of-the-art open-source کتابخانه";
        Equal(BidiDirection.LeftToRight, BidiAnalyzer.DetectDirection(compounds), "hyphenated prose direction");
        Equal(0, BidiAnalyzer.FindTechnicalTokenRanges(compounds).Count, "hyphenated prose technical ranges");
        const string emphasized = "PLEASE READ THIS IMPORTANT WARNING کتاب";
        Equal(BidiDirection.LeftToRight, BidiAnalyzer.DetectDirection(emphasized), "uppercase prose direction");
        Equal(0, BidiAnalyzer.FindTechnicalTokenRanges(emphasized).Count, "uppercase prose technical ranges");
        Equal(
            2,
            BidiAnalyzer.FindTechnicalTokenRanges("Use the HTTP API for this").Count,
            "mixed-case acronym ranges");
        Equal(
            2,
            BidiAnalyzer.FindTechnicalTokenRanges("HTTP API").Count,
            "all-capital acronym phrase ranges");
        Equal(
            1,
            BidiAnalyzer.FindTechnicalTokenRanges(
                "Widget کتاب",
                new HashSet<string> { "widget" }).Count,
            "custom identifiers are case-insensitive");
        Equal(
            1,
            BidiAnalyzer.FindTechnicalTokenRanges("react-markdown").Count,
            "hyphenated technical range");

        var textBlock = new TextBlock { Text = flagship, TextAlignment = TextAlignment.Left };
        var blockAnalysis = BidiWpf.Apply(textBlock, alignment: BidiAlignment.PhysicalLeft);
        Equal(BidiDirection.RightToLeft, blockAnalysis.ResolvedDirection, "WPF analysis direction");
        Equal(FlowDirection.RightToLeft, textBlock.FlowDirection, "WPF flow direction");
        Equal(TextAlignment.Left, textBlock.TextAlignment, "WPF physical-left alignment");
        Equal(flagship, textBlock.Text, "WPF source preservation");

        var textBox = new TextBox { Text = "سلام React", TextAlignment = TextAlignment.Left };
        textBox.Select(2, 2);
        BidiWpf.Apply(textBox, alignment: BidiAlignment.PhysicalLeft);
        Equal("سلام React", textBox.Text, "TextBox source preservation");
        Equal(2, textBox.SelectionStart, "TextBox selection start");
        Equal(2, textBox.SelectionLength, "TextBox selection length");
        Equal(TextAlignment.Left, textBox.TextAlignment, "TextBox physical-left alignment");

        var hostManaged = new TextBlock
        {
            Text = flagship,
            FlowDirection = FlowDirection.LeftToRight,
            TextAlignment = TextAlignment.Left,
        };
        BidiWpf.Apply(hostManaged);
        hostManaged.FlowDirection = FlowDirection.LeftToRight;
        hostManaged.TextAlignment = TextAlignment.Center;
        BidiWpf.Apply(hostManaged, alignment: BidiAlignment.Preserve);
        Equal(FlowDirection.RightToLeft, hostManaged.FlowDirection, "managed WPF direction reapplied");
        Equal(TextAlignment.Center, hostManaged.TextAlignment, "host WPF alignment adopted");
        hostManaged.Text = "Plain English";
        BidiWpf.Apply(hostManaged);
        Equal(FlowDirection.LeftToRight, hostManaged.FlowDirection, "host WPF direction restored");
        Equal(TextAlignment.Center, hostManaged.TextAlignment, "host WPF alignment restored");

        var boundSource = new BoundProperties();
        var boundBlock = new TextBlock { Text = flagship };
        BindingOperations.SetBinding(
            boundBlock,
            TextBlock.TextAlignmentProperty,
            new Binding(nameof(BoundProperties.Alignment)) { Source = boundSource });
        BindingOperations.SetBinding(
            boundBlock,
            FrameworkElement.FlowDirectionProperty,
            new Binding(nameof(BoundProperties.Direction)) { Source = boundSource });
        BidiWpf.Apply(boundBlock);
        True(
            BindingOperations.IsDataBound(boundBlock, TextBlock.TextAlignmentProperty),
            "WPF alignment binding preserved while managed");
        True(
            BindingOperations.IsDataBound(boundBlock, FrameworkElement.FlowDirectionProperty),
            "WPF direction binding preserved while managed");
        BidiWpf.Restore(boundBlock);
        True(
            BindingOperations.IsDataBound(boundBlock, TextBlock.TextAlignmentProperty),
            "WPF alignment binding preserved after restore");
        True(
            BindingOperations.IsDataBound(boundBlock, FrameworkElement.FlowDirectionProperty),
            "WPF direction binding preserved after restore");

        var plain = new TextBlock
        {
            Text = "Plain English",
            FlowDirection = FlowDirection.LeftToRight,
            TextAlignment = TextAlignment.Center,
        };
        BidiWpf.Apply(plain);
        Equal(FlowDirection.LeftToRight, plain.FlowDirection, "pure LTR flow no-op");
        Equal(TextAlignment.Center, plain.TextAlignment, "pure LTR alignment no-op");

        var cases = JsonSerializer.Deserialize<CorpusCase[]>(
            File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "cases.json")),
            new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
            ?? throw new InvalidOperationException("Corpus could not be loaded.");
        var corpusFailures = new List<string>();
        foreach (var item in cases)
        {
            var expected = item.Expected switch
            {
                "rtl" => BidiDirection.RightToLeft,
                "ltr" => BidiDirection.LeftToRight,
                _ => BidiDirection.Neutral,
            };
            var actual = BidiAnalyzer.DetectDirection(item.Text);
            assertions++;
            if (actual != expected) corpusFailures.Add($"{item.Id}: expected {expected}, received {actual}");
            if (item.ExpectedIsolations is not null)
            {
                var actualIsolations = BidiAnalyzer.Analyze(item.Text).Isolations
                    .Select(value => new CorpusIsolation(
                        value.Text,
                        value.Direction == BidiDirection.RightToLeft ? "rtl" : "ltr",
                        IsolationKind(value.Kind)))
                    .ToArray();
                assertions++;
                if (!actualIsolations.SequenceEqual(item.ExpectedIsolations))
                {
                    corpusFailures.Add(
                        $"{item.Id}: actual [{string.Join(", ", actualIsolations.Select(value => value.ToString()))}], "
                        + $"expected [{string.Join(", ", item.ExpectedIsolations.Select(value => value.ToString()))}]");
                }
            }
        }
        // Each unit once drove a quadratic scan or a regex timeout: isolates that
        // recount the text, overlapping numbers, and paths that never complete.
        foreach (var unit in new[] { "س API ", "سa,", "a-", "a@", "git a ", "1,", "1:", "1.", "1-", "0:", "${A", "A/", "𞤀/" })
        {
            var text = string.Concat(Enumerable.Repeat(unit, 32_768 / unit.Length));
            var timer = System.Diagnostics.Stopwatch.StartNew();
            Equal(text, BidiAnalyzer.Analyze(text).Text, $"source preserved for repeated {unit}");
            assertions++;
            if (timer.Elapsed > TimeSpan.FromSeconds(10))
                throw new InvalidOperationException($"Repeated {unit} took {timer.Elapsed}.");
        }
        var parity = File.ReadAllLines(Path.Combine(AppContext.BaseDirectory, "native-parity.tsv"));
        Equal(2255, parity.Length, "native parity row count");
        foreach (var line in parity)
        {
            var columns = line.Split('\t');
            var analysis = BidiAnalyzer.Analyze(columns[0]);
            var actual = Name(analysis.Direction) + '\t' + string.Join(',', analysis.Isolations.Select(value =>
                $"{value.Utf16Start}-{value.Utf16End}:{Name(value.Direction)}:{value.Kind.ToString().ToLowerInvariant()}"));
            assertions++;
            if (actual != $"{columns[1]}\t{columns[2]}")
                corpusFailures.Add($"parity {columns[0]}: expected {columns[1]} {columns[2]}, received {actual}");
        }
        if (corpusFailures.Count > 0)
            throw new InvalidOperationException(
                $"{corpusFailures.Count} corpus failures:\n{string.Join('\n', corpusFailures.Take(30))}");

        Console.WriteLine($"Windows verification passed: {assertions} assertions, {cases.Length} corpus cases.");
        return 0;
    }

    private static string Name(BidiDirection direction) => direction switch
    {
        BidiDirection.RightToLeft => "rtl",
        BidiDirection.LeftToRight => "ltr",
        _ => "neutral",
    };

    private static string IsolationKind(BidiIsolationKind kind) => kind switch
    {
        BidiIsolationKind.OppositeDirectionRun => "opposite-direction-run",
        _ => kind.ToString().ToLowerInvariant(),
    };

    private sealed record CorpusCase(
        string Id,
        string Text,
        string Expected,
        CorpusIsolation[]? ExpectedIsolations);

    private sealed record CorpusIsolation(string Text, string Direction, string Kind);

    private sealed class BoundProperties
    {
        public TextAlignment Alignment { get; init; } = TextAlignment.Left;
        public FlowDirection Direction { get; init; } = FlowDirection.LeftToRight;
    }
}
