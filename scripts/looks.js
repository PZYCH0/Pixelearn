/* ==========================================================================
   Pixelearn — looks (Appearance)
   Nine complete looks (pixel art is one of them), an accent colour, text size
   and an effects level. A look sets fonts and colours (styles/looks.css), the
   small pictures (heart, stars, clouds) and how the journey map is painted.

     Looks.apply(settings)           // { id, accent, text, effects }
     Looks.current()                 // the look object
     Looks.img('star')               // picture URL for this look
     Looks.paintMap(ctx, L, helpers) // smooth map painter (non-pixel looks)
     Looks.openPanel(settings, onChange)
   ========================================================================== */
(function () {
    'use strict';

    const LOOKS = [
        { id: 'pixel', name: 'Pixel Quest', desc: 'Retro pixel-art game. The original.', dark: true, accent: '#ff4fa3',
            swatch: ['#1b1038', '#ff4fa3', '#ffd23f', '#3ee07a'], map: 'pixel' },
        { id: 'clean', name: 'Clean', desc: 'Calm, modern and professional.', dark: false, accent: '#1667e0',
            swatch: ['#f2f7ff', '#1667e0', '#ffffff', '#14213d'], map: 'soft' },
        { id: 'playful', name: 'Playful', desc: 'Bright, round and cartoony.', dark: false, accent: '#c2410c',
            swatch: ['#fff4d6', '#c2410c', '#3ec1d3', '#7b4ff0'], map: 'emoji' },
        { id: 'contrast', name: 'High contrast', desc: 'Light and very readable, for weak projectors.', dark: false, accent: '#0050c8',
            swatch: ['#ffffff', '#0050c8', '#000000', '#ffd400'], map: 'clear' },
        { id: 'dark', name: 'Dark minimal', desc: 'Quiet and dark: your slides stand out.', dark: true, accent: '#7c9cff',
            swatch: ['#0e1015', '#7c9cff', '#1b1e27', '#e6e8ee'], map: 'night' },
        { id: 'chalk', name: 'Chalkboard', desc: 'Green board, chalk writing.', dark: true, accent: '#ffe66d',
            swatch: ['#26473a', '#ffe66d', '#f4f1e8', '#ff9fb2'], map: 'chalk' },
        { id: 'notebook', name: 'Notebook', desc: 'Lined paper and pencil doodles.', dark: false, accent: '#c9362f',
            swatch: ['#fbf7ec', '#c9362f', '#2f5fb3', '#3a3a3a'], map: 'paper' },
        { id: 'neon', name: 'Neon arcade', desc: 'Glowing lights in a dark arcade.', dark: true, accent: '#ff2bd6',
            swatch: ['#0b0420', '#ff2bd6', '#00f0ff', '#faff00'], map: 'neon' },
        { id: 'comic', name: 'Comic book', desc: 'Bold outlines, halftone dots, POW!', dark: false, accent: '#d31520',
            swatch: ['#fff7cc', '#d31520', '#1e88e5', '#111111'], map: 'comic' },
    ];
    const ACCENTS = ['#ff4fa3', '#e8202a', '#ff6b35', '#ffb300', '#3ee07a', '#13a89e', '#3ba7ff', '#1667e0', '#8b5cf6', '#6d4c41'];
    const TEXT_SIZES = [[0.9, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'Extra large']];
    const EFFECTS = [['full', 'Full', 'Confetti, motion and sounds'], ['gentle', 'Gentle', 'Less confetti and motion, softer sounds'], ['off', 'Off', 'No confetti, no motion, no sound effects']];

    const DEFAULTS = { id: 'pixel', accent: null, text: 1, effects: 'full' };
    let settings = { ...DEFAULTS };

    const byId = (id) => LOOKS.find((l) => l.id === id) || LOOKS[0];
    const current = () => byId(settings.id);
    const isPixel = () => current().id === 'pixel';

    /* ---------------- colours ---------------- */

    function hexRGB(hex) {
        const n = parseInt(String(hex).replace('#', '').padEnd(6, '0').slice(0, 6), 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    function mix(a, b, t) {
        const A = hexRGB(a), B = hexRGB(b);
        return '#' + A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, '0')).join('');
    }
    const luminance = (hex) => { const [r, g, b] = hexRGB(hex).map((x) => x / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    // Black or white, whichever reads better on this colour (WCAG contrast).
    const onColor = (hex) => { const n = parseInt(String(hex).slice(1), 16); const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((x) => x / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); const l = 0.2126 * r + 0.7152 * g + 0.0722 * b; return (l + 0.05) / 0.057 > 1.05 / (l + 0.05) ? '#141414' : '#ffffff'; };

    /* ---------------- apply ---------------- */

    const BASE_FONT = 'clamp(16px, 0.9vw + 6px, 21px)';
    let confettiWrapped = false;

    function apply(next) {
        settings = Object.assign({}, DEFAULTS, next || {});
        if (!LOOKS.some((l) => l.id === settings.id)) settings.id = 'pixel';
        const look = current();
        const body = document.body, root = document.documentElement;
        body.dataset.look = look.id;
        body.classList.toggle('look-smooth', look.id !== 'pixel');
        body.classList.toggle('look-light', !look.dark);
        body.classList.toggle('effects-gentle', settings.effects === 'gentle');
        body.classList.toggle('effects-off', settings.effects === 'off');
        const accent = settings.accent || look.accent;
        root.style.setProperty('--accent', accent);
        root.style.setProperty('--pink', accent);
        root.style.setProperty('--on-accent', onColor(accent));
        root.style.setProperty('--text-size', String(settings.text || 1));
        root.style.fontSize = settings.text && settings.text !== 1 ? `calc(${BASE_FONT} * ${settings.text})` : '';
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = look.swatch[0];
        wrapConfetti();
        if (window.QuestAudio && window.QuestAudio.setSfxScale) {
            window.QuestAudio.setSfxScale(settings.effects === 'off' ? 0 : settings.effects === 'gentle' ? 0.5 : 1);
        }
    }

    // Confetti follows the effects level (and is skipped entirely when off).
    function wrapConfetti() {
        if (confettiWrapped || typeof window.confetti !== 'function') return;
        const real = window.confetti;
        try {
            window.confetti = function (opts) {
                if (settings.effects === 'off') return Promise.resolve();
                const o = Object.assign({}, opts || {});
                if (settings.effects === 'gentle') o.particleCount = Math.max(10, Math.round((o.particleCount || 50) * 0.3));
                if (!isPixel()) o.shapes = o.shapes || ['circle', 'square'];
                return real(o);
            };
            Object.assign(window.confetti, real);
            confettiWrapped = true;
        } catch (e) { /* confetti stays as it is */ }
    }

    /* ---------------- small pictures ---------------- */

    const svgURL = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    const imgCache = new Map();
    function img(name, scale, outline) {
        if (isPixel() && window.PixelArt) return window.PixelArt.spriteURL(name, scale || 1, outline);
        const key = current().id + ':' + name;
        if (imgCache.has(key)) return imgCache.get(key);
        const look = current();
        const ink = look.id === 'comic' ? '#111' : look.id === 'neon' ? 'none' : 'rgba(0,0,0,.25)';
        const accent = settings.accent || look.accent;
        let s;
        switch (name) {
            case 'heart': {
                const fill = look.id === 'chalk' ? '#ff9fb2' : look.id === 'notebook' ? '#e2463f' : '#ff4f7b';
                s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 60"><path d="M32 56C10 40 2 30 2 18 2 9 9 2 18 2c6 0 11 3 14 8 3-5 8-8 14-8 9 0 16 7 16 16 0 12-8 22-30 38z" fill="${fill}" stroke="${look.id === 'comic' ? '#111' : 'rgba(0,0,0,.18)'}" stroke-width="${look.id === 'comic' ? 4 : 2}"/><ellipse cx="19" cy="15" rx="6" ry="4" fill="#fff" opacity=".55"/><circle cx="24" cy="26" r="3.4" fill="#2a1a2e"/><circle cx="40" cy="26" r="3.4" fill="#2a1a2e"/><path d="M26 34q6 5 12 0" stroke="#2a1a2e" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`;
                break;
            }
            case 'star': case 'stargray': {
                const fill = name === 'star' ? (look.id === 'neon' ? '#faff00' : '#ffc928') : (look.dark ? '#5b6070' : '#c9ccd6');
                s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 62"><path d="M32 3l8.6 18.6 20.4 2.3-15.1 13.8 4.1 20.1L32 47.6 14 57.8l4.1-20.1L3 23.9l20.4-2.3z" fill="${fill}" stroke="${ink === 'none' ? fill : ink}" stroke-width="${look.id === 'comic' ? 4 : 2}" stroke-linejoin="round"/>${name === 'star' ? '<path d="M24 22l8-16 3 7" fill="none" stroke="#fff" stroke-width="3" opacity=".6" stroke-linecap="round"/>' : ''}</svg>`;
                break;
            }
            case 'cloud':
                s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 48"><path d="M20 44a16 16 0 0 1 0-32 22 22 0 0 1 40-4 18 18 0 0 1 20 36z" fill="${look.dark ? 'rgba(255,255,255,.18)' : '#ffffff'}" ${look.id === 'comic' ? 'stroke="#111" stroke-width="3"' : ''}/></svg>`;
                break;
            default:
                s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" fill="${accent}"/></svg>`;
        }
        const u = svgURL(s);
        imgCache.set(key, u);
        return u;
    }

    /* ---------------- the smooth map painter ---------------- */

    const EMOJI = {
        building: '🏠', palm: '🌴', bush: '🌿', flower: '🌸', tree: '🌳', wave: '🌊', boat: '⛵', rock: '🪨', cactus: '🌵',
        pine: '🌲', mountain: '⛰️', snowpine: '🌲', flake: '❄️',
        minaret: '🕌', lighthouse: '🏝️', kasbah: '🏰', cabin: '🛖', snowman: '⛄',
    };
    const EMOJI_FONT = "'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif";

    // How each look paints the map: band colours, pattern, decoration, road.
    const STYLES = {
        soft: { band: (t) => [mix(t.top, '#ffffff', 0.55), mix(t.bottom, '#ffffff', 0.6)], pattern: 'blobs', decor: 'soft',
            road: { fill: '#ffffff', edge: 'rgba(31,42,68,.16)', w: 11, dash: null, done: '#1667e0' }, fog: 'rgba(244,246,251,.72)' },
        emoji: { band: (t) => [t.top, t.bottom], pattern: 'blobs', decor: 'emoji',
            road: { fill: '#fff6e0', edge: '#e0a458', w: 13, dash: '#ffb347', done: '#ff6b35' }, fog: 'rgba(255,244,214,.6)' },
        clear: { band: (t) => [mix(t.top, '#ffffff', 0.82), mix(t.bottom, '#ffffff', 0.86)], pattern: 'none', decor: 'shapes-faint',
            road: { fill: '#2b3140', edge: '#000000', w: 10, dash: '#ffffff', done: '#0050c8' }, fog: 'rgba(255,255,255,.78)' },
        night: { band: (t) => [mix(t.edge, '#0e1015', 0.82), mix(t.top, '#0e1015', 0.88)], pattern: 'dots', decor: 'none',
            road: { fill: '#262a36', edge: 'rgba(0,0,0,0)', w: 7, dash: null, done: '#7c9cff', glow: true }, fog: 'rgba(14,16,21,.62)' },
        chalk: { band: (t) => [mix(t.edge, '#26473a', 0.86), mix(t.top, '#2c5242', 0.9)], pattern: 'dust', decor: 'chalk',
            road: { fill: 'rgba(0,0,0,0)', edge: 'rgba(0,0,0,0)', w: 9, dash: '#f4f1e8', done: '#ffe66d', chalk: true }, fog: 'rgba(20,38,30,.55)' },
        paper: { band: () => ['#fbf7ec', '#fbf7ec'], pattern: 'lines', decor: 'pencil',
            road: { fill: 'rgba(0,0,0,0)', edge: '#6b6b6b', w: 9, dash: '#9a9a9a', done: '#e2463f', pencil: true }, fog: 'rgba(251,247,236,.7)' },
        neon: { band: (t) => [mix(t.accent, '#0b0420', 0.86), mix(t.edge, '#0b0420', 0.9)], pattern: 'grid', decor: 'neon',
            road: { fill: '#14082e', edge: 'rgba(0,0,0,0)', w: 8, dash: null, done: '#ff2bd6', glow: true, neon: '#00f0ff' }, fog: 'rgba(11,4,32,.6)' },
        comic: { band: (t) => [t.top, t.bottom], pattern: 'halftone', decor: 'emoji-ink',
            road: { fill: '#ffffff', edge: '#111111', w: 13, dash: null, done: '#e8202a', ink: true }, fog: 'rgba(255,247,204,.6)' },
    };

    function rand(seedText) {
        let h = 2166136261;
        for (const c of String(seedText)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
        return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
    }

    function smoothPath(ctx, pts) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length - 1; i++) {
            const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
            ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
        }
        const last = pts[pts.length - 1];
        ctx.lineTo(last.x, last.y);
    }

    function paintPattern(ctx, kind, top, bottom, W, color, rnd) {
        ctx.save();
        ctx.beginPath(); ctx.rect(0, top, W, bottom - top); ctx.clip();
        if (kind === 'blobs') {
            ctx.fillStyle = color;
            for (let i = 0; i < (bottom - top) / 28; i++) {
                ctx.globalAlpha = 0.18 + rnd() * 0.15;
                ctx.beginPath(); ctx.ellipse(rnd() * W, top + rnd() * (bottom - top), 18 + rnd() * 34, 10 + rnd() * 16, 0, 0, Math.PI * 2); ctx.fill();
            }
        } else if (kind === 'dots') {
            ctx.fillStyle = 'rgba(255,255,255,.07)';
            for (let y = top + 6; y < bottom; y += 12) for (let x = 6 + ((y / 12) % 2) * 6; x < W; x += 12) { ctx.beginPath(); ctx.arc(x, y, 0.8, 0, 7); ctx.fill(); }
        } else if (kind === 'dust') {
            ctx.fillStyle = 'rgba(255,255,255,.05)';
            for (let i = 0; i < (bottom - top) * 0.9; i++) ctx.fillRect(rnd() * W, top + rnd() * (bottom - top), 1 + rnd() * 2, 0.6);
            ctx.strokeStyle = 'rgba(255,255,255,.04)'; ctx.lineWidth = 6;
            for (let i = 0; i < (bottom - top) / 60; i++) { ctx.beginPath(); const y = top + rnd() * (bottom - top); ctx.moveTo(rnd() * 40, y); ctx.lineTo(W - rnd() * 40, y + rnd() * 20 - 10); ctx.stroke(); }
        } else if (kind === 'lines') {
            ctx.strokeStyle = 'rgba(47,95,179,.22)'; ctx.lineWidth = 0.7;
            const start = Math.ceil(top / 9) * 9;
            for (let y = start; y < bottom; y += 9) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
            ctx.strokeStyle = 'rgba(226,70,63,.45)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(22, top); ctx.lineTo(22, bottom); ctx.stroke();
        } else if (kind === 'grid') {
            ctx.strokeStyle = 'rgba(0,240,255,.12)'; ctx.lineWidth = 0.6;
            for (let x = 0; x <= W; x += 20) { ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); }
            for (let y = Math.ceil(top / 20) * 20; y < bottom; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        } else if (kind === 'halftone') {
            ctx.fillStyle = 'rgba(0,0,0,.10)';
            for (let y = top + 3; y < bottom; y += 7) for (let x = 3 + ((y / 7) % 2) * 3.5; x < W; x += 7) {
                const r = 0.6 + 1.3 * ((y - top) / Math.max(1, bottom - top));
                ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
            }
        }
        ctx.restore();
    }

    function drawEmoji(ctx, ch, x, y, size, mode) {
        ctx.save();
        ctx.font = `${size}px ${EMOJI_FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        if (mode === 'chalk') { ctx.filter = 'grayscale(1) brightness(2.6) contrast(.9)'; ctx.globalAlpha = 0.75; }
        else if (mode === 'pencil') { ctx.filter = 'grayscale(1) contrast(1.1)'; ctx.globalAlpha = 0.55; }
        else if (mode === 'neon') { ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 6; }
        else if (mode === 'ink') { ctx.shadowColor = '#111'; ctx.shadowOffsetX = 1.4; ctx.shadowOffsetY = 1.4; }
        else if (mode === 'faint') { ctx.globalAlpha = 0.35; ctx.filter = 'grayscale(.6)'; }
        else if (mode === 'soft') { ctx.globalAlpha = 0.6; ctx.filter = 'saturate(.55) brightness(1.08)'; }
        ctx.fillText(ch, x, y);
        ctx.restore();
    }

    function drawShape(ctx, kind, x, y, size, theme, faint) {
        ctx.save();
        ctx.globalAlpha = faint ? 0.28 : 0.75;
        const dark = mix(theme.edge, '#000000', 0.1), mid = mix(theme.accent, '#ffffff', 0.25);
        const s = size / 16;
        if (/tree|pine|bush|palm|snowpine|cactus/.test(kind)) {
            ctx.fillStyle = dark; ctx.fillRect(x - s, y - 6 * s, 2 * s, 6 * s);
            ctx.fillStyle = mix(theme.edge, '#ffffff', 0.35);
            ctx.beginPath();
            if (/pine/.test(kind)) { ctx.moveTo(x, y - 16 * s); ctx.lineTo(x + 6 * s, y - 5 * s); ctx.lineTo(x - 6 * s, y - 5 * s); ctx.closePath(); }
            else ctx.arc(x, y - 9 * s, 5.5 * s, 0, 7);
            ctx.fill();
        } else if (/building|cabin|kasbah|minaret/.test(kind)) {
            ctx.fillStyle = mid; ctx.fillRect(x - 6 * s, y - 9 * s, 12 * s, 9 * s);
            ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(x - 7 * s, y - 9 * s); ctx.lineTo(x, y - 15 * s); ctx.lineTo(x + 7 * s, y - 9 * s); ctx.closePath(); ctx.fill();
        } else if (/wave/.test(kind)) {
            ctx.strokeStyle = dark; ctx.lineWidth = 1.6 * s; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(x - 7 * s, y - 3 * s); ctx.quadraticCurveTo(x - 3.5 * s, y - 7 * s, x, y - 3 * s); ctx.quadraticCurveTo(x + 3.5 * s, y + 1 * s, x + 7 * s, y - 3 * s); ctx.stroke();
        } else {
            ctx.fillStyle = mix(theme.speck, theme.edge, 0.3);
            ctx.beginPath(); ctx.ellipse(x, y - 3 * s, 5 * s, 3.5 * s, 0, 0, 7); ctx.fill();
        }
        ctx.restore();
    }

    /**
     * Paint the journey map in a smooth look. `L` is the map layout, `api` gives the
     * map's helpers: { cy, themeOf, unitUnlocked(i), road: [{x,y}], travelled, avoid }.
     * Works in logical map units; the caller scales the context for sharpness.
     */
    function paintMap(ctx, L, api) {
        const st = STYLES[current().map] || STYLES.soft;
        const W = L.W;
        // bands
        L.episodes.forEach((ep, i) => {
            const theme = api.themeOf(ep.unit);
            const top = i === L.episodes.length - 1 ? 0 : api.cy(ep.top);
            const bottom = i === 0 ? L.H : api.cy(ep.bottom);
            const [c1, c2] = st.band(theme);
            const g = ctx.createLinearGradient(0, top, 0, bottom);
            g.addColorStop(0, c1); g.addColorStop(1, c2);
            ctx.fillStyle = g;
            ctx.fillRect(0, top - 0.5, W, bottom - top + 1);
            paintPattern(ctx, st.pattern, top, bottom, W, mix(theme.speck, '#ffffff', current().map === 'emoji' ? 0.2 : 0.5), rand(ep.unit.id + 'p'));
        });
        // decoration
        if (st.decor !== 'none') {
            L.episodes.forEach((ep) => {
                const theme = api.themeOf(ep.unit);
                const rnd = rand(ep.unit.id + 'decor');
                const top = api.cy(ep.top) + 10, bottom = api.cy(ep.bottom) - 6;
                const placed = [];
                const free = (x, y, r) => api.avoid.concat(placed).every((a) => Math.hypot(a.x - x, a.y - y) > a.r + r);
                // landmark
                for (const fy of [0.45, 0.65, 0.3, 0.8]) {
                    let done = false;
                    for (const lx of [44, W - 44]) {
                        const ly = top + (bottom - top) * fy;
                        if (free(lx, ly - 14, 26)) {
                            placed.push({ x: lx, y: ly - 14, r: 26 });
                            if (/shapes/.test(st.decor)) drawShape(ctx, theme.landmark, lx, ly, 40, theme, st.decor === 'shapes-faint');
                            else drawEmoji(ctx, EMOJI[theme.landmark] || '⭐', lx, ly, 34, st.decor === 'emoji' ? '' : st.decor === 'emoji-ink' ? 'ink' : st.decor);
                            done = true; break;
                        }
                    }
                    if (done) break;
                }
                const count = Math.round((bottom - top) / 26);
                for (let k = 0; k < count * 3 && placed.length < count; k++) {
                    const x = 14 + rnd() * (W - 28), y = top + 10 + rnd() * (bottom - top - 10);
                    if (!free(x, y - 6, 11)) continue;
                    placed.push({ x, y: y - 6, r: 11 });
                    const kind = theme.decor[Math.floor(rnd() * theme.decor.length)];
                    if (/shapes/.test(st.decor)) drawShape(ctx, kind, x, y, 16, theme, st.decor === 'shapes-faint');
                    else drawEmoji(ctx, EMOJI[kind] || '•', x, y, 14 + rnd() * 4, st.decor === 'emoji' ? '' : st.decor === 'emoji-ink' ? 'ink' : st.decor);
                }
            });
        }
        // road
        const r = st.road;
        const pts = api.road;
        const upto = Math.max(0, Math.min(pts.length - 1, api.travelled));
        ctx.save();
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        if (r.edge && r.edge !== 'rgba(0,0,0,0)') { smoothPath(ctx, pts); ctx.strokeStyle = r.edge; ctx.lineWidth = r.w + (r.ink ? 5 : 3); ctx.stroke(); }
        if (r.fill && r.fill !== 'rgba(0,0,0,0)') { smoothPath(ctx, pts); ctx.strokeStyle = r.fill; ctx.lineWidth = r.w; ctx.stroke(); }
        if (r.pencil) {
            ctx.strokeStyle = r.edge; ctx.lineWidth = 0.9;
            [-r.w / 2, r.w / 2].forEach((off) => { smoothPath(ctx, pts.map((p) => ({ x: p.x + off, y: p.y }))); ctx.stroke(); });
        }
        if (r.dash) {
            smoothPath(ctx, pts); ctx.setLineDash(r.chalk ? [7, 6] : [5, 6]);
            ctx.strokeStyle = r.dash; ctx.lineWidth = r.chalk ? 3 : 2; ctx.globalAlpha = r.chalk ? 0.85 : 1; ctx.stroke();
            ctx.setLineDash([]); ctx.globalAlpha = 1;
        }
        if (r.neon) { smoothPath(ctx, pts); ctx.strokeStyle = r.neon; ctx.lineWidth = 1.6; ctx.shadowColor = r.neon; ctx.shadowBlur = 8; ctx.stroke(); ctx.shadowBlur = 0; }
        // the part of the road the class has travelled
        if (upto > 0) {
            smoothPath(ctx, pts.slice(0, upto + 1));
            ctx.strokeStyle = settings.accent || r.done;
            ctx.lineWidth = Math.max(3, r.w * 0.34);
            if (r.glow) { ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 10; }
            ctx.stroke();
        }
        ctx.restore();
        // gates and the trophy
        L.episodes.forEach((ep) => {
            if (!ep.gate) return;
            const open = api.unitUnlocked(ep.index + 1);
            const x = ep.gate.x, y = api.cy(ep.gate.y) - 2;
            const look = current();
            // an arch over the road: posts and a curved top
            ctx.save();
            ctx.lineCap = 'round';
            ctx.strokeStyle = look.id === 'comic' ? '#111' : look.id === 'chalk' ? '#f4f1e8' : look.id === 'neon' ? '#00f0ff' : look.dark ? '#5b6275' : '#5d6882';
            if (look.id === 'neon') { ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 6; }
            if (look.id === 'chalk') ctx.setLineDash([3, 2.5]);
            ctx.lineWidth = look.id === 'comic' ? 3.2 : 2.4;
            ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x - 13, y - 13); ctx.arc(x, y - 13, 13, Math.PI, 0); ctx.lineTo(x + 13, y); ctx.stroke();
            ctx.setLineDash([]); ctx.shadowBlur = 0;
            ctx.fillStyle = open ? (look.id === 'neon' ? 'rgba(57,255,136,.25)' : 'rgba(62,224,122,.28)') : 'rgba(120,125,140,.25)';
            ctx.beginPath(); ctx.moveTo(x - 13, y); ctx.lineTo(x - 13, y - 13); ctx.arc(x, y - 13, 13, Math.PI, 0); ctx.lineTo(x + 13, y); ctx.closePath(); ctx.fill();
            ctx.restore();
            drawEmoji(ctx, open ? '🚩' : '🔒', x + (open ? 2 : 0), y - 8, open ? 13 : 11, look.map === 'chalk' && !open ? 'chalk' : '');
        });
        drawEmoji(ctx, '🏆', L.end.x, api.cy(L.end.y) + 2, 30, current().map === 'chalk' ? 'chalk' : current().map === 'paper' ? 'pencil' : current().map === 'comic' ? 'ink' : '');
        // fog over units not reached yet
        L.episodes.forEach((ep, i) => {
            if (api.unitUnlocked(i)) return;
            const top = i === L.episodes.length - 1 ? 0 : api.cy(ep.top);
            ctx.fillStyle = st.fog;
            ctx.fillRect(0, top, W, api.cy(ep.bottom) - top);
        });
    }

    /** Thin decorative strip for the checkpoint card. */
    function paintStrip(canvas, theme) {
        const ctx = canvas.getContext && canvas.getContext('2d');
        if (!ctx) return;
        const w = canvas.width, h = canvas.height;
        const st = STYLES[current().map] || STYLES.soft;
        const [c1, c2] = st.band(theme);
        const g = ctx.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, c1); g.addColorStop(1, c2);
        ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
        paintPattern(ctx, st.pattern, 0, h, w, mix(theme.speck, '#ffffff', 0.4), rand(theme.label));
        const mode = st.decor === 'emoji' ? '' : st.decor === 'emoji-ink' ? 'ink' : /shapes/.test(st.decor) ? 'faint' : st.decor === 'none' ? 'faint' : st.decor;
        theme.decor.concat([theme.landmark]).forEach((d, i, all) => drawEmoji(ctx, EMOJI[d] || '⭐', (i + 0.6) * (w / all.length), h - 8, h * 0.6, mode));
    }

    /* ---------------- the Appearance panel ---------------- */

    function openPanel(onChange) {
        const { h, icon, openModal } = window.QuestUI;
        const draft = { ...settings };
        const set = (k, v) => { draft[k] = v; apply(draft); onChange({ ...draft }); paint(); };

        const looksGrid = h('div', { class: 'look-grid', role: 'radiogroup', 'aria-label': 'Look' });
        const accents = h('div', { class: 'accent-row', role: 'radiogroup', 'aria-label': 'Accent colour' });
        const sizes = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Text size' });
        const effects = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Effects' });
        const custom = h('input', { type: 'color', class: 'accent-custom', 'aria-label': 'Choose any colour', title: 'Any colour' });
        custom.addEventListener('input', () => set('accent', custom.value));

        function paint() {
            const look = byId(draft.id);
            looksGrid.replaceChildren(...LOOKS.map((l) => h('button', {
                type: 'button', role: 'radio', class: 'look-card' + (l.id === draft.id ? ' on' : ''), 'aria-checked': String(l.id === draft.id), 'data-look-card': l.id,
                onclick: () => { draft.accent = null; set('id', l.id); },
            },
            h('span', { class: 'look-preview', 'data-preview': l.id },
                h('span', { class: 'lp-bar', style: { background: l.swatch[0] } }),
                h('span', { class: 'lp-chip', style: { background: l.swatch[2], color: l.swatch[3] } }, 'Aa'),
                h('span', { class: 'lp-btn', style: { background: l.swatch[1], color: onColor(l.swatch[1]) } }, 'GO'),
                h('span', { class: 'lp-dot', style: { background: l.swatch[3] } })),
            h('strong', { text: l.name }),
            h('span', { class: 'muted small', text: l.desc }))));
            const active = draft.accent || look.accent;
            accents.replaceChildren(
                h('button', { type: 'button', role: 'radio', class: 'accent-swatch auto' + (!draft.accent ? ' on' : ''), 'aria-checked': String(!draft.accent), title: `The look's own colour`, style: { '--sw': look.accent, color: onColor(look.accent), textShadow: 'none' }, onclick: () => set('accent', null) }, 'Auto'),
                ...ACCENTS.map((c) => h('button', { type: 'button', role: 'radio', class: 'accent-swatch' + (draft.accent === c ? ' on' : ''), 'aria-checked': String(draft.accent === c), 'aria-label': c, style: { '--sw': c }, onclick: () => set('accent', c) })),
                custom);
            custom.value = /^#[0-9a-f]{6}$/i.test(active) ? active : '#ff4fa3';
            sizes.replaceChildren(...TEXT_SIZES.map(([v, label]) => h('button', { type: 'button', role: 'radio', class: draft.text === v ? 'on' : '', 'aria-checked': String(draft.text === v), onclick: () => set('text', v) }, label)));
            effects.replaceChildren(...EFFECTS.map(([v, label, tip]) => h('button', { type: 'button', role: 'radio', title: tip, class: draft.effects === v ? 'on' : '', 'aria-checked': String(draft.effects === v), onclick: () => set('effects', v) }, label)));
        }
        paint();
        openModal('Appearance', h('div', { class: 'form appearance' },
            h('h3', { class: 'ap-h' }, icon('fa-palette'), ' Look'), looksGrid,
            h('h3', { class: 'ap-h' }, icon('fa-droplet'), ' Accent colour'), accents,
            h('div', { class: 'ap-two' },
                h('div', {}, h('h3', { class: 'ap-h' }, icon('fa-text-height'), ' Text size'), sizes),
                h('div', {}, h('h3', { class: 'ap-h' }, icon('fa-wand-magic-sparkles'), ' Effects'), effects)),
            h('p', { class: 'muted small', text: 'Changes show straight away and are saved for this browser. Your slides are never changed: only Pixelearn around them.' })), []);
        requestAnimationFrame(() => { const body = looksGrid.closest('.modal-body'); if (body) body.scrollTop = 0; });
    }

    window.Looks = {
        LOOKS, ACCENTS, TEXT_SIZES, EFFECTS, apply, current, isPixel, img, paintMap, paintStrip, openPanel, mix, onColor,
        get settings() { return { ...settings }; },
        effects: () => settings.effects,
        calm: () => settings.effects === 'off',
    };
})();
