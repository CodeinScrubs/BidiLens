package io.github.codeinscrubs.bidilens.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

class BidiCoreTest {
    @Test
    fun isolatesEachParagraphOnItsOwn() {
        for (separator in listOf("\n", "\r\n", "\u0085", "\u001c", "\u2029", "\n\n")) {
            assertEquals("\u2067a\u2069${separator}\u2067b\u2069", isolateText("a${separator}b", BidiDirection.RTL))
        }
        assertEquals("\u2066a\u2028b\u2069", isolateText("a\u2028b", BidiDirection.LTR))
        assertEquals("\u2066\u2069", isolateText("", BidiDirection.LTR))
    }

    @Test
    fun plansTheSameIsolatesWhetherOrNotTokensVote() {
        val text = "سلام ۱۲٫۵ دنیا"
        val isolations = analyzeBidi(text, BidiOptions(excludeTechnicalTokens = false)).isolations
        assertEquals(analyzeBidi(text).isolations, isolations)
        assertEquals(1, isolations.size)
    }

    @Test
    fun strategyTransitionsUseFreshDefaultsAndPreserveOtherFields() {
        val original = BidiOptions(
            fallback = BidiDirection.RTL,
            inheritedDirection = BidiDirection.RTL,
            minimumStrongCharacters = 2,
            majorityThreshold = 0.75,
            technicalIdentifiers = setOf("ProductName"),
            intervention = BidiIntervention.ALWAYS,
        )
        for (strategy in BidiDetectionStrategy.entries) {
            val expected = strategy == BidiDetectionStrategy.CONTENT_MAJORITY
            assertEquals(expected, BidiOptions(strategy = strategy).excludeTechnicalTokens)
            for (previous in listOf(false, true)) {
                val source = original.copy(excludeTechnicalTokens = previous)
                assertEquals(previous, source.copy(strategy = strategy).excludeTechnicalTokens)
                assertEquals(
                    original.copy(strategy = strategy, excludeTechnicalTokens = expected),
                    source.withStrategy(strategy),
                )
                assertEquals(source.withStrategy(strategy), source.withStrategy(strategy, null))
                for (overrideValue in listOf(false, true)) {
                    assertEquals(
                        source.copy(strategy = strategy, excludeTechnicalTokens = overrideValue),
                        source.withStrategy(strategy, overrideValue),
                    )
                }
            }
        }
    }

    @Test
    fun strategyTokenOverridesMatchTheTypeScriptLeadingIdentifierCase() {
        val source = "React یک"
        val majority = BidiOptions()
        for (strategy in listOf(BidiDetectionStrategy.FIRST_STRONG, BidiDetectionStrategy.STRICT_UAX9)) {
            val first = majority.withStrategy(strategy)
            assertEquals(BidiDirection.LTR, detectDirection(source, first))
            assertEquals(BidiDirection.RTL, detectDirection(source, first.withStrategy(strategy, true)))
            val restored = first.withStrategy(BidiDetectionStrategy.CONTENT_MAJORITY)
            assertEquals(majority, restored)
            assertEquals(BidiDirection.RTL, detectDirection(source, restored))
            assertEquals(BidiDirection.LTR, detectDirection(source, first.withStrategy(majority.strategy, false)))
        }
    }

    @Test
    fun strictUax9SkipsNestedAndUnclosedIsolatesAndResetsAtParagraphs() {
        val options = BidiOptions(strategy = BidiDetectionStrategy.STRICT_UAX9)
        assertEquals(BidiDirection.LTR, detectDirection("\u2067עברית\u2069 ordinary", options))
        assertEquals(BidiDirection.LTR, detectDirection("\u2067א\u2066ABC\u2069ב\u2069 ordinary", options))
        assertEquals(BidiDirection.NEUTRAL, detectDirection("\u2067עברית ordinary", options))
        for (separator in listOf("\n", "\r\n", "\r", "\u0085", "\u001c", "\u001d", "\u001e", "\u2029")) {
            assertEquals(BidiDirection.LTR, detectDirection("\u2067עברית${separator}ordinary", options))
        }
        assertEquals(BidiDirection.RTL, detectDirection("\u2067עברית\u2069 ordinary", BidiOptions(strategy = BidiDetectionStrategy.FIRST_STRONG)))
    }

    @Test
    fun generatedIsolationsStayInsideEachParagraph() {
        for (separator in listOf("\n", "\r\n", "\r", "\u0085", "\u001c", "\u001d", "\u001e", "\u2029")) {
            val source = "سلام React${separator}JavaScript"
            assertEquals(listOf("React", "JavaScript"), planInlineIsolation(source, BidiDirection.RTL).map { it.text })
        }
    }

    @Test(timeout = 5000)
    fun deepFormattingStacksDoNotRequireRepeatedReverseScans() {
        val count = 32000
        val report = scanBidiSecurity("\u2066".repeat(count) + "\u202c".repeat(count))
        assertEquals(count, report.findings.count { it.code == "BIDI_UNMATCHED_PDF" })
        assertEquals(count, report.findings.count { it.code == "BIDI_UNCLOSED_ISOLATE" })
    }

    @Test
    fun flagshipUsesPersianMajorityDespiteLeadingReact() {
        val source = "React یک کتابخانه جاوااسکریپت بسیار محبوب است."
        val analysis = analyzeBidi(source)

        assertEquals(BidiDirection.RTL, analysis.direction)
        assertEquals(BidiDirection.LTR, analysis.rawFirstStrong)
        assertEquals(BidiDirection.RTL, analysis.firstStrong)
        assertEquals(source, analysis.text)
        assertTrue(analysis.mixed)
        assertTrue(analysis.isolations.any { it.text == "React" && it.direction == BidiDirection.LTR })
    }

    @Test
    fun englishMajorityContainingPersianStaysLtr() {
        assertEquals(
            BidiDirection.LTR,
            detectDirection("The Persian word کتاب means book in this sentence."),
        )
    }

    @Test
    fun oppositeDirectionIsolationKeepsTrailingCombiningMarks() {
        val source = "The word مثلاً appears here."
        val isolations = planInlineIsolation(source, BidiDirection.LTR)

        assertTrue(isolations.any {
            it.text == "مثلاً" &&
                it.direction == BidiDirection.RTL &&
                it.kind == BidiIsolationKind.OPPOSITE_DIRECTION_RUN
        })
    }

    @Test
    fun hyphenatedEnglishCompoundsStayNaturalLanguageEvidence() {
        // A hyphen is ordinary English compounding. Excluding these tokens
        // removes only LTR evidence, biasing mixed blocks toward RTL.
        val source = "The well-known state-of-the-art open-source کتابخانه"
        assertEquals(BidiDirection.LTR, detectDirection(source))
        assertTrue(findTechnicalTokenRanges(source).isEmpty())
        // A segment that is itself a known technical word still excludes it.
        assertEquals(1, findTechnicalTokenRanges("react-markdown").size)
    }

    @Test
    fun emphasizedUppercaseProseIsEvidenceButAcronymsAreTechnical() {
        val shouted = "PLEASE READ THIS IMPORTANT WARNING کتاب"
        assertEquals(BidiDirection.LTR, detectDirection(shouted))
        assertTrue(findTechnicalTokenRanges(shouted).isEmpty())
        // Inside mixed-case prose the same shape is an acronym again.
        assertEquals(2, findTechnicalTokenRanges("Use the HTTP API for this").size)
        // Short all-capital phrases remain acronym-shaped by default.
        assertEquals(2, findTechnicalTokenRanges("HTTP API").size)
    }

    @Test
    fun photographedPersianTitleResolvesRtl() {
        val analysis = analyzeBidi("آپاندیسیت")
        assertEquals(BidiDirection.RTL, analysis.resolvedDirection)
        assertTrue(analysis.interventionRequired)
    }

    @Test
    fun photographedMixedSourceResolvesRtlAndIsolatesLatinRuns() {
        val analysis = analyzeBidi("از جلد سه qb، page 97")
        assertEquals(BidiDirection.RTL, analysis.resolvedDirection)
        assertEquals(listOf("qb", "page 97"), analysis.isolations.map { it.text })
        assertTrue(analysis.isolations.all { it.direction == BidiDirection.LTR })
    }

    @Test
    fun pureLtrInLtrHostIsStrictNoOp() {
        val source = "This is an ordinary English sentence."
        val analysis = analyzeBidi(source)
        assertFalse(analysis.interventionRequired)
        assertTrue(analysis.isolations.isEmpty())
        assertSame(analysis.text, formatBidiForDisplay(analysis))
    }

    @Test
    fun ltrInsideRtlHostRequiresIntervention() {
        val analysis = analyzeBidi(
            "English only",
            BidiOptions(inheritedDirection = BidiDirection.RTL),
        )
        assertTrue(analysis.interventionRequired)
        assertEquals(BidiDirection.LTR, analysis.direction)
    }

    @Test
    fun strictFirstStrongRemainsAvailableForCompatibility() {
        val source = "React یک کتابخانه بسیار محبوب است."
        assertEquals(
            BidiDirection.LTR,
            detectDirection(source, BidiOptions(strategy = BidiDetectionStrategy.STRICT_UAX9)),
        )
    }

    @Test
    fun explicitAndInheritedStrategiesAreDeterministic() {
        assertEquals(
            BidiDirection.LTR,
            detectDirection("سلام", BidiOptions(strategy = BidiDetectionStrategy.LTR)),
        )
        assertEquals(
            BidiDirection.RTL,
            detectDirection("Hello", BidiOptions(strategy = BidiDetectionStrategy.RTL)),
        )
        assertEquals(
            BidiDirection.RTL,
            detectDirection(
                "Hello",
                BidiOptions(
                    strategy = BidiDetectionStrategy.INHERIT,
                    inheritedDirection = BidiDirection.RTL,
                ),
            ),
        )
    }

    @Test
    fun unicode17GeneratedTablesClassifySupplementaryRtlLetters() {
        assertEquals("17.0.0", BidiUnicodeData.version)
        assertEquals(BidiDirection.RTL, classifyNaturalCodePoint(0x10940))
        assertEquals(BidiDirection.RTL, detectDirection(String(Character.toChars(0x10940))))
    }

    @Test
    fun technicalTokensDoNotOutvoteNaturalLanguage() {
        val source = "Kubernetes و React در این برنامه استفاده می‌شوند."
        val analysis = analyzeBidi(source)
        assertEquals(BidiDirection.RTL, analysis.direction)
        assertTrue(analysis.technicalTokens.map { it.text }.containsAll(listOf("Kubernetes", "React")))
    }

    /** Generated by scripts/generate-native-parity-corpus.ts for every port. */
    @Test
    fun matchesTheSharedParityCorpus() {
        val lines = checkNotNull(javaClass.classLoader?.getResourceAsStream("native-parity.tsv"))
            .bufferedReader().readLines()
        assertEquals(2255, lines.size)
        val failures = lines.mapNotNull { line ->
            val (text, direction, ranges) = line.split('\t')
            val analysis = analyzeBidi(text)
            val actual = analysis.direction.name.lowercase() + "\t" + analysis.isolations.joinToString(",") {
                "${it.start}-${it.end}:${it.direction.name.lowercase()}:${it.kind.name.replace("_", "").lowercase()}"
            }
            if (actual == "$direction\t$ranges") null else "$text: expected $direction $ranges, received $actual"
        }
        assertEquals(failures.joinToString("\n"), 0, failures.size)
    }

    @Test
    fun callerSpecificTechnicalIdentifiersAreSupported() {
        val source = "internalplatform سریع"
        assertEquals(BidiDirection.LTR, detectDirection(source))
        assertEquals(
            BidiDirection.RTL,
            detectDirection(source, BidiOptions(technicalIdentifiers = setOf("InternalPlatform"))),
        )
    }

    @Test
    fun urlPunctuationIsNotIncludedInIsolation() {
        val range = findTechnicalTokenRanges("پیوند https://example.com، سپس ادامه بدهید.")
            .first { it.kind == TechnicalTokenKind.URL }
        assertEquals("https://example.com", range.text)
    }

    @Test
    fun invalidIpv4IsNotClassifiedAsAddress() {
        val ranges = findTechnicalTokenRanges("999.1.1.1 معتبر نیست.")
        assertFalse(ranges.any { it.text == "999.1.1.1" && it.kind == TechnicalTokenKind.NUMBER })
    }

    @Test
    fun paragraphOffsetsRemainUtf16Accurate() {
        val source = "😀 فارسی\nEnglish"
        val analysis = analyzeBidi(source)
        assertEquals(2, analysis.paragraphs.size)
        assertEquals(0, analysis.paragraphs[0].utf16Start)
        assertEquals(source.indexOf('\n') + 1, analysis.paragraphs[1].utf16Start)
    }

    @Test
    fun allUnicodeParagraphSeparatorsSplitAnalysisWithoutChangingSource() {
        listOf(
            "NEL" to "\u0085",
            "FILE SEPARATOR" to "\u001C",
            "GROUP SEPARATOR" to "\u001D",
            "RECORD SEPARATOR" to "\u001E",
            "PARAGRAPH SEPARATOR" to "\u2029",
        ).forEach { (name, separator) ->
            val source = "Hello${separator}سلام"
            val analysis = analyzeBidi(source)
            assertEquals("wrong paragraph count for $name", 2, analysis.paragraphs.size)
            assertEquals("Hello", analysis.paragraphs[0].text)
            assertEquals("سلام", analysis.paragraphs[1].text)
            assertEquals(BidiDirection.LTR, analysis.paragraphs[0].direction)
            assertEquals(BidiDirection.RTL, analysis.paragraphs[1].direction)
            assertEquals(source, analysis.text)
        }
    }

    @Test
    fun isolationCarriesUtf16AndCodePointOffsets() {
        val source = "😀 React یک کتابخانه است."
        val react = analyzeBidi(source).isolations.first { it.text == "React" }
        assertEquals(3, react.sourceRange.utf16Start)
        assertEquals(2, react.sourceRange.codePointStart)
        assertEquals(8, react.sourceRange.utf16End)
        assertEquals(7, react.sourceRange.codePointEnd)
    }

    @Test
    fun displayKeepsAnRtlPhraseWholeAroundAValue() {
        // `[` opens an RTL isolate and `{` an LTR one.
        val phrases = listOf(
            "[مدت {10-20} دقیقه]",
            "[سلام {-5} دنیا]",
            "[مرحبا {12:30 PM} يا عالم]",
            "[سلام {5 + 7} دنیا]",
            "[از {10-20} تا {30-40} دقیقه]",
            "[مدت 10 دقیقه]",
            "[سلام] and {10-20} [دنیا]",
            "[سلام] {API} [دنیا]",
            "😀 [مدت {10-20} دقیقه]",
        )
        for (phrase in phrases) {
            val expected = "Meeting notes say $phrase this morning."
            val source = expected.filterNot { it in "[]{}" }
            val analysis = analyzeBidi(source)
            val display = formatBidiForDisplay(analysis)
            assertEquals(expected.replace('[', '\u2067').replace('{', '\u2066').replace(Regex("[\\]}]"), "\u2069"), display)
            for (isolation in nestedIsolations(analysis)) {
                assertEquals(isolation.text, source.substring(isolation.start, isolation.end))
                val range = isolation.sourceRange
                assertEquals(isolation.start, range.utf16Start)
                assertEquals(source.codePointCount(0, isolation.start), range.codePointStart)
                assertEquals(source.codePointCount(0, isolation.end), range.codePointEnd)
            }
        }
    }

    @Test
    fun displayFormattingDoesNotMutateAnalysisSource() {
        val source = "React یک کتابخانه است."
        val analysis = analyzeBidi(source)
        val display = formatBidiForDisplay(analysis)
        assertEquals(source, analysis.text)
        assertNotEquals(source, display)
        assertEquals(source, stripBidiControls(display))
    }

    @Test
    fun semanticFragmentIsolationUsesModernIsolates() {
        val isolated = isolateText("۷ مرداد ۱۴۰۵", BidiDirection.RTL)
        assertEquals(BidiControls.RLI, isolated.first())
        assertEquals(BidiControls.PDI, isolated.last())
        assertEquals("۷ مرداد ۱۴۰۵", stripBidiControls(isolated))
    }

    @Test
    fun hiddenOverridesDisableNoOpAndAreAudited() {
        val source = "hello ${BidiControls.RLO}world${BidiControls.PDF}"
        val analysis = analyzeBidi(source)
        assertTrue(analysis.interventionRequired)
        assertFalse(analysis.security.safe)
        assertTrue(analysis.security.findings.any { it.code == "BIDI_OVERRIDE_CONTROL" })
    }

    @Test
    fun unmatchedControlsProduceStructuralFinding() {
        val report = scanBidiSecurity("text${BidiControls.PDI}")
        assertFalse(report.safe)
        assertTrue(report.findings.any { it.code == "BIDI_UNMATCHED_PDI" })
    }

    @Test
    fun formattingControlsDoNotBalanceAcrossParagraphBoundaries() {
        listOf(
            "LF" to "\n",
            "CR" to "\r",
            "CRLF" to "\r\n",
            "NEL" to "\u0085",
            "FILE SEPARATOR" to "\u001C",
            "GROUP SEPARATOR" to "\u001D",
            "RECORD SEPARATOR" to "\u001E",
            "PARAGRAPH SEPARATOR" to "\u2029",
        ).forEach { (name, separator) ->
            val report = scanBidiSecurity(
                "${BidiControls.RLO}before${separator}after${BidiControls.PDF}",
            )
            val codes = report.findings.map { it.code }
            assertTrue("missing unclosed embedding for $name", codes.contains("BIDI_UNCLOSED_EMBEDDING"))
            assertTrue("missing unmatched PDF for $name", codes.contains("BIDI_UNMATCHED_PDF"))
        }
    }

    @Test
    fun formattingControlsBalanceWithinOneParagraph() {
        val report = scanBidiSecurity("before${BidiControls.RLO}inside${BidiControls.PDF}after")
        assertFalse(report.findings.any { it.code == "BIDI_UNCLOSED_EMBEDDING" })
        assertFalse(report.findings.any { it.code == "BIDI_UNMATCHED_PDF" })
    }

    @Test
    fun isolatesDoNotBalanceAcrossParagraphBoundaries() {
        val report = scanBidiSecurity(
            "${BidiControls.RLI}before\u2029after${BidiControls.PDI}",
        )
        assertTrue(report.findings.any { it.code == "BIDI_UNCLOSED_ISOLATE" })
        assertTrue(report.findings.any { it.code == "BIDI_UNMATCHED_PDI" })
    }

    @Test
    fun isolatesBalanceWithinOneParagraph() {
        val report = scanBidiSecurity("${BidiControls.RLI}inside${BidiControls.PDI}")
        assertFalse(report.findings.any { it.code == "BIDI_UNCLOSED_ISOLATE" })
        assertFalse(report.findings.any { it.code == "BIDI_UNMATCHED_PDI" })
    }

    @Test
    fun ordinaryPersianZwnjIsNotReportedAsBidiControl() {
        val report = scanBidiSecurity("می\u200Cشود")
        assertTrue(report.safe)
        assertTrue(report.controls.isEmpty())
    }

    @Test
    fun neutralTextUsesConfiguredFallback() {
        assertEquals(
            BidiDirection.NEUTRAL,
            detectDirection("1234?!", BidiOptions(fallback = BidiDirection.NEUTRAL)),
        )
        assertEquals(
            BidiDirection.RTL,
            detectDirection("1234?!", BidiOptions(fallback = BidiDirection.RTL)),
        )
    }

    @Test
    fun interventionAlwaysOverridesFastPath() {
        val analysis = analyzeBidi(
            "English",
            BidiOptions(intervention = BidiIntervention.ALWAYS),
        )
        assertTrue(analysis.interventionRequired)
    }

    /** The same table is checked by the TypeScript, Rust, Swift, and .NET suites. */
    @Test
    fun numbersPhrasesAndCommandProseKeepReadingOrder() {
        val cases = listOf(
            Triple("جلسه ساعت ۱۰:۳۰ است", BidiDirection.RTL, listOf("۱۰:۳۰")),
            Triple("تاریخ ۱۴۰۵/۰۱/۰۲ است", BidiDirection.RTL, listOf("۱۴۰۵/۰۱/۰۲")),
            Triple("التاريخ هو ٢٠٢٦/١٢/٢٢ اليوم", BidiDirection.RTL, listOf("٢٠٢٦/١٢/٢٢")),
            Triple("نسبت 3:1 و 16:9 است", BidiDirection.RTL, listOf("3:1", "16:9")),
            Triple("او گفت hello, world و رفت و دوباره آمد", BidiDirection.RTL, listOf("hello, world")),
            Triple("Meeting notes say שלום 10:30 שלום today", BidiDirection.LTR, listOf("שלום 10:30 שלום")),
            Triple("The phrase سلام، دنیا is Persian", BidiDirection.LTR, listOf("سلام، دنیا")),
            Triple("Run git status to see what changed in the project یعنی وضعیت", BidiDirection.LTR, listOf("git status", "یعنی وضعیت")),
            Triple("برای نصب npm install react را اجرا کنید", BidiDirection.RTL, listOf("npm install react")),
        )
        for ((source, direction, isolations) in cases) {
            val analysis = analyzeBidi(source)
            assertEquals(source, direction, analysis.direction)
            assertEquals(source, isolations, analysis.isolations.map { it.text })
        }
        assertEquals(
            listOf("npm install", "pnpm test"),
            findTechnicalTokenRanges("Run npm install and then pnpm test to check it.").map { it.text },
        )
    }

    @Test
    fun allCanonicalCorpusDirectionsAndIsolationPlansMatch() {
        val failures = mutableListOf<String>()
        for (fixture in generatedCorpusFixtures) {
            val analysis = analyzeBidi(fixture.text)
            if (analysis.direction != fixture.expected) {
                failures += "${fixture.id}: direction ${analysis.direction}, expected ${fixture.expected}"
                continue
            }
            if (fixture.isolations != null) {
                val actual = analysis.isolations.map {
                    ExpectedIsolation(it.text, it.direction, it.kind)
                }
                if (actual != fixture.isolations) {
                    failures += "${fixture.id}: isolations $actual, expected ${fixture.isolations}"
                }
            }
        }
        assertTrue(
            failures.take(20).joinToString(separator = "\n", prefix = "${failures.size} failures\n"),
            failures.isEmpty(),
        )
    }

    @Test
    fun repetitiveInputFinishesWithoutOverflowOrQuadraticTime() {
        // Each unit once drove a recursive or quadratic scan: isolates that recount
        // the text, overlapping numbers, and emails or paths that never complete.
        val units = listOf(
            "\u0633 API ", "\u0633a,", "a-", "a.", "a/", "a@", "git a ", "git ", "1,", "1:", "1.", "1-", "0:",
            "\${A", "A/", "<a", "\\(", "`", "A: ", "𞤀/",
        )
        for (unit in units) {
            val text = unit.repeat(32_768 / unit.length)
            val started = System.nanoTime()
            val analysis = analyzeBidi(text)
            val seconds = (System.nanoTime() - started) / 1e9
            assertEquals(text, analysis.text)
            assertTrue("$unit took $seconds s", seconds < 10)
        }
    }

    @Test
    fun versionStopsBeforeAGroupThatRunsIntoAWord() {
        assertEquals("1.2", findTechnicalTokenRanges("\u0646\u0633\u062e\u0647 1.2.3a").first().text)
        assertEquals("1.2.3", findTechnicalTokenRanges("\u0646\u0633\u062e\u0647 1.2.3 ").first().text)
    }
}
