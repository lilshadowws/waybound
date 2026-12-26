// The app on this computer, for the tests in a real browser and for trying things out:
//   node tests/browser/server.mjs 8000        then open http://localhost:8000/
// The page may also talk to the test services of tests/supabase/up.sh. The published one must not: its rules stand in index.html.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
export const playwright = () => { try { return require('playwright'); } catch { return require(path.join(execSync('npm root -g').toString().trim(), 'playwright')); } };
export const LOCAL = 'http://127.0.0.1:54321';
const root = path.resolve(import.meta.dirname, '../..');
const TYPE = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/json', wasm: 'application/wasm' };

// first: sees every request before it is answered; returns true when it has answered (or wants no answer) itself
export async function serve({ port = 0, headers = {}, first = () => false } = {}) {
  const server = http.createServer((q, s) => {
    const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (first(q, s, f)) return;
    if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] || 'application/octet-stream', ...headers });
    if (f === path.join(root, 'index.html')) s.end(fs.readFileSync(f, 'utf8').replace("connect-src 'self'", `$& ${LOCAL} ${LOCAL.replace('http', 'ws')}`));
    else fs.createReadStream(f).pipe(s);
  }).listen(port, 'localhost'); // for this computer only
  await new Promise((ok) => server.once('listening', ok));
  return { server, home: `http://localhost:${server.address().port}/` };
}

// Script errors, and everything the rules in index.html refused
export function listen(page, errors) {
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
}

if (process.argv[1] === import.meta.filename) console.log('Waybound runs at', (await serve({ port: Number(process.argv[2]) || 8000 })).home);
