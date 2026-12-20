// Combine the social badge SVGs into one file with a <view> per badge, so a
// page makes one request instead of fourteen. Use as badges/social.svg#<name>.
// Run after adding or changing a badge: node scripts/build-badge-sprite.js
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'assets/images/badges/social');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('-badge.svg')).sort();
let y = 0;
let maxW = 0;
const parts = [];
for (const f of files) {
  const name = f.replace(/-badge\.svg$/, '');
  let svg = fs.readFileSync(path.join(dir, f), 'utf8').trim();
  const w = Number(svg.match(/<svg[^>]*\bwidth="([\d.]+)"/)[1]);
  const h = Number(svg.match(/<svg[^>]*\bheight="([\d.]+)"/)[1]);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  for (const id of ids) {
    svg = svg
      .replaceAll(`id="${id}"`, `id="${name}-${id}"`)
      .replaceAll(`url(#${id})`, `url(#${name}-${id})`)
      .replaceAll(`href="#${id}"`, `href="#${name}-${id}"`);
  }
  svg = svg.replace(/<svg\b([^>]*)>/, (m, attrs) => {
    const kept = attrs.replace(/\s(?:xmlns|width|height|x|y|role|aria-label)="[^"]*"/g, '');
    return `<svg x="0" y="${y}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${kept}>`;
  }).replace(/<title>[^<]*<\/title>/, '');
  parts.push(`<view id="${name}" viewBox="0 ${y} ${w} ${h}"/>` + svg);
  maxW = Math.max(maxW, w);
  y += h;
}
const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${maxW} ${y}" preserveAspectRatio="xMinYMin meet">${parts.join('')}</svg>\n`;
fs.writeFileSync(path.join(dir, '..', 'social.svg'), out);
console.log(`social.svg: ${files.length} badges, ${out.length} bytes`);
