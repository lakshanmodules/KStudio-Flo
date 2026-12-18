// Headless harness: serves the module over HTTP, drives system Chrome over CDP,
// runs a pipeline on a fixture, and lets the page POST the files it wrote back
// into out/. No dependencies: Node 22 has http, fetch and WebSocket built in.

import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = 8123;
const CDP_PORT = 9333;
const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const fixture = '/' + (args[0] || 'fixtures/shaky-audio.mp4');
const optsJson = args[1] || '{}';
const exprFile = process.env.EXPR_FILE || null;

mkdirSync(ROOT + 'out', { recursive: true });

const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.json': 'application/json', '.mp4': 'video/mp4', '.jpg': 'image/jpeg',
  '.png': 'image/png', '.wasm': 'application/wasm', '.css': 'text/css',
};

const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (req.method === 'POST' && url.startsWith('/__save/')) {
    const name = url.slice('/__save/'.length);
    const dest = path.join(ROOT, 'out', name);
    mkdirSync(path.dirname(dest), { recursive: true });
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      writeFileSync(dest, Buffer.concat(chunks));
      res.end('ok');
    });
    return;
  }
  const file = path.join(ROOT, url);
  if (!existsSync(file)) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  res.setHeader('content-type', MIME[path.extname(file)] || 'application/octet-stream');
  if (process.env.COOP === '1') {
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  }
  res.end(readFileSync(file));
});
server.listen(PORT, '127.0.0.1');

const chrome = spawn('google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
  '--autoplay-policy=no-user-gesture-required',
  '--remote-debugging-port=' + CDP_PORT,
  '--user-data-dir=/tmp/chr-media-' + Date.now(),
  'about:blank',
], { stdio: 'ignore' });

let ws;
let msgId = 0;
const pending = new Map();

function send(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

function cleanup(code) {
  try { ws && ws.close(); } catch {}
  try { chrome.kill('SIGKILL'); } catch {}
  try { server.close(); } catch {}
  process.exit(code);
}

try {
  let version = null;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + CDP_PORT + '/json/version');
      version = await r.json();
      break;
    } catch {
      await sleep(250);
    }
  }
  if (!version) throw new Error('chrome did not start');
  console.log('browser:', version.Browser);

  const pageUrl = 'http://127.0.0.1:' + PORT + '/harness/index.html';
  const created = await fetch(
    'http://127.0.0.1:' + CDP_PORT + '/json/new?' + encodeURIComponent(pageUrl),
    { method: 'PUT' },
  ).then((r) => r.json());

  ws = new WebSocket(created.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', rej, { once: true });
  });
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  });

  await send('Runtime.enable');
  await send('Page.enable');

  let ready = false;
  for (let i = 0; i < 100; i++) {
    const r = await send('Runtime.evaluate', {
      expression: 'window.harnessReady === true',
      returnByValue: true,
    });
    if (r.result && r.result.value === true) { ready = true; break; }
    await sleep(250);
  }
  if (!ready) throw new Error('harness page never became ready');

  const expr = exprFile
    ? readFileSync(exprFile, 'utf8')
    : 'window.runStabilise(' + JSON.stringify(fixture) + ', ' + optsJson + ')';

  const t0 = Date.now();
  const res = await send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true,
    timeout: 600000,
  });
  if (res.exceptionDetails) {
    throw new Error('page threw: ' + JSON.stringify(res.exceptionDetails.exception || res.exceptionDetails).slice(0, 800));
  }
  const value = res.result.value;
  console.log(JSON.stringify({ fixture, wallMs: Date.now() - t0, result: value }, null, 2));
  cleanup(0);
} catch (e) {
  console.error('FAILED:', e.message);
  cleanup(1);
}
