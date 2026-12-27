// Every browser-code test, four runs side by side: node tests/js.all.mjs
import { spawn } from 'node:child_process';

const all = await Promise.all([1, 2, 3, 4].map((n) => new Promise((done) => {
  const run = spawn(process.execPath, [new URL('./js.test.mjs', import.meta.url).pathname], { env: { ...process.env, JS_SHARD: `${n}/4` } });
  let out = '';
  run.stdout.on('data', (d) => { out += d; });
  run.stderr.on('data', (d) => { out += d; });
  run.on('close', (code) => done({ out, code }));
})));
console.log(all.map((r) => r.out.trim()).join('\n'));
const sum = (word) => all.reduce((n, r) => n + Number(r.out.match(new RegExp(`(\\d+) ${word}`))?.[1] || 0), 0);
console.log(`\nAll: ${sum('passed')} passed, ${sum('failed')} failed`);
process.exit(all.some((r) => r.code) ? 1 : 0);
