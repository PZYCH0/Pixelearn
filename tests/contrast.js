// The look check: the main colour pairs of every look must be readable (FRAME section 4).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m); };

const vars = (css, re) => { const m = css.match(re); const o = {}; if (m) for (const v of m[1].matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)) o[v[1]] = v[2]; return o; };
const rgb = (h) => { h = h.slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = (h) => { const [r, g, b] = rgb(h).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const map = read('styles/quest-map.css'), looks = read('styles/looks.css'), js = read('scripts/looks.js');
const base = vars(map, /:root\s*\{([^}]*)\}/);
const onColor = new Function('return ' + js.match(/const onColor = (.*);\n/)[1])();
for (const [, id, accent] of js.matchAll(/\{ id: '(\w+)',[\s\S]*?accent: '(#\w+)'/g)) {
  const v = { ...base, ...vars(looks, new RegExp(`body\\[data-look="${id}"\\]\\s*\\{([^}]*)\\}`)) };
  const need = (fg, bg, min, what) => ok(ratio(fg, bg) >= min, `${id}: ${what} ${ratio(fg, bg).toFixed(1)}:1 (needs ${min}:1)`);
  need(v['--text'], v['--panel'], 7, 'projector text on a card');
  need(v['--text'], v['--night-1'], 4.5, 'text on the page');
  need(v['--muted'], v['--panel'], 4.5, 'small grey text on a card');
  need(onColor(accent), accent, 4.5, 'text on the accent colour');
  need(accent, v['--panel'], 3, 'big accent words on a card');
  need(v['--text'], v['--panel-lo'], 4.5, 'text in a field');
  need(v['--muted'], v['--panel-lo'], 4.5, 'small grey text in a tinted box');
  // the main button and the dangerous button, when the look gives them fixed colours
  for (const kind of ['go', 'danger']) {
    const rule = looks.match(new RegExp(`body\\[data-look="${id}"\\] \\.btn\\.${kind} \\{([^}]*)\\}`));
    const fg = rule && rule[1].match(/[; ]color: (#\w+)/), bg = rule && rule[1].match(/background: (#\w+)/);
    if (fg && (bg || kind === 'danger')) need(fg[1], bg ? bg[1] : '#ffffff', 4.5, `the ${kind === 'go' ? 'main' : 'dangerous'} button`);
  }
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(0);
