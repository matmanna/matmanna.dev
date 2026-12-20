#!/usr/bin/env node
// Post-build class minifier - updates BOTH HTML classes AND inline CSS

const fs = require('fs');
const path = require('path');

const classMap = {};
const varMap = {}; // CSS variable minification map
let idx = 0;
let varIdx = 0;

function shouldSkip(c) {
  // Icons
  if (c.includes('fa-') || c.includes('icon-fa')) return true;
  if (c.startsWith('not-')) return true;

  return false;
}

function getVarShortName(num) {
  // Map to --a, --b, --c, ... --z, --aa, --ab, etc.
  if (num < 26) return '--' + String.fromCharCode(97 + num); // a-z
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  let result = '';
  num -= 26;
  result += letters[Math.floor(num / 26)];
  result += letters[num % 26];
  return '--' + result;
}

function stripPalette(html) {
  const before = html.length;

  // 1. Strip redundant ::backdrop reset (inherits from parent via *, :after, :before)
  html = html.replace(/::backdrop\{--tw-[^}]*\}/g, '');

  // 2. Strip unused --tw-* variable declarations from base reset
  // These are empty/whitespace defaults that no utility class references via var()
  const baseResetMatch = html.match(/\*,?:after,:before\{([^}]*)\}/);
  if (baseResetMatch) {
    const block = baseResetMatch[0];
    const decls = baseResetMatch[1].match(/--tw-[a-z0-9-]+:\s*[^;]+;/g) || [];
    // Find which --tw-* vars are referenced via var() anywhere in the HTML
    const restOfHTML = html.replace(block, '');
    const unused = decls.filter(d => {
      const varName = d.split(':')[0].trim();
      return !restOfHTML.includes('var(' + varName + ')');
    });
    if (unused.length > 0) {
      let newBlock = block;
      unused.forEach(d => { newBlock = newBlock.replace(d, ''); });
      // Clean up empty declarations and trailing semicolons
      newBlock = newBlock.replace(/;\s*;/g, ';').replace(/;\}/, '}');
      html = html.replace(block, newBlock);
      console.log('Stripped ' + unused.length + ' unused --tw-* variables');
    }
  }

  // 2. Strip dead prose rules (elements never used on the site)
  const deadElements = ['pre', 'blockquote', 'kbd', 'table', 'thead', 'tbody', 'tfoot', 'figure', 'figcaption', 'dl', 'dt', 'dd', 'picture', 'video'];
  deadElements.forEach(el => {
    const regex = new RegExp('\\.prose :where\\([^)]*\\b' + el + '\\b[^)]*\\):not\\(:where\\(\\[class~=not-prose\\],\\[class~=not-prose\\] \\*\\)\\)\\{[^}]*\\}', 'g');
    html = html.replace(regex, '');
  });

  // 3. Strip @font-face (embedded Libertinus Mono — use system monospace instead)
  html = html.replace(/@font-face\{[^}]*src:url\([^)]*\)[^}]*\}/g, '');

  // 4. Strip unused prose variable declarations
  // Find the second .prose{ block (the one with --tw-prose-* variables)
  const proseVarBlock = html.match(/\.prose\{(--tw-prose[^}]*)\}/);
  if (proseVarBlock) {
    const block = proseVarBlock[0];
    const vars = proseVarBlock[1].match(/--[a-z-]+:[^;]+/g) || [];
    // Check which vars are used in remaining prose rules
    const restOfHTML = html.replace(block, '');
    const unused = vars.filter(v => {
      const varName = v.split(':')[0];
      return !restOfHTML.includes('var(' + varName + ')');
    });
    if (unused.length > 0) {
      let newBlock = block;
      unused.forEach(v => { newBlock = newBlock.replace(v + ';', ''); });
      html = html.replace(block, newBlock);
    }
  }

  if (html.length < before) {
    console.log('Palette optimized: ' + (before - html.length) + ' bytes');
  }
  return html;
}

// Whitespace-only minification through esbuild. It keeps string and regex
// literals intact (a hand-rolled collapse used to strip the spaces in
// '(hover: hover) and (pointer: fine)', which silently disabled the project
// popovers) and renames nothing, so globals shared between scripts survive.
const esbuild = require('esbuild');
function minifyInlineScripts(html) {
  return html.replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi, (match, open, attrs, content, close) => {
    if (/\bsrc=/i.test(attrs) || content.trim().length < 50) return match;
    const type = (attrs.match(/\btype=["']?([^"'\s>]+)/i) || [])[1];
    if (type && /json/i.test(type)) {
      try { return open + JSON.stringify(JSON.parse(content)) + close; } catch { return match; }
    }
    if (type && !/^(text|application)\/(java|ecma)script$|^module$/i.test(type)) return match;
    try {
      const out = esbuild.transformSync(content, { loader: 'js', minifyWhitespace: true, format: type === 'module' ? 'esm' : undefined, legalComments: 'none' }).code.trim();
      return open + out + close;
    } catch (e) {
      console.warn('post-build: left an inline script unminified: ' + e.message.split('\n')[0]);
      return match;
    }
  });
}

// renames class selectors inside one chunk of CSS or one script string literal;
// running it over the whole page also rewrote prose and JS such as window.location
function renameSelectors(html, keep) {
// Third pass: replace in ALL CSS
Object.entries(classMap).forEach(([orig, short]) => {
  if (shouldSkip(orig) || keep.has(orig)) return;

  // For regular classes: escape dashes, NOT brackets (CSS keeps them as-is)
  let escaped = orig.replace(/-/g, String.raw`\-`);

  // 1. Base class: .flex-row → .c6
  const basePattern = String.raw`\.` + escaped;
  const baseRegex = new RegExp(basePattern + '(?=[{:, >.)\[~+])', 'g');
  html = html.replace(baseRegex, '.' + short);

  // 2. Dark variant: .dark\:flex-row → .c6  
  if (orig.startsWith('dark:')) {
    const baseClass = orig.slice(5);
    let baseEscaped = baseClass.replace(/-/g, String.raw`\-`);
    const darkPattern = String.raw`\.dark\\:` + baseEscaped;
    const darkRegex = new RegExp(darkPattern + '(?=[{:, >.)\[~+])', 'g');
    html = html.replace(darkRegex, '.' + short);
  }

  // 3. Responsive variant
  if (orig.match(/^(sm|md|lg|xl|2xl):/)) {
    const baseClass = orig.replace(/^(sm|md|lg|xl|2xl):/, '');
    const prefix = orig.match(/^(sm|md|lg|xl|2xl):/)[1];
    const baseEscaped = baseClass.replace(/-/g, String.raw`\-`);

    const respPattern = String.raw`\.` + prefix + String.raw`\\:` + baseEscaped;
    const respRegex = new RegExp(respPattern + '(?=[{:, >.)\[~+])', 'g');
    html = html.replace(respRegex, '.' + short);
  }

  // 4. Arbitrary value classes: w-[88px], max-w-[80ch], border-t-[6px]
  // In CSS: brackets are escaped as \[ and \], % is escaped as \%
  if (orig.includes('[')) {
    // Build the EXACT string as it appears in CSS
    // CSS has: max-w-\[85ch\]  (literal backslash before [ and ])
    // In regex, to match literal backslash + [, we need: \\\[
    // But in JS string, that's '\\\\[' (two backslashes in string = one in regex)
    const cssClass = orig.replace(/\[/g, '\\\\[').replace(/\]/g, '\\\\]').replace(/%/g, '\\\\%');
    const arbiPattern = '.' + cssClass;
    const arbiRegex = new RegExp(arbiPattern + '(?=[{:, >.)\[~+])', 'g');
    html = html.replace(arbiRegex, '.' + short);

    // Dark + arbitrary
    if (orig.startsWith('dark:')) {
      const baseClass = orig.slice(5);
      const cssClass2 = baseClass.replace(/\[/g, '\\\\[').replace(/\]/g, '\\\\]').replace(/%/g, '\\\\%');
      const darkArbiPattern = '.dark\\\\:' + cssClass2;
      const darkArbiRegex = new RegExp(darkArbiPattern + '(?=[{:, >.)\[~+])', 'g');
      html = html.replace(darkArbiRegex, '.' + short);
    }

    // Responsive + arbitrary
    if (orig.match(/^(sm|md|lg|xl|2xl):/)) {
      const baseClass = orig.replace(/^(sm|md|lg|xl|2xl):/, '');
      const prefix = orig.match(/^(sm|md|lg|xl|2xl):/)[1];
      const cssClass2 = baseClass.replace(/\[/g, '\\\\[').replace(/\]/g, '\\\\]').replace(/%/g, '\\\\%');
      const respArbiPattern = '.' + prefix + '\\\\:' + cssClass2;
      const respArbiRegex = new RegExp(respArbiPattern + '(?=[{:, >.)\[~+])', 'g');
      html = html.replace(respArbiRegex, '.' + short);
    }
  }
});

// Fourth pass: handle CSS selectors with no- prefix classes
// e.g., a:not(.no-external-icon) → a:not(.cXX)
// e.g., a[data-no-external-icon] → a[data-cXX]
Object.entries(classMap).forEach(([orig, short]) => {
  if (orig.startsWith('no-') && !keep.has(orig)) {
    // Replace .no-external-icon in CSS selectors
    const escaped = orig.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const selectorRegex = new RegExp('\\.' + escaped + '(?=[^a-zA-Z0-9]|$)', 'g');
    html = html.replace(selectorRegex, '.' + short);

    // Also replace data-no-external-icon in attribute selectors: [data-no-external-icon] → [data-cXX]
    const attrRegex = new RegExp('\\[data-' + escaped + '\\]', 'g');
    html = html.replace(attrRegex, '[data-' + short + ']');

    // And data-no-external-icon="..." in HTML: data-no-external-icon="..." → data-cXX="..."
    const htmlAttrRegex = new RegExp('data-' + escaped + '=', 'g');
    html = html.replace(htmlAttrRegex, 'data-' + short + '=');
  }
});

  return html;
}

function processFile(filePath) {
  let html = fs.readFileSync(filePath, 'utf8');
  let modified = false;

  // Optimize palette CSS before class renaming (selectors still say .prose)
  html = stripPalette(html);

  // Minify inline scripts
  html = minifyInlineScripts(html);

  const matches = html.match(/class="[^"]+"/g) || [];

  // classes named anywhere in an inline script keep their names on this page,
  // so querySelector strings and classList calls still match after minifying
  const keep = new Set();
  (html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).forEach(block => {
    (block.match(/[A-Za-z_][\w-]*/g) || []).forEach(w => keep.add(w));
  });

  // Collect --tw-* variables from CSS only (style blocks and style attributes),
  // never from prose: a post that writes `--tw-*` must keep saying that
  const cssText = (html.match(/<style\b[^>]*>[\s\S]*?<\/style>/gi) || []).join('') + (html.match(/\sstyle="[^"]*"/g) || []).join('');
  const scriptVars = new Set((html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || []).join('').match(/--tw-[a-z0-9-]*[a-z0-9]/g) || []);
  const varMatches = (cssText.match(/--tw-[a-z0-9-]*[a-z0-9]/g) || []).filter(v => !scriptVars.has(v));
  varMatches.forEach(v => {
    if (!varMap[v]) varMap[v] = getVarShortName(varIdx++);
  });

  // First pass: collect class mappings
  matches.forEach(m => {
    const arr = m.slice(7, -1).split(' ').filter(c => c);
    arr.forEach(c => {
      if (!shouldSkip(c) && !keep.has(c) && !classMap[c]) classMap[c] = 'c' + idx++;
    });
  });

  // NOTE: do NOT alias dark:/responsive variants onto their base class token.
  // Sharing a token makes an element that carries the base class also match the
  // variant's CSS rule (equal specificity, source-order decides), and an aliased
  // `dark:` rule can sort AFTER an element's real dark variant — e.g. an element
  // with `text-primary-700 dark:text-primary-300` matches both
  // `.cX:where(.dark){#d6d3d1}` (real) and `.cY:where(.dark){#44403c}` (aliased
  // dark:text-primary-700) and keeps its light ink in dark. Every class —
  // including prefixed variants — gets its own unique index from the first pass.

  // Second pass: replace classes in HTML
  matches.forEach(m => {
    const arr = m.slice(7, -1).split(' ').filter(c => c);
    const newArr = arr.map(c => shouldSkip(c) || keep.has(c) ? c : classMap[c]);
    if (newArr.join(' ') !== arr.join(' ')) {
      html = html.replace(m, 'class="' + newArr.join(' ') + '"');
      modified = true;
    }
  });

  // Replace --tw-* variables inside style blocks and style attributes only
  const renameVars = (css) => css.replace(/--tw-[a-z0-9-]*[a-z0-9](?![a-z0-9-])/g, v => varMap[v] && !scriptVars.has(v) ? varMap[v] : v);
  const beforeVars = html;
  html = html
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (m, o, css, c) => o + renameVars(css) + c)
    .replace(/(\sstyle=")([^"]*)(")/g, (m, o, css, c) => o + renameVars(css) + c);
  if (html !== beforeVars) modified = true;

  // Third and fourth passes: rename class selectors, only inside <style> blocks
  // and inside string literals of inline scripts (querySelector arguments)
  const before = html;
  html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, block => renameSelectors(block, keep));
  html = html.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (m, open, code, close) =>
    open + code.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, lit => renameSelectors(lit, keep)) + close);
  if (html !== before) modified = true;

  // 5. Class-combination merging runs as a separate global pass (see ./combine-classes)
  // at the end of the script, after every file is minified.

  if (modified) fs.writeFileSync(filePath, html);
}

function walkDir(dir) {
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir).forEach(name => {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walkDir(full);
    else if (name.endsWith('.html')) processFile(full);
  });
}

// Also update tailwind.css with minified class names and CSS variables
function updateCSS(filePath) {
  if (!fs.existsSync(filePath)) return;
  let css = fs.readFileSync(filePath, 'utf8');
  let modified = false;

  // The inline page CSS already drops this embedded font in stripPalette().
  // Remove it from the copied stylesheet too; the site uses system monospace.
  const withoutEmbeddedFonts = css.replace(/@font-face\s*\{[\s\S]*?\}\s*/g, '');
  if (withoutEmbeddedFonts !== css) {
    css = withoutEmbeddedFonts;
    modified = true;
  }

  // Replace --tw-* variables in CSS
  Object.entries(varMap).forEach(([orig, short]) => {
    const varRegex = new RegExp(orig.replace(/[-]/g, '\\-'), 'g');
    if (css.match(varRegex)) {
      css = css.replace(varRegex, short);
      modified = true;
    }
  });

  // Replace ALL class names in CSS selectors
  Object.entries(classMap).forEach(([orig, short]) => {
    if (shouldSkip(orig)) return;

    let escaped = orig.replace(/-/g, String.raw`\-`);

    // 1. Base class in selectors: .flex-row → .c6
    const selectorRegex = new RegExp('\\.' + escaped + '(?=[^a-zA-Z0-9\\-]|$)', 'g');
    if (css.match(selectorRegex)) {
      css = css.replace(selectorRegex, '.' + short);
      modified = true;
    }

    // 2. Dark variant: .dark\:flex-row → .c6
    if (orig.startsWith('dark:')) {
      const baseClass = orig.slice(5);
      let baseEscaped = baseClass.replace(/-/g, String.raw`\-`);
      const darkPattern = String.raw`\.dark\\:` + baseEscaped;
      const darkRegex = new RegExp(darkPattern + '(?=[^a-zA-Z0-9\\-]|$)', 'g');
      if (css.match(darkRegex)) {
        css = css.replace(darkRegex, '.' + short);
        modified = true;
      }
    }

    // 3. Responsive variant: .md\:flex-row → .c6
    if (orig.match(/^(sm|md|lg|xl|2xl):/)) {
      const baseClass = orig.replace(/^(sm|md|lg|xl|2xl):/, '');
      const prefix = orig.match(/^(sm|md|lg|xl|2xl):/)[1];
      const baseEscaped = baseClass.replace(/-/g, String.raw`\-`);
      const respPattern = String.raw`\.` + prefix + String.raw`\\:` + baseEscaped;
      const respRegex = new RegExp(respPattern + '(?=[^a-zA-Z0-9\\-]|$)', 'g');
      if (css.match(respRegex)) {
        css = css.replace(respRegex, '.' + short);
        modified = true;
      }
    }

    // 4. Arbitrary value classes: .w-[88px] → .c5
    if (orig.includes('[')) {
      const cssClass = orig.replace(/\[/g, '\\\\[').replace(/\]/g, '\\\\]').replace(/%/g, '\\\\%');
      const arbiPattern = '.' + cssClass;
      const arbiRegex = new RegExp(arbiPattern + '(?=[^a-zA-Z0-9\\-]|$)', 'g');
      if (css.match(arbiRegex)) {
        css = css.replace(arbiRegex, '.' + short);
        modified = true;
      }
    }
  });

  if (modified) fs.writeFileSync(filePath, css);
}

function ensureUtf8Meta() {
  // Guarantee a <meta charset="utf-8"> within the first 1024 bytes of every page.
  // jekyll-gfm-admonitions prepends a <head><style>.markdown-alert{…}</style></head>
  // before the doctype when the compress layout has stripped all <head> tags.
  // Left there, it pushes the real <meta charset> past the browser encoding-sniff
  // window, so the page decodes as windows-1252 and UTF-8 smart punctuation
  // renders as â€™/ï¬. Relocate that style into the real head (right after the
  // charset meta) and, for any remaining page, inject a charset meta early.
  const files = [];
  (function collect(dir) {
    if (!fs.existsSync(dir)) return;
    fs.readdirSync(dir).forEach(name => {
      const f = path.join(dir, name);
      const s = fs.statSync(f);
      if (s.isDirectory()) collect(f);
      else if (name.endsWith('.html')) files.push(f);
    });
  })('_site');

  for (const f of files) {
    const b = fs.readFileSync(f);
    const prefix = b.subarray(0, 1024).toString('latin1');
    const hasCharset = /charset\s*=/.test(prefix);
    const original = b.toString('utf8');
    let out = original;

    const preDoctype = out.match(/^<head>(<style>[\s\S]*?<\/style>)<\/head>(?=\s*<!DOCTYPE)/);
    let extraStyle = '';
    if (preDoctype) {
      extraStyle = preDoctype[1];
      out = out.slice(preDoctype[0].length);
    }

    if (!hasCharset) {
      const meta = out.indexOf('<meta charset') === -1 ? '<meta charset="utf-8">' : '';
      if (meta) {
        const headTag = out.match(/<head[\s>]/);
        const htmlTag = out.match(/<html[^>]*>/);
        const anchor = headTag || htmlTag;
        if (anchor) {
          const close = out.indexOf('>', anchor.index);
          out = out.slice(0, close + 1) + meta + out.slice(close + 1);
        } else {
          out = meta + out;
        }
      }
    }

    if (extraStyle) {
      out = out.replace(/<meta charset[^>]*>/, m => m + extraStyle);
    }

    if (out !== original) fs.writeFileSync(f, out);
  }
}

// POSTBUILD_NO_MINIFY=1 skips every stage that rewrites classes or CSS; the
// regression harness uses that output as its baseline
const MINIFY = !process.env.POSTBUILD_NO_MINIFY;
// POSTBUILD_SKIP=rename,combine skips single stages, for bisecting regressions
const SKIP = new Set((process.env.POSTBUILD_SKIP || '').split(',').filter(Boolean));

if (MINIFY && !SKIP.has('rename')) {
  walkDir('_site');
  updateCSS('_site/assets/css/tailwind.css');
  console.log('Minified ' + idx + ' classes, ' + varIdx + ' CSS variables');
}

// Must run before combining: it moves the pre-doctype <style> into <head>,
// which puts pages in standards mode (case-sensitive class names).
ensureUtf8Meta();

// Merge classes that appear together into short combo classes (cached in .cache/)
if (MINIFY && !SKIP.has('combine')) require('./combine-classes').run({ siteDir: '_site' });
if (MINIFY && !SKIP.has('cssmin')) require('./minify-css').run({ siteDir: '_site' });

require('./inline-icons').run({ siteDir: '_site' });
require('./hash-assets').run({ siteDir: '_site' });

// Weight budget and dead-selector check. Warn-only until the compressor rewrite
// (#32) lands; set SITE_CHECK_STRICT=1 to fail the build.
if (MINIFY) {
  const { spawnSync } = require('child_process');
  const r = spawnSync(process.execPath, [require('path').join(__dirname, 'check-site.mjs'), '_site'], {
    stdio: 'inherit',
    env: { ...process.env, SITE_CHECK_WARN_ONLY: process.env.SITE_CHECK_STRICT ? '' : '1' },
  });
  if (r.status) process.exit(r.status);
}
