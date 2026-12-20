// Replace <use href="/assets/icons/fa-sprite.svg#id"> with references to a
// hidden <svg> that holds only the symbols the page uses, so pages don't
// download the whole sprite.
const fs = require('fs');
const path = require('path');

function run({ siteDir }) {
  const spritePath = path.join(siteDir, 'assets/icons/fa-sprite.svg');
  if (!fs.existsSync(spritePath)) return;
  const sprite = fs.readFileSync(spritePath, 'utf8');
  const symbols = new Map();
  for (const m of sprite.matchAll(/<symbol\b[^>]*\bid="([^"]+)"[^>]*>[\s\S]*?<\/symbol>/g)) symbols.set(m[1], m[0]);

  const useRe = /(<use\b[^>]*?\b(?:xlink:)?href=")[^"#]*fa-sprite\.svg[^"#]*#([^"]+)(")/g;
  let pages = 0;
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const p = path.join(dir, name);
      if (fs.statSync(p).isDirectory()) { if (name !== 'assets') walk(p); continue; }
      if (!name.endsWith('.html')) continue;
      const html = fs.readFileSync(p, 'utf8');
      const used = new Set();
      let out = html.replace(useRe, (all, pre, id, post) => {
        if (!symbols.has(id)) return all;
        used.add(id);
        return pre + '#' + id + post;
      });
      if (!used.size) continue;
      // templates in inline scripts build icons as strings; they need the symbols too
      for (const m of out.matchAll(/fa-sprite\.svg[^"'#]*#([\w-]+)/g)) if (symbols.has(m[1])) used.add(m[1]);
      const defs = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">' + [...used].map((id) => symbols.get(id)).join('') + '</svg>';
      out = out.replace(/<body\b[^>]*>/, (b) => b + defs);
      fs.writeFileSync(p, out);
      pages++;
    }
  };
  walk(siteDir);
  console.log(`Inlined icon symbols on ${pages} pages`);
}

module.exports = { run };
