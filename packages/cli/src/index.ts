#!/usr/bin/env node
import { isUtf8 } from 'node:buffer';
import { lstat, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute, relative, resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { Command, CommanderError } from 'commander';
import { renderBidiHtml } from '@bidilens/html';
import packageManifest from '../package.json' with { type: 'json' };
import { formatIntegrationGuide, integrationGuide } from './guide.js';
import {
  DEFAULT_PARAGRAPH_SEPARATOR_SOURCE,
  analyzeText,
  findBidiControls,
  sanitizeBidiControls,
  scanBidiSecurity,
  visibleBidiControls,
  type BidiControlRisk,
  type BidiInterventionMode,
  type BidiSecurityFinding,
  type BidiSecurityMode
} from '@bidilens/core';

const SUPPORTED_EXTENSIONS = new Set([
  '.md', '.mdx', '.txt', '.html', '.htm', '.json', '.yaml', '.yml',
  '.js', '.jsx', '.ts', '.tsx', '.css', '.scss', '.py', '.go', '.rs',
  '.java', '.kt', '.swift', '.c', '.cc', '.cpp', '.h', '.hpp', '.toml',
  '.vue', '.svelte', '.astro', '.dart', '.xml', '.svg', '.sh', '.bash',
  '.zsh', '.fish', '.cs', '.fs', '.fsx', '.vb', '.rb', '.php', '.sql',
  '.ini', '.conf', '.properties', '.gradle', '.groovy', '.lua', '.pl', '.r',
  '.ex', '.exs', '.erl', '.hrl'
]);

const SUPPORTED_BASENAMES = new Set([
  'dockerfile', 'makefile', 'gemfile', 'podfile', 'rakefile', 'cmakelists.txt',
  'build', 'workspace', '.env'
]);

const IGNORED_DIRECTORIES = new Set([
  'node_modules', '.git', 'dist', 'build', 'coverage', 'test-results',
  'playwright-report', '.vite', '.next', '.nuxt', '.svelte-kit', '.output'
]);

const RISK_ORDER: Record<BidiControlRisk, number> = { low: 1, medium: 2, high: 3 };
const CLI_VERSION = packageManifest.version;

interface CorpusCase {
  id: string;
  text: string;
  expected: 'ltr' | 'rtl' | 'neutral';
}

export interface CliRuntime {
  cwd?: string;
  stdout?: (value: string) => void;
  stderr?: (value: string) => void;
}

interface RuntimeState {
  cwd: string;
  stdout: (value: string) => void;
  stderr: (value: string) => void;
  exitCode: number;
}

function createRuntime(runtime: CliRuntime): RuntimeState {
  return {
    cwd: resolve(runtime.cwd ?? process.cwd()),
    stdout: runtime.stdout ?? ((value) => process.stdout.write(value)),
    stderr: runtime.stderr ?? ((value) => process.stderr.write(value)),
    exitCode: 0
  };
}

function line(writer: (value: string) => void, value = ''): void {
  writer(`${value}\n`);
}

async function collectFiles(inputs: string[], cwd: string): Promise<string[]> {
  const files = new Map<string, string>();
  const directories = new Set<string>();
  async function visitPath(input: string, explicitlyNamed: boolean): Promise<void> {
    const absolute = resolve(cwd, input);
    const info = await lstat(absolute);
    if (info.isSymbolicLink()) return;
    if (info.isDirectory()) {
      const identity = await realpath(absolute);
      if (directories.has(identity)) return;
      directories.add(identity);
      const entries = await readdir(absolute, { withFileTypes: true });
      entries.sort((a, b) => a.name.localeCompare(b.name));
      for (const entry of entries) {
        if (IGNORED_DIRECTORIES.has(entry.name.toLowerCase())) continue;
        if (entry.isSymbolicLink()) continue;
        await visitPath(resolve(absolute, entry.name), false);
      }
      return;
    }
    const name = basename(absolute).toLowerCase();
    const supportedName = SUPPORTED_BASENAMES.has(name) || name.startsWith('.env.');
    if (info.isFile() && (explicitlyNamed || supportedName || SUPPORTED_EXTENSIONS.has(extname(absolute).toLowerCase()))) {
      const identity = await realpath(absolute);
      if (!files.has(identity)) files.set(identity, absolute);
    }
  }
  for (const input of inputs) await visitPath(input, true);
  return [...files.values()].sort((a, b) => a.localeCompare(b));
}

function parseCorpus(source: string, location: string): CorpusCase[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new Error(`${location} is not valid JSON. ${String(error)}`, { cause: error });
  }
  if (!Array.isArray(parsed)) throw new Error(`${location} must contain a JSON array.`);
  if (parsed.length === 0) throw new Error(`${location} must contain at least one case.`);
  const ids = new Set<string>();
  return parsed.map((item: unknown, index) => {
    if (typeof item !== 'object' || item === null) {
      throw new Error(`${location}: case ${index + 1} must be an object.`);
    }
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.id !== 'string' || candidate.id.length === 0) {
      throw new Error(`${location}: case ${index + 1} must have a non-empty string id.`);
    }
    if (ids.has(candidate.id)) throw new Error(`${location}: duplicate case id "${candidate.id}".`);
    ids.add(candidate.id);
    if (typeof candidate.text !== 'string') {
      throw new Error(`${location}: case "${candidate.id}" must have string text.`);
    }
    if (candidate.expected !== 'ltr' && candidate.expected !== 'rtl' && candidate.expected !== 'neutral') {
      throw new Error(`${location}: case "${candidate.id}" has invalid expected direction.`);
    }
    return { id: candidate.id, text: candidate.text, expected: candidate.expected };
  });
}

async function readCorpus(cwd: string, explicitPath?: string): Promise<CorpusCase[]> {
  if (explicitPath !== undefined) {
    const location = resolve(cwd, explicitPath);
    return parseCorpus(await readFile(location, 'utf8'), location);
  }
  const candidates: Array<string | URL> = [
    resolve(cwd, 'corpus/cases.json'),
    new URL('../corpus/cases.json', import.meta.url),
    new URL('../../../corpus/cases.json', import.meta.url)
  ];
  let lastError: unknown;
  for (const candidate of candidates) {
    let source: string;
    try {
      source = await readFile(candidate, 'utf8');
    } catch (error) {
      lastError = error;
      continue;
    }
    // An existing, malformed higher-priority corpus is a configuration error,
    // not a reason to silently fall back to a different data set.
    return parseCorpus(source, String(candidate));
  }
  throw new Error(`Unable to locate corpus/cases.json. Pass --corpus <path>. ${String(lastError)}`);
}

function parseRisk(value: string): BidiControlRisk {
  if (value === 'low' || value === 'medium' || value === 'high') return value;
  throw new Error(`Invalid risk level: ${value}`);
}

function parseSecurityMode(value: string): BidiSecurityMode {
  if (value === 'off' || value === 'audit' || value === 'warn' || value === 'strict') return value;
  throw new Error(`Invalid security mode: ${value}`);
}

function parseIntervention(value: string): BidiInterventionMode {
  if (value === 'auto' || value === 'always') return value;
  throw new Error(`Invalid intervention mode: ${value}`);
}

function riskForFinding(finding: BidiSecurityFinding): BidiControlRisk {
  if (finding.severity === 'high') return 'high';
  if (finding.severity === 'warning') return 'medium';
  return 'low';
}

function highestFindingRisk(findings: readonly BidiSecurityFinding[]): BidiControlRisk | null {
  if (findings.some((finding) => finding.severity === 'high')) return 'high';
  if (findings.some((finding) => finding.severity === 'warning')) return 'medium';
  if (findings.length) return 'low';
  return null;
}

function sourcePositions(text: string): (utf16Offset: number) => { line: number; column: number } {
  const starts = [0];
  const newline = new RegExp(`${DEFAULT_PARAGRAPH_SEPARATOR_SOURCE}|\\u2028`, 'gu');
  for (const match of text.matchAll(newline)) starts.push(match.index + match[0].length);
  return (utf16Offset) => {
    let low = 0;
    let high = starts.length;
    while (low + 1 < high) {
      const middle = (low + high) >>> 1;
      if (starts[middle]! <= utf16Offset) low = middle;
      else high = middle;
    }
    return { line: low + 1, column: utf16Offset - starts[low]! + 1 };
  };
}

function artifactUri(file: string, cwd: string): string {
  const local = relative(cwd, file);
  if (local && local !== '..' && !local.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) && !isAbsolute(local)) {
    return local.split(process.platform === 'win32' ? '\\' : '/').map((part) => encodeURIComponent(part)).join('/');
  }
  return pathToFileURL(file).href;
}

interface SecurityFileReport {
  file: string;
  text: string;
  findings: BidiSecurityFinding[];
  highestRisk: BidiControlRisk | null;
}

async function readTextInput(
  options: { text?: string; file?: string },
  cwd: string
): Promise<string> {
  if (options.text === undefined && options.file === undefined) {
    throw new Error('Provide --text or --file.');
  }
  if (options.text !== undefined && options.file !== undefined) {
    throw new Error('Choose either --text or --file, not both.');
  }
  return options.file !== undefined
    ? readFile(resolve(cwd, options.file), 'utf8')
    : options.text!;
}

function sarifForReports(reports: readonly SecurityFileReport[], cwd: string): object {
  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [{
      columnKind: 'utf16CodeUnits',
      newlineSequences: ['\r\n', '\n', '\r', '\u0085', '\u001c', '\u001d', '\u001e', '\u2029', '\u2028'],
      tool: { driver: { name: 'BidiLens', semanticVersion: CLI_VERSION } },
      results: reports.flatMap((report) => {
        const position = sourcePositions(report.text);
        return report.findings.map((finding) => {
        const start = position(finding.sourceRange.utf16.start);
        const end = position(finding.sourceRange.utf16.end);
        return {
          ruleId: finding.code,
          level: finding.severity === 'high' ? 'error' : finding.severity === 'warning' ? 'warning' : 'note',
          message: { text: `${finding.message} ${finding.remediation}` },
          locations: [{
            physicalLocation: {
              artifactLocation: { uri: artifactUri(report.file, cwd) },
              region: {
                startLine: start.line,
                startColumn: start.column,
                endLine: end.line,
                endColumn: end.column
              }
            }
          }]
        };
      }); })
    }]
  };
}

function createCliProgram(state: RuntimeState): Command {
  const program = new Command();
  program
    .name('bidilens')
    .description('Inspect and secure mixed bidirectional text')
    .version(CLI_VERSION)
    .exitOverride()
    .configureOutput({ writeOut: state.stdout, writeErr: state.stderr });

  program.command('guide')
    .description('Print offline integration guidance without modifying your project')
    .argument('[target]', 'adapter or platform; omit to list targets')
    .option('--json', 'emit structured guidance with schemaVersion 1')
    .action((target: string | undefined, options: { json?: boolean }) => {
      line(state.stdout, options.json
        ? JSON.stringify(integrationGuide(target), null, 2)
        : formatIntegrationGuide(target));
    });

  program.command('inspect')
    .description('Analyze a string or file')
    .option('-t, --text <text>', 'text to inspect')
    .option('-f, --file <path>', 'file to inspect')
    .option('--json', 'emit JSON')
    .action(async (options: { text?: string; file?: string; json?: boolean }) => {
      const text = await readTextInput(options, state.cwd);
      const analysis = analyzeText(text, { strategy: 'content-majority', fallback: 'neutral' });
      const controls = findBidiControls(text);
      const report = { analysis, controls, visible: controls.length ? visibleBidiControls(text) : text };
      if (options.json) line(state.stdout, JSON.stringify(report, null, 2));
      else {
        line(state.stdout, `Direction: ${analysis.direction}`);
        line(state.stdout, `Confidence: ${analysis.confidence}`);
        line(state.stdout, `Strong characters: RTL ${analysis.counts.rtl}, LTR ${analysis.counts.ltr}`);
        line(state.stdout, `Paragraphs: ${analysis.paragraphs.length}`);
        line(state.stdout, `Bidi controls: ${controls.length}`);
        if (controls.length) line(state.stdout, report.visible);
      }
    });

  program.command('render')
    .description('Render plain text as escaped, semantic direction-aware HTML')
    .option('-t, --text <text>', 'text to render')
    .option('-f, --file <path>', 'file to render')
    .option('--intervention <mode>', 'auto or always', parseIntervention, 'auto')
    .option('--json', 'emit analysis and HTML as JSON')
    .action(async (options: {
      text?: string;
      file?: string;
      intervention: BidiInterventionMode;
      json?: boolean;
    }) => {
      const text = await readTextInput(options, state.cwd);
      const result = renderBidiHtml(text, { intervention: options.intervention });
      line(state.stdout, options.json
        ? JSON.stringify({ analysis: result.analysis, html: result.html }, null, 2)
        : result.html);
    });

  program.command('audit')
    .aliases(['security-scan', 'lint'])
    .description('Audit files for hidden and unbalanced bidi controls')
    .argument('<paths...>', 'files or directories')
    .option('--json', 'emit JSON')
    .option('--sarif', 'emit SARIF 2.1.0')
    .option('--mode <mode>', 'off, audit, warn, or strict', parseSecurityMode, 'audit')
    .option('--fail-on <risk>', 'minimum risk that exits non-zero', parseRisk, 'high')
    .action(async (paths: string[], options: {
      json?: boolean;
      sarif?: boolean;
      mode: BidiSecurityMode;
      failOn: BidiControlRisk;
    }) => {
      if (options.json && options.sarif) throw new Error('Choose either --json or --sarif, not both.');
      const files = await collectFiles(paths, state.cwd);
      const reports: SecurityFileReport[] = [];
      let shouldFail = false;

      for (const file of files) {
        const bytes = await readFile(file);
        const text = bytes.toString('utf8');
        if (!isUtf8(bytes)) line(state.stderr, `bidilens: ${file} is not valid UTF-8, so controls in it can be missed.`);
        const security = scanBidiSecurity(text, { mode: options.mode });
        if (!security.findings.length) continue;
        const highestRisk = highestFindingRisk(security.findings);
        reports.push({ file, text, findings: security.findings, highestRisk });
        if (security.shouldBlock || (highestRisk && RISK_ORDER[highestRisk] >= RISK_ORDER[options.failOn])) shouldFail = true;
      }

      if (options.sarif) line(state.stdout, JSON.stringify(sarifForReports(reports, state.cwd), null, 2));
      else if (options.json) {
        line(state.stdout, JSON.stringify({
          scanned: files.length,
          reports: reports.map((report) => ({
            file: report.file,
            findings: report.findings,
            highestRisk: report.highestRisk
          }))
        }, null, 2));
      } else if (!reports.length) line(state.stdout, `No bidi security findings in ${files.length} files.`);
      else {
        for (const report of reports) {
          const positionFor = sourcePositions(report.text);
          const file = /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(report.file) ? JSON.stringify(report.file) : report.file;
          line(state.stdout, `\n${file} (${report.highestRisk ?? 'unknown'})`);
          for (const finding of report.findings) {
            const position = positionFor(finding.sourceRange.utf16.start);
            line(state.stdout, `  ${finding.code} at ${position.line}:${position.column} [${riskForFinding(finding)}] ${finding.message}`);
          }
        }
      }
      if (shouldFail) state.exitCode = Math.max(state.exitCode, 2);
    });

  program.command('test')
    .description('Run the direction conformance corpus')
    .option('--json', 'emit failures as JSON')
    .option('--corpus <path>', 'corpus JSON path; defaults to the bundled corpus or repository corpus')
    .action(async (options: { json?: boolean; corpus?: string }) => {
      const corpus = await readCorpus(state.cwd, options.corpus);
      const failures = corpus.flatMap((item) => {
        const actual = analyzeText(item.text, { strategy: 'content-majority', fallback: 'neutral' }).direction;
        return actual === item.expected ? [] : [{ id: item.id, expected: item.expected, actual }];
      });
      if (options.json) line(state.stdout, JSON.stringify({ total: corpus.length, failures }, null, 2));
      else line(state.stdout, `Corpus: ${corpus.length - failures.length}/${corpus.length} passed`);
      if (failures.length) state.exitCode = Math.max(state.exitCode, 1);
    });

  program.command('sanitize')
    .description('Remove bidi controls from one file')
    .argument('<file>', 'input file')
    .option('-o, --output <path>', 'output path; defaults to stdout')
    .option('--keep-low', 'preserve low-risk ALM/LRM/RLM marks')
    .action(async (file: string, options: { output?: string; keepLow?: boolean }) => {
      const text = decodeUtf8(await readFile(resolve(state.cwd, file)), file);
      const remove: BidiControlRisk[] = options.keepLow ? ['high', 'medium'] : ['high', 'medium', 'low'];
      const result = sanitizeBidiControls(text, { remove });
      if (options.output) {
        const output = resolve(state.cwd, options.output);
        await writeFile(output, result.text, 'utf8');
        line(state.stderr, `Removed ${result.removed.length} controls and wrote ${output}.`);
      } else {
        state.stdout(result.text);
      }
    });

  return program;
}

/** Refuses other encodings, whose bytes would be replaced when written back. */
function decodeUtf8(bytes: Uint8Array, file: string): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error(`${file} is not valid UTF-8. Convert it first; nothing was written.`);
  }
}

export async function runCli(argv: readonly string[] = process.argv, runtime: CliRuntime = {}): Promise<number> {
  const state = createRuntime(runtime);
  const program = createCliProgram(state);
  try {
    await program.parseAsync([...argv], { from: 'node' });
  } catch (error) {
    if (error instanceof CommanderError) return Math.max(state.exitCode, error.exitCode);
    const message = error instanceof Error ? error.message : String(error);
    line(state.stderr, `bidilens: ${message}`);
    return Math.max(state.exitCode, 1);
  }
  return state.exitCode;
}
