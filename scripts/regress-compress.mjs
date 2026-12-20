// Regression harness for the post-build compressor.
//
// Builds the site once, then makes two copies: a baseline with
// POSTBUILD_NO_MINIFY=1 (no class, CSS or script rewriting) and a candidate
// with the full post-build. Every page is loaded in headless Chrome in each
// theme, and every element's computed style (plus ::before and ::after, minus
// custom properties, which are renamed on purpose) and
// box must be identical between the two. Script errors that only the
// candidate throws also fail, and so does any element, window or document
// that ends up with different event listeners. Chrome runs with a mouse-type
// pointer, so hover-only code paths run. Values are compared after folding
// equivalent spellings (0% vs 0px positions, `to right` vs 90deg, decimals
// past two places), since CSS minification may rewrite them. Also prints brotli sizes per page.
//
// Usage: node scripts/regress-compress.mjs [--no-build] [--only path,path] [--themes light,dark,mocha]
// Needs Chrome; set CHROME to its path if it isn't google-chrome-stable on PATH.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const WORK = path.join(ROOT, '.cache', 'regress');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const NO_BUILD = args.includes('--no-build');
const ONLY = opt('--only', '').split(',').filter(Boolean);
const THEMES = opt('--themes', 'light,dark,mocha').split(',');
const CHROME = process.env.CHROME || 'google-chrome-stable';

function run(cmd, argv, cwd, env = {}) {
  const r = spawnSync(cmd, argv, { cwd, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env } });
  if (r.status) throw new Error(`${cmd} ${argv.join(' ')} failed`);
  return r.stdout.toString();
}

function build() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(WORK, { recursive: true });
  run('bundle', ['exec', 'jekyll', 'build', '-q', '-d', path.join(WORK, 'raw')], ROOT, { JEKYLL_ENV: 'production' });
  for (const [name, env] of [['base', { POSTBUILD_NO_MINIFY: '1' }], ['cand', {}]]) {
    const dir = path.join(WORK, name);
    fs.mkdirSync(dir);
    fs.cpSync(path.join(WORK, 'raw'), path.join(dir, '_site'), { recursive: true });
    run(process.execPath, [path.join(ROOT, 'scripts/post-build.js')], dir, { ...env, SITE_CHECK_WARN_ONLY: '1' });
  }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.json': 'application/json', '.mp4': 'video/mp4', '.woff2': 'font/woff2' };

function serve(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let f = path.join(dir, p);
      if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
      if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
      if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port }));
  });
}

function pages(dir) {
  const out = [];
  const walk = (d) => {
    for (const n of fs.readdirSync(d)) {
      const p = path.join(d, n);
      if (fs.statSync(p).isDirectory()) { if (!['assets', 'android', 'node_modules'].includes(n)) walk(p); }
      else if (n.endsWith('.html')) out.push('/' + path.relative(dir, p).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

// runs before any page script: fixed randomness, no animation frames, a chosen theme
const PRELUDE = (theme) => `
  (() => {
    let s = 42;
    Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    window.requestAnimationFrame = () => 0;
    try { localStorage.theme = ${JSON.stringify(theme)}; } catch (e) {}
  })();
`;

const NORM_SRC = String.raw`const norm = (k, v) => { v = v.replace(/(-?\d+\.\d+)/g, (n) => String(Math.round(parseFloat(n) * 100) / 100)).replace(/\bto right\b/g, '90deg').replace(/\bto left\b/g, '270deg').replace(/\bto bottom\b/g, '180deg').replace(/\bto top\b/g, '0deg'); if (/^((background|mask|-webkit-mask)-position|transform-origin|perspective-origin)/.test(k)) v = v.replace(/(^|[\s,])0%(?=[\s,]|$)/g, (m, a) => a + '0px'); return v; };`;

// collected inside the page: one entry per element, in document order
const COLLECT = `(() => {
  ${NORM_SRC}
  const els = [...document.querySelectorAll('body *')].filter((e) => !e.closest('svg[style*="display:none"], svg[style*="display: none"]') || e.matches('svg[style*="display:none"], svg[style*="display: none"]'));
  const ser = (cs) => { let o = ''; for (let i = 0; i < cs.length; i++) { const k = cs[i]; if (k.startsWith('--')) continue; o += k + ':' + norm(k, cs.getPropertyValue(k)) + ';'; } return o; };
  const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  window.__regress = els;
  return els.map((e) => {
    const r = e.getBoundingClientRect();
    const box = [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 2) / 2).join(',');
    const on = Object.keys(getEventListeners(e)).sort().join(',');
    return e.tagName + '|' + box + '|' + on + '|' + hash(ser(getComputedStyle(e)) + ser(getComputedStyle(e, '::before')) + ser(getComputedStyle(e, '::after')));
  }).concat(['window|' + Object.keys(getEventListeners(window)).sort().join(','), 'document|' + Object.keys(getEventListeners(document)).sort().join(',')]);
})()`;

const DETAIL = (i) => `(() => {
  ${NORM_SRC}
  const e = window.__regress[${i}];
  const out = {};
  for (const pseudo of ['', '::before', '::after']) {
    const cs = getComputedStyle(e, pseudo || null);
    for (let k = 0; k < cs.length; k++) if (!cs[k].startsWith('--')) out[pseudo + cs[k]] = norm(cs[k], cs.getPropertyValue(cs[k]));
  }
  const r = e.getBoundingClientRect();
  out.__box = [r.x, r.y, r.width, r.height].map((v) => Math.round(v)).join(',');
  out.__path = (() => { const p = []; let n = e; while (n && n !== document.body && p.length < 5) { p.unshift(n.tagName.toLowerCase() + (n.id ? '#' + n.id : '')); n = n.parentElement; } return p.join(' > '); })();
  return out;
})()`;

async function chrome() {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'regress-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--window-size=1440,900', '--hide-scrollbars', '--force-device-scale-factor=1', '--blink-settings=primaryPointerType=4,availablePointerTypes=4,primaryHoverType=2,availableHoverTypes=2', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/ws:\/\/[^\s]+/); if (m) resolve(m[0]); });
    setTimeout(() => reject(new Error('chrome did not start')), 15000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const { res, rej } = pending.get(d.id); pending.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
    else for (const l of listeners) l(d);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { send, listeners, close: () => { try { ws.close(); } catch {} proc.kill('SIGKILL'); setTimeout(() => fs.rmSync(prof, { recursive: true, force: true }), 500); } };
}

async function snapshot(cdp, url, theme) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const onEvent = (d) => {
    if (d.sessionId !== sessionId) return;
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description?.split('\n')[0] || d.params.exceptionDetails.text);
  };
  cdp.listeners.add(onEvent);
  await s('Runtime.enable');
  await s('Page.enable');
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: PRELUDE(theme) });
  await s('Page.navigate', { url });
  for (let i = 0; i < 100; i++) {
    const r = await s('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true });
    if (r.result.value === 'complete') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  await s('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 400)))', awaitPromise: true });
  const r = await s('Runtime.evaluate', { expression: COLLECT, returnByValue: true, includeCommandLineAPI: true });
  return { list: r.result.value || [], errors, detail: async (i) => (await s('Runtime.evaluate', { expression: DETAIL(i), returnByValue: true })).result.value, close: async () => { cdp.listeners.delete(onEvent); await cdp.send('Target.closeTarget', { targetId }); } };
}

const br = (f) => zlib.brotliCompressSync(fs.readFileSync(f), { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }).length;

async function main() {
  if (!NO_BUILD) build();
  const baseDir = path.join(WORK, 'base', '_site');
  const candDir = path.join(WORK, 'cand', '_site');
  const list = ONLY.length ? ONLY : pages(baseDir);
  const [b, c] = await Promise.all([serve(baseDir), serve(candDir)]);
  const cdp = await chrome();
  let failures = 0;
  let sizeBase = 0;
  let sizeCand = 0;
  try {
    for (const page of list) {
      sizeBase += br(path.join(baseDir, page));
      sizeCand += br(path.join(candDir, page));
      for (const theme of THEMES) {
        const A = await snapshot(cdp, `http://127.0.0.1:${b.port}${page}`, theme);
        const B = await snapshot(cdp, `http://127.0.0.1:${c.port}${page}`, theme);
        const problems = [];
        const newErrors = B.errors.filter((e) => !A.errors.includes(e));
        if (newErrors.length) problems.push(`script errors only after compression: ${newErrors.join(' | ')}`);
        if (A.list.length !== B.list.length) problems.push(`element count ${A.list.length} -> ${B.list.length}`);
        const n = Math.min(A.list.length, B.list.length);
        const diffs = [];
        for (let i = 0; i < n; i++) if (A.list[i] !== B.list[i]) diffs.push(i);
        if (diffs.length) {
          problems.push(`${diffs.length} element(s) render differently`);
          for (const i of diffs.slice(0, 3)) {
            if (A.list[i].split('|')[2] !== B.list[i].split('|')[2] || i >= A.list.length - 2) { problems.push(`  ${A.list[i].split('|')[0]} #${i}: event listeners ${JSON.stringify(A.list[i].split('|')[2])} -> ${JSON.stringify(B.list[i].split('|')[2])}`); continue; }
            const [da, db] = await Promise.all([A.detail(i), B.detail(i)]);
            const keys = Object.keys({ ...da, ...db }).filter((k) => da[k] !== db[k] && k !== '__path');
            problems.push(`  ${da.__path}: ` + keys.slice(0, 6).map((k) => `${k} ${JSON.stringify(da[k])} -> ${JSON.stringify(db[k])}`).join('; '));
          }
        }
        await A.close();
        await B.close();
        if (problems.length) {
          failures++;
          console.log(`FAIL ${page} [${theme}]`);
          for (const p of problems) console.log('  ' + p);
        } else {
          console.log(`ok   ${page} [${theme}] ${A.list.length} elements`);
        }
      }
    }
  } finally {
    cdp.close();
    b.srv.close();
    c.srv.close();
  }
  console.log(`\nbrotli-4 HTML total: baseline ${(sizeBase / 1024).toFixed(1)} KB, compressed ${(sizeCand / 1024).toFixed(1)} KB (${list.length} pages)`);
  console.log(failures ? `${failures} page/theme combination(s) differ` : 'all pages render identically after compression');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
