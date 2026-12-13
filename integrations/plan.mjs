// Run from a reviewed checkout. This tool never loads application code.
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { resolve } from 'node:path';

const routes = [
  ['native', [], null, 'docs/NATIVE_OR_BIDILENS.md', 'Known direction or structured fields. Use native dir and bdi first.'],
  ['markdown-it', ['markdown-it'], 'markdown', 'packages/markdown/README.md', 'Markdown-It 13–15. Register once on the message parser.'],
  ['remark', ['react-markdown', 'remark-parse', 'remark-rehype', 'rehype-stringify', 'unified'], 'markdown', 'packages/markdown/README.md', 'Use the existing remark/rehype pipeline. Check sanitizer ordering.'],
  ['react', ['react', 'react-dom', 'next'], 'react', 'packages/react/README.md', 'React 18/19 plain text. For accumulated text use StreamingBidiMessage.'],
  ['vue', ['vue', 'nuxt'], 'vue', 'packages/vue/README.md', 'Vue 3.5+ plain text.'],
  ['svelte', ['svelte', '@sveltejs/kit'], 'svelte', 'packages/svelte/README.md', 'Svelte 4/5. Render the store’s isolation plan.'],
  ['dom', [], 'dom', 'packages/dom/README.md', 'Only unmanaged, read-only DOM. Disconnect and restore on disposal.'],
  ['html', [], 'html', 'packages/html/README.md', 'Serialize plain text to escaped HTML. Never parse untrusted markup.'],
  ['web-component', [], 'web-component', 'packages/web-component/README.md', 'Custom elements. Register once and update via text.'],
  ['core', [], 'core', 'packages/core/README.md', 'Custom renderer. Use analyzeBlock per display paragraph. Offsets are UTF-16.'],
  ['terminal', [], 'terminal', 'packages/terminal/README.md', 'Test the target terminal. Keep display controls out of storage.'],
  ['android', [], null, 'android/README.md', 'Use the published Android guide for Views or Compose.'],
  ['apple', [], null, 'apple/README.md', 'Source integration. Review marked text and paragraph ownership first.'],
  ['windows', [], null, 'windows/README.md', 'Source integration for .NET/WPF.'],
  ['rust', [], null, 'rust/README.md', 'Source analysis. The host still owns layout and shaping.']
];

const usage = 'node integrations/plan.mjs [--project APP_DIRECTORY] [--target ' +
  routes.map(([id]) => id).join('|') + ']';

async function readManifest(path) {
  // Inspect and read the same open file. Never reopen the path after checking it.
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await open(path, flags);
  try {
    const file = await handle.stat({ bigint: true });
    if (!file.isFile() || file.size > 1048576n) throw new Error();
    if (!constants.O_NOFOLLOW) {
      // Some platforms lack O_NOFOLLOW. Reject links and changed path identities.
      const entry = await lstat(path, { bigint: true });
      if (!entry.isFile() || entry.dev !== file.dev || entry.ino !== file.ino) throw new Error();
    }
    // Bound the read even if a concurrent writer grows the manifest.
    const bytes = Buffer.alloc(Number(file.size) + 1);
    let used = 0;
    while (used < bytes.length) {
      const { bytesRead } = await handle.read(bytes, used, bytes.length - used, used);
      if (!bytesRead) break;
      used += bytesRead;
    }
    if (used !== Number(file.size)) throw new Error();
    return JSON.parse(bytes.toString('utf8', 0, used));
  } finally {
    await handle.close();
  }
}

async function inspect(directory) {
  const manifest = await readManifest(resolve(directory, 'package.json'));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) throw new Error();
  const names = new Set();
  for (const key of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    const section = manifest[key];
    if (section === undefined) continue;
    if (!section || typeof section !== 'object' || Array.isArray(section)) throw new Error();
    for (const name of Object.keys(section)) names.add(name);
  }
  return names;
}

async function run(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  const options = new Map();
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    const value = args[i + 1];
    if (!['--project', '--target'].includes(key) || options.has(key) || !value || value.startsWith('--')) {
      throw new Error();
    }
    options.set(key, value);
  }
  const target = options.get('--target');
  if (target && !routes.some(([id]) => id === target)) throw new Error();
  const directory = options.get('--project');
  const names = directory ? await inspect(directory) : new Set();
  const candidates = routes.map(([id, markers, pkg, guide, scope]) => {
    const adapter = pkg ? '@bidilens/' + pkg : null;
    const declared = Boolean(adapter && names.has(adapter));
    const signals = markers.filter(name => names.has(name));
    return { id, adapter, guide, scope, declared, signals };
  });
  const matches = candidates.filter(row => row.signals.length || (row.declared &&
    (row.adapter !== '@bidilens/markdown' || !candidates.some(c => c.adapter === row.adapter && c.signals.length))));
  const selected = target ? candidates.filter(row => row.id === target)
    : directory && matches.length ? [candidates[0], ...matches] : candidates;
  console.log(JSON.stringify({
    schemaVersion: 1, readOnly: true, inspectedManifest: Boolean(directory),
    candidates: selected,
    checks: ['integrations/cases.json', 'integrations/browser.mjs'],
    next: [
      'Confirm the component that renders the failing block. Dependency names alone cannot identify it.',
      'Choose one route per boundary. Prefer the Markdown pipeline for parsed content, even inside a framework.',
      'Check peer versions and the host runtime before adding packages. Browser and native hosts can use the fixtures alone.',
      'Record the failure, test the smallest scoped fix and verify rollback. See AGENTS.md.'
    ]
  }, null, 2));
}

run(process.argv.slice(2)).catch(() => {
  console.error(usage + '\nCheck arguments and the selected app’s regular package.json file (up to 1 MiB).');
  process.exitCode = 2;
});
