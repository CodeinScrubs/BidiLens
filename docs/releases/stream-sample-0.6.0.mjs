// Run inside a clean consumer with all three npm packages installed.
// node --expose-gc stream-sample-0.6.0.mjs
import assert from 'node:assert/strict';
import { cpus, platform, release } from 'node:os';
import { performance } from 'node:perf_hooks';
import { createBidiStream, detectDirection } from '@bidilens/core';
import { createBidiMarkdownStream } from '@bidilens/markdown';
import MarkdownIt from 'markdown-it';

const sample = 'React یک کتابخانه جاوااسکریپت محبوب است. The API path is src/server/index.ts. سلام دنیا.\n';
const repeated = n => sample.repeat(Math.ceil(n / sample.length)).slice(0,n);
const cases = [
  ['core', repeated(100000), 100],
  ['markdown', repeated(20000), 50],
  ['math-open', 'مقدار \\[' + 'x + 1 '.repeat(128), 1],
  ['math-open', 'مقدار \\[' + 'x + 1 '.repeat(128), 64]
];
function trial([kind, text, chunk]) {
  global.gc?.();
  const before = process.memoryUsage().rss;
  let peak = before;
  const rich = kind === 'markdown';
  const session = rich ? createBidiMarkdownStream(new MarkdownIt({html:false})) : createBidiStream();
  const updates = [];
  for (let i = 0; i < text.length; i += chunk) {
    const part = text.slice(i, i + chunk);
    const start = performance.now();
    session.push(part);
    if (rich) session.getUpdate();
    updates.push(performance.now() - start);
    peak = Math.max(peak, process.memoryUsage.rss());
  }
  const start = performance.now();
  const result = session.finish();
  const finish = performance.now() - start;
  peak = Math.max(peak, process.memoryUsage.rss());
  if (rich) assert.equal(result.document.source, text);
  else {
    assert.equal(result.text, text);
    assert.equal(result.direction, detectDirection(text, {fallback:'ltr'}));
  }
  const first = updates[0];
  updates.sort((a,b)=>a-b);
  return {firstMs:first, p95Ms:updates[Math.ceil(updates.length*.95)-1], worstMs:updates.at(-1),
    finishMs:finish, sumMs:updates.reduce((a,b)=>a+b,finish), sampledRssIncreaseMiB:(peak-before)/1048576};
}
// Run one cold workload per fresh process. maxRSS is the OS high-water
// mark in KiB, including Node startup and module imports, not JS heap.
if (process.argv[2] === '--peak') {
  const entry = cases.find(([name]) => name === process.argv[3]);
  assert.ok(entry && ['core', 'markdown'].includes(entry[0]), 'Use --peak core or --peak markdown');
  const baselineKiB = process.resourceUsage().maxRSS;
  const stats = trial(entry);
  const peakKiB = process.resourceUsage().maxRSS;
  assert.ok(peakKiB > 0 && peakKiB >= baselineKiB, 'OS peak RSS unavailable');
  console.log(JSON.stringify({kind:entry[0], units:entry[1].length, node:process.version,
    baselineMiB:baselineKiB/1024, peakMiB:peakKiB/1024, ...stats}));
} else {
  runSamples();
}

function runSamples() {
  const results = [];
  for (const entry of cases) {
    trial(entry);
    const runs = Array.from({length:3},()=>trial(entry));
    results.push({kind:entry[0],units:entry[1].length,chunk:entry[2],runs,
      median:Object.fromEntries(Object.keys(runs[0]).map(key=>[key,runs.map(row=>row[key]).sort((a,b)=>a-b)[1]]))});
  }
  console.log(JSON.stringify({node:process.version,platform:platform(),os:release(),cpu:cpus()[0].model,results},null,2));
}
