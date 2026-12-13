import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('./plan.mjs', import.meta.url));
const plan = (...args) => spawnSync(process.execPath, [file, ...args], { encoding: 'utf8' });
function project(t, content) {
  const app = mkdtempSync(join(tmpdir(), 'bidi app '));
  t.after(() => rmSync(app, { force: true, recursive: true }));
  writeFileSync(join(app, 'package.json'), content);
  return app;
}
test('the manifest reader returns only known signals without running host code', t => {
  const content = JSON.stringify({
    name: 'PRIVATE', scripts: { preinstall: 'PRIVATE' },
    dependencies: { 'react-markdown': 'PRIVATE', react: 'PRIVATE', 'private-module': '*' },
    peerDependencies: { '@bidilens/react': '*' }
  });
  const app = project(t, content);
  const run = plan('--project', app);
  assert.equal(run.status, 0);
  assert.doesNotMatch(run.stdout + run.stderr, /private/iu);
  const report = JSON.parse(run.stdout);
  assert.equal(report.readOnly, true);
  assert.deepEqual(report.candidates.map(c => c.id), ['native', 'remark', 'react']);
  assert.equal(report.candidates[2].declared, true);
  assert.deepEqual(readdirSync(app), ['package.json']);
  assert.equal(readFileSync(join(app, 'package.json'), 'utf8'), content);
});
test('all routes and kit files resolve from the checkout', () => {
  const report = JSON.parse(plan().stdout);
  assert.equal(new Set(report.candidates.map(c => c.id)).size, 15);
  for (const path of [...report.checks, ...report.candidates.map(c => c.guide)]) {
    assert.ok(existsSync(new URL('../' + path, import.meta.url)), path);
  }
  const explicit = JSON.parse(plan('--target', 'android').stdout);
  assert.equal(explicit.inspectedManifest, false);
  assert.deepEqual(explicit.candidates.map(c => c.id), ['android']);
});
test('malformed manifests, invalid switches and terminal controls fail without echo', t => {
  const app = project(t, '{"PRIVATE":');
  for (const args of [['--project', app], ['--target'], ['--target', '\x1b[31mPRIVATE'],
    ['--target', 'core', '--target', 'dom'], ['--fix']]) {
    const result = plan(...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.ok(!result.stderr.includes('PRIVATE') && !result.stderr.includes('\x1b'));
  }
});
test('accepts a 1 MiB manifest and refuses larger files and directories', t => {
  const limit = 1024 * 1024;
  const content = '{"dependencies":{"react":"*"}}'.padEnd(limit);
  const app = project(t, content);
  const path = join(app, 'package.json');
  assert.equal(plan('--project', app).status, 0);
  writeFileSync(path, content + ' ');
  assert.equal(plan('--project', app).status, 2);
  rmSync(path);
  mkdirSync(path);
  assert.equal(plan('--project', app).status, 2);
});
test('refuses a linked package.json even when the target is valid', t => {
  const app = project(t, '{}');
  const path = join(app, 'package.json');
  const target = join(app, 'manifest.json');
  writeFileSync(target, '{"dependencies":{"react":"*"}}');
  rmSync(path);
  try {
    symlinkSync(target, path, 'file');
  } catch (error) {
    if (process.platform === 'win32' && error.code === 'EPERM') return t.skip('File symlinks require Windows privileges');
    throw error;
  }
  const run = plan('--project', app);
  assert.equal(run.status, 2);
  assert.equal(run.stdout, '');
  assert.ok(!run.stderr.includes(target));
});
test('fixtures carry unique IDs, one exact inline target and explicit test expectations', () => {
  const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
  assert.equal(new Set(cases.map(row => row.id)).size, cases.length);
  assert.ok(cases.length >= 11);
  for (const row of cases) {
    assert.ok(['ltr','rtl'].includes(row.host) && ['ltr','rtl'].includes(row.direction));
    assert.ok(row.source.length > 0);
    if (row.isolate) {
      assert.equal(row.source.split(row.isolate).length, 2);
      assert.ok(['ltr','rtl'].includes(row.inline));
    }
    if (row.geometry) assert.equal(row.inline, 'ltr');
  }
});
