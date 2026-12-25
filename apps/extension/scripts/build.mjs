// Builds the extension for Chromium browsers and for Firefox:
//   dist/chrome, dist/firefox          folders that a browser can load
//   dist/bidilens-<browser>-<version>.zip   files for the extension stores
import { build } from 'esbuild';
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZip } from './zip.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');
const { version } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const domains = JSON.parse(await readFile(join(root, 'google-domains.json'), 'utf8'));
const iconSizes = [16, 32, 48, 128];
const icons = Object.fromEntries(iconSizes.map((size) => [size, `icons/icon-${size}.png`]));

const shared = {
  manifest_version: 3,
  name: 'BidiLens: RTL text fix for Google Search',
  short_name: 'BidiLens',
  version,
  description: 'Lays out Persian, Arabic, Hebrew and Urdu text on Google Search and AI Mode from right to left. English stays as it is.',
  homepage_url: 'https://github.com/CodeinScrubs/BidiLens',
  icons,
  action: { default_title: 'BidiLens', default_popup: 'popup.html', default_icon: icons },
  permissions: ['storage'],
  content_scripts: [{
    // The start page and the result pages, which include AI Mode.
    matches: domains.flatMap((domain) => ['/', '/?*', '/webhp*', '/search*'].map((path) => `https://www.${domain}${path}`)),
    js: ['content.js'],
    css: ['page.css'],
    run_at: 'document_start'
  }]
};

const manifests = {
  chrome: { ...shared, minimum_chrome_version: '123' },
  firefox: {
    ...shared,
    browser_specific_settings: {
      gecko: {
        id: 'google-search@bidilens',
        strict_min_version: '142.0',
        data_collection_permissions: { required: ['none'] }
      }
    }
  }
};

const options = { bundle: true, minify: false, legalComments: 'inline', target: ['chrome123', 'firefox140'], logLevel: 'warning' };

await rm(dist, { recursive: true, force: true });
for (const [browser, manifest] of Object.entries(manifests)) {
  const output = join(dist, browser);
  await mkdir(join(output, 'icons'), { recursive: true });
  await build({ ...options, entryPoints: [join(root, 'src/content.ts')], format: 'iife', outfile: join(output, 'content.js') });
  await build({ ...options, entryPoints: [join(root, 'src/popup.ts')], format: 'esm', outfile: join(output, 'popup.js') });
  await writeFile(join(output, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const name of ['page.css', 'popup.css', 'popup.html']) await copyFile(join(root, 'src', name), join(output, name));
  for (const size of iconSizes) await copyFile(join(root, icons[size]), join(output, icons[size]));
  await copyFile(join(root, '../../LICENSE'), join(output, 'LICENSE'));
  await copyFile(join(root, '../../packages/core/THIRD_PARTY_NOTICES.md'), join(output, 'THIRD_PARTY_NOTICES.md'));

  const names = ['manifest.json', 'content.js', 'page.css', 'popup.html', 'popup.css', 'popup.js',
    ...Object.values(icons), 'LICENSE', 'THIRD_PARTY_NOTICES.md'];
  const files = await Promise.all(names.map(async (name) => ({ name, data: await readFile(join(output, name)) })));
  await writeFile(join(dist, `bidilens-${browser}-${version}.zip`), createZip(files));
}
console.log(`Built the extension ${version} for ${Object.keys(manifests).join(' and ')} in ${dist}`);
