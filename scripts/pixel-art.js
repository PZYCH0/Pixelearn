/*
 * Pixelearn pixel art: sprites, themed scenery and the road, drawn on a low-resolution
 * canvas that CSS scales up with `image-rendering: pixelated`. Every shape is filled
 * pixel by pixel (no anti-aliasing), so the art stays crisp on any projector.
 * No image files: everything here works offline.
 */
(function (global) {
    'use strict';

    // Sprites: one character per pixel, '.' is transparent, letters index the palette.
    const SPRITES = {
        tree: { p: { g: '#4cbb3a', d: '#2b7a24', b: '#7a4a22' }, rows: ['...gg...', '..gggg..', '.ggdggg.', 'gggggdgg', '.gdgggg.', '...bb...', '...bb...', '..bbbb..'] },
        pine: { p: { g: '#2f9e44', d: '#1d6b2e', b: '#6b3f1d' }, rows: ['...gg...', '..gggg..', '...gg...', '..gdgg..', '.gggggg.', 'ggdggggg', '...bb...', '...bb...'] },
        snowpine: { p: { g: '#ffffff', d: '#3f8f6a', b: '#6b3f1d' }, rows: ['...gg...', '..gddg..', '...gg...', '..gddg..', '.gddddg.', 'gddgdddg', '...bb...', '...bb...'] },
        palm: { p: { g: '#3fb34f', b: '#8a5a2b' }, rows: ['.gg..gg.', 'gggggggg', 'g..bb..g', '...b....', '...bb...', '....b...', '....b...', '...bbb..'] },
        bush: { p: { g: '#45b649', d: '#2b7a24' }, rows: ['..gggg..', '.gggdgg.', 'ggdggggg', 'gggggdgg'] },
        flower: { p: { f: '#ff6fb5', y: '#ffd84d', g: '#2b9a3a' }, rows: ['.fff.', 'ffyff', '.fff.', '..g..', '.gg..'] },
        rock: { p: { r: '#9aa3ad', d: '#5f6670' }, rows: ['..rr..', '.rrrr.', 'rrrdrr', 'dddddd'] },
        cactus: { p: { c: '#3f9f45', d: '#2a6e2f' }, rows: ['...cc...', '.c.cc...', '.c.cd.c.', '.cccd.c.', '...cccc.', '...cd...', '...cd...', '...cd...'] },
        wave: { p: { w: '#ffffff' }, rows: ['.ww.....', 'w..w..ww', '....ww..'] },
        building: { p: { d: '#5b3a8f', w: '#f3e3c3', y: '#ffd84d' }, rows: ['.dddddd.', '.wwwwww.', '.wywwyw.', '.wwwwww.', '.wywwyw.', '.wwwwww.', '.wwddww.', '.wwddww.'] },
        mountain: { p: { r: '#6f7f94', d: '#4f5d70', s: '#ffffff' }, rows: ['.....s......', '....sss.....', '...rrsrr....', '..rrrrrrr.s.', '.rrdrrrrrsss', 'rrrrrdrrrrrr', 'rrrrrrrrdrrr'] },
        flake: { p: { s: '#ffffff' }, rows: ['..s..', 's.s.s', '.sss.', 's.s.s', '..s..'] },
        snowman: { p: { w: '#ffffff', k: '#1f2937', o: '#ff8c1a', s: '#c9dff0' }, rows: ['..kkk..', '.kkkkk.', '..www..', '.wkwkw.', '..wow..', '..www..', '.wwwww.', 'wwswwww', '.wwwws.'] },
        cabin: { p: { b: '#8b5a2b', r: '#c0392b', w: '#ffd84d', d: '#4a2c12' }, rows: ['....rr....', '...rrrr...', '..rrrrrr..', '.rrrrrrrr.', '..bbbbbb..', '..bwbbwb..', '..bbbddb..', '..bbbddb..'] },
        minaret: { p: { s: '#f0c98b', d: '#b07a3a', g: '#2e8b57', w: '#5a3a1a' }, rows: ['..gg..', '..gg..', '.dddd.', '.ssss.', '.swws.', '.ssss.', 'dddddd', '.ssss.', '.swws.', '.ssss.', '.ssss.', '.swws.', '.ssss.', '.ssss.', '.sdds.', 'ssssss'] },
        kasbah: { p: { s: '#d99a55', d: '#9a5a2a', w: '#4a2a15' }, rows: ['d.d.d....d.d.d', 'sssss....sssss', 'swsws.d.dswsws', 'ssssssssssssss', 'sswsssssssswss', 'ssssssddssssss', 'sssssdwwdsssss', 'ddddddwwdddddd'] },
        lighthouse: { p: { y: '#ffe066', k: '#1f2937', r: '#e03131', w: '#ffffff' }, rows: ['..yy..', '.kkkk.', '.kyyk.', '.kkkk.', '..rr..', '..ww..', '.rrrr.', '.wwww.', '.rrrr.', '.wwww.', '.rrrr.', 'kkkkkk'] },
        boat: { p: { w: '#ffffff', b: '#8b5a2b', r: '#e03131' }, rows: ['....r.....', '...ww.....', '..www.....', '....b.....', 'bbbbbbbbbb', '.bbbbbbbb.'] },
        cloud: { p: { w: '#ffffff', s: '#dbe9f5' }, rows: ['.....wwww.......', '...wwwwwwww.....', '.wwwwwwwwwwwww..', 'wwwwwwwwwwwwwwww', '.ssssssssssssss.'] },
        star: { p: { y: '#ffd84d', o: '#c77d00' }, rows: ['...y...', '..yyy..', 'yyyyyyy', '.yyyyy.', '..yoy..', '.yy.yy.', 'yy...yy'] },
        stargray: { p: { y: '#5b6472', o: '#3b4250' }, rows: ['...y...', '..yyy..', 'yyyyyyy', '.yyyyy.', '..yoy..', '.yy.yy.', 'yy...yy'] },
        heart: { p: { k: '#1a0b2e', p: '#f953c6', l: '#ffc2ec', w: '#ffffff', e: '#1a0b2e', m: '#7a1050' }, rows: ['.kkk...kkk.', 'kpplk.kpppk', 'kplppkppppk', 'kpppppppppk', 'kpwepppwepk', '.kpppmpppk.', '..kpppppk..', '...kpppk...', '....kpk....', '.....k.....'] },
        gate: { p: { k: '#2b2b33', g: '#8d8d99' }, rows: ['kk..........kk', 'kgkkkkkkkkkkgk', 'kgk.k.kk.k.kgk', 'kgk.k.kk.k.kgk', 'kgkkkkkkkkkkgk', 'kgk.k.kk.k.kgk', 'kgk.k.kk.k.kgk', 'kgk.k.kk.k.kgk', 'kkk.k.kk.k.kkk'] },
        gateopen: { p: { k: '#2b2b33', g: '#8d8d99' }, rows: ['kk..........kk', 'kgkkkkkkkkkkgk', 'kgk........kgk', 'kgk........kgk', 'kgk........kgk', 'kgk........kgk', 'kgk........kgk', 'kgk........kgk', 'kkk........kkk'] },
        trophy: { p: { y: '#ffd84d', o: '#a0522d', w: '#fff3b0' }, rows: ['y.yyyyyy.y', 'y.ywyyyy.y', '.yywyyyyy.', '..yyyyyy..', '...yyyy...', '....yy....', '....yy....', '..oooooo..', '..oooooo..'] },
        sign: { p: { b: '#8b5a2b', w: '#f3d9a4' }, rows: ['wwwwwwww', 'wbbbbbbw', 'wwwwwwww', '...bb...', '...bb...', '...bb...'] }
    };

    // Each unit is an episode with its own scenery. Bright, saturated, readable from the back row.
    const THEMES = {
        city: {
            label: 'Medina', top: '#a985e6', bottom: '#cdb4f5', speck: '#9070d0', edge: '#5b3a8f', road: '#ffe9c7', dot: '#d9b98a',
            accent: '#f953c6', ink: '#2a1747', landmark: 'minaret', decor: ['building', 'palm', 'bush', 'flower', 'tree']
        },
        coast: {
            label: 'Coast', top: '#4cc3d9', bottom: '#f2dc9b', speck: '#e3c77c', edge: '#1b6f7d', road: '#fff6d8', dot: '#d9c28a',
            accent: '#0fb5c9', ink: '#0d3b44', landmark: 'lighthouse', decor: ['wave', 'boat', 'palm', 'rock', 'wave']
        },
        desert: {
            label: 'Desert', top: '#f2b45c', bottom: '#f9dc96', speck: '#dda04f', edge: '#9a5a1f', road: '#fff1cf', dot: '#d9a860',
            accent: '#ff9f1c', ink: '#4a2a0b', landmark: 'kasbah', decor: ['cactus', 'palm', 'rock', 'cactus']
        },
        forest: {
            label: 'Forest', top: '#3fae4a', bottom: '#86d977', speck: '#349b3f', edge: '#1f6b28', road: '#f7e7c1', dot: '#c9a96e',
            accent: '#2fbf4a', ink: '#0f3d16', landmark: 'cabin', decor: ['tree', 'pine', 'bush', 'flower', 'tree']
        },
        mountain: {
            label: 'Atlas', top: '#8fa1b8', bottom: '#c4d0dd', speck: '#7f91a8', edge: '#3b4656', road: '#f1ede4', dot: '#b8b0a0',
            accent: '#6c8cff', ink: '#1c2430', landmark: 'mountain', decor: ['pine', 'rock', 'mountain', 'pine']
        },
        snow: {
            label: 'Snow', top: '#bcdcf3', bottom: '#f4fbff', speck: '#a9cde8', edge: '#5b86ad', road: '#ffffff', dot: '#b9d3e8',
            accent: '#3ba7ff', ink: '#16324d', landmark: 'snowman', decor: ['snowpine', 'flake', 'snowpine', 'rock']
        }
    };

    function hex(c) {
        const n = parseInt(c.slice(1), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function mix(a, b, t) {
        const A = hex(a), B = hex(b);
        return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
    }

    function seeded(seedText) {
        let a = 0;
        for (const ch of String(seedText)) a = (a * 31 + ch.charCodeAt(0)) >>> 0;
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function spriteSize(name) {
        const s = SPRITES[name];
        return s ? { w: s.rows[0].length, h: s.rows.length } : { w: 0, h: 0 };
    }

    function drawSprite(ctx, name, x, y, scale, override) {
        const sprite = SPRITES[name];
        if (!sprite || !ctx) return;
        scale = scale || 1;
        sprite.rows.forEach((row, ry) => {
            let rx = 0;
            while (rx < row.length) {
                const ch = row[rx];
                if (ch === '.') { rx += 1; continue; }
                let run = 1;
                while (row[rx + run] === ch) run += 1;
                ctx.fillStyle = (override && override[ch]) || sprite.p[ch];
                ctx.fillRect(Math.round(x) + rx * scale, Math.round(y) + ry * scale, run * scale, scale);
                rx += run;
            }
        });
    }

    // A sprite with a 1px dark outline, for things that must stand out (mascot, stars).
    function drawOutlined(ctx, name, x, y, scale, outline) {
        const k = { };
        Object.keys(SPRITES[name].p).forEach(ch => { k[ch] = outline; });
        [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([dx, dy]) => drawSprite(ctx, name, x + dx * scale, y + dy * scale, scale, k));
        drawSprite(ctx, name, x, y, scale);
    }

    const urlCache = {};
    // Sprite as a PNG data URL, for <img> elements laid over the map. '' if canvas is unavailable.
    function spriteURL(name, scale, outline) {
        const key = `${name}|${scale}|${outline || ''}`;
        if (key in urlCache) return urlCache[key];
        const { w, h } = spriteSize(name);
        const pad = outline ? 1 : 0;
        const c = document.createElement('canvas');
        c.width = (w + pad * 2) * scale;
        c.height = (h + pad * 2) * scale;
        let ctx = null;
        try { ctx = c.getContext('2d'); } catch (e) { ctx = null; }
        if (!ctx) return (urlCache[key] = '');
        if (outline) drawOutlined(ctx, name, pad * scale, pad * scale, scale, outline);
        else drawSprite(ctx, name, 0, 0, scale);
        return (urlCache[key] = c.toDataURL('image/png'));
    }

    // Filled pixel disc (no anti-aliasing).
    function disc(ctx, cx, cy, r, color) {
        ctx.fillStyle = color;
        cx = Math.round(cx); cy = Math.round(cy);
        for (let dy = -r; dy <= r; dy++) {
            const dx = Math.floor(Math.sqrt(r * r - dy * dy) + 0.3);
            ctx.fillRect(cx - dx, cy + dy, dx * 2 + 1, 1);
        }
    }

    // Ground for one episode: stepped gradient, dithered steps, speckles.
    function paintBand(ctx, theme, top, bottom, width, rnd) {
        const step = 6;
        const rows = Math.max(1, Math.ceil((bottom - top) / step));
        for (let i = 0; i < rows; i++) {
            const y = top + i * step;
            const t = rows === 1 ? 0 : i / (rows - 1);
            ctx.fillStyle = mix(theme.top, theme.bottom, t);
            ctx.fillRect(0, y, width, Math.min(step, bottom - y));
            if (i > 0) { // dither the seam between two steps
                ctx.fillStyle = mix(theme.top, theme.bottom, (i - 1) / (rows - 1));
                for (let x = (i % 2); x < width; x += 2) ctx.fillRect(x, y, 1, 1);
            }
        }
        // Soft ground patches give the terrain some variation.
        const patches = Math.max(2, Math.round((bottom - top) / 70));
        ctx.save();
        ctx.globalAlpha = 0.13;
        for (let i = 0; i < patches; i++) {
            disc(ctx, rnd() * width, top + rnd() * (bottom - top), 14 + Math.floor(rnd() * 22), theme.speck);
        }
        ctx.restore();
        // Light speckle: a few darker grains and a few highlights.
        const count = Math.round(width * (bottom - top) / 160);
        for (let i = 0; i < count; i++) {
            ctx.fillStyle = i % 3 === 0 ? mix(theme.bottom, '#ffffff', 0.35) : theme.speck;
            ctx.fillRect(Math.floor(rnd() * width), top + Math.floor(rnd() * (bottom - top)), 2, 1);
        }
    }

    // Blend the seam between two episodes with a checkerboard.
    function ditherSeam(ctx, y, width, colorAbove) {
        ctx.fillStyle = colorAbove;
        for (let r = 0; r < 6; r++) {
            for (let x = r % 2; x < width; x += 2) {
                if (r < 3 || (x + r) % 4 === 0) ctx.fillRect(x, y + r, 1, 1);
            }
        }
    }

    // Scatter decorations, keeping clear of the road and the buttons.
    function paintDecor(ctx, theme, top, bottom, width, rnd, avoid, landmarkAt) {
        const placed = [];
        const clear = (x, y, w, h) => {
            const cx = x + w / 2, cy = y + h / 2;
            return avoid.every(a => Math.hypot(a.x - cx, a.y - cy) > a.r + Math.max(w, h) / 2) &&
                placed.every(p => Math.abs(p.x - cx) > (p.w + w) / 2 + 2 || Math.abs(p.y - cy) > (p.h + h) / 2 + 2);
        };
        if (landmarkAt) {
            const { w, h } = spriteSize(theme.landmark);
            const s = 2;
            drawSprite(ctx, theme.landmark, landmarkAt.x - (w * s) / 2, landmarkAt.y - h * s, s);
            placed.push({ x: landmarkAt.x, y: landmarkAt.y - (h * s) / 2, w: w * s, h: h * s });
        }
        // Compose, don't scatter: fewer props, mostly towards the edges, open ground by the road.
        const tries = Math.round((bottom - top) * width / 430);
        for (let i = 0; i < tries; i++) {
            const name = theme.decor[Math.floor(rnd() * theme.decor.length)];
            const s = rnd() < 0.35 ? 2 : 1;
            const { w, h } = spriteSize(name);
            const r = rnd();
            const edge = width * 0.3;
            const fx = r < 0.4 ? rnd() * edge : r < 0.8 ? width - edge + rnd() * edge : rnd() * width;
            const x = Math.max(0, Math.min(width - w * s, Math.floor(fx - (w * s) / 2)));
            const y = top + Math.floor(rnd() * Math.max(1, bottom - top - h * s));
            if (!clear(x, y, w * s, h * s)) continue;
            drawSprite(ctx, name, x, y, s);
            placed.push({ x: x + (w * s) / 2, y: y + (h * s) / 2, w: w * s, h: h * s });
        }
    }

    // Sample a smooth Catmull-Rom curve through points, about one sample per pixel.
    function sampleCurve(points) {
        const out = [];
        for (let i = 0; i < points.length - 1; i++) {
            const p0 = points[i - 1] || points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] || points[i + 1];
            const n = Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y)));
            for (let s = 0; s < n; s++) {
                const t = s / n, t2 = t * t, t3 = t2 * t;
                out.push({
                    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                    y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
                    seg: i
                });
            }
        }
        if (points.length) out.push({ ...points[points.length - 1], seg: points.length - 1 });
        return out;
    }

    // The road: dark edge, sand-coloured surface, gold where the class has travelled, dashed centre.
    function paintRoad(ctx, points, opts) {
        if (points.length < 2) return;
        const samples = sampleCurve(points);
        samples.forEach(p => disc(ctx, p.x, p.y + 2, 8, 'rgba(0,0,0,0.18)'));
        samples.forEach(p => disc(ctx, p.x, p.y, 8, opts.edge));
        samples.forEach(p => disc(ctx, p.x, p.y, 6, p.seg < opts.travelledUpTo ? '#ffd84d' : opts.road));
        let dist = 0;
        for (let i = 1; i < samples.length; i++) {
            dist += Math.hypot(samples[i].x - samples[i - 1].x, samples[i].y - samples[i - 1].y);
            if (dist % 9 < 1.1) {
                ctx.fillStyle = samples[i].seg < opts.travelledUpTo ? '#e0a800' : opts.dot;
                ctx.fillRect(Math.round(samples[i].x) - 1, Math.round(samples[i].y) - 1, 2, 2);
            }
        }
    }

    // Dotted trail to a side quest.
    function paintTrail(ctx, from, to, color) {
        const n = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 5);
        ctx.fillStyle = color;
        for (let i = 1; i < n; i++) {
            ctx.fillRect(Math.round(from.x + (to.x - from.x) * i / n) - 1, Math.round(from.y + (to.y - from.y) * i / n) - 1, 3, 3);
        }
    }

    // A short scenery strip, used as the banner behind a level's title.
    function paintStrip(canvas, theme, seedText) {
        let ctx = null;
        try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
        if (!ctx) return;
        const w = canvas.width, h = canvas.height, rnd = seeded(seedText);
        paintBand(ctx, theme, 0, h, w, rnd);
        paintDecor(ctx, theme, 4, h - 2, w, rnd, [{ x: w / 2, y: h / 2, r: w * 0.22 }], { x: w - 30, y: h - 2 });
    }

    global.PixelArt = Object.freeze({
        SPRITES, THEMES, seeded, mix, spriteSize, drawSprite, drawOutlined, spriteURL, disc,
        paintBand, ditherSeam, paintDecor, paintRoad, paintTrail, sampleCurve, paintStrip
    });
})(window);
