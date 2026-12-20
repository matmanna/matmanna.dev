// Append ?v=<content hash> to local asset URLs in built pages. Assets are
// served with year-long immutable caching, so a file changed in place would
// otherwise stay stale in browsers and at the edge.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ATTR_RE = /(\s(?:src|href|data-src|data-near|poster)=")(\/[^"?#]+\.(?:webp|avif|png|jpe?g|gif|svg|ico|mp4|webm|css|js|woff2?))(?:\?[^"#]*)?(#[^"]*)?"/g;
const SRCSET_RE = /(\ssrcset=")([^"]+)"/g;
const URL_RE = /url\(\s*(['"]?)(\/[^'")?#]+\.(?:webp|avif|png|jpe?g|gif|svg|woff2?))(?:\?[^'")#]*)?\1\s*\)/g;

function run({ siteDir }) {
  const cache = new Map();
  const hashOf = (url) => {
    if (cache.has(url)) return cache.get(url);
    const file = path.join(siteDir, decodeURI(url));
    let h = null;
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      h = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
    }
    cache.set(url, h);
    return h;
  };
  const withHash = (url) => {
    const h = hashOf(url);
    return h ? `${url}?v=${h}` : url;
  };

  let pages = 0;
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { if (name !== 'assets') walk(p); continue; }
      if (!name.endsWith('.html')) continue;
      const html = fs.readFileSync(p, 'utf8');
      const out = html
        .replace(ATTR_RE, (all, pre, url, frag) => `${pre}${withHash(url)}${frag || ''}"`)
        .replace(SRCSET_RE, (all, pre, list) => `${pre}${list.replace(/(^|,\s*)(\/[^\s?,]+)(\?[^\s,]*)?/g, (m, sep, url) => sep + withHash(url))}"`)
        .replace(URL_RE, (all, q, url) => `url(${q}${withHash(url)}${q})`);
      if (out !== html) { fs.writeFileSync(p, out); pages++; }
    }
  };
  walk(siteDir);
  console.log(`Hashed asset URLs on ${pages} pages`);
}

module.exports = { run };
