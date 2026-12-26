import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { deepStrictEqual } from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import process from 'node:process';
import { gzipSync } from 'node:zlib';

interface PackageManifest {
  name: string;
  version: string;
  author?: string | { name?: string; url?: string };
  repository?: string | { type?: string; url?: string; directory?: string };
  homepage?: string;
  bugs?: string | { url?: string };
  files?: string[];
  bin?: Record<string, string>;
  exports?: Record<string, string | Record<string, string>>;
  type?: string;
  types?: string;
  peerDependencies?: Record<string, string>;
  peerDependenciesMeta?: Record<string, { optional?: boolean }>;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  engines?: { node?: string };
  unpkg?: string;
  jsdelivr?: string;
  sideEffects?: boolean | string[];
}

const root = process.cwd();
const allowDirty = process.argv.includes('--allow-dirty');
const CANONICAL_REPOSITORY = 'git+https://github.com/CodeinScrubs/BidiLens.git';
const CANONICAL_HOMEPAGE = 'https://github.com/CodeinScrubs/BidiLens#readme';
const CANONICAL_ISSUES = 'https://github.com/CodeinScrubs/BidiLens/issues';
const DIST_BUDGETS = new Map<string, number>([
  // Unicode 17 tables plus auditable evidence, invisible-character security,
  // atomic control sanitization, fenced-code detection, configurable token
  // policy, block-scoped natural-language evidence (hyphenated compounds and
  // uppercase prose), and the streaming classifier. Full pinned Unicode 17
  // extended-grapheme data/rules add ~14 KiB to the
  // previous facade; retain bounded unminified and compressed ceilings.
  // Reading-order rules for dates, times, enclosed numbers and command prose
  // add ~1.5 KiB. Grammar evidence (word lists for four RTL languages and
  // common Latin-script ones, plus an incremental scanner) adds ~9 KiB raw /
  // ~2.5 KiB gzip. Whole-term isolation (`5mg`, `f(x)`) adds ~7 KiB / ~1.7 KiB.
  // Spaced expressions (`3 - 4 = -1`) and evidence that a live stream can take
  // back when a token proves technical add ~14 KiB / ~3.7 KiB. Nested isolates
  // add ~1.4 KiB / ~0.4 KiB.
  ['@bidilens/core', 177 * 1024],
  // Ownership-aware live direction/style restoration adds deliberate DOM
  // integration code; keep a tight but realistic unminified ceiling.
  // Cross-format isolation, source-selection retention and fresh CSS cascade
  // probes: ~25 KiB raw / 5.6 KiB gzip in the audit build. Isolates inside an
  // isolate add ~0.6 KiB.
  ['@bidilens/dom', 29 * 1024],
  ['@bidilens/html', 12 * 1024],
  // Includes batch adapters plus the grammar-aware checkpointed Markdown
  // stream plus cross-format projection. The audit build is ~16.4 KiB gzip and the
  // side-effect-free entry stays tree-shakeable.
  ['@bidilens/markdown', 88 * 1024],
  ['@bidilens/playwright', 16 * 1024],
  ['@bidilens/react', 16 * 1024],
  ['@bidilens/spec', 24 * 1024],
  ['@bidilens/svelte', 8 * 1024],
  ['@bidilens/terminal', 8 * 1024],
  ['@bidilens/vue', 12 * 1024],
  ['@bidilens/web-component', 80 * 1024],
  ['@bidilens/cli', 32 * 1024]
]);

const GZIP_BUDGETS = new Map<string, number>([
  ['@bidilens/core', 40 * 1024],
  ['@bidilens/dom', 7 * 1024],
  ['@bidilens/markdown', 18 * 1024]
]);

function pnpmInvocation(args: string[]): { program: string; args: string[]; shell: boolean } {
  if (process.platform !== 'win32') return { program: 'pnpm', args, shell: false };

  const candidates = [
    process.env.npm_execpath,
    process.env.PNPM_HOME ? resolve(process.env.PNPM_HOME, 'pnpm.cjs') : undefined,
    process.env.APPDATA
      ? resolve(process.env.APPDATA, 'npm', 'node_modules', 'pnpm', 'bin', 'pnpm.cjs')
      : undefined
  ].filter((candidate): candidate is string => Boolean(candidate));
  const cli = candidates.find((candidate) => existsSync(candidate));
  if (cli) return { program: process.execPath, args: [cli, ...args], shell: false };

  // Controlled fallback for uncommon Windows installations. Callers pass only
  // fixed arguments or paths created by this script, never arbitrary user input.
  return { program: 'pnpm', args, shell: true };
}

function command(program: string, args: string[], cwd = root): Promise<string> {
  return new Promise((resolveCommand, reject) => {
    const invocation = program === 'pnpm'
      ? pnpmInvocation(args)
      : { program, args, shell: false };
    const child = spawn(invocation.program, invocation.args, {
      cwd,
      shell: invocation.shell,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolveCommand(stdout);
      else reject(new Error(`${program} ${args.join(' ')} failed with ${code}.\n${stdout}${stderr}`));
    });
  });
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function packageManifests(): Promise<Array<{ directory: string; manifest: PackageManifest }>> {
  const names = (await readdir(resolve(root, 'packages'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const packages = [] as Array<{ directory: string; manifest: PackageManifest }>;
  for (const name of names) {
    const directory = resolve(root, 'packages', name);
    const manifest = JSON.parse(await readFile(resolve(directory, 'package.json'), 'utf8')) as PackageManifest;
    packages.push({ directory, manifest });
  }
  return packages;
}

async function validatePackageSources(
  packages: Awaited<ReturnType<typeof packageManifests>>,
  expectedVersion: string
): Promise<void> {
  for (const { directory, manifest } of packages) {
    assert(
      manifest.version === expectedVersion,
      `${manifest.name}: version must be aligned at ${expectedVersion}.`
    );
    assert(manifest.engines?.node === '>=22.12.0', `${manifest.name}: supported Node floor must be >=22.12.0.`);
    assert(manifest.exports !== undefined, `${manifest.name}: exports map is required.`);
    assert(typeof manifest.author === 'object'
      && manifest.author.name === 'Shayan SalehiRad'
      && manifest.author.url === 'https://github.com/CodeinScrubs', `${manifest.name}: real maintainer metadata is required.`);
    assert(typeof manifest.repository === 'object'
      && manifest.repository.type === 'git'
      && manifest.repository.url === CANONICAL_REPOSITORY
      && manifest.repository.directory === `packages/${basename(directory)}`, `${manifest.name}: canonical repository metadata is invalid.`);
    assert(manifest.homepage === CANONICAL_HOMEPAGE, `${manifest.name}: canonical homepage metadata is invalid.`);
    assert(typeof manifest.bugs === 'object' && manifest.bugs.url === CANONICAL_ISSUES, `${manifest.name}: canonical issue URL is invalid.`);
    assert(manifest.files?.includes('dist'), `${manifest.name}: dist must be in files.`);
    assert(manifest.files?.includes('LICENSE'), `${manifest.name}: LICENSE must be packed.`);
    assert(manifest.files?.includes('CHANGELOG.md'), `${manifest.name}: CHANGELOG.md must be packed.`);
    if (manifest.name === '@bidilens/core') {
      assert(manifest.files?.includes('THIRD_PARTY_NOTICES.md'), `${manifest.name}: Unicode notice must be packed.`);
    }
    if (manifest.name === '@bidilens/cli') {
      assert(manifest.files?.includes('THIRD_PARTY_NOTICES.md'), `${manifest.name}: corpus notice must be packed.`);
    }
    if (manifest.name === '@bidilens/cli') {
      assert(manifest.bin?.bidilens === './dist/bin.js', `${manifest.name}: bidilens executable must target dist/bin.js.`);
    }
    if (manifest.name === '@bidilens/web-component') {
      assert(manifest.unpkg === './dist/standalone.js', `${manifest.name}: unpkg must select the bundled standalone entry.`);
      assert(manifest.jsdelivr === './dist/standalone.js', `${manifest.name}: jsdelivr must select the bundled standalone entry.`);
      assert(Array.isArray(manifest.sideEffects)
        && !manifest.sideEffects.includes('./dist/index.js')
        && manifest.sideEffects.includes('./dist/auto.js')
        && manifest.sideEffects.includes('./dist/standalone.js'), `${manifest.name}: only explicit auto-registration entries may have side effects.`);
    }
    if (manifest.name === '@bidilens/spec') {
      assert(manifest.files?.includes('schemas'), `${manifest.name}: language-neutral schemas must be packed.`);
    }
    assert(manifest.files?.includes('examples'), `${manifest.name}: runnable examples must be packed.`);
    assert(manifest.scripts?.prepack, `${manifest.name}: prepack must build from a clean checkout.`);
    assert(manifest.scripts?.example, `${manifest.name}: example command is required.`);
    const readme = await readFile(resolve(directory, 'README.md'), 'utf8');
    assert(readme.includes('npm install'), `${manifest.name}: README needs a consumer install command.`);
    const examples = await readdir(resolve(directory, 'examples'));
    assert(examples.length > 0, `${manifest.name}: examples directory is empty.`);
  }
}

async function inspectTarball(tarball: string, manifest: PackageManifest): Promise<void> {
  const entries = (await command('tar', ['-tf', tarball])).split(/\r?\n/u).filter(Boolean);
  for (const required of ['package/dist/index.js', 'package/dist/index.d.ts', 'package/LICENSE', 'package/README.md']) {
    assert(entries.includes(required), `${manifest.name}: tarball is missing ${required}.`);
  }
  if (manifest.name === '@bidilens/core') {
    assert(entries.includes('package/THIRD_PARTY_NOTICES.md'), `${manifest.name}: tarball is missing Unicode attribution.`);
  }
  if (manifest.name === '@bidilens/cli') {
    assert(entries.includes('package/THIRD_PARTY_NOTICES.md'), `${manifest.name}: tarball is missing corpus attribution.`);
    assert(entries.includes('package/corpus/LICENSE-APACHE-2.0.txt'), `${manifest.name}: tarball is missing the imported corpus license.`);
  }
  if (manifest.name === '@bidilens/cli') {
    assert(entries.includes('package/dist/bin.js'), `${manifest.name}: tarball is missing the executable entry.`);
  }
  if (manifest.name === '@bidilens/web-component') {
    assert(entries.includes('package/dist/auto.js'), `${manifest.name}: tarball is missing the auto-registration entry.`);
    assert(entries.includes('package/dist/auto.d.ts'), `${manifest.name}: tarball is missing auto-registration declarations.`);
    assert(entries.includes('package/dist/standalone.js'), `${manifest.name}: tarball is missing the standalone browser entry.`);
    assert(entries.includes('package/dist/standalone.d.ts'), `${manifest.name}: tarball is missing standalone declarations.`);
    const standalone = await command('tar', ['-xOf', tarball, 'package/dist/standalone.js']);
    assert(!/["']@bidilens\//u.test(standalone), `${manifest.name}: standalone browser entry contains a bare @bidilens import.`);
  }
  if (manifest.name === '@bidilens/spec') {
    for (const schema of ['common', 'block-analysis', 'security-report', 'stream-snapshot', 'index']) {
      assert(entries.includes(`package/schemas/${schema}.schema.json`), `${manifest.name}: tarball is missing ${schema}.schema.json.`);
    }
  }
  assert(entries.includes('package/examples/basic.mjs'), `${manifest.name}: tarball is missing examples/basic.mjs.`);
  const packedManifest = JSON.parse(await command('tar', ['-xOf', tarball, 'package/package.json'])) as PackageManifest;
  // A workspace import can succeed even when packing drops a subpath or a
  // peer contract. Inspect the manifest and files actually sent to consumers.
  for (const key of ['name', 'version', 'type', 'types', 'exports', 'sideEffects', 'peerDependencies', 'peerDependenciesMeta'] as const) {
    deepStrictEqual(packedManifest[key], manifest[key], `${manifest.name}: packing changed ${key}`);
  }
  const entry = packedManifest.exports?.['.'];
  assert(packedManifest.type === 'module' && typeof entry === 'object' && entry !== null
    && entry.import === './dist/index.js' && entry.types === './dist/index.d.ts'
    && entry.types === packedManifest.types, `${manifest.name}: invalid ESM or declaration entry`);
  if (manifest.name !== '@bidilens/web-component') {
    assert(packedManifest.sideEffects === false, `${manifest.name}: expected side-effect-free entry points`);
  }
  const files = new Set(entries);
  for (const [subpath, target] of Object.entries(packedManifest.exports ?? {})) {
    const paths = typeof target === 'string' ? [target] : Object.values(target);
    assert(paths.length > 0, `${manifest.name}: empty export ${subpath}`);
    for (const path of paths) {
      assert(path.startsWith('./') && files.has('package/' + path.slice(2)),
        `${manifest.name}: exported path ${subpath} points to missing ${path}`);
    }
  }
  const workspaceDependency = Object.entries(packedManifest.dependencies ?? {}).find(([, version]) => version.startsWith('workspace:'));
  assert(!workspaceDependency, `${manifest.name}: packed dependency ${workspaceDependency?.[0]} still uses workspace protocol.`);
}

async function validateBuiltSizes(packages: Awaited<ReturnType<typeof packageManifests>>): Promise<void> {
  for (const { directory, manifest } of packages) {
    const distDirectory = resolve(directory, 'dist');
    const javascriptFiles = (await readdir(distDirectory)).filter((file) => file.endsWith('.js'));
    assert(javascriptFiles.length > 0, `${manifest.name}: build emitted no JavaScript files.`);
    const sizes = await Promise.all(javascriptFiles.map(async (file) => (await stat(resolve(distDirectory, file))).size));
    const bytes = sizes.reduce((total, size) => total + size, 0);
    const budget = DIST_BUDGETS.get(manifest.name);
    assert(budget !== undefined, `${manifest.name}: missing JavaScript size budget.`);
    assert(bytes <= budget, `${manifest.name}: emitted JavaScript is ${bytes} bytes; budget is ${budget} bytes.`);
    const gzipBudget = GZIP_BUDGETS.get(manifest.name);
    if (gzipBudget !== undefined) {
      const compressed = await Promise.all(javascriptFiles.map(async (file) =>
        gzipSync(await readFile(resolve(distDirectory, file))).length));
      const gzipBytes = compressed.reduce((total, size) => total + size, 0);
      assert(gzipBytes <= gzipBudget,
        `${manifest.name}: emitted gzip JavaScript is ${gzipBytes} bytes; budget is ${gzipBudget} bytes.`);
      console.log(`Gzip JavaScript ${manifest.name}: ${gzipBytes} bytes (budget ${gzipBudget}).`);
    }
    console.log(`Built JavaScript ${manifest.name}: ${bytes} bytes across ${javascriptFiles.length} file(s) (budget ${budget}).`);
  }
}

function fileDependency(tarball: string): string {
  return `file:${tarball.replaceAll('\\', '/')}`;
}

async function verifyIntegrationGuides(consumer: string): Promise<void> {
  // Consume the actual installed CLI output, not separately maintained copies
  // of the examples. Compile against packed declarations and run the recipes.
  for (const target of ['react', 'dom', 'html', 'markdown-it']) {
    const output = await command('pnpm', ['exec', 'bidilens', 'guide', target, '--json'], consumer);
    const report = JSON.parse(output) as {
      schemaVersion?: number;
      guide?: { example?: { filename?: string; code?: string } };
    };
    const example = report.guide?.example;
    assert(report.schemaVersion === 1 && example && typeof example.code === 'string', `Missing packed guide for ${target}.`);
    assert(example.filename?.endsWith(target === 'react' ? '.tsx' : '.ts'), `Unexpected guide extension for ${target}.`);
    await writeFile(resolve(consumer, `guide-${target}.${target === 'react' ? 'tsx' : 'ts'}`), example.code, 'utf8');
  }
  const kit = await readFile(resolve(root, 'integrations/README.md'), 'utf8');
  const stream = /<!-- packed-stream -->\s*```tsx\r?\n([\s\S]*?)\r?\n```/u.exec(kit)?.[1];
  const rich = /<!-- packed-react-markdown -->\s*```tsx\r?\n([\s\S]*?)\r?\n```/u.exec(kit)?.[1];
  assert(stream && rich, 'Missing AI chat recipes in integrations/README.md');
  await writeFile(resolve(consumer, 'guide-stream.tsx'), stream);
  await writeFile(resolve(consumer, 'guide-rich.tsx'), rich);
  await writeFile(resolve(consumer, 'cases.json'), await readFile(resolve(root, 'integrations/cases.json')));
  await writeFile(resolve(consumer, 'tsconfig.guides.json'), JSON.stringify({
    extends: './tsconfig.json',
    compilerOptions: { noEmit: false, outDir: './compiled-guides' },
    include: ['guide-*.ts', 'guide-*.tsx']
  }));
  await command('pnpm', ['exec', 'tsc', '-p', 'tsconfig.guides.json'], consumer);
  await writeFile(resolve(consumer, 'verify-guides.mjs'), `
import { strict as assert } from 'node:assert';
import { JSDOM } from 'jsdom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarkdownIt from 'markdown-it';
import { Message } from './compiled-guides/guide-react.js';
import { PlainAnswer } from './compiled-guides/guide-stream.js';
import { RichAnswer } from './compiled-guides/guide-rich.js';
import cases from './cases.json' with { type: 'json' };
import { mountBidi } from './compiled-guides/guide-dom.js';
import { renderMessage } from './compiled-guides/guide-html.js';
import { createMessageParser } from './compiled-guides/guide-markdown-it.js';

const renderReact = (component, props) => renderToStaticMarkup(createElement(component, props));
for (const entry of cases) {
  const {source, host, direction, isolate, inline, id} = entry;
  for (const output of [
    renderReact(PlainAnswer, {text: source, done: true, host}),
    renderMessage(source, host),
    createMessageParser(host).render(source),
    renderReact(RichAnswer, {source, host})
  ]) {
    const doc = new JSDOM('<main dir="' + host + '">' + output + '</main>');
    const block = doc.window.document.querySelector('main').firstElementChild;
    assert.equal(block.textContent, source, id);
    assert.equal(block.dir || host, direction, id);
    if (isolate) assert.ok([...block.querySelectorAll('bdi')].some(node =>
      node.dir === inline && node.textContent === isolate), id);
    if (entry.plain) assert.equal(block.querySelector('bdi'), null, id);
    doc.window.close();
  }
}
const separated = 'Hello\\r\\ncontinued\\r\\n\\r\\nسلام دنیا';
const streamed = new JSDOM(renderReact(PlainAnswer, {text: separated, done: true, host: 'ltr'}));
assert.equal(streamed.window.document.body.textContent, separated);
streamed.window.close();
const formatted = new JSDOM(renderReact(RichAnswer, {source: '**React** یک کتابخانه بسیار محبوب است.', host: 'ltr'}));
assert.equal(formatted.window.document.querySelector('p').dir, 'rtl');
assert.equal(formatted.window.document.querySelector('strong').textContent, 'React');
formatted.window.close();

const rtl = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
const mixedLtr = 'The Persian word کتاب means book.';
const ltr = 'Plain English remains unchanged.';
const attack = '<img src=x onerror=alert(1)> سلام';
const parser = createMessageParser();
const defaultParser = new MarkdownIt({ html: false });
const renderers = [
  (text, inheritedDirection) => renderToStaticMarkup(createElement(Message, { text, inheritedDirection })),
  (text, inheritedDirection) => renderMessage(text, inheritedDirection),
  (text, inheritedDirection) => createMessageParser(inheritedDirection).render(text)
];
for (const render of renderers) {
  for (const [text, expected] of [[rtl, 'rtl'], [mixedLtr, 'ltr']]) {
    const dom = new JSDOM(render(text, 'ltr'));
    const block = dom.window.document.body.firstElementChild;
    assert.equal(block.dir, expected);
    assert.equal(block.textContent, text);
    assert.ok(block.querySelector('bdi'));
    dom.window.close();
  }
  assert.doesNotMatch(render(ltr, 'ltr'), /data-bidilens|dir=|<bdi/);
  const inherited = new JSDOM(render(ltr, 'rtl'));
  assert.equal(inherited.window.document.body.firstElementChild.dir, 'ltr');
  inherited.window.close();
  const escaped = new JSDOM(render(attack, 'ltr'));
  assert.equal(escaped.window.document.querySelector('img'), null);
  assert.equal(escaped.window.document.body.firstElementChild.textContent, attack);
  escaped.window.close();
}
const left = new JSDOM(renderers[0](rtl, 'ltr'));
assert.equal(left.window.document.body.firstElementChild.style.textAlign, 'left');
assert.equal(left.window.document.body.firstElementChild.dir, 'rtl');
left.window.close();
assert.equal(parser.render(ltr), defaultParser.render(ltr));
assert.equal(renderMessage(ltr), '<p>' + ltr + '</p>');

for (const text of [rtl, ltr]) {
  const dom = new JSDOM('<main><p style="text-align:left"></p><aside><p></p></aside></main>');
  const document = dom.window.document;
  const root = document.querySelector('main');
  root.firstElementChild.textContent = text;
  document.querySelector('aside p').textContent = ltr;
  const before = root.outerHTML;
  const siblingBefore = document.querySelector('aside').outerHTML;
  const cleanup = mountBidi(root);
  const paragraph = root.firstElementChild;
  assert.equal(paragraph.textContent, text);
  assert.equal(paragraph.style.textAlign, 'left');
  assert.equal(paragraph.dir, text === rtl ? 'rtl' : '');
  assert.equal(document.querySelector('aside').outerHTML, siblingBefore);
  // Bound the asynchronous observation check without assuming a CI scheduler
  // can always deliver the observer/debounce in one fixed delay.
  paragraph.textContent = mixedLtr;
  const deadline = Date.now() + 3000;
  while (paragraph.dir !== 'ltr' && Date.now() < deadline) {
    await new Promise((resolve) => dom.window.setTimeout(resolve, 10));
  }
  assert.equal(paragraph.dir, 'ltr');
  assert.equal(paragraph.textContent, mixedLtr);
  cleanup();
  paragraph.textContent = text;
  assert.equal(root.outerHTML, before);
  const nextCleanup = mountBidi(root);
  const remounted = root.outerHTML;
  cleanup();
  assert.equal(root.outerHTML, remounted);
  nextCleanup();
  assert.equal(root.outerHTML, before);
  dom.window.close();
}
for (const editor of [
  '<main contenteditable="true"><p>سلام React</p></main>',
  '<main><p>سلام <span contenteditable="true">سلام React</span></p></main>',
  '<main><div role="textbox"><p>سلام React</p></div></main>',
  '<div contenteditable="true"><main><p>سلام React</p></main></div>'
]) {
  const dom = new JSDOM(editor);
  const before = dom.window.document.body.innerHTML;
  assert.throws(() => mountBidi(dom.window.document.querySelector('main')), /editor-free/);
  assert.equal(dom.window.document.body.innerHTML, before);
  dom.window.close();
}
console.log('Packed integration guides: 6 compiled; portable fixtures verified; mixed direction, LTR, inherited RTL, escaping, alignment, editing exclusion, updates, and rollback passed.');
`);
  console.log((await command('node', ['verify-guides.mjs'], consumer)).trim());
}

async function verifyConsumer(tarballs: Map<string, string>, consumer: string): Promise<void> {
  const dependencies = Object.fromEntries([...tarballs].map(([name, tarball]) => [name, fileDependency(tarball)]));
  const localPackageOverrides = Object.fromEntries(
    [...tarballs].map(([name, tarball]) => [name, fileDependency(tarball)])
  );
  Object.assign(dependencies, {
    '@playwright/test': '1.62.0',
    '@vue/server-renderer': '3.5.40',
    jsdom: '29.1.1',
    'markdown-it': '15.0.1',
    react: '19.2.8',
    'react-dom': '19.2.8',
    'react-markdown': '10.1.0',
    vue: '3.5.40',
    svelte: '^5.0.0'
  });
  await writeFile(resolve(consumer, 'package.json'), JSON.stringify({
    name: 'bidilens-clean-consumer',
    private: true,
    type: 'module',
    dependencies,
    pnpm: {
      overrides: localPackageOverrides
    },
    devDependencies: {
      '@types/node': '^24.10.0',
      '@types/react': '^19.2.2',
      '@types/react-dom': '^19.2.2',
      typescript: '6.0.3'
    }
  }, null, 2));
  await writeFile(resolve(consumer, 'tsconfig.json'), JSON.stringify({
    compilerOptions: {
      target: 'ES2022',
      lib: ['ES2022', 'DOM'],
      module: 'NodeNext',
      moduleResolution: 'NodeNext',
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      jsx: 'react-jsx',
      types: ['node']
    },
    include: ['index.ts', 'architecture.ts']
  }, null, 2));
  const architecture = await readFile(resolve(root, 'docs/ARCHITECTURE.md'), 'utf8');
  const example = /<!-- packed-core-example -->\r?\n```ts\r?\n([\s\S]+?)\r?\n```/u.exec(architecture)?.[1];
  if (!example) throw new Error('Missing packed core example in docs/ARCHITECTURE.md');
  await writeFile(resolve(consumer, 'architecture.ts'), example);
  await writeFile(resolve(consumer, 'index.ts'), `
import { analyzeBlock, createBidiStream } from '@bidilens/core';
import { applyBidi } from '@bidilens/dom';
import { renderBidiHtml } from '@bidilens/html';
import MarkdownIt from 'markdown-it';
import { analyzeBidiMarkdown, createBidiMarkdownStream, markdownItBidi, rehypeBidi, remarkBidi } from '@bidilens/markdown';
import { expectBidiBlock, expectLogicalSelection, expectTextOrder, expectTokenAtBaseStart } from '@bidilens/playwright';
import { BidiMessage as ReactBidiMessage, useBidiStream as useReactBidiStream } from '@bidilens/react';
import { schemaIds, schemas } from '@bidilens/spec';
import { createBidiMessage, createStreamingBidiMessage } from '@bidilens/svelte';
import { formatTerminalText } from '@bidilens/terminal';
import { BidiMessage as VueBidiMessage, useBidiDirection, useBidiStream as useVueBidiStream } from '@bidilens/vue';
import { BidiMessageElement, defineBidiMessageElement } from '@bidilens/web-component';
import { defineBidiMessageElement as defineAutoBidiMessageElement } from '@bidilens/web-component/auto';
import { defineBidiMessageElement as defineStandaloneBidiMessageElement } from '@bidilens/web-component/standalone';
import { runCli } from '@bidilens/cli';

const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
analyzeBlock(source);
createBidiStream().push(source);
renderBidiHtml(source);
createBidiMessage(source);
createStreamingBidiMessage().push(source);
formatTerminalText(source);
analyzeBidiMarkdown(new MarkdownIt({ html: false }), source);
createBidiMarkdownStream(new MarkdownIt({ html: false })).push(source);
useBidiDirection(source);
void [applyBidi, analyzeBidiMarkdown, createBidiMarkdownStream, markdownItBidi, rehypeBidi, remarkBidi,
  ReactBidiMessage, useReactBidiStream,
  VueBidiMessage, useVueBidiStream, BidiMessageElement, defineBidiMessageElement, defineAutoBidiMessageElement,
  defineStandaloneBidiMessageElement, expectBidiBlock, expectLogicalSelection,
  expectTextOrder, expectTokenAtBaseStart, runCli, schemaIds, schemas];
`);
  await writeFile(resolve(consumer, 'index.mjs'), `
import { strict as assert } from 'node:assert';
import { analyzeBlock, createBidiStream, needsBidiIntervention } from '@bidilens/core';
import { applyBidi } from '@bidilens/dom';
import { renderBidiHtml } from '@bidilens/html';
import MarkdownIt from 'markdown-it';
import { analyzeBidiMarkdown, createBidiMarkdownStream } from '@bidilens/markdown';
import { BidiMessage as ReactBidiMessage } from '@bidilens/react';
import { formatTerminalText } from '@bidilens/terminal';
import { createBidiMessage } from '@bidilens/svelte';
import { schemaIds, schemas } from '@bidilens/spec';
import { BidiMessage as VueBidiMessage } from '@bidilens/vue';
import { JSDOM } from 'jsdom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { get } from 'svelte/store';
import { createSSRApp } from 'vue';
import { renderToString } from '@vue/server-renderer';
assert.equal(typeof (await import('@bidilens/playwright')).expectTextOrder, 'function');
await import('@bidilens/cli');
const source = 'React یک کتابخانه جاوااسکریپت بسیار محبوب است.';
const plainLtr = 'Plain English text stays byte-for-byte unchanged.';
const block = analyzeBlock(source);
assert.equal(block.direction, 'rtl');
assert.equal(block.rawFirstStrong, 'ltr');
assert.equal(analyzeBlock('internalplatform خوب است.', {
  technicalIdentifiers: ['InternalPlatform']
}).direction, 'rtl');
assert.equal(renderBidiHtml(source).blocks[0].direction, 'rtl');
assert.equal(formatTerminalText(source).text, source);
assert.equal(get(createBidiMessage(source)).direction, 'rtl');
assert.equal(needsBidiIntervention(plainLtr), false);
assert.equal(analyzeBlock(plainLtr).isolations.length, 0);
assert.equal(renderBidiHtml(plainLtr).html, '<p>Plain English text stays byte-for-byte unchanged.</p>');
const plainTerminal = formatTerminalText(plainLtr);
assert.equal(plainTerminal.text, plainLtr);
assert.equal(plainTerminal.controlsInserted, false);
assert.equal(get(createBidiMessage(plainLtr)).isolations.length, 0);
const markdown = new MarkdownIt({ html: false });
assert.equal(analyzeBidiMarkdown(markdown, plainLtr).html, markdown.render(plainLtr));
assert.equal(
  renderToStaticMarkup(createElement(ReactBidiMessage, { text: plainLtr })),
  '<article>Plain English text stays byte-for-byte unchanged.</article>'
);
assert.match(
  renderToStaticMarkup(createElement(ReactBidiMessage, { text: source })),
  /^<article dir="rtl"[^>]*>.*<bdi dir="ltr"[^>]*>React<\\/bdi>/u
);
assert.equal(
  await renderToString(createSSRApp(VueBidiMessage, { text: plainLtr })),
  '<p>Plain English text stays byte-for-byte unchanged.</p>'
);
assert.match(
  await renderToString(createSSRApp(VueBidiMessage, { text: source })),
  /^<p dir="rtl"[^>]*>.*<bdi dir="ltr"[^>]*>React<\\/bdi>/u
);
const dom = new JSDOM('<main><p>Plain English text stays byte-for-byte unchanged.</p></main>');
const originalDom = dom.window.document.body.innerHTML;
const domResult = applyBidi(dom.window.document.body);
assert.equal(domResult.annotated, 0);
assert.equal(dom.window.document.body.innerHTML, originalDom);
dom.window.document.body.innerHTML = \`<main><p>\${source}</p></main>\`;
const mixedDomResult = applyBidi(dom.window.document.body);
const mixedParagraph = dom.window.document.querySelector('p');
assert.equal(mixedDomResult.annotated, 1);
assert.equal(mixedParagraph?.dir, 'rtl');
assert.equal(mixedParagraph?.textContent, source);
assert.equal(mixedParagraph?.querySelector('bdi[dir="ltr"]')?.textContent, 'React');
Object.assign(globalThis, {
  HTMLElement: dom.window.HTMLElement,
  customElements: dom.window.customElements,
  document: dom.window.document
});
const webComponent = await import('@bidilens/web-component');
webComponent.defineBidiMessageElement(dom.window.customElements);
const message = dom.window.document.createElement('bidi-message');
message.textContent = plainLtr;
dom.window.document.body.append(message);
assert.equal(message.textContent, plainLtr);
assert.equal(message.hasAttribute('dir'), false);
assert.equal(message.hasAttribute('data-bidilens-block'), false);
const mixedMessage = dom.window.document.createElement('bidi-message');
mixedMessage.textContent = source;
dom.window.document.body.append(mixedMessage);
assert.equal(mixedMessage.getAttribute('dir'), 'rtl');
assert.equal(mixedMessage.textContent, source);
assert.equal(mixedMessage.querySelector('bdi[dir="ltr"]')?.textContent, 'React');
await import('@bidilens/web-component/auto');
await import('@bidilens/web-component/standalone');
assert.equal(schemas.length, 5);
assert.match(schemaIds.blockAnalysis, /block-analysis/);
const stream = createBidiStream();
for (const character of source) stream.push(character);
assert.equal(stream.finish().direction, 'rtl');
const markdownStream = createBidiMarkdownStream(new MarkdownIt({ html: false }));
for (const character of source) markdownStream.push(character);
const markdownFinal = markdownStream.finish();
assert.equal(markdownFinal.document.blocks[0].direction, 'rtl');
assert.match(markdownFinal.document.html, /data-bidilens-block/);
assert.equal(markdownFinal.source, source);
console.log('Clean consumer runtime imports and assertions passed.');
`);

  await command('pnpm', ['install', '--strict-peer-dependencies'], consumer);
  await command('pnpm', ['exec', 'tsc', '--noEmit'], consumer);
  const runtime = await command('node', ['index.mjs'], consumer);
  assert(runtime.includes('passed'), 'Clean consumer runtime probe did not finish.');
  const cliRuntime = await command('pnpm', ['exec', 'bidilens', 'inspect', '--text', 'React یک کتابخانه محبوب است.', '--json'], consumer);
  const cliReport = JSON.parse(cliRuntime) as { analysis?: { direction?: string } };
  assert(cliReport.analysis?.direction === 'rtl', 'Packed bidilens executable did not run or infer the expected direction.');
  await verifyIntegrationGuides(consumer);

  const exampleDirectory = resolve(consumer, 'packed-examples');
  await mkdir(exampleDirectory, { recursive: true });
  for (const [name, tarball] of tarballs) {
    const source = await command('tar', ['-xOf', tarball, 'package/examples/basic.mjs']);
    const filename = `${name.replace('@bidilens/', '')}.mjs`;
    const examplePath = resolve(exampleDirectory, filename);
    await writeFile(examplePath, source, 'utf8');
    await command('node', [examplePath], consumer);
    console.log(`Executed packed example ${name}: examples/basic.mjs`);
  }
}

async function main(): Promise<void> {
  if (!allowDirty) {
    const status = await command('git', ['status', '--porcelain']);
    assert(status.trim() === '', 'Release check requires a clean worktree. Commit reviewed changes or pass --allow-dirty for development only.');
  }
  const rootManifest = JSON.parse(
    await readFile(resolve(root, 'package.json'), 'utf8')
  ) as { version?: unknown };
  assert(
    typeof rootManifest.version === 'string'
      && /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/u.test(rootManifest.version),
    'The root package must declare a valid semantic version.'
  );
  const packages = await packageManifests();
  await validatePackageSources(packages, rootManifest.version);
  await command('pnpm', ['run', 'build']);
  await command('pnpm', ['run', 'action:check']);
  await validateBuiltSizes(packages);

  const temporary = await mkdtemp(join(tmpdir(), 'bidilens-release-check-'));
  try {
    const packDirectory = resolve(temporary, 'packs');
    const consumer = resolve(temporary, 'consumer');
    await mkdir(packDirectory, { recursive: true });
    await mkdir(consumer, { recursive: true });
    const tarballs = new Map<string, string>();
    for (const { manifest } of packages) {
      const before = new Set(await readdir(packDirectory));
      await command('pnpm', ['--filter', manifest.name, 'pack', '--pack-destination', packDirectory]);
      const created = (await readdir(packDirectory)).find((file) => !before.has(file) && file.endsWith('.tgz'));
      assert(created, `${manifest.name}: pnpm pack did not create a tarball.`);
      const tarball = resolve(packDirectory, created);
      await inspectTarball(tarball, manifest);
      tarballs.set(manifest.name, tarball);
      const digest = createHash('sha256').update(await readFile(tarball)).digest('hex');
      console.log(`Verified ${manifest.name}: ${basename(tarball)} sha256=${digest}`);
    }
    await verifyConsumer(tarballs, consumer);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
  console.log(`Release artifacts verified for ${packages.length} packages with a clean TypeScript/runtime/CLI consumer and all packed examples executed.`);
  console.warn('npm publication still requires the protected provenance-capable publish workflow and an explicit human release decision.');
}

await main();
