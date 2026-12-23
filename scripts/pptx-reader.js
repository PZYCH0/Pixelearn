/* ==========================================================================
   Pixelearn — PowerPoint reader
   Opens a .pptx (PowerPoint, Google Slides, LibreOffice exports) in the
   browser, with no server and no library, and turns it into a plain model
   the slide renderer can draw:

     const deck = await PptxReader.open(arrayBuffer)
     deck = { width, height, slides: [{ number, background, shapes, notes,
              media, links, timing }], close() }

   Units: everything is converted to slide pixels (1 px = 9525 EMU, 96 dpi),
   so a 16:9 deck is 1280 × 720 px; font sizes are in px too.
   Inheritance (master → layout → slide, placeholders, theme colours, text
   styles) is resolved here so the renderer never has to look at XML.
   ========================================================================== */
(function () {
    'use strict';

    const EMU_PX = 9525;
    const PT_PX = 96 / 72;
    const px = (emu) => (Number(emu) || 0) / EMU_PX;

    /* ---------------- ZIP (central directory + DecompressionStream) ---------------- */

    async function unzip(buf) {
        const u8 = new Uint8Array(buf);
        const dv = new DataView(buf);
        let eocd = -1;
        for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) {
            if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
        }
        if (eocd < 0) throw new Error('This file is not a PowerPoint (.pptx) file.');
        const count = dv.getUint16(eocd + 10, true);
        let p = dv.getUint32(eocd + 16, true);
        const entries = new Map();
        const dec = new TextDecoder();
        for (let n = 0; n < count; n++) {
            if (dv.getUint32(p, true) !== 0x02014b50) break;
            const method = dv.getUint16(p + 10, true);
            const csize = dv.getUint32(p + 20, true);
            const nameLen = dv.getUint16(p + 28, true);
            const extraLen = dv.getUint16(p + 30, true);
            const commentLen = dv.getUint16(p + 32, true);
            const local = dv.getUint32(p + 42, true);
            const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
            entries.set(name, { method, csize, local });
            p += 46 + nameLen + extraLen + commentLen;
        }
        const cache = new Map();
        async function bytes(name) {
            const e = entries.get(name);
            if (!e) return null;
            const lnl = dv.getUint16(e.local + 26, true);
            const lel = dv.getUint16(e.local + 28, true);
            const start = e.local + 30 + lnl + lel;
            const raw = u8.subarray(start, start + e.csize);
            if (e.method === 0) return raw;
            if (e.method !== 8) throw new Error('Unsupported compression in ' + name);
            const input = new ReadableStream({ start(c) { c.enqueue(raw.slice()); c.close(); } });
            const reader = input.pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            const chunks = [];
            let total = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                chunks.push(value);
                total += value.length;
            }
            const out = new Uint8Array(total);
            let o = 0;
            for (const c of chunks) { out.set(c, o); o += c.length; }
            return out;
        }
        return {
            has: (n) => entries.has(n),
            names: () => [...entries.keys()],
            bytes,
            async text(name) {
                if (cache.has(name)) return cache.get(name);
                const b = await bytes(name);
                const t = b ? dec.decode(b) : null;
                cache.set(name, t);
                return t;
            },
        };
    }

    /* ---------------- XML helpers (match on localName, ignore prefixes) ---------------- */

    const parser = new DOMParser();
    function parseXML(text) {
        if (!text) return null;
        const doc = parser.parseFromString(text, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length) return null;
        return doc.documentElement;
    }
    function kids(el, name) {
        const out = [];
        if (!el) return out;
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c);
        return out;
    }
    function kid(el, name) {
        if (!el) return null;
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
        return null;
    }
    function path(el, ...names) {
        let cur = el;
        for (const n of names) { cur = kid(cur, n); if (!cur) return null; }
        return cur;
    }
    function find(el, name) {
        if (!el) return null;
        const all = el.getElementsByTagName('*');
        for (let i = 0; i < all.length; i++) if (all[i].localName === name) return all[i];
        return null;
    }
    function findAll(el, name) {
        const out = [];
        if (!el) return out;
        const all = el.getElementsByTagName('*');
        for (let i = 0; i < all.length; i++) if (all[i].localName === name) out.push(all[i]);
        return out;
    }
    const attr = (el, n) => (el ? el.getAttribute(n) : null);
    const num = (el, n, d) => { const v = attr(el, n); return v == null || v === '' ? d : Number(v); };
    const bool = (el, n) => { const v = attr(el, n); return v === '1' || v === 'true'; };
    function rid(el, n) {
        if (!el) return null;
        return el.getAttribute('r:' + n) || el.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', n);
    }

    function resolvePath(base, target) {
        if (target.startsWith('/')) return target.slice(1);
        const parts = base.split('/'); parts.pop();
        for (const seg of target.split('/')) {
            if (seg === '..') parts.pop();
            else if (seg && seg !== '.') parts.push(seg);
        }
        return parts.join('/');
    }

    async function readRels(zip, partPath) {
        const i = partPath.lastIndexOf('/');
        const relPath = partPath.slice(0, i) + '/_rels/' + partPath.slice(i + 1) + '.rels';
        const root = parseXML(await zip.text(relPath));
        const map = {};
        for (const r of kids(root, 'Relationship')) {
            const external = attr(r, 'TargetMode') === 'External';
            const target = attr(r, 'Target') || '';
            map[attr(r, 'Id')] = {
                type: (attr(r, 'Type') || '').split('/').pop(),
                target: external ? target : resolvePath(partPath, target),
                external,
            };
        }
        return map;
    }
    const relOfType = (rels, type) => Object.values(rels).find((r) => r.type === type);

    /* ---------------- Colours ---------------- */

    const PRESET_COLORS = {
        black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00',
        orange: 'FFA500', purple: '800080', gray: '808080', grey: '808080', darkGray: 'A9A9A9', lightGray: 'D3D3D3',
        navy: '000080', teal: '008080', maroon: '800000', lime: '00FF00', cyan: '00FFFF', magenta: 'FF00FF',
        pink: 'FFC0CB', brown: 'A52A2A', gold: 'FFD700', silver: 'C0C0C0', darkBlue: '00008B', darkRed: '8B0000',
        darkGreen: '006400', lightBlue: 'ADD8E6', skyBlue: '87CEEB', violet: 'EE82EE', indigo: '4B0082',
    };
    const SYS_COLORS = { windowText: '000000', window: 'FFFFFF', btnFace: 'F0F0F0', highlight: '3399FF', btnText: '000000' };

    function hexToRgb(hex) {
        const n = parseInt(hex, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function rgbToHsl([r, g, b]) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
            h /= 6;
        }
        return [h, s, l];
    }
    function hslToRgb([h, s, l]) {
        if (s === 0) return [l * 255, l * 255, l * 255];
        const f = (p, q, t) => {
            if (t < 0) t += 1; if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
    }

    function schemeColor(name, ctx) {
        const v = (ctx.clrMap && ctx.clrMap[name]) || name;
        const hex = ctx.theme && ctx.theme.colors[v];
        if (!hex) return null;
        const [r, g, b] = hexToRgb(hex);
        return { r, g, b, a: 1 };
    }

    // PowerPoint applies tint/shade in linear light, not on the sRGB numbers
    const toLinear = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    const fromLinear = (v) => { v = Math.min(1, Math.max(0, v)); return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); };

    const COLOR_TAGS = ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'];

    /** Reads the first colour element inside `el` (e.g. a solidFill). Returns {r,g,b,a} or null. */
    function readColor(el, ctx) {
        if (!el) return null;
        let c = COLOR_TAGS.includes(el.localName) ? el : null;
        if (!c) for (const t of COLOR_TAGS) { c = kid(el, t); if (c) break; }
        if (!c) return null;
        let rgb;
        switch (c.localName) {
            case 'srgbClr': rgb = hexToRgb(attr(c, 'val') || '000000'); break;
            case 'sysClr': rgb = hexToRgb(attr(c, 'lastClr') || SYS_COLORS[attr(c, 'val')] || '000000'); break;
            case 'prstClr': rgb = hexToRgb(PRESET_COLORS[attr(c, 'val')] || '000000'); break;
            case 'scrgbClr': rgb = ['r', 'g', 'b'].map((k) => Math.round(255 * Math.pow(num(c, k, 0) / 100000, 1 / 2.2))); break;
            case 'hslClr': rgb = hslToRgb([num(c, 'hue', 0) / 21600000, num(c, 'sat', 0) / 100000, num(c, 'lum', 0) / 100000]); break;
            case 'schemeClr': {
                let v = attr(c, 'val');
                if (v === 'phClr') {
                    if (!ctx.phClr) return null;
                    rgb = [ctx.phClr.r, ctx.phClr.g, ctx.phClr.b];
                    break;
                }
                v = (ctx.clrMap && ctx.clrMap[v]) || v;
                rgb = hexToRgb((ctx.theme && ctx.theme.colors[v]) || '000000');
                break;
            }
        }
        let a = 1;
        for (const m of kids(c)) {
            const val = num(m, 'val', 0) / 100000;
            switch (m.localName) {
                case 'alpha': a = val; break;
                case 'alphaMod': a *= val; break;
                case 'lumMod': { const h = rgbToHsl(rgb); h[2] *= val; rgb = hslToRgb(h); break; }
                case 'lumOff': { const h = rgbToHsl(rgb); h[2] = Math.min(1, Math.max(0, h[2] + val)); rgb = hslToRgb(h); break; }
                case 'satMod': { const h = rgbToHsl(rgb); h[1] = Math.min(1, h[1] * val); rgb = hslToRgb(h); break; }
                case 'tint': rgb = rgb.map((x) => fromLinear(toLinear(x) * val + (1 - val))); break;
                case 'shade': rgb = rgb.map((x) => fromLinear(toLinear(x) * val)); break;
                case 'inv': rgb = rgb.map((x) => 255 - x); break;
                case 'gray': { const g = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]; rgb = [g, g, g]; break; }
            }
        }
        return { r: Math.round(rgb[0]), g: Math.round(rgb[1]), b: Math.round(rgb[2]), a };
    }

    /* ---------------- Fills, lines, effects ---------------- */

    function readFill(parent, ctx, rels) {
        if (!parent) return undefined;
        if (kid(parent, 'noFill')) return null;
        const solid = kid(parent, 'solidFill');
        if (solid) { const color = readColor(solid, ctx); return color ? { type: 'solid', color } : null; }
        const grad = kid(parent, 'gradFill');
        if (grad) {
            const stops = kids(kid(grad, 'gsLst'), 'gs').map((gs) => ({ pos: num(gs, 'pos', 0) / 1000, color: readColor(gs, ctx) }))
                .filter((s) => s.color).sort((a, b) => a.pos - b.pos);
            if (!stops.length) return null;
            const lin = kid(grad, 'lin');
            const pathEl = kid(grad, 'path');
            return { type: 'grad', stops, angle: lin ? num(lin, 'ang', 0) / 60000 : 90, radial: !!pathEl && !lin };
        }
        const blip = kid(parent, 'blipFill');
        if (blip) {
            const b = kid(blip, 'blip');
            const r = rels[rid(b, 'embed')];
            if (r && !r.external) return { type: 'image', src: r.target, tile: !!kid(blip, 'tile') };
            return null;
        }
        const patt = kid(parent, 'pattFill');
        if (patt) {
            const fg = readColor(kid(patt, 'fgClr'), ctx);
            const bg = readColor(kid(patt, 'bgClr'), ctx);
            const color = bg && fg ? { r: (fg.r + bg.r) >> 1, g: (fg.g + bg.g) >> 1, b: (fg.b + bg.b) >> 1, a: 1 } : fg || bg;
            return color ? { type: 'solid', color } : null;
        }
        if (kid(parent, 'grpFill')) return ctx.groupFill === undefined ? null : ctx.groupFill;
        return undefined; // nothing said: inherit
    }

    function readLine(ln, ctx) {
        if (!ln) return undefined;
        if (kid(ln, 'noFill')) return null;
        const solid = kid(ln, 'solidFill');
        const grad = kid(ln, 'gradFill');
        let color = solid ? readColor(solid, ctx) : grad ? readColor(find(grad, 'gs'), ctx) : undefined;
        const w = attr(ln, 'w');
        const dash = attr(kid(ln, 'prstDash'), 'val');
        const end = (n) => { const e = kid(ln, n); const t = attr(e, 'type'); return t && t !== 'none' ? { type: t, w: attr(e, 'w') || 'med', len: attr(e, 'len') || 'med' } : null; };
        const out = {};
        if (color !== undefined) out.color = color;
        if (w != null) out.width = px(w);
        if (dash) out.dash = dash;
        const head = end('headEnd'), tail = end('tailEnd');
        if (head) out.head = head;
        if (tail) out.tail = tail;
        if (attr(ln, 'cap')) out.cap = attr(ln, 'cap');
        return out;
    }

    function readShadow(spPr, ctx) {
        if (spPr && !kid(spPr, 'effectLst')) return undefined;
        const sh = path(spPr, 'effectLst', 'outerShdw');
        if (!sh) return null;
        const color = readColor(sh, ctx);
        if (!color) return null;
        const dist = px(num(sh, 'dist', 0)), dir = num(sh, 'dir', 0) / 60000 * Math.PI / 180;
        return { dx: dist * Math.cos(dir), dy: dist * Math.sin(dir), blur: px(num(sh, 'blurRad', 0)), color };
    }

    /* ---------------- Text styles ---------------- */

    function readRunProps(rPr, ctx, rels, into) {
        const o = into || {};
        if (!rPr) return o;
        const sz = attr(rPr, 'sz'); if (sz) o.size = Number(sz) / 100 * PT_PX;
        if (attr(rPr, 'b') != null) o.bold = bool(rPr, 'b');
        if (attr(rPr, 'i') != null) o.italic = bool(rPr, 'i');
        const u = attr(rPr, 'u'); if (u) o.underline = u !== 'none';
        const st = attr(rPr, 'strike'); if (st) o.strike = st !== 'noStrike';
        const bl = attr(rPr, 'baseline'); if (bl) o.baseline = Number(bl) / 1000;
        const cap = attr(rPr, 'cap'); if (cap) o.caps = cap;
        const spc = attr(rPr, 'spc'); if (spc) o.spacing = Number(spc) / 100 * PT_PX;
        const fill = readFill(rPr, ctx, rels);
        if (fill === null) o.color = null;
        else if (fill && fill.type === 'solid') o.color = fill.color;
        else if (fill && fill.type === 'grad') o.color = fill.stops[0].color;
        const hl = kid(rPr, 'highlight'); if (hl) o.highlight = readColor(hl, ctx);
        const latin = kid(rPr, 'latin');
        const tf = attr(latin, 'typeface');
        if (tf) o.font = tf;
        const ea = attr(kid(rPr, 'ea'), 'typeface'); if (ea && !o.font) o.eaFont = ea;
        return o;
    }

    function readParaProps(pPr, ctx, rels, into) {
        const o = into || {};
        if (!pPr) return o;
        for (const k of ['algn', 'marL', 'indent', 'rtl', 'lvl']) {
            const v = attr(pPr, k);
            if (v == null) continue;
            if (k === 'marL' || k === 'indent') o[k] = px(v);
            else if (k === 'rtl') o.rtl = v === '1';
            else o[k] = v;
        }
        const spacing = (n) => {
            const e = kid(pPr, n);
            if (!e) return undefined;
            const pct = kid(e, 'spcPct'), pts = kid(e, 'spcPts');
            if (pct) return { pct: num(pct, 'val', 100000) / 100000 };
            if (pts) return { px: num(pts, 'val', 0) / 100 * PT_PX };
            return undefined;
        };
        const ls = spacing('lnSpc'); if (ls) o.lineSpacing = ls;
        const sb = spacing('spcBef'); if (sb) o.spaceBefore = sb;
        const sa = spacing('spcAft'); if (sa) o.spaceAfter = sa;
        if (kid(pPr, 'buNone')) o.bullet = null;
        const buChar = kid(pPr, 'buChar');
        const buNum = kid(pPr, 'buAutoNum');
        const buBlip = kid(pPr, 'buBlip');
        if (buChar) o.bullet = Object.assign({}, o.bullet || {}, { char: attr(buChar, 'char') || '•', num: undefined });
        if (buNum) o.bullet = Object.assign({}, o.bullet || {}, { num: attr(buNum, 'type') || 'arabicPeriod', start: num(buNum, 'startAt', 1), char: undefined });
        if (buBlip) o.bullet = Object.assign({}, o.bullet || {}, { char: '•' });
        const buFont = attr(kid(pPr, 'buFont'), 'typeface'); if (buFont) o.bulletFont = buFont;
        const buClr = kid(pPr, 'buClr'); if (buClr) o.bulletColor = readColor(buClr, ctx);
        const buPct = kid(pPr, 'buSzPct'); if (buPct) o.bulletSize = { pct: num(buPct, 'val', 100000) / 100000 };
        const buPts = kid(pPr, 'buSzPts'); if (buPts) o.bulletSize = { px: num(buPts, 'val', 0) / 100 * PT_PX };
        const def = kid(pPr, 'defRPr');
        if (def) o.run = readRunProps(def, ctx, rels, Object.assign({}, o.run || {}));
        return o;
    }

    /** One level (1..9) out of an <a:lstStyle>/<p:titleStyle>-like element. */
    function levelFrom(listEl, lvl, ctx, rels) {
        if (!listEl) return null;
        const e = kid(listEl, 'lvl' + lvl + 'pPr');
        return e ? readParaProps(e, ctx, rels, {}) : null;
    }
    function mergePara(base, add) {
        if (!add) return base;
        const out = Object.assign({}, base, add);
        out.run = Object.assign({}, base.run || {}, add.run || {});
        if (add.bullet && base.bullet) out.bullet = Object.assign({}, base.bullet, add.bullet);
        return out;
    }

    /* ---------------- Theme ---------------- */

    async function readTheme(zip, themePath) {
        const root = parseXML(await zip.text(themePath));
        const theme = { colors: {}, major: 'Calibri Light', minor: 'Calibri', fillStyles: [], lineStyles: [], bgStyles: [], root };
        if (!root) return theme;
        const scheme = find(root, 'clrScheme');
        for (const c of kids(scheme)) {
            const col = readColor(c, { theme: { colors: {} } });
            if (col) theme.colors[c.localName] = [col.r, col.g, col.b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
        }
        const fonts = find(root, 'fontScheme');
        theme.major = attr(path(fonts, 'majorFont', 'latin'), 'typeface') || theme.major;
        theme.minor = attr(path(fonts, 'minorFont', 'latin'), 'typeface') || theme.minor;
        const fmt = find(root, 'fmtScheme');
        theme.fillStyles = kids(kid(fmt, 'fillStyleLst'));
        theme.lineStyles = kids(kid(fmt, 'lnStyleLst'));
        theme.bgStyles = kids(kid(fmt, 'bgFillStyleLst'));
        theme.effectStyles = kids(kid(fmt, 'effectStyleLst'));
        return theme;
    }

    function readClrMap(el) {
        const m = {};
        if (!el) return m;
        for (const a of el.attributes) m[a.name] = a.value;
        return m;
    }

    /* ---------------- Geometry (custom paths + guide formulas) ---------------- */

    function evalGuides(gdLst, w, h, avOverrides) {
        const v = {
            w, h, l: 0, t: 0, r: w, b: h, hc: w / 2, vc: h / 2, wd2: w / 2, hd2: h / 2, wd4: w / 4, hd4: h / 4,
            wd8: w / 8, hd8: h / 8, wd3: w / 3, hd3: h / 3, wd6: w / 6, hd6: h / 6, wd10: w / 10, wd12: w / 12, wd32: w / 32,
            ss: Math.min(w, h), ls: Math.max(w, h), cd2: 10800000, cd4: 5400000, cd8: 2700000, '3cd4': 16200000, '3cd8': 8100000,
            '5cd8': 13500000, '7cd8': 18900000,
        };
        v.ssd2 = v.ss / 2; v.ssd4 = v.ss / 4; v.ssd6 = v.ss / 6; v.ssd8 = v.ss / 8; v.ssd16 = v.ss / 16; v.ssd32 = v.ss / 32;
        const val = (x) => (x in v ? v[x] : Number(x));
        const ang = (a) => (a / 60000) * Math.PI / 180;
        const run = (gd) => {
            const name = attr(gd, 'name');
            if (avOverrides && name in avOverrides) { v[name] = avOverrides[name]; return; }
            const f = (attr(gd, 'fmla') || '').trim().split(/\s+/);
            const [op, a, b, c] = [f[0], val(f[1]), val(f[2]), val(f[3])];
            let r = 0;
            switch (op) {
                case 'val': r = a; break;
                case '*/': r = (a * b) / (c || 1); break;
                case '+-': r = a + b - c; break;
                case '+/': r = (a + b) / (c || 1); break;
                case '?:': r = a > 0 ? b : c; break;
                case 'abs': r = Math.abs(a); break;
                case 'at2': r = (Math.atan2(b, a) * 180 / Math.PI) * 60000; break;
                case 'cat2': r = a * Math.cos(Math.atan2(c, b)); break;
                case 'sat2': r = a * Math.sin(Math.atan2(c, b)); break;
                case 'cos': r = a * Math.cos(ang(b)); break;
                case 'sin': r = a * Math.sin(ang(b)); break;
                case 'tan': r = a * Math.tan(ang(b)); break;
                case 'max': r = Math.max(a, b); break;
                case 'min': r = Math.min(a, b); break;
                case 'mod': r = Math.sqrt(a * a + b * b + c * c); break;
                case 'pin': r = b < a ? a : b > c ? c : b; break;
                case 'sqrt': r = Math.sqrt(a); break;
                default: r = 0;
            }
            v[name] = r;
        };
        for (const gd of kids(gdLst, 'gd')) run(gd);
        return { v, val };
    }

    function readCustomGeometry(cust, w, h) {
        const avOver = {};
        const { v, val } = evalGuides(kid(cust, 'gdLst'), w, h, avOver);
        void v;
        const paths = [];
        for (const p of kids(kid(cust, 'pathLst'), 'path')) {
            const pw = num(p, 'w', 0) || w, ph = num(p, 'h', 0) || h;
            const sx = pw ? w / pw : 1, sy = ph ? h / ph : 1;
            let d = '';
            let cx = 0, cy = 0;
            const pt = (e) => [val(attr(e, 'x')) * sx, val(attr(e, 'y')) * sy];
            for (const c of kids(p)) {
                if (c.localName === 'moveTo') { const [x, y] = pt(kid(c, 'pt')); d += `M${x} ${y}`; cx = x; cy = y; }
                else if (c.localName === 'lnTo') { const [x, y] = pt(kid(c, 'pt')); d += `L${x} ${y}`; cx = x; cy = y; }
                else if (c.localName === 'cubicBezTo') { const ps = kids(c, 'pt').map(pt); d += 'C' + ps.map((q) => q.join(' ')).join(' '); [cx, cy] = ps[2]; }
                else if (c.localName === 'quadBezTo') { const ps = kids(c, 'pt').map(pt); d += 'Q' + ps.map((q) => q.join(' ')).join(' '); [cx, cy] = ps[1]; }
                else if (c.localName === 'arcTo') {
                    const wR = val(attr(c, 'wR')) * sx, hR = val(attr(c, 'hR')) * sy;
                    const st = val(attr(c, 'stAng')) / 60000 * Math.PI / 180, sw = val(attr(c, 'swAng')) / 60000 * Math.PI / 180;
                    const ocx = cx - wR * Math.cos(st), ocy = cy - hR * Math.sin(st);
                    const ex = ocx + wR * Math.cos(st + sw), ey = ocy + hR * Math.sin(st + sw);
                    d += `A${wR} ${hR} 0 ${Math.abs(sw) > Math.PI ? 1 : 0} ${sw > 0 ? 1 : 0} ${ex} ${ey}`;
                    cx = ex; cy = ey;
                }
                else if (c.localName === 'close') d += 'Z';
            }
            paths.push({ d, fill: attr(p, 'fill') !== 'none', stroke: attr(p, 'stroke') !== '0' });
        }
        return { custom: paths };
    }

    function readGeometry(spPr, w, h) {
        const prst = kid(spPr, 'prstGeom');
        if (prst) {
            const adj = {};
            for (const gd of kids(kid(prst, 'avLst'), 'gd')) {
                const f = (attr(gd, 'fmla') || '').split(' ');
                if (f[0] === 'val') adj[attr(gd, 'name')] = Number(f[1]);
            }
            return { prst: attr(prst, 'prst') || 'rect', adj };
        }
        const cust = kid(spPr, 'custGeom');
        if (cust) return readCustomGeometry(cust, w, h);
        return null;
    }

    /* ---------------- Placeholders ---------------- */

    function phInfo(nvEl) {
        const ph = path(nvEl, 'nvPr', 'ph');
        if (!ph) return null;
        return { type: attr(ph, 'type') || 'obj', idx: attr(ph, 'idx') };
    }
    const masterPhType = (t) => (t === 'ctrTitle' ? 'title' : ['subTitle', 'obj', 'body', 'tbl', 'chart', 'pic', 'media', 'clipArt', 'dgm'].includes(t) ? 'body' : t);
    function textStyleFor(type) {
        if (type === 'title' || type === 'ctrTitle') return 'titleStyle';
        if (['dt', 'ftr', 'sldNum', 'hdr'].includes(type)) return 'otherStyle';
        return 'bodyStyle';
    }
    function nvOf(el) { return kid(el, 'nvSpPr') || kid(el, 'nvPicPr') || kid(el, 'nvGraphicFramePr') || kid(el, 'nvGrpSpPr') || kid(el, 'nvCxnSpPr'); }

    function indexPlaceholders(spTree) {
        const list = [];
        for (const el of findAll(spTree, 'sp').concat(findAll(spTree, 'pic'))) {
            const info = phInfo(nvOf(el));
            if (info) list.push({ el, ...info });
        }
        return list;
    }
    function matchPlaceholder(list, info, byTypeOnly) {
        if (!list || !info) return null;
        if (!byTypeOnly && info.idx != null) {
            const m = list.find((p) => p.idx === info.idx);
            if (m) return m.el;
        }
        const want = byTypeOnly ? masterPhType(info.type) : info.type;
        const m = list.find((p) => (byTypeOnly ? masterPhType(p.type) : p.type) === want)
            || (!byTypeOnly && list.find((p) => masterPhType(p.type) === masterPhType(info.type)));
        return m ? m.el : null;
    }

    /* ---------------- Shapes ---------------- */

    function readXfrm(spPr) {
        const x = kid(spPr, 'xfrm');
        if (!x) return null;
        const off = kid(x, 'off'), ext = kid(x, 'ext');
        const o = {
            x: px(num(off, 'x', 0)), y: px(num(off, 'y', 0)), w: px(num(ext, 'cx', 0)), h: px(num(ext, 'cy', 0)),
            rot: num(x, 'rot', 0) / 60000, flipH: bool(x, 'flipH'), flipV: bool(x, 'flipV'),
        };
        const chOff = kid(x, 'chOff'), chExt = kid(x, 'chExt');
        if (chOff) { o.chX = px(num(chOff, 'x', 0)); o.chY = px(num(chOff, 'y', 0)); }
        if (chExt) { o.chW = px(num(chExt, 'cx', 0)); o.chH = px(num(chExt, 'cy', 0)); }
        return o;
    }

    function linkFrom(el, rels) {
        if (!el) return null;
        const action = attr(el, 'action') || '';
        const r = rels[rid(el, 'id')];
        if (action.startsWith('ppaction://media')) return null;
        if (action.includes('hlinkshowjump')) {
            const jump = (action.match(/jump=(\w+)/) || [])[1];
            return jump ? { jump } : null;
        }
        if (r && r.type === 'slide') return { slidePath: r.target };
        if (r && r.external) return { url: r.target };
        if (r) return { file: r.target };
        return null;
    }

    function paragraphText(p) {
        let s = '';
        for (const c of kids(p)) {
            if (c.localName === 'r' || c.localName === 'fld') s += (kid(c, 't') || {}).textContent || '';
            else if (c.localName === 'br') s += '\n';
        }
        return s;
    }

    function readText(txBody, chain, ctx, rels, opts) {
        if (!txBody) return null;
        // body properties: inherited attrs, slide wins
        const bodies = (opts.bodyChain || []).concat([kid(txBody, 'bodyPr')]).filter(Boolean);
        const B = { anchor: 't', l: 91440, t: 45720, r: 91440, b: 45720, wrap: 'square', vert: 'horz', autofit: null, fontScale: 1, lnReduce: 0, anchorCtr: false };
        for (const bp of bodies) {
            for (const [k, a] of [['anchor', 'anchor'], ['l', 'lIns'], ['t', 'tIns'], ['r', 'rIns'], ['b', 'bIns'], ['wrap', 'wrap'], ['vert', 'vert']]) {
                const v = attr(bp, a);
                if (v != null) B[k] = ['l', 't', 'r', 'b'].includes(k) ? Number(v) : v;
            }
            if (attr(bp, 'anchorCtr') != null) B.anchorCtr = bool(bp, 'anchorCtr');
            if (kid(bp, 'normAutofit')) {
                const na = kid(bp, 'normAutofit');
                B.autofit = 'shrink';
                B.fontScale = num(na, 'fontScale', 100000) / 100000;
                B.lnReduce = num(na, 'lnSpcReduction', 0) / 100000;
            } else if (kid(bp, 'spAutoFit')) B.autofit = 'grow';
            else if (kid(bp, 'noAutofit')) B.autofit = null;
        }
        const lst = kid(txBody, 'lstStyle');
        const paras = [];
        let autoNum = {};
        for (const p of kids(txBody, 'p')) {
            const pPr = kid(p, 'pPr');
            const lvl = Math.min(9, Math.max(1, num(pPr, 'lvl', 0) + 1));
            let P = { run: {} };
            for (const src of chain) P = mergePara(P, levelFrom(src, lvl, ctx, rels));
            // a shape's style font colour beats the deck defaults, but not the shape's own styles
            if (opts.baseRun) P.run = Object.assign({}, P.run, opts.baseRun);
            P = mergePara(P, levelFrom(lst, lvl, ctx, rels));
            P = mergePara(P, readParaProps(pPr, ctx, rels, {}));
            const runs = [];
            for (const c of kids(p)) {
                if (c.localName === 'r' || c.localName === 'fld') {
                    const R = readRunProps(kid(c, 'rPr'), ctx, rels, Object.assign({}, P.run));
                    let text = (kid(c, 't') || {}).textContent || '';
                    if (c.localName === 'fld' && (attr(c, 'type') || '').startsWith('slidenum') && opts.slideNumber) text = String(opts.slideNumber);
                    const link = linkFrom(kid(kid(c, 'rPr'), 'hlinkClick'), rels);
                    if (link) {
                        R.link = link;
                        if (!kid(kid(c, 'rPr'), 'solidFill')) R.color = schemeColor('hlink', ctx) || R.color;
                        R.underline = R.underline !== false;
                    }
                    runs.push(Object.assign(R, { text }));
                } else if (c.localName === 'br') {
                    runs.push(Object.assign(readRunProps(kid(c, 'rPr'), ctx, rels, Object.assign({}, P.run)), { br: true }));
                }
            }
            const end = readRunProps(kid(p, 'endParaRPr'), ctx, rels, Object.assign({}, P.run));
            // auto-numbering continues across paragraphs of the same level
            let bullet = P.bullet || null;
            const hasText = runs.some((r) => r.text && r.text.length);
            if (bullet && !hasText) bullet = null;
            if (bullet && bullet.num) {
                const key = lvl + bullet.num;
                autoNum[key] = (autoNum[key] || (bullet.start || 1) - 1) + 1;
                for (const k of Object.keys(autoNum)) if (Number(k[0]) > lvl) delete autoNum[k];
                bullet = Object.assign({}, bullet, { n: autoNum[key] });
            } else if (!bullet || !bullet.num) {
                for (const k of Object.keys(autoNum)) if (Number(k[0]) >= lvl) delete autoNum[k];
            }
            paras.push({
                align: P.algn || 'l', marL: P.marL || 0, indent: P.indent || 0, rtl: !!P.rtl,
                lineSpacing: P.lineSpacing || null, spaceBefore: P.spaceBefore || null, spaceAfter: P.spaceAfter || null,
                bullet: bullet ? Object.assign({}, bullet, { font: P.bulletFont, color: P.bulletColor, size: P.bulletSize }) : null,
                runs, end, level: lvl,
            });
        }
        const text = paras.map((p) => p.runs.map((r) => (r.br ? '\n' : r.text)).join('')).join('\n');
        return {
            anchor: B.anchor, anchorCtr: B.anchorCtr, insets: [px(B.l), px(B.t), px(B.r), px(B.b)], wrap: B.wrap !== 'none',
            vert: B.vert, autofit: B.autofit, fontScale: B.fontScale, lnReduce: B.lnReduce, paras, plain: text,
        };
    }

    function fontFace(name, theme) {
        if (!name) return theme.minor;
        if (name.startsWith('+mj')) return theme.major;
        if (name.startsWith('+mn')) return theme.minor;
        return name;
    }

    /** Resolves theme fonts inside a text model (fonts like "+mn-lt" become real names). */
    function resolveFonts(text, theme) {
        if (!text) return;
        for (const p of text.paras) {
            for (const r of p.runs.concat([p.end])) r.font = fontFace(r.font, theme);
            if (p.bullet && p.bullet.font) p.bullet.font = fontFace(p.bullet.font, theme);
        }
    }

    async function readShapeTree(spTree, S) {
        const out = [];
        for (let el of kids(spTree)) {
            if (el.localName === 'AlternateContent') {
                el = kid(kid(el, 'Fallback'), 'sp') || kid(kid(el, 'Fallback'), 'pic') || kid(kid(el, 'Fallback'), 'grpSp') || kid(kid(el, 'Fallback'), 'graphicFrame')
                    || kid(kid(el, 'Choice'), 'sp') || kid(kid(el, 'Choice'), 'pic') || kid(kid(el, 'Choice'), 'grpSp') || kid(kid(el, 'Choice'), 'graphicFrame');
                if (!el) continue;
            }
            const shape = await readShape(el, S);
            if (shape) out.push(shape);
        }
        return out;
    }

    async function readShape(el, S) {
        const name = el.localName;
        if (!['sp', 'pic', 'cxnSp', 'grpSp', 'graphicFrame'].includes(name)) return null;
        const nv = nvOf(el);
        const cNvPr = kid(nv, 'cNvPr');
        if (bool(cNvPr, 'hidden')) return null;
        const ph = phInfo(nv);
        if (ph && S.skipPlaceholders) return null;
        const ctx = S.ctx, rels = S.rels;
        const base = { id: attr(cNvPr, 'id'), name: attr(cNvPr, 'name') || '', alt: attr(cNvPr, 'descr') || '' };
        const shapeLink = linkFrom(kid(cNvPr, 'hlinkClick'), rels);
        if (shapeLink) base.link = shapeLink;

        // placeholder inheritance
        const layoutPh = ph && S.layoutPh ? matchPlaceholder(S.layoutPh, ph, false) : null;
        const masterPh = ph && S.masterPh ? matchPlaceholder(S.masterPh, ph, true) : null;
        const spPr = kid(el, 'spPr') || kid(el, 'grpSpPr');
        const inheritFrom = [layoutPh, masterPh].filter(Boolean);

        let xf = readXfrm(spPr) || (name === 'graphicFrame' ? readXfrm(el) : null);
        if (!xf) for (const p of inheritFrom) { xf = readXfrm(kid(p, 'spPr')); if (xf) break; }
        if (!xf) xf = { x: 0, y: 0, w: 0, h: 0, rot: 0 };
        const box = { x: xf.x, y: xf.y, w: xf.w, h: xf.h, rot: xf.rot || 0, flipH: !!xf.flipH, flipV: !!xf.flipV };

        if (name === 'grpSp') {
            const sub = Object.assign({}, S, { ctx: Object.assign({}, ctx, { groupFill: readFill(spPr, ctx, rels) }) });
            const children = await readShapeTree(el, sub);
            return Object.assign(base, box, {
                kind: 'group', children,
                ch: { x: xf.chX || 0, y: xf.chY || 0, w: xf.chW || xf.w || 1, h: xf.chH || xf.h || 1 },
            });
        }

        // style references (<p:style>) give default fill/line/font colours
        const style = kid(el, 'style');
        let styleFill, styleLine, styleFont, styleShadow = null;
        if (style) {
            const fr = kid(style, 'fillRef'), lr = kid(style, 'lnRef'), fo = kid(style, 'fontRef');
            const fi = num(fr, 'idx', 0), li = num(lr, 'idx', 0);
            if (fr && fi > 0) {
                const phClr = readColor(fr, ctx);
                const st = fi >= 1001 ? S.theme.bgStyles[fi - 1001] : S.theme.fillStyles[fi - 1];
                if (st) { const holder = document.createElementNS('x', 'h'); holder.appendChild(st.cloneNode(true)); styleFill = readFill(holder, Object.assign({}, ctx, { phClr }), rels); }
                if (styleFill === undefined && phClr) styleFill = { type: 'solid', color: phClr };
            }
            if (lr && li > 0) {
                const phClr = readColor(lr, ctx);
                const st = S.theme.lineStyles[li - 1];
                styleLine = st ? readLine(st, Object.assign({}, ctx, { phClr })) : (phClr ? { color: phClr, width: 1 } : undefined);
                if (styleLine && styleLine.color === undefined && phClr) styleLine.color = phClr;
            }
            const er = kid(style, 'effectRef'), ei = num(er, 'idx', 0);
            if (er && ei > 0 && S.theme.effectStyles && S.theme.effectStyles[ei - 1]) {
                styleShadow = readShadow(S.theme.effectStyles[ei - 1], Object.assign({}, ctx, { phClr: readColor(er, ctx) })) || null;
            }
            if (fo) {
                const c = readColor(fo, ctx);
                styleFont = {};
                if (c) styleFont.color = c;
                const idx = attr(fo, 'idx');
                if (idx === 'major') styleFont.font = '+mj-lt';
                else if (idx === 'minor') styleFont.font = '+mn-lt';
            }
        }

        let fill = readFill(spPr, ctx, rels);
        if (fill === undefined) for (const p of inheritFrom) { fill = readFill(kid(p, 'spPr'), ctx, S.rels); if (fill !== undefined) break; }
        if (fill === undefined) fill = styleFill === undefined ? null : styleFill;
        let line = readLine(kid(spPr, 'ln'), ctx);
        if (line === undefined) for (const p of inheritFrom) { line = readLine(kid(kid(p, 'spPr'), 'ln'), ctx); if (line !== undefined) break; }
        if (line && styleLine) line = Object.assign({}, styleLine, line);
        if (line === undefined) line = styleLine || null;
        if (line && line.color === undefined) line.color = styleLine ? styleLine.color : null;
        if (line && line.width === undefined) line.width = 0.75 * PT_PX;
        if (line && !line.color) line = line.head || line.tail ? Object.assign(line, { color: { r: 0, g: 0, b: 0, a: 1 } }) : null;

        const shape = Object.assign(base, box, {
            fill, line, shadow: (() => { const own = readShadow(spPr, ctx); return own === undefined ? styleShadow : own; })(),
            geom: readGeometry(spPr, box.w, box.h) || (inheritFrom.length ? readGeometry(kid(inheritFrom[0], 'spPr'), box.w, box.h) : null) || { prst: 'rect', adj: {} },
        });
        if (ph) shape.placeholder = ph.type;

        if (name === 'pic') {
            shape.kind = 'pic';
            const blipFill = kid(el, 'blipFill');
            const blip = kid(blipFill, 'blip');
            const r = rels[rid(blip, 'embed')] || rels[rid(blip, 'link')];
            shape.src = r ? (r.external ? r.target : r.target) : null;
            shape.external = !!(r && r.external);
            const sr = kid(blipFill, 'srcRect');
            if (sr) shape.crop = { l: num(sr, 'l', 0) / 100000, t: num(sr, 't', 0) / 100000, r: num(sr, 'r', 0) / 100000, b: num(sr, 'b', 0) / 100000 };
            const amf = kid(blip, 'alphaModFix');
            if (amf) shape.opacity = num(amf, 'amt', 100000) / 100000;
            // svg variant (Office 2016+) is sharper than its png fallback
            const svgBlip = findAll(blip, 'svgBlip')[0];
            const svgRel = svgBlip && rels[rid(svgBlip, 'embed')];
            if (svgRel) shape.src = svgRel.target;
            // audio / video
            const nvPr = kid(nv, 'nvPr');
            const vf = kid(nvPr, 'videoFile'), af = kid(nvPr, 'audioFile');
            const p14 = find(nvPr, 'media');
            if (vf || af || p14) {
                const embedded = p14 && rels[rid(p14, 'embed')];
                const linked = rels[rid(vf || af, 'link')];
                const m = embedded || linked;
                if (m) {
                    const kind = af || /\.(mp3|wav|m4a|ogg|wma|aac)$/i.test(m.target) ? 'audio' : 'video';
                    shape.media = { kind, src: m.target, external: !!m.external, youtube: /youtu/.test(m.target) };
                    S.media.push({ shapeId: shape.id, ...shape.media });
                }
            }
            if (shape.src && /\.(emf|wmf)$/i.test(shape.src)) shape.unsupportedImage = true;
            return shape;
        }

        if (name === 'graphicFrame') {
            const gd = path(el, 'graphic', 'graphicData');
            const uri = attr(gd, 'uri') || '';
            if (uri.endsWith('/table')) {
                shape.kind = 'table';
                shape.table = readTable(kid(gd, 'tbl'), S);
                return shape;
            }
            if (uri.endsWith('/diagram')) {
                const relIds = kid(gd, 'relIds');
                const dm = rels[rid(relIds, 'dm')];
                // SmartArt: PowerPoint caches its drawn shapes in a drawing part
                const drawing = dm && await findDiagramDrawing(S, dm.target);
                if (drawing) {
                    const dRels = await readRels(S.zip, drawing);
                    const root = parseXML(await S.zip.text(drawing));
                    const tree = find(root, 'spTree');
                    const sub = Object.assign({}, S, { rels: dRels, skipPlaceholders: false, layoutPh: null, masterPh: null });
                    const children = tree ? await readShapeTree(tree, sub) : [];
                    return Object.assign(shape, { kind: 'group', children, ch: { x: 0, y: 0, w: box.w, h: box.h }, x: box.x, y: box.y, relative: true });
                }
            }
            if (uri.endsWith('/ole')) {
                const pic = find(gd, 'pic');
                if (pic) {
                    const inner = await readShape(pic, S);
                    if (inner) return Object.assign(inner, box);
                }
            }
            shape.kind = 'unsupported';
            shape.what = uri.endsWith('/chart') ? 'chart' : uri.endsWith('/diagram') ? 'diagram' : 'object';
            return shape;
        }

        // sp / cxnSp
        shape.kind = 'shape';
        const txBody = kid(el, 'txBody');
        if (txBody) {
            const chain = [];
            const bodyChain = [];
            if (ph) {
                const styleName = textStyleFor(ph.type);
                chain.push(path(S.masterRoot, 'txStyles', styleName));
                if (masterPh) { chain.push(path(masterPh, 'txBody', 'lstStyle')); bodyChain.push(path(masterPh, 'txBody', 'bodyPr')); }
                if (layoutPh) { chain.push(path(layoutPh, 'txBody', 'lstStyle')); bodyChain.push(path(layoutPh, 'txBody', 'bodyPr')); }
            } else {
                chain.push(S.defaultTextStyle);
            }
            const baseRun = styleFont ? Object.assign({}, styleFont) : null;
            const text = readText(txBody, chain.filter(Boolean), ctx, rels, { bodyChain, baseRun, slideNumber: S.slideNumber });
            resolveFonts(text, S.theme);
            if (text.plain.trim().length) shape.text = text;
        }
        // an empty placeholder shows nothing in a slideshow (its "Click to add…" prompt is for editing)
        if (ph && !shape.text && !fill && !line) return null;
        return shape;
    }

    async function findDiagramDrawing(S, dataPath) {
        // data part rels → diagramDrawing, or slide rels may list it directly
        const dRels = await readRels(S.zip, dataPath);
        let d = relOfType(dRels, 'diagramDrawing');
        if (d) return d.target;
        d = relOfType(S.rels, 'diagramDrawing');
        return d ? d.target : null;
    }

    // PowerPoint's default table look ("Medium Style 2"), used when a deck names a built-in style
    // that it doesn't spell out in ppt/tableStyles.xml.
    const MEDIUM2_IDS = {
        '{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}': 'accent1', '{21E4AEA4-8DFA-4A89-87EB-49C32662AFE8}': 'accent2',
        '{F5AB1C69-6EDB-4FF4-983F-18BD219EF322}': 'accent3', '{00A15C55-8517-42AA-B614-E9B94910E393}': 'accent4',
        '{7DF18680-E054-41AD-8BC1-D1AEF772440D}': 'accent5', '{93296810-A885-4BE3-A3E7-6D5BEEA58F35}': 'accent6',
        '{073A0DAA-6AF3-43AB-8588-CEC1D06C72B9}': 'dk1',
    };
    function medium2(acc) {
        const ln = (w, c) => `<a:ln w="${w}"><a:solidFill><a:schemeClr val="${c}"/></a:solidFill></a:ln>`;
        const fill = (t) => `<a:fill><a:solidFill><a:schemeClr val="${acc}">${t ? `<a:tint val="${t}"/>` : ''}</a:schemeClr></a:solidFill></a:fill>`;
        const strong = (bdr) => `<a:tcTxStyle b="on"><a:schemeClr val="lt1"/></a:tcTxStyle><a:tcStyle>${bdr || ''}${fill(0)}</a:tcStyle>`;
        const x = `<a:tblStyle xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
<a:wholeTbl><a:tcTxStyle><a:schemeClr val="dk1"/></a:tcTxStyle><a:tcStyle><a:tcBdr>
<a:left>${ln(12700, 'lt1')}</a:left><a:right>${ln(12700, 'lt1')}</a:right><a:top>${ln(12700, 'lt1')}</a:top><a:bottom>${ln(12700, 'lt1')}</a:bottom>
<a:insideH>${ln(12700, 'lt1')}</a:insideH><a:insideV>${ln(12700, 'lt1')}</a:insideV></a:tcBdr>${fill(20000)}</a:tcStyle></a:wholeTbl>
<a:band1H><a:tcStyle>${fill(40000)}</a:tcStyle></a:band1H><a:band1V><a:tcStyle>${fill(40000)}</a:tcStyle></a:band1V>
<a:lastCol>${strong()}</a:lastCol><a:firstCol>${strong()}</a:firstCol>
<a:lastRow>${strong(`<a:tcBdr><a:top>${ln(38100, 'lt1')}</a:top></a:tcBdr>`)}</a:lastRow>
<a:firstRow>${strong(`<a:tcBdr><a:bottom>${ln(38100, 'lt1')}</a:bottom></a:tcBdr>`)}</a:firstRow></a:tblStyle>`;
        return parseXML(x);
    }

    function tableStyleFor(id, S) {
        if (!id) return null;
        if (S.tableStyles && S.tableStyles[id]) return S.tableStyles[id];
        return medium2(MEDIUM2_IDS[id] || 'accent1');
    }

    function readTable(tbl, S) {
        const ctx = S.ctx, rels = S.rels;
        const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => px(num(c, 'w', 0)));
        const tblPr = kid(tbl, 'tblPr');
        const flags = {};
        for (const f of ['firstRow', 'lastRow', 'firstCol', 'lastCol', 'bandRow', 'bandCol']) flags[f] = bool(tblPr, f);
        const styleId = (kid(tblPr, 'tableStyleId') || {}).textContent || (kid(tblPr, 'tableStyleId') ? '' : S.defaultTableStyle);
        const style = tableStyleFor(styleId && styleId.trim(), S);
        const part = (name) => (style ? kid(style, name) : null);
        const trs = kids(tbl, 'tr');
        const nRows = trs.length, nCols = cols.length;

        // which style parts apply to a cell, weakest first
        function partsFor(ri, ci) {
            const list = ['wholeTbl'];
            const dr = ri - (flags.firstRow ? 1 : 0), dc = ci - (flags.firstCol ? 1 : 0);
            if (flags.bandRow && dr >= 0 && !(flags.lastRow && ri === nRows - 1)) list.push(dr % 2 === 0 ? 'band1H' : 'band2H');
            if (flags.bandCol && dc >= 0) list.push(dc % 2 === 0 ? 'band1V' : 'band2V');
            if (flags.lastCol && ci === nCols - 1) list.push('lastCol');
            if (flags.firstCol && ci === 0) list.push('firstCol');
            if (flags.lastRow && ri === nRows - 1) list.push('lastRow');
            if (flags.firstRow && ri === 0) list.push('firstRow');
            return list.map(part).filter(Boolean);
        }
        function edge(parts, which, inside) {
            let out;
            for (const pt of parts) {
                const bdr = path(pt, 'tcStyle', 'tcBdr');
                if (!bdr) continue;
                const e = kid(bdr, which) || (inside ? kid(bdr, inside) : null);
                const l = e ? readLine(kid(e, 'ln'), ctx) : undefined;
                if (l !== undefined) out = l && l.color ? l : null;
            }
            return out;
        }

        const rows = trs.map((tr, ri) => ({
            h: px(num(tr, 'h', 0)),
            cells: kids(tr, 'tc').map((tc, ci) => {
                const tcPr = kid(tc, 'tcPr');
                const parts = partsFor(ri, ci);
                let fill = readFill(tcPr, ctx, rels);
                if (fill === undefined) {
                    fill = null;
                    for (const pt of parts) { const f = readFill(path(pt, 'tcStyle', 'fill'), ctx, rels); if (f !== undefined) fill = f; }
                }
                const baseRun = {};
                for (const pt of parts) {
                    const tx = kid(pt, 'tcTxStyle');
                    if (!tx) continue;
                    const c = readColor(tx, ctx);
                    if (c) baseRun.color = c;
                    if (attr(tx, 'b')) baseRun.bold = attr(tx, 'b') === 'on';
                    if (attr(tx, 'i')) baseRun.italic = attr(tx, 'i') === 'on';
                }
                const own = (n) => { const l = readLine(kid(tcPr, n), ctx); return l === undefined ? undefined : (l && l.color ? l : null); };
                const pick = (n, which, inside) => { const o = own(n); return o !== undefined ? o : (edge(parts, which, inside) || null); };
                const text = readText(kid(tc, 'txBody'), [S.defaultTextStyle].filter(Boolean), ctx, rels, { baseRun });
                if (text) {
                    resolveFonts(text, S.theme);
                    const anchor = attr(tcPr, 'anchor');
                    if (anchor) text.anchor = anchor;
                    text.insets = [px(num(tcPr, 'marL', 91440)), px(num(tcPr, 'marT', 45720)), px(num(tcPr, 'marR', 91440)), px(num(tcPr, 'marB', 45720))];
                }
                return {
                    text, fill,
                    span: num(tc, 'gridSpan', 1), rowSpan: num(tc, 'rowSpan', 1),
                    hMerge: bool(tc, 'hMerge'), vMerge: bool(tc, 'vMerge'),
                    borders: {
                        l: pick('lnL', ci === 0 ? 'left' : 'insideV'), r: pick('lnR', ci === nCols - 1 ? 'right' : 'insideV'),
                        t: pick('lnT', ri === 0 ? 'top' : 'insideH'), b: pick('lnB', ri === nRows - 1 ? 'bottom' : 'insideH'),
                    },
                };
            }),
        }));
        return { cols, rows };
    }

    /* ---------------- Backgrounds ---------------- */

    function readBackground(cSld, ctx, rels, theme) {
        const bg = kid(cSld, 'bg');
        if (!bg) return undefined;
        const bgPr = kid(bg, 'bgPr');
        if (bgPr) return readFill(bgPr, ctx, rels) || null;
        const ref = kid(bg, 'bgRef');
        if (ref) {
            const idx = num(ref, 'idx', 0);
            const phClr = readColor(ref, ctx);
            const st = idx >= 1001 ? theme.bgStyles[idx - 1001] : theme.fillStyles[idx - 1];
            if (st) {
                const holder = document.createElementNS('x', 'h');
                holder.appendChild(st.cloneNode(true));
                const f = readFill(holder, Object.assign({}, ctx, { phClr }), rels);
                if (f) return f;
            }
            return phClr ? { type: 'solid', color: phClr } : null;
        }
        return undefined;
    }

    /* ---------------- Animations (read now, played in step 2) ---------------- */

    function readTiming(sld) {
        const timing = kid(sld, 'timing');
        if (!timing) return null;
        const main = findAll(timing, 'cTn').find((c) => attr(c, 'nodeType') === 'mainSeq');
        if (!main) return null;
        const steps = [];
        let current = null;
        for (const effect of findAll(main, 'cTn').filter((c) => attr(c, 'presetClass'))) {
            const type = attr(effect, 'nodeType');
            const targets = [...new Set(findAll(effect, 'spTgt').map((t) => attr(t, 'spid')))];
            const anim = findAll(effect, 'animEffect')[0];
            const dur = Math.max(...findAll(effect, 'cTn').map((c) => Number(attr(c, 'dur')) || 0), 0);
            const fx = {
                cls: attr(effect, 'presetClass'), preset: Number(attr(effect, 'presetID')), subtype: Number(attr(effect, 'presetSubtype')),
                filter: anim ? attr(anim, 'filter') : null, dur, delay: Number(attr(kid(kid(effect, 'stCondLst'), 'cond'), 'delay')) || 0,
                targets, trigger: type,
            };
            if (type === 'clickEffect' || !current) { current = { click: type === 'clickEffect', effects: [] }; steps.push(current); }
            current.effects.push(fx);
        }
        return steps.length ? { steps } : null;
    }

    /* ---------------- Notes ---------------- */

    async function readNotes(zip, rels) {
        const n = relOfType(rels, 'notesSlide');
        if (!n) return '';
        const root = parseXML(await zip.text(n.target));
        if (!root) return '';
        for (const sp of findAll(root, 'sp')) {
            const info = phInfo(nvOf(sp));
            if (info && info.type === 'body') return kids(kid(sp, 'txBody'), 'p').map(paragraphText).join('\n').trim();
        }
        return '';
    }

    /* ---------------- Media blobs ---------------- */

    const MIME = {
        png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', bmp: 'image/bmp',
        webp: 'image/webp', tif: 'image/tiff', tiff: 'image/tiff', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
        ogg: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', wmv: 'video/x-ms-wmv',
    };

    /* ---------------- Main ---------------- */

    async function open(buffer) {
        if (buffer instanceof Blob) buffer = await buffer.arrayBuffer();
        const zip = await unzip(buffer);
        if (!zip.has('ppt/presentation.xml')) throw new Error('This file is not a PowerPoint (.pptx) file.');
        const pres = parseXML(await zip.text('ppt/presentation.xml'));
        const presRels = await readRels(zip, 'ppt/presentation.xml');
        const sz = kid(pres, 'sldSz');
        const width = px(num(sz, 'cx', 12192000)), height = px(num(sz, 'cy', 6858000));
        const defaultTextStyle = kid(pres, 'defaultTextStyle');
        const tableStyles = {};
        const tsRoot = parseXML(await zip.text('ppt/tableStyles.xml'));
        for (const ts of kids(tsRoot, 'tblStyle')) tableStyles[attr(ts, 'styleId')] = ts;
        const defaultTableStyle = attr(tsRoot, 'def') || '';

        const urls = new Map();
        async function url(p) {
            if (!p) return null;
            if (urls.has(p)) return urls.get(p);
            const b = await zip.bytes(p);
            if (!b) return null;
            const ext = p.split('.').pop().toLowerCase();
            const u = URL.createObjectURL(new Blob([b], { type: MIME[ext] || 'application/octet-stream' }));
            urls.set(p, u);
            return u;
        }

        const parts = new Map(); // cache masters/layouts
        async function part(p) {
            if (parts.has(p)) return parts.get(p);
            const v = { root: parseXML(await zip.text(p)), rels: await readRels(zip, p) };
            parts.set(p, v);
            return v;
        }

        const slideList = kids(kid(pres, 'sldIdLst'), 'sldId').map((s) => presRels[rid(s, 'id')]).filter(Boolean);
        const slides = [];
        const pathToNumber = {};
        slideList.forEach((r, i) => { pathToNumber[r.target] = i + 1; });

        for (let i = 0; i < slideList.length; i++) {
            const slidePath = slideList[i].target;
            const slide = await part(slidePath);
            if (!slide.root) continue;
            const layoutRel = relOfType(slide.rels, 'slideLayout');
            const layout = layoutRel ? await part(layoutRel.target) : { root: null, rels: {} };
            const masterRel = relOfType(layout.rels, 'slideMaster');
            const master = masterRel ? await part(masterRel.target) : { root: null, rels: {} };
            const themeRel = relOfType(master.rels, 'theme');
            const themeKey = themeRel ? themeRel.target : '';
            if (!parts.has('theme:' + themeKey)) parts.set('theme:' + themeKey, await readTheme(zip, themeKey));
            const theme = parts.get('theme:' + themeKey);

            let clrMap = readClrMap(kid(master.root, 'clrMap'));
            const over = path(slide.root, 'clrMapOvr', 'overrideClrMapping') || path(layout.root, 'clrMapOvr', 'overrideClrMapping');
            if (over) clrMap = readClrMap(over);
            const ctx = { theme, clrMap };

            const masterTree = path(master.root, 'cSld', 'spTree');
            const layoutTree = path(layout.root, 'cSld', 'spTree');
            const slideTree = path(slide.root, 'cSld', 'spTree');
            const masterPh = indexPlaceholders(masterTree);
            const layoutPh = indexPlaceholders(layoutTree);
            const media = [];
            const common = { zip, theme, masterRoot: master.root, defaultTextStyle, tableStyles, defaultTableStyle, media, slideNumber: i + 1 };

            const showMaster = attr(slide.root, 'showMasterSp') !== '0' && attr(layout.root, 'showMasterSp') !== '0';
            const shapes = [];
            if (showMaster && masterTree) shapes.push(...await readShapeTree(masterTree, { ...common, ctx, rels: master.rels, skipPlaceholders: true, layer: 'master' }));
            if (attr(slide.root, 'showMasterSp') !== '0' && layoutTree) shapes.push(...await readShapeTree(layoutTree, { ...common, ctx, rels: layout.rels, skipPlaceholders: true, layer: 'layout' }));
            const own = await readShapeTree(slideTree, { ...common, ctx, rels: slide.rels, layoutPh, masterPh, isSlide: true });
            shapes.push(...own);

            const background = readBackground(kid(slide.root, 'cSld'), ctx, slide.rels, theme)
                ?? readBackground(kid(layout.root, 'cSld'), ctx, layout.rels, theme)
                ?? readBackground(kid(master.root, 'cSld'), ctx, master.rels, theme)
                ?? { type: 'solid', color: { r: 255, g: 255, b: 255, a: 1 } };

            // collect links (for "open video / link" buttons)
            const links = [];
            const walk = (list) => list.forEach((s) => {
                if (s.children) walk(s.children);
                if (s.link) links.push({ shapeId: s.id, ...s.link, label: s.alt || s.name });
                if (s.text) s.text.paras.forEach((p) => p.runs.forEach((r) => { if (r.link) links.push({ shapeId: s.id, ...r.link, label: r.text }); }));
            });
            walk(own);
            for (const l of links) if (l.slidePath) l.slide = pathToNumber[l.slidePath] || null;

            slides.push({
                number: i + 1, path: slidePath, background, shapes, links, media,
                notes: await readNotes(zip, slide.rels), timing: readTiming(slide.root),
                hidden: attr(slide.root, 'show') === '0',
            });
        }

        // turn every media path into a blob URL (images, audio, video)
        const resolveSrc = async (list) => {
            for (const s of list) {
                if (s.children) await resolveSrc(s.children);
                if (s.kind === 'pic' && s.src && !s.external) s.url = await url(s.src);
                if (s.kind === 'pic' && s.external) s.url = s.src;
                if (s.fill && s.fill.type === 'image') s.fill.url = await url(s.fill.src);
                if (s.media && !s.media.external) s.media.url = await url(s.media.src);
                if (s.media && s.media.external) s.media.url = s.media.src;
                if (s.kind === 'table') for (const row of s.table.rows) for (const c of row.cells) if (c.fill && c.fill.type === 'image') c.fill.url = await url(c.fill.src);
            }
        };
        for (const s of slides) {
            await resolveSrc(s.shapes);
            if (s.background && s.background.type === 'image') s.background.url = await url(s.background.src);
            for (const m of s.media) m.url = m.external ? m.src : await url(m.src);
        }

        const title = await (async () => {
            const core = parseXML(await zip.text('docProps/core.xml'));
            const t = find(core, 'title');
            return t && t.textContent.trim() ? t.textContent.trim() : '';
        })();

        return {
            width, height, slides, title,
            close() { for (const u of urls.values()) URL.revokeObjectURL(u); urls.clear(); },
        };
    }

    window.PptxReader = { open, _unzip: unzip };
})();
