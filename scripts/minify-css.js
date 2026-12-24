// Minify every inline <style> block with lightningcss, after class renaming
// and combining. No browser targets are set, so nothing gets prefixed or
// lowered; it only drops whitespace, comments and redundant syntax.
const fs = require('fs');
const path = require('path');
const { transform } = require('lightningcss');

function run({ siteDir }) {
  let before = 0;
  let after = 0;
  let failed = 0;
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { if (name !== 'assets') walk(p); continue; }
      if (!name.endsWith('.html')) continue;
      const html = fs.readFileSync(p, 'utf8');
      const out = html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, open, css, close) => {
        try {
          const code = transform({ filename: 'inline.css', code: Buffer.from(css), minify: true, errorRecovery: false }).code.toString();
          before += css.length;
          after += code.length;
          return open + code + close;
        } catch {
          failed++;
          return m;
        }
      });
      if (out !== html) fs.writeFileSync(p, out);
    }
  };
  walk(siteDir);
  console.log(`Minified inline CSS: ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB${failed ? `, ${failed} block(s) left as-is` : ''}`);
}

module.exports = { run };
