// Node test for the engine gate: no browser needed. Asserts that the browser
// build never offers a desktop engine as ready, that every absent engine carries
// a reason, and that the mount contract builds the right URLs.
import assert from 'node:assert';
import { resolveTool, createModule, ENGINES } from '../src/core/engines.js';

const browserCaps = { webcodecs: true, webgpu: false, webgpuReason: 'no adapter', h264Encode: true, vp9Encode: true, opusEncode: true, threads: false, cores: 1 };
let checks = 0;
const ok = (cond, msg) => { checks++; assert.ok(cond, msg); };

for (const tool of ['stabilise', 'upscale', 'proxy']) {
  const web = resolveTool(tool, { build: 'browser', caps: browserCaps });
  const desk = resolveTool(tool, { build: 'desktop' });
  ok(web.length > 0, tool + ': browser list empty');
  ok(desk.length > 0, tool + ': desktop list empty');
  for (const e of web) {
    ok(e.reason === null || typeof e.reason === 'string', tool + ': reason type');
    if (e.status !== 'ready') ok(!!e.reason, tool + ' / ' + e.id + ': absent without a reason');
    if (ENGINES[e.id].runs === 'desktop') ok(e.status !== 'ready', tool + ': desktop engine offered as ready in the browser build');
  }
  for (const e of desk) {
    if (e.status !== 'ready') ok(!!e.reason, tool + ' / ' + e.id + ': unverified without a reason');
  }
}

const webUpscale = resolveTool('upscale', { build: 'browser', caps: browserCaps });
const gpu = webUpscale.find((e) => e.id === 'webgpu');
ok(gpu.status === 'absent' && gpu.reason === 'no adapter', 'webgpu should be absent with the adapter reason');
const thr = webUpscale.find((e) => e.id === 'threads');
ok(thr.status === 'absent' && /one core/.test(thr.reason), 'threads should name the one-core reason');

const webStab = resolveTool('stabilise', { build: 'browser', caps: browserCaps });
ok(webStab.find((e) => e.id === 'png').status === 'ready', 'PNG lossless output must be ready in the browser build');
ok(webStab.find((e) => e.id === 'vidstab').status === 'absent', 'vid.stab must be absent in the browser build');

const mod = createModule({ basePath: '/media/' });
ok(mod.urlFor('stabilise') === '/media/#/stabilise', 'urlFor stabilise, got ' + mod.urlFor('stabilise'));
ok(mod.urlFor('nonsense') === '/media/#/stabilise', 'unknown route falls back to the first route');
ok(mod.urlFor('#/upscale') === '/media/#/upscale', 'leading hash and slash are stripped');

const desktop = createModule({ basePath: '/', build: 'desktop' });
ok(desktop.urlFor('proxy') === '/#/proxy', 'desktop url');

console.log(JSON.stringify({ checks, passed: true }));
