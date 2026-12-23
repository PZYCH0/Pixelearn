/* ==========================================================================
   Pixelearn — slide renderer
   Draws one slide of a PptxReader deck as real HTML/SVG: text stays text,
   pictures stay pictures, every shape keeps its id (data-id) so the
   animation player and the classroom tools can address it later.

     const el = SlideRender.render(deck, slideIndex)   // 1280×720-ish px box
     SlideRender.mount(container, deck, slideIndex)    // render + scale to fit
     SlideRender.fit(el)                                // shrink-to-fit text
   ========================================================================== */
(function () {
    'use strict';

    const SVGNS = 'http://www.w3.org/2000/svg';
    let uid = 0;

    /* ---------------- tiny helpers ---------------- */

    function el(tag, cls, style) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (style) Object.assign(e.style, style);
        return e;
    }
    function svg(tag, attrs) {
        const e = document.createElementNS(SVGNS, tag);
        for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
        return e;
    }
    const rgba = (c) => (c ? `rgba(${c.r},${c.g},${c.b},${c.a == null ? 1 : +c.a.toFixed(3)})` : 'transparent');
    const r2 = (n) => Math.round(n * 100) / 100;

    /* ---------------- fonts ---------------- */

    const FONT_ALIASES = {
        'calibri': ["'Calibri'", "'Carlito'"],
        'calibri light': ["'Calibri Light'", "'Carlito'"],
        'arial': ["'Arial'", "'Liberation Sans'", "'Noto Sans'"],
        'helvetica': ["'Helvetica'", "'Liberation Sans'", "'Noto Sans'"],
        'times new roman': ["'Times New Roman'", "'Liberation Serif'", "'Noto Serif'"],
        'cambria': ["'Cambria'", "'Caladea'", "'Noto Serif'"],
        'georgia': ["'Georgia'", "'Noto Serif'"],
        'segoe ui': ["'Segoe UI'", "'Noto Sans'"],
        'comic sans ms': ["'Comic Sans MS'", "'Comic Neue'", "'Noto Sans'"],
        'century gothic': ["'Century Gothic'", "'URW Gothic'", "'Noto Sans'"],
        'courier new': ["'Courier New'", "'Liberation Mono'", "monospace"],
    };
    function fontStack(name) {
        const n = (name || 'Calibri').trim();
        const list = FONT_ALIASES[n.toLowerCase()] || [`'${n.replace(/'/g, '')}'`];
        return list.concat(["'Carlito'", "'Noto Sans'", "'Noto Color Emoji'", 'sans-serif']).join(', ');
    }
    // PowerPoint "single" line spacing is about 1.2 × the font size (Calibri: 1.22)
    const lineFactor = (font) => (/calibri|carlito/i.test(font || '') ? 1.22 : 1.2);

    /* ---------------- bullets ---------------- */

    const SYMBOL_BULLETS = {
        'Ø': '➢', '§': '■', 'ü': '✔', 'q': '❑', 'v': '❖', 'n': '■', 'l': '●', 'Ÿ': '•', 'à': '➔', 'è': '➜', 'Ü': '➤', 'o': '○', 'w': '◆', 'u': '◆', 'ò': '☐',
    };
    function bulletChar(b) {
        let c = b.char || '•';
        if (b.font && /wingdings|symbol|webdings/i.test(b.font)) c = SYMBOL_BULLETS[c] || (c === '·' ? '•' : c);
        return c;
    }
    function roman(n) {
        const m = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
        let s = '';
        for (const [v, t] of m) while (n >= v) { s += t; n -= v; }
        return s;
    }
    function alpha(n) { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; }
    function numberLabel(type, n) {
        const base = /^alphaLc/.test(type) ? alpha(n) : /^alphaUc/.test(type) ? alpha(n).toUpperCase()
            : /^romanLc/.test(type) ? roman(n) : /^romanUc/.test(type) ? roman(n).toUpperCase() : String(n);
        if (/ParenBoth$/.test(type)) return `(${base})`;
        if (/ParenR$/.test(type)) return `${base})`;
        if (/Plain$/.test(type)) return base;
        return base + '.';
    }

    /* ---------------- preset geometry → SVG paths ---------------- */

    function presetPaths(prst, w, h, adj) {
        const ss = Math.min(w, h);
        const a = (name, def) => (adj && adj[name] != null ? adj[name] : def);
        const P = (d, extra) => [Object.assign({ d, fill: true, stroke: true }, extra || {})];
        const poly = (pts) => 'M' + pts.map((p) => r2(p[0]) + ' ' + r2(p[1])).join(' L') + ' Z';
        const ellipse = (cx, cy, rx, ry) => `M${cx - rx} ${cy} A${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A${rx} ${ry} 0 1 0 ${cx - rx} ${cy} Z`;
        const roundRect = (x, y, ww, hh, r) => {
            r = Math.max(0, Math.min(r, ww / 2, hh / 2));
            return `M${x + r} ${y} H${x + ww - r} A${r} ${r} 0 0 1 ${x + ww} ${y + r} V${y + hh - r} A${r} ${r} 0 0 1 ${x + ww - r} ${y + hh} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + hh - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
        };
        const star = (n, inner) => {
            const pts = [];
            for (let i = 0; i < n * 2; i++) {
                const ang = -Math.PI / 2 + (i * Math.PI) / n;
                const rr = i % 2 ? inner : 1;
                pts.push([w / 2 + (w / 2) * rr * Math.cos(ang), h / 2 + (h / 2) * rr * Math.sin(ang)]);
            }
            return poly(pts);
        };
        switch (prst) {
            case 'rect': case 'flowChartProcess': case 'flowChartPredefinedProcess': case 'textBox':
                return P(`M0 0 H${w} V${h} H0 Z`);
            case 'roundRect': case 'flowChartAlternateProcess':
                return P(roundRect(0, 0, w, h, ss * a('adj', 16667) / 100000));
            case 'flowChartTerminator':
                return P(roundRect(0, 0, w, h, Math.min(w, h) / 2));
            case 'ellipse': case 'flowChartConnector': case 'sun': case 'smileyFace': case 'cloud': case 'cloudCallout':
                return P(ellipse(w / 2, h / 2, w / 2, h / 2));
            case 'donut': {
                const t = ss * a('adj', 25000) / 100000;
                return P(ellipse(w / 2, h / 2, w / 2, h / 2) + ellipse(w / 2, h / 2, w / 2 - t, h / 2 - t), { evenodd: true });
            }
            case 'frame': {
                const t = ss * a('adj1', 12500) / 100000;
                return P(`M0 0 H${w} V${h} H0 Z M${t} ${t} V${h - t} H${w - t} V${t} Z`, { evenodd: true });
            }
            case 'triangle': case 'flowChartExtract': {
                const x = w * a('adj', 50000) / 100000;
                return P(poly([[x, 0], [w, h], [0, h]]));
            }
            case 'rtTriangle': return P(poly([[0, 0], [w, h], [0, h]]));
            case 'diamond': case 'flowChartDecision': return P(poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]));
            case 'parallelogram': case 'flowChartInputOutput': {
                const o = prst === 'parallelogram' ? ss * a('adj', 25000) / 100000 : w / 5;
                return P(poly([[o, 0], [w, 0], [w - o, h], [0, h]]));
            }
            case 'trapezoid': { const o = ss * a('adj', 25000) / 100000; return P(poly([[o, 0], [w - o, 0], [w, h], [0, h]])); }
            case 'pentagon': return P(poly([[w / 2, 0], [w, h * 0.38], [w * 0.81, h], [w * 0.19, h], [0, h * 0.38]]));
            case 'hexagon': { const o = ss * a('adj', 25000) / 100000; return P(poly([[o, 0], [w - o, 0], [w, h / 2], [w - o, h], [o, h], [0, h / 2]])); }
            case 'octagon': {
                const o = ss * a('adj', 29289) / 100000;
                return P(poly([[o, 0], [w - o, 0], [w, o], [w, h - o], [w - o, h], [o, h], [0, h - o], [0, o]]));
            }
            case 'homePlate': { const o = ss * a('adj', 50000) / 100000; return P(poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h]])); }
            case 'chevron': { const o = ss * a('adj', 50000) / 100000; return P(poly([[0, 0], [w - o, 0], [w, h / 2], [w - o, h], [0, h], [o, h / 2]])); }
            case 'plus': case 'mathPlus': {
                const o = ss * a('adj', 25000) / 100000;
                return P(poly([[o, 0], [w - o, 0], [w - o, o], [w, o], [w, h - o], [w - o, h - o], [w - o, h], [o, h], [o, h - o], [0, h - o], [0, o], [o, o]].map((p, i) => p)));
            }
            case 'rightArrow': case 'leftArrow': case 'upArrow': case 'downArrow': {
                const horiz = prst === 'rightArrow' || prst === 'leftArrow';
                const L = horiz ? w : h, T = horiz ? h : w;
                const shaft = T * a('adj1', 50000) / 100000;
                const head = Math.min(L, ss * a('adj2', 50000) / 100000);
                let pts = [[0, (T - shaft) / 2], [L - head, (T - shaft) / 2], [L - head, 0], [L, T / 2], [L - head, T], [L - head, (T + shaft) / 2], [0, (T + shaft) / 2]];
                if (prst === 'leftArrow' || prst === 'upArrow') pts = pts.map(([x, y]) => [L - x, y]);
                if (!horiz) pts = pts.map(([x, y]) => [y, x]);
                return P(poly(pts));
            }
            case 'leftRightArrow': {
                const shaft = h * a('adj1', 50000) / 100000, head = Math.min(w / 2, ss * a('adj2', 50000) / 100000);
                return P(poly([[0, h / 2], [head, 0], [head, (h - shaft) / 2], [w - head, (h - shaft) / 2], [w - head, 0], [w, h / 2], [w - head, h], [w - head, (h + shaft) / 2], [head, (h + shaft) / 2], [head, h]]));
            }
            case 'star4': return P(star(4, 0.38));
            case 'star5': return P(star(5, 0.38));
            case 'star6': return P(star(6, 0.5));
            case 'star8': return P(star(8, 0.6));
            case 'star10': case 'star12': return P(star(prst === 'star10' ? 10 : 12, 0.7));
            case 'heart':
                return P(`M${w / 2} ${h / 4} C${w / 2} 0 0 0 0 ${h / 3} C0 ${h * 0.6} ${w / 2} ${h * 0.8} ${w / 2} ${h} C${w / 2} ${h * 0.8} ${w} ${h * 0.6} ${w} ${h / 3} C${w} 0 ${w / 2} 0 ${w / 2} ${h / 4} Z`);
            case 'round1Rect': {
                const r = ss * a('adj', 16667) / 100000;
                return P(`M0 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${h} H0 Z`);
            }
            case 'round2SameRect': {
                const r = ss * a('adj1', 16667) / 100000;
                return P(`M${r} 0 H${w - r} A${r} ${r} 0 0 1 ${w} ${r} V${h} H0 V${r} A${r} ${r} 0 0 1 ${r} 0 Z`);
            }
            case 'snip1Rect': { const o = ss * a('adj', 16667) / 100000; return P(poly([[0, 0], [w - o, 0], [w, o], [w, h], [0, h]])); }
            case 'snip2SameRect': { const o = ss * a('adj1', 16667) / 100000; return P(poly([[o, 0], [w - o, 0], [w, o], [w, h], [0, h], [0, o]])); }
            case 'wedgeRectCallout': case 'wedgeRoundRectCallout': case 'wedgeEllipseCallout': {
                const tx = w / 2 + w * a('adj1', -20833) / 100000, ty = h / 2 + h * a('adj2', 62500) / 100000;
                const body = prst === 'wedgeEllipseCallout' ? ellipse(w / 2, h / 2, w / 2, h / 2)
                    : prst === 'wedgeRoundRectCallout' ? roundRect(0, 0, w, h, ss * 16667 / 100000) : `M0 0 H${w} V${h} H0 Z`;
                const bx = Math.min(Math.max(tx, w * 0.2), w * 0.8);
                const tail = ty > h ? poly([[bx - w * 0.08, h * 0.9], [tx, ty], [bx + w * 0.08, h * 0.9]])
                    : ty < 0 ? poly([[bx - w * 0.08, h * 0.1], [tx, ty], [bx + w * 0.08, h * 0.1]])
                        : poly([[w / 2, h * 0.4], [tx, ty], [w / 2, h * 0.6]]);
                return [{ d: body, fill: true, stroke: true }, { d: tail, fill: true, stroke: true }];
            }
            case 'can': case 'flowChartMagneticDisk': {
                const ry = Math.min(h / 4, ss * a('adj', 25000) / 200000);
                return [{ d: `M0 ${ry} A${w / 2} ${ry} 0 0 1 ${w} ${ry} V${h - ry} A${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`, fill: true, stroke: true },
                    { d: `M0 ${ry} A${w / 2} ${ry} 0 0 0 ${w} ${ry}`, fill: false, stroke: true }];
            }
            case 'flowChartDocument':
                return P(`M0 0 H${w} V${h * 0.83} C${w * 0.7} ${h * 0.65} ${w * 0.3} ${h * 1.05} 0 ${h * 0.87} Z`);
            case 'line': case 'straightConnector1':
                return [{ d: `M0 0 L${w} ${h}`, fill: false, stroke: true }];
            case 'bentConnector2':
                return [{ d: `M0 0 H${w} V${h}`, fill: false, stroke: true }];
            case 'bentConnector3': {
                const x = w * a('adj1', 50000) / 100000;
                return [{ d: `M0 0 H${x} V${h} H${w}`, fill: false, stroke: true }];
            }
            case 'curvedConnector3':
                return [{ d: `M0 0 C${w / 2} 0 ${w / 2} ${h} ${w} ${h}`, fill: false, stroke: true }];
            default:
                return P(`M0 0 H${w} V${h} H0 Z`);
        }
    }

    /** The area inside a shape where its text goes (from PowerPoint's shape definitions, simplified). */
    function textRect(geom, w, h) {
        const full = { l: 0, t: 0, r: w, b: h };
        if (!geom || geom.custom) return full;
        const ss = Math.min(w, h);
        const a = (n, d) => (geom.adj && geom.adj[n] != null ? geom.adj[n] : d);
        switch (geom.prst) {
            case 'ellipse': case 'flowChartConnector': case 'donut': case 'wedgeEllipseCallout': case 'cloud': case 'cloudCallout': case 'sun': case 'smileyFace':
                return { l: w * 0.1464, t: h * 0.1464, r: w * 0.8536, b: h * 0.8536 };
            case 'roundRect': case 'wedgeRoundRectCallout': case 'flowChartAlternateProcess': {
                const i = ss * a('adj', 16667) / 100000 * 0.29289;
                return { l: i, t: i, r: w - i, b: h - i };
            }
            case 'flowChartTerminator': { const i = h / 2 * 0.29289; return { l: i, t: i, r: w - i, b: h - i }; }
            case 'triangle': { const x = w * a('adj', 50000) / 100000; return { l: x / 2, t: h / 2, r: (x + w) / 2, b: h }; }
            case 'rtTriangle': return { l: w / 12, t: h * 7 / 12, r: w * 7 / 12, b: h * 11 / 12 };
            case 'diamond': case 'flowChartDecision': return { l: w / 4, t: h / 4, r: w * 3 / 4, b: h * 3 / 4 };
            case 'parallelogram': case 'trapezoid': { const o = ss * a('adj', 25000) / 100000; return { l: o * 0.66, t: 0, r: w - o * 0.66, b: h }; }
            case 'hexagon': { const o = ss * a('adj', 25000) / 100000; return { l: o * 0.5, t: 0, r: w - o * 0.5, b: h }; }
            case 'octagon': { const o = ss * a('adj', 29289) / 100000; return { l: o / 2, t: o / 2, r: w - o / 2, b: h - o / 2 }; }
            case 'pentagon': return { l: w * 0.2, t: h * 0.27, r: w * 0.8, b: h };
            case 'chevron': { const o = Math.min(w / 2, ss * a('adj', 50000) / 100000); return { l: o, t: 0, r: Math.max(o + 1, w - o), b: h }; }
            case 'homePlate': { const o = ss * a('adj', 50000) / 100000; return { l: 0, t: 0, r: w - o / 2, b: h }; }
            case 'rightArrow': case 'leftArrow': {
                const sh = h * a('adj1', 50000) / 100000, hd = ss * a('adj2', 50000) / 100000;
                return prst2(geom.prst === 'rightArrow' ? { l: 0, r: w - hd / 2 } : { l: hd / 2, r: w }, (h - sh) / 2, (h + sh) / 2);
            }
            case 'star5': return { l: w * 0.2, t: h * 0.38, r: w * 0.8, b: h * 0.8 };
            case 'star4': case 'star6': case 'star8': return { l: w * 0.25, t: h * 0.25, r: w * 0.75, b: h * 0.75 };
            case 'heart': return { l: w * 0.2, t: h * 0.15, r: w * 0.8, b: h * 0.7 };
            case 'plus': { const o = ss * a('adj', 25000) / 100000; return { l: 0, t: o, r: w, b: h - o }; }
            case 'can': { const ry = Math.min(h / 4, ss * a('adj', 25000) / 200000); return { l: 0, t: ry * 2, r: w, b: h - ry }; }
            default: return full;
        }
        function prst2(lr, t, b) { return { l: lr.l, r: lr.r, t, b }; }
    }

    function geometryPaths(geom, w, h) {
        if (geom && geom.custom) return geom.custom;
        return presetPaths(geom ? geom.prst : 'rect', w, h, geom ? geom.adj : null);
    }
    const isPlainRect = (geom) => !geom || (!geom.custom && ['rect', 'textBox', 'flowChartProcess'].includes(geom.prst));

    /* ---------------- fills, strokes ---------------- */

    function paint(fill, defs, w, h) {
        if (!fill) return 'none';
        if (fill.type === 'solid') return rgba(fill.color);
        const id = 'pxg' + (++uid);
        if (fill.type === 'grad') {
            let g;
            if (fill.radial) g = svg('radialGradient', { id, cx: '50%', cy: '50%', r: '70%' });
            else {
                const rad = (fill.angle * Math.PI) / 180;
                const dx = Math.cos(rad) / 2, dy = Math.sin(rad) / 2;
                g = svg('linearGradient', { id, x1: 0.5 - dx, y1: 0.5 - dy, x2: 0.5 + dx, y2: 0.5 + dy });
            }
            for (const s of fill.stops) g.appendChild(svg('stop', { offset: s.pos + '%', 'stop-color': `rgb(${s.color.r},${s.color.g},${s.color.b})`, 'stop-opacity': s.color.a }));
            defs.appendChild(g);
            return `url(#${id})`;
        }
        if (fill.type === 'image' && fill.url) {
            const pat = svg('pattern', { id, patternUnits: 'userSpaceOnUse', width: w, height: h });
            pat.appendChild(svg('image', { href: fill.url, width: w, height: h, preserveAspectRatio: 'none' }));
            defs.appendChild(pat);
            return `url(#${id})`;
        }
        return 'none';
    }
    function cssPaint(fill) {
        if (!fill) return 'transparent';
        if (fill.type === 'solid') return rgba(fill.color);
        if (fill.type === 'grad') {
            const stops = fill.stops.map((s) => `${rgba(s.color)} ${s.pos}%`).join(', ');
            return fill.radial ? `radial-gradient(circle, ${stops})` : `linear-gradient(${fill.angle + 90}deg, ${stops})`;
        }
        if (fill.type === 'image' && fill.url) return `center / ${fill.tile ? 'auto' : '100% 100%'} ${fill.tile ? 'repeat' : 'no-repeat'} url("${fill.url}")`;
        return 'transparent';
    }
    function dashArray(dash, wpx) {
        const w = Math.max(wpx, 1);
        switch (dash) {
            case 'dash': case 'sysDash': return `${4 * w} ${3 * w}`;
            case 'dot': case 'sysDot': return `${w} ${w}`;
            case 'lgDash': return `${8 * w} ${3 * w}`;
            case 'dashDot': case 'sysDashDot': return `${4 * w} ${3 * w} ${w} ${3 * w}`;
            case 'lgDashDot': return `${8 * w} ${3 * w} ${w} ${3 * w}`;
            case 'lgDashDotDot': case 'sysDashDotDot': return `${8 * w} ${3 * w} ${w} ${3 * w} ${w} ${3 * w}`;
            default: return null;
        }
    }
    function marker(defs, end, color, start) {
        const id = 'pxm' + (++uid);
        const size = { sm: 2, med: 3, lg: 5 };
        const mw = size[end.w] || 3, ml = size[end.len] || 3;
        const m = svg('marker', { id, viewBox: '0 0 10 10', refX: end.type === 'arrow' ? 9 : 5, refY: 5, markerWidth: ml, markerHeight: mw, orient: start ? 'auto-start-reverse' : 'auto', markerUnits: 'strokeWidth' });
        const shape = end.type === 'oval' ? svg('circle', { cx: 5, cy: 5, r: 4 })
            : end.type === 'diamond' ? svg('path', { d: 'M5 0 L10 5 L5 10 L0 5 Z' })
                : end.type === 'arrow' ? svg('path', { d: 'M0 0 L10 5 L0 10', fill: 'none', stroke: rgba(color), 'stroke-width': 2 })
                    : svg('path', { d: 'M0 0 L10 5 L0 10 Z' });
        if (end.type !== 'arrow') shape.setAttribute('fill', rgba(color));
        m.appendChild(shape);
        defs.appendChild(m);
        return `url(#${id})`;
    }

    function shapeSVG(s, w, h, withFill) {
        const paths = geometryPaths(s.geom, w, h);
        const root = svg('svg', { width: Math.max(w, 0.01), height: Math.max(h, 0.01), class: 'pxs-geom' });
        const defs = svg('defs', {});
        root.appendChild(defs);
        const fill = withFill ? paint(s.fill, defs, w, h) : 'none';
        const line = s.line;
        for (const p of paths) {
            const attrs = { d: p.d, fill: p.fill ? fill : 'none', 'fill-rule': p.evenodd ? 'evenodd' : null };
            if (line && p.stroke !== false) {
                attrs.stroke = rgba(line.color);
                attrs['stroke-width'] = Math.max(line.width, 0.5);
                attrs['stroke-dasharray'] = dashArray(line.dash, line.width);
                attrs['stroke-linecap'] = line.cap === 'rnd' ? 'round' : line.cap === 'sq' ? 'square' : 'butt';
                attrs['stroke-linejoin'] = 'round';
                if (line.head) attrs['marker-start'] = marker(defs, line.head, line.color, true);
                if (line.tail) attrs['marker-end'] = marker(defs, line.tail, line.color, false);
            }
            root.appendChild(svg('path', attrs));
        }
        return root;
    }

    /* ---------------- text ---------------- */

    function runStyle(r, span) {
        const size = r.size || 18 * 96 / 72;
        const st = span.style;
        st.fontFamily = fontStack(r.font);
        st.fontSize = `calc(var(--fs, 1) * ${r2(r.baseline ? size * 0.66 : size)}px)`;
        if (r.bold) st.fontWeight = '700';
        if (r.italic) st.fontStyle = 'italic';
        st.color = r.color === null ? 'transparent' : rgba(r.color || { r: 0, g: 0, b: 0, a: 1 });
        const deco = [];
        if (r.underline) deco.push('underline');
        if (r.strike) deco.push('line-through');
        if (deco.length) st.textDecoration = deco.join(' ');
        if (r.baseline) { st.verticalAlign = `calc(var(--fs, 1) * ${r2(size * r.baseline / 100)}px)`; }
        if (r.caps === 'all') st.textTransform = 'uppercase';
        if (r.caps === 'small') st.fontVariant = 'small-caps';
        if (r.spacing) st.letterSpacing = r2(r.spacing) + 'px';
        if (r.highlight) st.backgroundColor = rgba(r.highlight);
    }

    function renderText(text, mode, shapeId) {
        const box = el('div', 'pxs-text');
        const [l, t, r, b] = text.insets;
        Object.assign(box.style, {
            padding: `${r2(t)}px ${r2(r)}px ${r2(b)}px ${r2(l)}px`,
            justifyContent: text.anchor === 'ctr' ? 'center' : text.anchor === 'b' ? 'flex-end' : 'flex-start',
            whiteSpace: text.wrap ? 'pre-wrap' : 'pre',
        });
        if (mode === 'cell') box.classList.add('pxs-cell-text');
        if (text.fontScale && text.fontScale !== 1) box.style.setProperty('--fs', text.fontScale);
        if (text.autofit === 'shrink') box.dataset.shrink = '1';
        if (text.vert === 'vert' || text.vert === 'eaVert') box.style.writingMode = 'vertical-rl';
        if (text.vert === 'vert270') { box.style.writingMode = 'vertical-rl'; box.style.transform = 'rotate(180deg)'; }
        if (!text.wrap) box.classList.add('pxs-nowrap');

        let first = true;
        for (const p of text.paras) {
            const para = el('div', 'pxs-p');
            const runs = p.runs.filter((x) => x.br || x.text !== '');
            const sizes = runs.filter((x) => !x.br).map((x) => x.size || 24);
            const maxSize = sizes.length ? Math.max(...sizes) : (p.end.size || 24);
            const font = (runs.find((x) => !x.br) || p.end).font;
            const st = para.style;
            st.textAlign = { l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify' }[p.align] || 'left';
            if (p.rtl) st.direction = 'rtl';
            st.fontSize = `calc(var(--fs, 1) * ${r2(maxSize)}px)`;
            st.fontFamily = fontStack(font);
            const reduce = 1 - (text.lnReduce || 0);
            if (p.lineSpacing && p.lineSpacing.px) st.lineHeight = r2(p.lineSpacing.px * reduce) + 'px';
            else st.lineHeight = r2(lineFactor(font) * (p.lineSpacing ? p.lineSpacing.pct : 1) * reduce);
            // presentation apps sit text slightly lower in its line than browsers do (measured against LibreOffice)
            const lead = 0.045 * maxSize * (p.lineSpacing && p.lineSpacing.pct ? p.lineSpacing.pct : 1);
            if (!(p.lineSpacing && p.lineSpacing.px)) { st.position = 'relative'; st.top = `calc(var(--fs, 1) * ${r2(lead)}px)`; }
            const space = (sp) => (sp.px != null ? sp.px : sp.pct * maxSize);
            if (p.spaceBefore && !first) st.marginTop = `calc(var(--fs, 1) * ${r2(space(p.spaceBefore))}px)`;
            if (p.spaceAfter) st.marginBottom = `calc(var(--fs, 1) * ${r2(space(p.spaceAfter))}px)`;
            if (p.marL || p.indent) {
                st.paddingLeft = r2(p.marL) + 'px';
                st.textIndent = r2(p.indent) + 'px';
            }
            if (p.bullet) {
                const bu = el('span', 'pxs-bullet');
                const firstRun = runs.find((x) => !x.br) || p.end;
                bu.textContent = p.bullet.num ? numberLabel(p.bullet.num, p.bullet.n || 1) : bulletChar(p.bullet);
                runStyle(Object.assign({}, firstRun, { underline: false, strike: false, link: null }), bu);
                if (p.bullet.font && !p.bullet.num && !/wingdings|symbol|webdings/i.test(p.bullet.font)) bu.style.fontFamily = fontStack(p.bullet.font);
                if (p.bullet.color) bu.style.color = rgba(p.bullet.color);
                const bsz = p.bullet.size ? (p.bullet.size.px || (firstRun.size || 24) * p.bullet.size.pct) : (firstRun.size || 24);
                bu.style.fontSize = `calc(var(--fs, 1) * ${r2(bsz)}px)`;
                if (p.indent < 0) bu.style.minWidth = r2(-p.indent) + 'px';
                else bu.style.marginRight = '0.4em';
                para.appendChild(bu);
            }
            if (!runs.length || runs.every((x) => x.br)) {
                const s = el('span');
                runStyle(p.end, s);
                s.textContent = '\u200B';
                para.appendChild(s);
            }
            runs.forEach((r) => {
                if (r.br) { para.appendChild(el('br')); return; }
                const s = el(r.link ? 'a' : 'span', r.link ? 'pxs-link' : '');
                runStyle(r, s);
                s.textContent = r.text;
                if (r.link) {
                    if (r.link.url) s.dataset.url = r.link.url;
                    if (r.link.slide) s.dataset.slide = r.link.slide;
                    if (r.link.jump) s.dataset.jump = r.link.jump;
                    if (shapeId) s.dataset.shape = shapeId;
                }
                para.appendChild(s);
            });
            box.appendChild(para);
            first = false;
        }
        return box;
    }

    /* ---------------- shapes ---------------- */

    function renderShape(s, box) {
        const node = el('div', 'pxs-shape');
        node.dataset.id = s.id || '';
        node.dataset.kind = s.kind;
        if (s.name) node.dataset.name = s.name;
        const { x, y, w, h } = box;
        Object.assign(node.style, { left: r2(x) + 'px', top: r2(y) + 'px', width: r2(w) + 'px', height: r2(h) + 'px' });
        if (s.rot) node.style.transform = `rotate(${r2(s.rot)}deg)`;
        const flip = (s.flipH || s.flipV) ? `scale(${s.flipH ? -1 : 1}, ${s.flipV ? -1 : 1})` : '';
        if (s.shadow) node.style.filter = `drop-shadow(${r2(s.shadow.dx)}px ${r2(s.shadow.dy)}px ${r2(s.shadow.blur / 2)}px ${rgba(s.shadow.color)})`;

        if (s.kind === 'group') {
            if (flip) node.style.transform = (node.style.transform || '') + ' ' + flip;
            const sx = s.ch.w ? w / s.ch.w : 1, sy = s.ch.h ? h / s.ch.h : 1;
            for (const c of s.children) {
                node.appendChild(renderShape(c, { x: (c.x - s.ch.x) * sx, y: (c.y - s.ch.y) * sy, w: c.w * sx, h: c.h * sy }));
            }
            return node;
        }

        if (s.kind === 'pic') {
            const frame = el('div', 'pxs-pic');
            if (!isPlainRect(s.geom)) {
                const d = geometryPaths(s.geom, w, h).filter((p) => p.fill).map((p) => p.d).join(' ');
                frame.style.clipPath = `path('${d}')`;
            }
            if (s.unsupportedImage || !s.url) {
                frame.classList.add('pxs-missing');
                frame.textContent = s.unsupportedImage ? 'Picture format not supported yet' : 'Missing picture';
            } else {
                const img = el('img');
                img.src = s.url;
                img.alt = s.alt || '';
                img.draggable = false;
                const c = s.crop || { l: 0, t: 0, r: 0, b: 0 };
                const iw = w / Math.max(0.01, 1 - c.l - c.r), ih = h / Math.max(0.01, 1 - c.t - c.b);
                Object.assign(img.style, { width: r2(iw) + 'px', height: r2(ih) + 'px', left: r2(-c.l * iw) + 'px', top: r2(-c.t * ih) + 'px' });
                if (flip) img.style.transform = flip;
                if (s.opacity != null && s.opacity < 1) img.style.opacity = s.opacity;
                frame.appendChild(img);
            }
            node.appendChild(frame);
            if (s.line) node.appendChild(shapeSVG(Object.assign({}, s, { fill: null }), w, h, false));
            if (s.media) {
                node.classList.add('pxs-media');
                node.dataset.media = s.media.kind;
            }
            if (s.link) node.classList.add('pxs-linked');
            return node;
        }

        if (s.kind === 'table') {
            node.appendChild(renderTable(s.table, w, h));
            return node;
        }

        if (s.kind === 'unsupported') {
            node.classList.add('pxs-unsupported');
            node.appendChild(el('span')).textContent = s.what === 'chart' ? '📊 Chart (coming later)' : '🧩 Object (coming later)';
            return node;
        }

        // ordinary shape
        if (s.fill || s.line) {
            const g = shapeSVG(s, w, h, true);
            if (flip) { g.style.transform = flip; g.style.transformOrigin = 'center'; }
            node.appendChild(g);
        }
        if (s.text) {
            const t = renderText(s.text, 'box', s.id);
            const tr = textRect(s.geom, w, h);
            if (tr.l || tr.t || tr.r !== w || tr.b !== h) Object.assign(t.style, { inset: 'auto', left: r2(tr.l) + 'px', top: r2(tr.t) + 'px', width: r2(tr.r - tr.l) + 'px', height: r2(tr.b - tr.t) + 'px' });
            if (s.flipV) t.style.transform = 'rotate(180deg)';
            node.appendChild(t);
        }
        if (s.link) node.classList.add('pxs-linked');
        return node;
    }

    function renderTable(table, w, h) {
        const t = el('table', 'pxs-table');
        const cg = el('colgroup');
        for (const c of table.cols) cg.appendChild(el('col', '', { width: r2(c) + 'px' }));
        t.appendChild(cg);
        const border = (l) => (l ? `${r2(Math.max(l.width || 1, 0.5))}px solid ${rgba(l.color)}` : '');
        for (const row of table.rows) {
            const tr = el('tr', '', { height: r2(row.h) + 'px' });
            for (const c of row.cells) {
                if (c.hMerge || c.vMerge) continue;
                const td = el('td');
                if (c.span > 1) td.colSpan = c.span;
                if (c.rowSpan > 1) td.rowSpan = c.rowSpan;
                td.style.background = cssPaint(c.fill);
                if (c.borders.l) td.style.borderLeft = border(c.borders.l);
                if (c.borders.r) td.style.borderRight = border(c.borders.r);
                if (c.borders.t) td.style.borderTop = border(c.borders.t);
                if (c.borders.b) td.style.borderBottom = border(c.borders.b);
                if (c.text) {
                    td.style.verticalAlign = c.text.anchor === 'ctr' ? 'middle' : c.text.anchor === 'b' ? 'bottom' : 'top';
                    td.appendChild(renderText(c.text, 'cell'));
                }
                tr.appendChild(td);
            }
            t.appendChild(tr);
        }
        return t;
    }

    /* ---------------- slide ---------------- */

    function render(deck, index) {
        const slide = deck.slides[index];
        const root = el('div', 'pxs-slide');
        root.dataset.slide = String(slide.number);
        Object.assign(root.style, { width: deck.width + 'px', height: deck.height + 'px', background: cssPaint(slide.background) });
        for (const s of slide.shapes) root.appendChild(renderShape(s, s));
        return root;
    }

    /** Shrink text that PowerPoint would auto-fit ("shrink text on overflow"). Call once the slide is in the page. */
    function fit(root) {
        for (const box of root.querySelectorAll('.pxs-text[data-shrink]')) {
            let scale = parseFloat(box.style.getPropertyValue('--fs')) || 1;
            let guard = 0;
            while (box.scrollHeight > box.clientHeight + 1 && scale > 0.35 && guard++ < 40) {
                scale = Math.round((scale - 0.025) * 1000) / 1000;
                box.style.setProperty('--fs', scale);
            }
        }
    }

    /** Render a slide into `container`, scaled to fit while keeping its proportions. */
    function mount(container, deck, index) {
        container.classList.add('pxs-stage');
        container.textContent = '';
        const slideEl = render(deck, index);
        const holder = el('div', 'pxs-holder');
        holder.appendChild(slideEl);
        container.appendChild(holder);
        const layout = () => {
            const k = Math.min(container.clientWidth / deck.width, container.clientHeight / deck.height) || 1;
            slideEl.style.transform = `scale(${k})`;
            holder.style.width = deck.width * k + 'px';
            holder.style.height = deck.height * k + 'px';
        };
        layout();
        if (container._pxsObserver) container._pxsObserver.disconnect();
        if (window.ResizeObserver) {
            container._pxsObserver = new ResizeObserver(layout);
            container._pxsObserver.observe(container);
        }
        const done = (document.fonts && document.fonts.ready) || Promise.resolve();
        done.then(() => fit(slideEl));
        return slideEl;
    }

    /* ---------------- base styles (injected once) ---------------- */

    const CSS = `
.pxs-stage{display:flex;align-items:center;justify-content:center;overflow:hidden}
.pxs-holder{position:relative;flex:none;box-shadow:0 10px 40px rgba(0,0,0,.45)}
.pxs-slide{position:absolute;left:0;top:0;transform-origin:0 0;overflow:hidden;font-kerning:normal;
  -webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;user-select:none;color:#000;line-height:1.2}
.pxs-slide *{box-sizing:border-box}
.pxs-shape{position:absolute;transform-origin:50% 50%}
.pxs-geom{position:absolute;left:0;top:0;overflow:visible;pointer-events:none}
.pxs-text{position:absolute;inset:0;display:flex;flex-direction:column;overflow:visible;overflow-wrap:break-word;tab-size:8}
.pxs-text.pxs-cell-text{position:static;inset:auto;display:block}
.pxs-text.pxs-nowrap{overflow:visible}
.pxs-p{margin:0;min-height:0}
.pxs-bullet{display:inline-block;text-indent:0}
.pxs-pic{position:absolute;inset:0;overflow:hidden}
.pxs-pic img{position:absolute;max-width:none;display:block}
.pxs-missing,.pxs-unsupported{display:flex;align-items:center;justify-content:center;background:repeating-linear-gradient(45deg,#eee 0 10px,#e2e2e2 10px 20px);
  color:#555;font:600 14px/1.2 'Noto Sans',sans-serif;text-align:center;outline:2px dashed #aaa;outline-offset:-2px}
.pxs-table{border-collapse:collapse;table-layout:fixed;width:100%;height:100%}
.pxs-table td{padding:0;overflow:hidden}
a.pxs-link{color:inherit;cursor:pointer}
`;
    if (!document.getElementById('pxs-css')) {
        const st = document.createElement('style');
        st.id = 'pxs-css';
        st.textContent = CSS;
        document.head.appendChild(st);
    }

    window.SlideRender = { render, mount, fit, _presetPaths: presetPaths };
})();
