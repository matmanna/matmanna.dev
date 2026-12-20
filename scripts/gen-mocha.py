# generates _includes/mocha-palette.html: the stone palette recoloured to catppuccin mocha, scoped to html.mocha
import re, sys

src, out = sys.argv[1], sys.argv[2]
css = open(src).read()
css = css[css.index('<style>') + 7:css.rindex('</style>')]

stone = {
    '250 250 249': '205 214 244', '245 245 244': '205 214 244', '231 229 228': '186 194 222',
    '214 211 209': '166 173 200', '168 162 158': '147 153 178', '120 113 108': '127 132 156',
    '87 83 78': '108 112 134', '68 64 60': '88 91 112', '41 37 36': '49 50 68',
    '28 25 23': '30 30 46', '12 10 9': '24 24 37',
}
hexes = {'#e7e5e4': '#bac2de', '#1c1917': '#1e1e2e'}

def recolor(decl):
    hit = False
    for a, b in stone.items():
        if f'rgb({a}' in decl:
            decl = decl.replace(f'rgb({a}', f'rgb({b}'); hit = True
    for a, b in hexes.items():
        if a in decl:
            decl = decl.replace(a, b); hit = True
    return decl, hit

def split_top(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        if ch == '(':
            depth += 1
        elif ch == ')':
            depth -= 1
        if ch == ',' and depth == 0:
            out.append(cur); cur = ''
        else:
            cur += ch
    return out + [cur]

def scope(sel):
    parts = []
    for s in split_top(sel):
        s = s.strip()
        if s.startswith('.dark '):
            parts.append('html.mocha.dark ' + s[6:])
        elif s in ('html', ':root', 'body'):
            parts.append('html.mocha' + ('' if s != 'body' else ' body'))
        else:
            parts.append('html.mocha ' + s)
    return ','.join(parts)

def walk(text):
    res, i = [], 0
    while i < len(text):
        j = text.find('{', i)
        if j < 0:
            break
        head = text[i:j].strip()
        depth, k = 1, j + 1
        while depth:
            if text[k] == '{': depth += 1
            elif text[k] == '}': depth -= 1
            k += 1
        body = text[j + 1:k - 1]
        if head.startswith('@media') or head.startswith('@supports'):
            inner = walk(body)
            if inner:
                res.append(head + '{' + inner + '}')
        elif not head.startswith('@'):
            body2, hit = recolor(body)
            if hit:
                res.append(scope(head) + '{' + body2 + '}')
        i = k
    return ''.join(res)

open(out, 'w').write('<style>' + walk(css) + '</style>\n')
