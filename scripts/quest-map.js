/*
 * Pixelearn: a gamified classroom-management app.
 *
 * The map is the class's journey through the year: each unit is an episode with its own
 * pixel scenery, each lesson is a checkpoint (title, goals and the teacher's own slides:
 * the lesson itself is taught from those). Around it: team points with reasons, ranks, badges, a reward shop,
 * a class goal (scripts/quest-points.js), the toolbox and Tic-Tac-Tense.
 *
 * Offline and account-free: everything lives in this browser (localStorage), per class.
 * Teams only: no learner names are stored.
 */
(function () {
    'use strict';

    const { uid, readJSON, writeJSON, h, icon, toast, openModal, closeModal, field, select, navigate } = window.QuestUI;
    const STORE_KEY = 'pixelearnQuest';
    // Read once, to bring teams over from the old Classroom Champions leaderboard.
    const LEADERBOARD_KEY = 'leaderboardParticipants';

    // ---------------------------------------------------------------- utilities








    // ---------------------------------------------------------------- sound

    // All sound is chiptune, synthesized live by scripts/quest-audio.js (no sound files).
    const SFX_NAMES = { end: 'alarm' };
    function play(name, arg) {
        const A = window.QuestAudio;
        if (!A) return;
        if (name === 'win') { A.fanfare(); return; }
        A.sfx(SFX_NAMES[name] || name, arg);
    }

    // Music: the map theme; the toolbox timer and Tic-Tac-Tense push their own tracks on top.
    function musicForRoute() {
        // no background music over the teacher's slides: it pulls students' attention
        if (window.QuestAudio) window.QuestAudio.music(parseRoute().view === 'slides' ? null : 'map');
    }

    function audioSettings() {
        return window.QuestAudio ? window.QuestAudio.settings() : { music: false, sfx: false };
    }

    // ---------------------------------------------------------------- motion

    // Respect the system setting: no gliding, walking or counting for people who turn motion off.
    const calm = () => !!((window.Looks && window.Looks.calm()) || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches));

    // Route changes glide: the browser's View Transitions where available, a CSS fade otherwise.
    function transition(update) {
        play('swoosh');
        if (calm()) { update(); return; }
        if (document.startViewTransition) { document.startViewTransition(update); return; }
        update();
        const a = app();
        a.classList.remove('enter');
        void a.offsetWidth;
        a.classList.add('enter');
    }

    const ease = t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    // ---------------------------------------------------------------- state

    function defaultTeams() {
        const lb = readJSON(LEADERBOARD_KEY);
        if (Array.isArray(lb) && lb.length) {
            return lb.map(p => ({ name: String(p.name || 'Team'), emoji: String(p.emoji || '⭐'), xp: Number(p.score) || 0 }));
        }
        return [['G1', '🦁'], ['G2', '🐯'], ['G3', '🐻'], ['G4', '🐱'], ['G5', '🐸'], ['G6', '🦊']]
            .map(([name, emoji]) => ({ name, emoji, xp: 0 }));
    }

    /* ---- maps ----
       A map is whatever the teacher names it: units, lessons and goals. Each class follows one.
       Nothing is preloaded. state.units always means "the units of the active class's map". */
    const newMap = (name, units) => ({ id: uid(), name: name || 'My map', units: units || [] });
    const mapOf = (s, cls) => s.maps.find(m => m.id === cls.mapId) || s.maps[0];
    const activeClassOf = s => s.classes.find(c => c.id === s.activeClassId) || s.classes[0];

    function bindUnits(s) {
        // not enumerable: each unit is saved once, inside its map
        Object.defineProperty(s, 'units', {
            configurable: true, enumerable: false,
            get: () => mapOf(s, activeClassOf(s)).units,
            set: v => { mapOf(s, activeClassOf(s)).units = v; }
        });
        return s;
    }

    function seedState() {
        const map = newMap();
        const cls = { id: uid(), name: 'My class', mapId: map.id, teams: defaultTeams(), progress: {}, unlocked: [] };
        return window.QuestPoints.ensure(bindUnits({
            look: { id: 'clean' },  // new teachers start calm; pixel is a choice
            version: 2, maps: [map], welcome: true,
            classes: [cls], activeClassId: cls.id, teacherMode: false
        }));
    }

    function validState(s) {
        const content = s && ((s.version === 1 && Array.isArray(s.units)) || (s.version === 2 && Array.isArray(s.maps) && s.maps.length > 0));
        return !!content && Array.isArray(s.classes) && s.classes.length > 0;
    }

    // Bring a saved (or backed-up) state up to date.
    function prepare(s) {
        if (s.version === 1) {
            s.maps = [newMap('My map', s.units)];
            delete s.units;
            s.version = 2;
        }
        if (!s.classes.some(c => c.id === s.activeClassId)) s.activeClassId = s.classes[0].id;
        s.classes.forEach(c => { c.mapId = mapOf(s, c).id; });
        // Lessons are checkpoints: title, goals and slides. Drop the old lesson-plan fields.
        s.maps.forEach(m => m.units.forEach(u => {
            delete u.side;
            u.lessons = (u.lessons || []).map(l => Object.assign(
                { id: l.id, title: l.title, goals: Array.isArray(l.goals) ? l.goals : [] },
                l.deck ? { deck: l.deck } : null));
        }));
        return window.QuestPoints.ensure(bindUnits(s));
    }

    function loadState() {
        const s = readJSON(STORE_KEY);
        return validState(s) ? prepare(s) : seedState();
    }

    let state = null;

    function save() {
        writeJSON(STORE_KEY, state);
    }

    function activeClass() {
        return state.classes.find(c => c.id === state.activeClassId) || state.classes[0];
    }

    // Ids, or 1-based numbers for short links such as #/lesson/1/2.
    function unitLabel(unit) {
        const i = state.units.indexOf(unit);
        if (unit && unit.label) return unit.label;
        // Number units after any labelled ones (e.g. a Welcome mini-unit) correctly.
        const numbered = state.units.slice(0, i + 1).filter(u => !u.label || /^Unit \d+$/.test(u.label)).length;
        return `Unit ${numbered}`;
    }

    function findUnit(id) {
        return state.units.find(u => u.id === id) || state.units[Number(id) - 1];
    }

    function findLesson(unit, id) {
        return unit && (unit.lessons.find(l => l.id === id) || unit.lessons[Number(id) - 1]);
    }

    function lessonDone(cls, lesson) {
        const p = cls.progress[lesson.id];
        return !!(p && p.complete);
    }

    function unitDone(cls, unit) {
        return unit.lessons.length > 0 && unit.lessons.every(l => lessonDone(cls, l));
    }

    function unitUnlocked(cls, index) {
        if (state.teacherMode || index === 0) return true;
        const unit = state.units[index];
        return cls.unlocked.includes(unit.id) || unitDone(cls, state.units[index - 1]);
    }

    function lessonUnlocked(cls, unit, index) {
        if (state.teacherMode || index === 0) return true;
        return cls.unlocked.includes(unit.lessons[index].id) || lessonDone(cls, unit.lessons[index - 1]);
    }

    function currentLessonIndex(cls, unit) {
        const i = unit.lessons.findIndex(l => !lessonDone(cls, l));
        return i === -1 ? unit.lessons.length - 1 : i;
    }

    // ---------------------------------------------------------------- shell

    const app = () => document.getElementById('app');


    function go(hash) {
        if (navigate(hash)) render();
    }

    function toggleMusic() {
        if (!window.QuestAudio) return;
        window.QuestAudio.configure({ music: !audioSettings().music });
        renderTopbarOnly();
        toast(audioSettings().music ? 'Music on' : 'Music off');
    }

    function toggleSfx() {
        if (!window.QuestAudio) return;
        window.QuestAudio.configure({ sfx: !audioSettings().sfx });
        renderTopbarOnly();
        play('click');
    }

    // Refresh just the top bar's buttons (e.g. after a sound toggle) without re-rendering the screen.
    let lastCrumbs = [];
    function renderTopbarOnly() { renderTopbar(lastCrumbs); }

    function toggleFullscreen() {
        if (document.fullscreenElement) document.exitFullscreen();
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    }

    // Scroll the middle area (the app shell keeps the bars fixed; only <main> scrolls).
    function scrollMain(top, smooth) {
        const main = app();
        if (main.scrollTo) main.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
        else main.scrollTop = top;
    }

    function parseRoute() {
        const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
        return { view: parts[0] || 'world', a: parts[1], b: parts[2] };
    }

    function renderTopbar(crumbs) {
        lastCrumbs = crumbs;
        const bar = document.getElementById('topbar');
        bar.replaceChildren();
        const cls = activeClass();

        const trail = h('nav', { class: 'crumbs', 'aria-label': 'Where you are' },
            h('a', { href: '#/world', class: 'brand', 'aria-label': 'Pixelearn Quest: back to the map' },
                h('img', { class: 'brand-heart', src: Looks.img('heart', 1, '#ffffff'), alt: '' }),
                h('span', { text: 'PIXELEARN' })),
            crumbs.map(c => [h('span', { class: 'sep', 'aria-hidden': 'true', text: '›' }),
                c.href ? h('a', { href: c.href, text: c.label }) : h('span', { class: 'here', text: c.label })])
        );

        const classSelect = h('select', {
            id: 'classSelect', 'aria-label': 'Active class',
            onchange: e => {
                switchClass(e.target.value);
                toast(`Now playing with ${activeClass().name}`);
            }
        }, state.classes.map(c => h('option', { value: c.id, selected: c.id === cls.id, text: c.name })));

        const iconButton = (ic, label, onclick, extra) => h('button', {
            class: 'hud-btn' + (extra || ''), type: 'button', title: label, 'aria-label': label, onclick
        }, icon(ic));
        const tools = h('div', { class: 'top-tools' },
            h('label', { class: 'class-pick', title: 'Active class' }, icon('fa-users'), classSelect),
            h('a', { class: 'hud-btn labelled' + (parseRoute().view === 'slides' ? ' on' : ''), href: '#/slides' }, icon('fa-person-chalkboard'), h('span', { text: 'Slides' })),
            h('button', { class: 'hud-btn labelled', type: 'button', onclick: () => window.QuestToolbox.open() }, icon('fa-toolbox'), h('span', { text: 'Toolbox' })),
            h('a', { class: 'hud-btn labelled gold', href: '#/leaderboard' }, icon('fa-trophy'), h('span', { text: 'Champions' })),
            h('a', { class: 'hud-btn labelled', href: '#/shop' }, icon('fa-store'), h('span', { text: 'Shop' })),
            state.teacherMode ? h('button', { class: 'hud-btn labelled', type: 'button', onclick: openTeacherDesk }, icon('fa-briefcase'), h('span', { text: 'Teacher desk' })) : null,
            h('button', {
                class: 'hud-btn labelled mode' + (state.teacherMode ? ' on' : ''), type: 'button',
                'aria-pressed': state.teacherMode ? 'true' : 'false',
                title: state.teacherMode ? 'Teacher mode: editing is on. Click for class mode.' : 'Class mode. Click for teacher mode (editing).',
                onclick: () => { state.teacherMode = !state.teacherMode; save(); render(); }
            }, icon(state.teacherMode ? 'fa-pen-ruler' : 'fa-chalkboard-user'), h('span', { text: state.teacherMode ? 'Teacher' : 'Class' })),
            iconButton('fa-music', audioSettings().music ? 'Music on (M)' : 'Music off (M)', toggleMusic, audioSettings().music ? '' : ' off'),
            iconButton(audioSettings().sfx ? 'fa-volume-high' : 'fa-volume-xmark', audioSettings().sfx ? 'Sound effects on' : 'Sound effects off', toggleSfx, audioSettings().sfx ? '' : ' off'),
            iconButton('fa-expand', 'Full screen (F)', toggleFullscreen)
        );
        bar.append(trail, tools);
    }

    const shownXP = {}; // what each chip last displayed, so changes can count up

    function countUp(el, from, to) {
        if (calm() || from === to) { el.textContent = String(to); return; }
        el.textContent = String(from);
        const start = performance.now();
        const step = now => {
            const t = Math.min(1, (now - start) / 450);
            el.textContent = String(Math.round(from + (to - from) * ease(t)));
            if (t < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    function renderTeams(highlightIndex) {
        const bar = document.getElementById('teams');
        bar.replaceChildren();
        const cls = activeClass();
        const top = Math.max(...cls.teams.map(t => t.xp), 0);
        bar.append(h('div', { id: 'goalbar', class: 'goalbar' }));
        bar.append(h('a', { class: 'team team-board', href: '#/leaderboard', title: 'Champions', 'aria-label': 'Open the champions board' }, icon('fa-trophy')));
        cls.teams.forEach((team, i) => {
            const chip = h('button', {
                class: 'team' + (i === highlightIndex ? ' picked' : '') + (team.xp === top && top > 0 ? ' leader' : ''),
                type: 'button', 'data-team': i, title: `Points for ${team.name}`,
                'aria-label': `${team.name}, ${window.QuestPoints.rankOf(team.xp).name}, ${team.xp} XP. Give or take points.`,
                style: { '--team': teamColour(team, i) },
                onclick: e => window.QuestPoints.openAward(i, e.currentTarget)
            },
            h('span', { class: 'team-emoji', text: team.emoji }),
            h('span', { class: 'team-name', text: team.name }),
            window.QuestPoints.rankBadge(team.xp, true),
            h('span', { class: 'team-xp', text: String(team.xp) }));
        bar.append(chip);
        const key = `${cls.id}:${i}`;
        const before = shownXP[key];
        if (before !== undefined && before !== team.xp) {
            // A lost point changes the number and nothing else: no show in front of the class.
            if (team.xp > before) {
                countUp(chip.querySelector('.team-xp'), before, team.xp);
                if (!calm()) chip.classList.add('bump');
            }
        }
        shownXP[key] = team.xp;
        });
        window.QuestPoints.renderGoalBar();
    }

    // Okabe–Ito: chosen to stay different for colour-blind students (icon and name always show too).
    const TEAM_COLOURS = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#CC79A7', '#D55E00', '#0072B2', '#999999'];
    const teamColour = (team, i) => team.color || TEAM_COLOURS[i % TEAM_COLOURS.length];
    const TEAM_ICONS = [
        { name: 'Animals', icons: ['🦁', '🐯', '🐻', '🐱', '🐸', '🦊', '🐼', '🐨'] },
        { name: 'Fruit', icons: ['🍎', '🍌', '🍇', '🍉', '🍓', '🍍', '🥝', '🍑'] },
        { name: 'Space', icons: ['🚀', '🌙', '⭐', '🪐', '☄️', '🛸', '👽', '🌍'] },
        { name: 'Sport', icons: ['⚽', '🏀', '🎾', '🏐', '🏈', '⚾', '🏓', '🏸'] },
        { name: 'Nature', icons: ['🌵', '🌴', '🌻', '🍄', '🌊', '🔥', '⚡', '❄️'] },
        { name: 'Morocco', icons: ['🐪', '🕌', '🫖', '🌴', '🏜️', '⛰️', '🌊', '🍊'] },
        { name: 'Colours', icons: ['🔴', '🟠', '🟡', '🟢', '🔵', '🟣', '⚫', '⚪'] },
        { name: 'Mythical', icons: ['🐉', '🦄', '🧙', '🧜', '🧚', '🦅', '🐺', '🦖'] }
    ];

    function awardXP(index, amount, anchorEl) {
        window.QuestPoints.award(index, amount, null, anchorEl);
    }

    function floatText(anchorEl, text) {
        const r = anchorEl.getBoundingClientRect();
        const f = h('div', { class: 'float-xp', text, style: { left: `${r.left + r.width / 2}px`, top: `${r.top}px` } });
        document.body.append(f);
        setTimeout(() => f.remove(), 1000);
    }

    // ---------------------------------------------------------------- the saga map

    // One continuous journey, scrolled from the bottom (September) to the top (June),
    // like a saga level map. Each unit is an episode with its own pixel scenery.
    // Coordinates are logical pixels on a W-wide canvas, y measured upwards from the bottom.
    const W = 320;
    const SPACING = 62;
    let lastMascot = null; // logical {x, y} where the guide stood last time, so it can walk to the new level

    function themeOf(unit) {
        return PixelArt.THEMES[unit.theme] || PixelArt.THEMES.city;
    }

    function levelNumber(lesson) {
        let n = 0;
        for (const u of state.units) {
            for (const l of u.lessons) {
                n += 1;
                if (l.id === lesson.id) return n;
            }
        }
        return n;
    }

    function sagaLayout() {
        const X = k => Math.round(160 + 86 * Math.sin(k * 0.95 + 0.4));
        let y = 46;
        let k = 0;
        const points = [];
        const episodes = [];
        state.units.forEach((unit, e) => {
            const ep = { unit, index: e, bottom: y, bannerY: y + 22, nodes: [] };
            y += 78;
            if (!unit.lessons.length) {
                y -= 18; // empty units stay short: a sign, not a whole region
                ep.empty = { kind: 'empty', unit, ep, x: X(k++), y };
                points.push(ep.empty);
                y += 44;
            }
            unit.lessons.forEach((lesson, j) => {
                const p = { kind: 'lesson', unit, lesson, j, ep, x: X(k++), y };
                points.push(p);
                ep.nodes.push(p);
                y += SPACING;
            });
            if (e < state.units.length - 1) {
                y += 4;
                ep.gate = { kind: 'gate', unit, ep, x: X(k++), y };
                points.push(ep.gate);
                y += 44;
            } else {
                y += 24;
            }
            ep.top = y;
            episodes.push(ep);
        });
        const end = { kind: 'end', x: X(k++), y: y + 34 };
        points.push(end);
        const H = y + 100;

        return { W, H, points, episodes, end, start: { x: 160, y: 14 } };
    }

    function nodeOpen(cls, p) {
        return unitUnlocked(cls, p.ep.index) && lessonUnlocked(cls, p.unit, p.j);
    }

    function currentPoint(L, cls) {
        const open = L.points.find(p => p.kind === 'lesson' && nodeOpen(cls, p) && !lessonDone(cls, p.lesson));
        if (open) return open;
        const done = L.points.filter(p => p.kind === 'lesson' && lessonDone(cls, p.lesson));
        return done[done.length - 1] || L.points[0];
    }

    function paintSaga(canvas, L, cls, current) {
        let ctx = null;
        try { ctx = canvas.getContext('2d'); } catch (e) { ctx = null; }
        if (!ctx) return;
        const cy = y => L.H - y; // logical (bottom-up) to canvas (top-down)
        if (!Looks.isPixel()) {
            // smooth looks: painted at higher resolution with the look's own map style
            const k = canvas.width / L.W;
            ctx.setTransform(k, 0, 0, k, 0, 0);
            const avoid = [];
            L.points.forEach(p => avoid.push({ x: p.x, y: cy(p.y), r: 20 }));
            L.episodes.forEach(ep => [70, 120, 160, 200, 250].forEach(x => avoid.push({ x, y: cy(ep.bannerY), r: 18 })));
            const road = [L.start, ...L.points].map(p => ({ x: p.x, y: cy(p.y) }));
            PixelArt.sampleCurve(road).filter((p, i) => i % 6 === 0).forEach(p => avoid.push({ x: p.x, y: p.y, r: 12 }));
            Looks.paintMap(ctx, L, {
                cy, themeOf, avoid, road,
                travelled: Math.max(0, [L.start, ...L.points].indexOf(current)),
                unitUnlocked: i => unitUnlocked(cls, i)
            });
            return;
        }

        L.episodes.forEach((ep, i) => {
            const top = i === L.episodes.length - 1 ? 0 : cy(ep.top);
            const bottom = i === 0 ? L.H : cy(ep.bottom);
            PixelArt.paintBand(ctx, themeOf(ep.unit), top, bottom, L.W, PixelArt.seeded(ep.unit.id));
        });
        L.episodes.forEach((ep, i) => {
            if (i > 0) PixelArt.ditherSeam(ctx, cy(ep.bottom), L.W, themeOf(ep.unit).bottom);
        });

        const avoid = [];
        L.points.forEach(p => avoid.push({ x: p.x, y: cy(p.y), r: 22 }));
        L.episodes.forEach(ep => [70, 120, 160, 200, 250].forEach(x => avoid.push({ x, y: cy(ep.bannerY), r: 18 })));
        // Keep the road itself clear too.
        PixelArt.sampleCurve([L.start, ...L.points].map(p => ({ x: p.x, y: cy(p.y) })))
            .filter((p, i) => i % 6 === 0).forEach(p => avoid.push({ x: p.x, y: p.y, r: 12 }));

        L.episodes.forEach(ep => {
            const theme = themeOf(ep.unit);
            const rnd = PixelArt.seeded(ep.unit.id + 'decor');
            const top = cy(ep.top), bottom = cy(ep.bottom);
            // One landmark per episode, on whichever side of the road has room.
            const { w, h } = PixelArt.spriteSize(theme.landmark);
            let landmark = null;
            for (const fy of [0.45, 0.65, 0.3, 0.8]) {
                for (const lx of [48, W - 48]) {
                    const ly = Math.round(top + (bottom - top) * fy);
                    const box = { x: lx, y: ly - h, r: Math.max(w, h * 2) };
                    if (avoid.every(a => Math.hypot(a.x - box.x, a.y - box.y) > a.r + box.r * 0.75)) { landmark = { x: lx, y: ly }; break; }
                }
                if (landmark) break;
            }
            if (landmark) avoid.push({ x: landmark.x, y: landmark.y - h, r: Math.max(w, h * 2) });
            PixelArt.paintDecor(ctx, theme, top + 4, bottom - 4, L.W, rnd, avoid, landmark);
        });

        const road = [L.start, ...L.points].map(p => ({ x: p.x, y: cy(p.y) }));
        const travelled = Math.max(0, [L.start, ...L.points].indexOf(current));
        PixelArt.paintRoad(ctx, road, { edge: '#3b2a1a', road: '#ffeccb', dot: '#cfae7a', travelledUpTo: travelled });

        L.episodes.forEach(ep => {
            if (!ep.gate) return;
            const open = unitUnlocked(cls, ep.index + 1);
            const { w, h } = PixelArt.spriteSize('gate');
            PixelArt.drawSprite(ctx, open ? 'gateopen' : 'gate', ep.gate.x - w, cy(ep.gate.y) - h - 2, 2);
        });
        const t = PixelArt.spriteSize('trophy');
        PixelArt.drawSprite(ctx, 'trophy', L.end.x - t.w, cy(L.end.y) - t.h, 2);

        // Fog of war over units the class has not reached yet.
        L.episodes.forEach((ep, i) => {
            if (unitUnlocked(cls, i)) return;
            const top = i === L.episodes.length - 1 ? 0 : cy(ep.top);
            const bottom = cy(ep.bottom);
            ctx.fillStyle = 'rgba(36, 20, 72, 0.5)';
            ctx.fillRect(0, top, L.W, bottom - top);
        });
    }

    function place(L, x, y) {
        return { left: `${(x / L.W) * 100}%`, top: `${((L.H - y) / L.H) * 100}%` };
    }

    function starRow(count, cls) {
        return h('span', { class: cls || 'node-stars', 'aria-hidden': 'true' },
            [1, 2, 3].map(n => h('img', { src: Looks.img(n <= count ? 'star' : 'stargray', 1, '#2a1a0a'), alt: '' })));
    }

    // The map stays built between visits: coming back from a level is instant and keeps your
    // place. It is rebuilt only when something on it changed (progress, lessons, mode, class).
    let sagaCache = null;

    function sagaKey() {
        const cls = activeClass();
        return JSON.stringify([state.units, cls.id, cls.progress, cls.unlocked, state.teacherMode, state.look]);
    }

    function sagaShowing() {
        return !!(sagaCache && sagaCache.nodes[1] && sagaCache.nodes[1].isConnected);
    }

    function addUnit() {
        const themes = Object.keys(PixelArt.THEMES);
        const unit = { id: uid(), title: 'New unit', theme: themes[state.units.length % themes.length], lessons: [] };
        state.units.push(unit);
        state.teacherMode = true;
        save();
        render();
        openUnitEditor(unit);
    }

    function renderEmptyMap() {
        sagaCache = null;
        app().replaceChildren(h('div', { class: 'map-empty' },
            h('h1', { text: mapOf(state, activeClass()).name }),
            h('p', { text: 'This map is empty. Add a unit, then its lessons.' }),
            h('button', { class: 'btn go big', type: 'button', onclick: addUnit }, icon('fa-plus'), ' Add your first unit')));
        renderTeams();
    }

    function renderSaga(focusUnitId) {
        const cls = activeClass();
        renderTopbar([]);
        const key = sagaKey();
        if (sagaCache && sagaCache.key === key) {
            if (!sagaShowing()) app().replaceChildren(...sagaCache.nodes);
            renderTeams();
            scrollMain(sagaCache.scroll, false);
            return;
        }
        if (!state.units.length) { renderEmptyMap(); return; }
        const L = sagaLayout();
        const current = currentPoint(L, cls);

        const res = Looks.isPixel() ? 1 : 3; // smooth looks are drawn sharper
        const canvas = h('canvas', { class: 'saga-art', width: String(L.W * res), height: String(L.H * res), 'aria-hidden': 'true' });
        paintSaga(canvas, L, cls, current);
        const map = h('div', { class: 'saga', style: { aspectRatio: `${L.W} / ${L.H}` } }, canvas);

        // Drifting clouds.
        const rnd = PixelArt.seeded('clouds' + state.units.length);
        const cloudURL = Looks.img('cloud', 1);
        for (let i = 0; i < Math.max(4, state.units.length * 2); i++) {
            map.append(h('img', {
                class: 'cloud', src: cloudURL, alt: '', 'aria-hidden': 'true',
                style: { top: `${rnd() * 92}%`, animationDuration: `${70 + rnd() * 60}s`, animationDelay: `${-rnd() * 120}s`, opacity: String(0.55 + rnd() * 0.35) }
            }));
        }

        map.append(h('div', { class: 'saga-label start', style: place(L, L.start.x, L.start.y + 6) }, 'START'));
        map.append(h('div', { class: 'saga-label end', style: place(L, L.end.x, L.end.y - 14) }, 'END OF YEAR'));

        L.episodes.forEach(ep => {
            const theme = themeOf(ep.unit);
            const unlocked = unitUnlocked(cls, ep.index);
            const done = ep.unit.lessons.filter(l => lessonDone(cls, l)).length;
            map.append(h('div', {
                class: 'ep-banner' + (unlocked ? '' : ' locked'), id: `ep-${ep.unit.id}`,
                style: { ...place(L, 160, ep.bannerY), '--edge': theme.edge, '--accent': theme.accent }
            },
            h('span', { class: 'ep-num', text: `${unitLabel(ep.unit).toUpperCase()} · ${theme.label.toUpperCase()}` }),
            h('span', { class: 'ep-title', text: ep.unit.title }),
            h('span', { class: 'ep-meta' },
                unlocked ? (ep.unit.lessons.length ? `${done}/${ep.unit.lessons.length} lessons` : 'No lessons yet') : [icon('fa-lock'), ' Locked']),
            state.teacherMode ? h('span', { class: 'ep-tools' },
                h('button', { type: 'button', title: 'Edit unit', 'aria-label': `Edit ${ep.unit.title}`, onclick: () => openUnitEditor(ep.unit) }, icon('fa-pen')),
                h('button', { type: 'button', title: 'Add checkpoint', 'aria-label': `Add a lesson checkpoint to ${ep.unit.title}`, onclick: () => openCheckpointEditor(ep.unit, null) }, icon('fa-plus'))) : null));

            if (ep.empty) {
                map.append(h('div', { class: 'empty-sign', style: place(L, ep.empty.x, ep.empty.y) },
                    state.teacherMode
                        ? h('button', { class: 'btn go', type: 'button', onclick: () => openCheckpointEditor(ep.unit, null) }, icon('fa-plus'), ' Add the first lesson')
                        : h('span', { text: 'Coming soon' })));
            }

            if (ep.gate) {
                const open = unitUnlocked(cls, ep.index + 1);
                const nextLabel = unitLabel(state.units[ep.index + 1]), thisLabel = unitLabel(ep.unit);
                map.append(h('button', {
                    class: 'gate' + (open ? ' open' : ''), type: 'button',
                    style: place(L, ep.gate.x, ep.gate.y - 12),
                    'aria-label': open ? `Gate to ${nextLabel}, open` : `Gate to ${nextLabel}, locked`,
                    onclick: () => {
                        if (state.teacherMode) { openUnitEditor(state.units[ep.index + 1]); return; }
                        toast(open ? `${nextLabel} is open.` : `Finish every level in ${thisLabel} to open this gate.`);
                    }
                }, open ? null : h('span', { class: 'gate-tag' }, icon('fa-lock'), ` Finish ${thisLabel}`)));
            }
        });

        L.points.filter(p => p.kind === 'lesson').forEach(p => {
            const done = lessonDone(cls, p.lesson);
            const open = nodeOpen(cls, p);
            const isCurrent = p === current && !done;
            const stars = (cls.progress[p.lesson.id] || {}).stars || 0;
            const n = levelNumber(p.lesson);
            map.append(h('button', {
                class: 'node' + (done ? ' done' : '') + (isCurrent ? ' current' : '') + (open ? '' : ' locked') + (p.lesson.deck ? ' has-slides' : ''),
                type: 'button', id: `node-${p.lesson.id}`,
                style: { ...place(L, p.x, p.y), '--accent': themeOf(p.unit).accent },
                'aria-label': `Level ${n}: ${p.lesson.title}${done ? `, complete, ${stars} stars` : open ? '' : ', locked'}`,
                onclick: () => {
                    if (!open) { toast('Beat the level before this one first.'); return; }
                    openLevelCard(p);
                }
            },
            h('span', { class: 'node-face' }, open ? h('span', { class: 'node-num', text: String(n) }) : icon('fa-lock')),
            p.lesson.deck ? h('span', { class: 'node-deck', title: 'Has slides' }, icon('fa-file-powerpoint')) : null,
            done ? starRow(stars) : null,
            (done || isCurrent || state.teacherMode) ? h('span', { class: 'node-title', text: p.lesson.title }) : null));
        });

        // The guide (the Pixelearn heart) stands on the current level and hops forward.
        const target = place(L, current.x, current.y + 30);
        const from = lastMascot ? place(L, lastMascot.x, lastMascot.y + 30) : target;
        const mascot = h('img', {
            class: 'mascot', src: Looks.img('heart', 1, '#ffffff'), alt: '', 'aria-hidden': 'true',
            style: from
        });
        map.append(mascot);

        if (state.teacherMode) {
            map.append(h('button', {
                class: 'btn go add-unit', type: 'button', style: place(L, 160, L.end.y - 52),
                onclick: addUnit
            }, icon('fa-plus'), ' Add unit'));
        }

        const intro = h('h1', { class: 'sr-only', text: `${cls.name}: the year's journey` });

        app().replaceChildren(intro, map);
        renderTeams();
        sagaCache = { key, nodes: [intro, map], scroll: 0 };

        const setScale = () => map.style.setProperty('--px', `${map.clientWidth / L.W}px`);
        setScale();
        if (window.ResizeObserver) new ResizeObserver(setScale).observe(map);

        const firstVisit = !lastMascot;
        const walkFrom = lastMascot;
        lastMascot = { x: current.x, y: current.y };
        requestAnimationFrame(() => {
            const focus = focusUnitId && findUnit(focusUnitId);
            const el = (focus && focus !== current.unit && document.getElementById(`ep-${focus.id}`)) || document.getElementById(current.lesson ? `node-${current.lesson.id}` : '') || mascot;
            const main = app();
            const r = el.getBoundingClientRect();
            const top = Math.max(0, r.top - main.getBoundingClientRect().top + main.scrollTop - main.clientHeight * 0.5);
            // First visit: land straight on the class's level. Coming back: glide there.
            scrollMain(top, !(firstVisit || calm()));
            if (walkFrom && (walkFrom.x !== current.x || walkFrom.y !== current.y)) {
                setTimeout(() => walkGuide(mascot, L, walkFrom, current), calm() ? 0 : 450);
            }
        });
    }

    // Walk the guide along the road itself (not a straight line), with a little hop per step.
    function walkGuide(mascot, L, from, to) {
        const stops = [L.start, ...L.points];
        const near = p => stops.reduce((best, s, i) => (Math.hypot(s.x - p.x, s.y - p.y) < Math.hypot(stops[best].x - p.x, stops[best].y - p.y) ? i : best), 0);
        const a = near(from), b = near(to);
        if (calm() || a === b) { Object.assign(mascot.style, place(L, to.x, to.y + 30)); return; }
        const slice = a < b ? stops.slice(a, b + 1) : stops.slice(b, a + 1).reverse();
        const path = PixelArt.sampleCurve(slice.map(p => ({ x: p.x, y: p.y })));
        const duration = Math.min(2200, 650 * (slice.length - 1));
        const hops = Math.max(2, (slice.length - 1) * 3);
        mascot.classList.add('walking');
        let lastHop = -1;
        const start = performance.now();
        const step = now => {
            const t = Math.min(1, (now - start) / duration);
            const p = path[Math.min(path.length - 1, Math.round(ease(t) * (path.length - 1)))];
            const lift = Math.abs(Math.sin(t * Math.PI * hops)) * 7; // logical pixels
            const hop = Math.floor(t * hops);
            if (hop !== lastHop) { lastHop = hop; play('step'); }
            Object.assign(mascot.style, place(L, p.x, p.y + 30 + lift));
            if (t < 1) requestAnimationFrame(step);
            else { mascot.classList.remove('walking'); Object.assign(mascot.style, place(L, to.x, to.y + 30)); }
        };
        requestAnimationFrame(step);
    }

    // ---------------------------------------------------------------- checkpoints

    // When the class reached this checkpoint: the moment the previous lesson was done.
    function checkpointStart(cls, lesson) {
        const all = state.units.flatMap(u => u.lessons);
        const i = all.indexOf(lesson);
        for (let k = i - 1; k >= 0; k--) {
            const p = cls.progress[all[k].id];
            if (p && p.completedAt) return Date.parse(p.completedAt);
        }
        return 0;
    }

    function lessonXP(cls, lesson) {
        const since = checkpointStart(cls, lesson);
        const byTeam = {};
        let total = 0;
        cls.log.forEach(e => {
            if (e.t < since || !e.pts) return;
            total += e.pts;
            byTeam[e.team] = (byTeam[e.team] || 0) + e.pts;
        });
        const bestId = Object.keys(byTeam).sort((a, b) => byTeam[b] - byTeam[a])[0];
        const best = bestId ? cls.teams.find(t => t.id === bestId) : null;
        return { total, best, bestXP: best ? byTeam[bestId] : 0 };
    }

    const MARKS = ['Not yet', 'Almost', 'Yes'];

    function findById(id) {
        for (const unit of state.units) {
            const lesson = unit.lessons.find(l => l.id === id);
            if (lesson) return { unit, lesson };
        }
        return null;
    }

    function lessonInfo(id) {
        const f = findById(id);
        return f ? { unit: f.unit, lesson: f.lesson, number: levelNumber(f.lesson), done: lessonDone(activeClass(), f.lesson) } : null;
    }

    // Stars mean learning: the average of the goal marks (0 not yet, 1 almost, 2 yes).
    function starsFor(marks) {
        const avg = marks.reduce((a, m) => a + m, 0) / marks.length;
        return avg >= 1.6 ? 3 : avg >= 0.8 ? 2 : 1;
    }

    // A checkpoint: the lesson, its goals and slides, how the class is doing.
    function openLevelCard(p) {
        const { unit, lesson } = p;
        const cls = activeClass();
        const prog = cls.progress[lesson.id] || {};
        const n = levelNumber(lesson);
        const goals = lesson.goals || [];
        const strip = h('canvas', { class: 'card-strip', width: '300', height: '44', 'aria-hidden': 'true' });
        if (Looks.isPixel()) PixelArt.paintStrip(strip, themeOf(unit), lesson.id);
        else { strip.width = 600; strip.height = 88; Looks.paintStrip(strip, themeOf(unit)); }
        const xp = lessonXP(cls, lesson);
        const marked = prog.complete && prog.marks;

        const picker = h('input', { type: 'file', accept: '.pptx', hidden: true });
        picker.addEventListener('change', () => { if (picker.files[0]) attachSlides(lesson.id, picker.files[0]); });
        const choose = (label, cl) => h('button', { class: cl, type: 'button', onclick: () => picker.click() }, icon('fa-folder-open'), ` ${label}`);
        const slides = lesson.deck
            ? h('div', { class: 'lesson-deck' },
                h('span', { class: 'lesson-deck-name' }, icon('fa-file-powerpoint'), ` ${lesson.deck.name}`),
                choose('Change', 'btn small ghost'),
                h('button', { class: 'btn small ghost', type: 'button', onclick: () => removeSlides(lesson.id) }, icon('fa-trash'), ' Remove'),
                picker)
            : h('div', { class: 'lesson-deck' }, choose('Add PowerPoint', 'btn ghost'), picker);
        const showGoals = h('input', { type: 'checkbox', checked: state.showGoals !== false, onchange: e => { state.showGoals = e.target.checked; save(); } });

        const body = h('div', { class: 'level-card' },
            strip,
            h('span', { class: 'card-unit', text: `${unitLabel(unit)}: ${unit.title}` }),
            h('p', { class: 'big-line', text: lesson.title }),
            starRow(prog.stars || 0, 'card-stars'),
            marked
                ? h('ul', { class: 'goal-list marked' }, prog.marks.map(m => h('li', {}, h('span', { text: m.goal }), h('b', { class: 'mark-' + m.mark, text: MARKS[m.mark] }))))
                : goals.length ? h('ul', { class: 'goal-list' }, goals.map(g => h('li', { text: g }))) : null,
            slides,
            lesson.deck && goals.length ? h('label', { class: 'check' }, showGoals, ' Show the goals first') : null,
            prog.complete
                ? h('p', { class: 'muted', text: `Done${prog.completedAt ? ' on ' + new Date(prog.completedAt).toLocaleDateString('en-GB') : ''}.` })
                : h('div', { class: 'card-xp' },
                    h('span', { class: 'card-xp-num', text: `${xp.total > 0 ? '+' : ''}${xp.total} XP` }),
                    h('span', { text: 'earned by the class this lesson' }),
                    xp.best && xp.bestXP > 0 ? h('span', { class: 'card-best', text: `Top team: ${xp.best.emoji} ${xp.best.name} (+${xp.bestXP})` }) : null));
        openModal(`LESSON ${n}`, body, [
            lesson.deck ? { label: 'Start', primary: true, display: true, action: () => { closeModal(); startLesson(lesson.id); } } : null,
            prog.complete ? null : { label: 'Lesson done', primary: !lesson.deck, display: true, action: () => { closeModal(); completeCheckpoint(unit, lesson); } }
        ]);
    }

    // Redraw an open checkpoint card (after its slides changed), and the map behind it.
    function refreshCard(id) {
        const p = sagaLayout().points.find(x => x.lesson && x.lesson.id === id);
        const onMap = !['slides', 'leaderboard', 'shop'].includes(parseRoute().view);
        if (onMap) renderSaga(null);
        if (p && document.querySelector('.modal .level-card')) openLevelCard(p);
    }

    async function attachSlides(id, file) {
        const name = await window.QuestSlides.attach(id, file);
        const f = findById(id);
        if (!name || !f) return;
        f.lesson.deck = { name };
        save();
        refreshCard(id);
    }

    function removeSlides(id) {
        const f = findById(id);
        if (!f) return;
        window.QuestSlides.forget(id);
        delete f.lesson.deck;
        save();
        refreshCard(id);
    }

    // Lessons leaving the map take their slide copies with them.
    function forgetDecks(lessons) {
        lessons.forEach(l => { if (l.deck) window.QuestSlides.forget(l.id); });
    }

    async function startLesson(id) {
        const f = findById(id);
        if (!f) return;
        const withGoals = state.showGoals !== false && (f.lesson.goals || []).length > 0;
        if (!await window.QuestSlides.openLesson(id, withGoals)) {
            delete f.lesson.deck;
            save();
            toast('The browser no longer has this PowerPoint. Add it again.');
            return;
        }
        if (parseRoute().view !== 'slides') go('#/slides');
    }

    function celebrate() {
        play('win');
        if (typeof window.confetti === 'function' && !calm()) {
            window.confetti({ particleCount: 140, spread: 80, origin: { y: 0.6 } });
        }
    }

    // "Did we get there?": the class answers for each goal before the lesson closes.
    let checking = null;
    function checkLesson(id) {
        const info = lessonInfo(id);
        if (!info || info.done) return;
        if (checking === id && document.querySelector('.modal .goal-check')) return;
        const { unit, lesson } = info;
        const goals = lesson.goals || [];
        if (!goals.length) { completeCheckpoint(unit, lesson); return; }
        checking = id;
        const marks = goals.map(() => null);
        const stars = h('div', { class: 'check-stars' });
        const bonus = h('input', { type: 'checkbox', id: 'bonusXP', checked: true });
        const rows = h('div', { class: 'goal-check' });
        const finish = () => document.querySelector('.modal .modal-actions button.go');
        const draw = () => {
            const ready = marks.every(m => m !== null);
            rows.replaceChildren(...goals.map((goal, i) => h('div', { class: 'goal-row' },
                h('span', { text: goal }),
                h('div', { class: 'goal-marks', role: 'radiogroup', 'aria-label': goal }, MARKS.map((label, m) => h('button', {
                    type: 'button', role: 'radio', 'aria-checked': marks[i] === m ? 'true' : 'false',
                    class: 'mark-' + m + (marks[i] === m ? ' on' : ''), onclick: () => { marks[i] = m; draw(); play('click'); }
                }, label))))));
            stars.replaceChildren(starRow(ready ? starsFor(marks) : 0, 'card-stars'));
            if (finish()) finish().disabled = !ready;
        };
        openModal('DID WE GET THERE?', h('div', { class: 'level-complete' },
            h('p', { class: 'big-line', text: lesson.title }),
            rows, stars,
            h('label', { class: 'check' }, bonus, ' Give every team +5 XP')),
        [{
            label: 'Back to the map', primary: true, action: () => {
                if (marks.some(m => m === null)) return;
                closeModal();
                celebrate();
                recordLessonDone(unit, lesson, starsFor(marks), bonus.checked, marks);
                go(`#/unit/${unit.id}`);
            }
        }]);
        draw();
    }

    function completeCheckpoint(unit, lesson) {
        if ((lesson.goals || []).length) { checkLesson(lesson.id); return; }
        celebrate();
        let stars = 3;
        const starPick = h('div', { class: 'star-pick', role: 'radiogroup', 'aria-label': 'How did the class do?' });
        const drawStars = () => {
            starPick.replaceChildren(...[1, 2, 3].map(n => h('button', {
                type: 'button', role: 'radio', 'aria-checked': n === stars ? 'true' : 'false', 'aria-label': `${n} star${n > 1 ? 's' : ''}`,
                class: n <= stars ? 'on' : '', style: { animationDelay: `${n * 0.18}s` }, onclick: () => { stars = n; drawStars(); play('star', n); }
            }, h('img', { src: Looks.img(n <= stars ? 'star' : 'stargray', 1, '#2a1a0a'), alt: '' }))));
        };
        drawStars();
        [1, 2, 3].forEach(n => setTimeout(() => play('star', n), 900 + n * 180));
        const bonus = h('input', { type: 'checkbox', id: 'bonusXP', checked: true });
        openModal('LESSON COMPLETE!', h('div', { class: 'level-complete' },
            h('p', { class: 'big-line', text: lesson.title }),
            h('p', { text: 'How did the class do?' }),
            starPick,
            h('label', { class: 'check' }, bonus, ' Give every team +5 XP')),
        [{
            label: 'Back to the map', primary: true, action: () => {
                recordLessonDone(unit, lesson, stars, bonus.checked);
                closeModal();
                go(`#/unit/${unit.id}`);
            }
        }]);
    }

    function recordLessonDone(unit, lesson, stars, bonus, marks) {
        const cls = activeClass();
        const progress = cls.progress[lesson.id] || (cls.progress[lesson.id] = {});
        const unitWasDone = unitDone(cls, unit);
        // The bonus belongs to this lesson, so it is logged before the lesson closes.
        if (bonus) { const batch = 'lesson-' + Date.now(); cls.teams.forEach((t, i) => window.QuestPoints.award(i, 5, null, null, true, batch)); play('coin'); }
        progress.complete = true;
        progress.stars = Math.max(1, Math.min(3, stars || 3));
        if (marks) progress.marks = lesson.goals.map((goal, i) => ({ goal, mark: marks[i] }));
        else delete progress.marks;
        progress.completedAt = new Date(Date.now() + 1).toISOString();
        const unitIndex = state.units.indexOf(unit);
        if (!unitWasDone && unitDone(cls, unit) && state.units[unitIndex + 1]) {
            setTimeout(() => { play('unlock'); toast(`Gate open: ${unitLabel(state.units[unitIndex + 1])}!`); }, 1400);
        }
        save();
    }

    // The lesson in hand: the one on the slides, else the first open, unfinished checkpoint.
    function currentLesson() {
        const cls = activeClass();
        const shown = window.QuestSlides.lessonId && document.body.classList.contains('presenting') && lessonInfo(window.QuestSlides.lessonId);
        if (shown && !shown.done) return shown;
        const p = currentPoint(sagaLayout(), cls);
        return p && p.lesson && !lessonDone(cls, p.lesson) ? { unit: p.unit, lesson: p.lesson, number: levelNumber(p.lesson) } : null;
    }

    // From the phone: close the current lesson with stars, celebrate on the projector, stay on the slides.
    function finishCurrentLesson(stars, bonus, marks) {
        const cur = currentLesson();
        if (!cur) return null;
        const goals = cur.lesson.goals || [];
        const marked = Array.isArray(marks) && goals.length && marks.length === goals.length && marks.every(m => [0, 1, 2].includes(m)) ? marks : null;
        if (marked) stars = starsFor(marked);
        if (document.querySelector('.modal .goal-check, .modal .star-pick')) closeModal();
        const fromSlides = window.QuestSlides.lessonId === cur.lesson.id && parseRoute().view === 'slides';
        celebrate();
        recordLessonDone(cur.unit, cur.lesson, stars, bonus, marked);
        window.QuestPoints && document.body.classList.add('peek-teams');
        setTimeout(() => document.body.classList.remove('peek-teams'), 3000);
        toast(`Lesson complete! ${'⭐'.repeat(Math.max(1, Math.min(3, stars || 3)))}${bonus ? '  +5 XP for every team' : ''}`);
        sagaCache = null;
        if (fromSlides) go(`#/unit/${cur.unit.id}`);   // started from the map: end on the map
        else if (parseRoute().view !== 'slides') render();
        else window.QuestSlides.refresh();
        return cur;
    }

    // Spotlight a random team in the team bar (P or a clicker's Page Down).
    function pickTeam() {
        const teams = activeClass().teams;
        if (!teams.length || pickTeam.busy) return;
        pickTeam.busy = true;
        document.body.classList.add('peek-teams'); // while presenting, the team bar shows for the pick
        const target = window.ClassAsk.nextTeam();
        const steps = teams.length * 3 + target;
        let k = 0;
        const tick = () => {
            renderTeams(k % teams.length);
            if (k < steps) play('tick');
            if (k >= steps) {
                const team = teams[target];
                pickTeam.last = { index: target, at: Date.now() };
                play('pick');
                showPick(team, teamColour(team, target));
                pickTeam.busy = false;
                setTimeout(() => { renderTeams(); document.body.classList.remove('peek-teams'); }, 2500);
                return;
            }
            k += 1;
            setTimeout(tick, 40 + k * 5);
        };
        tick();
    }

    // Big enough to read from the back row; leaves by itself.
    function showPick(team, colour) {
        document.querySelectorAll('.pick-splash').forEach(el => el.remove());
        const el = h('div', { class: 'pick-splash', role: 'status' },
            h('div', { class: 'pick-card' },
                h('div', { class: 'pick-emoji', text: team.emoji }),
                h('div', { class: 'pick-name', text: team.name })));
        el.style.setProperty('--team', colour);
        el.addEventListener('click', () => el.remove());
        document.body.append(el);
        setTimeout(() => el.remove(), 3000);
    }

    // ---------------------------------------------------------------- modal + editors





    function openUnitEditor(unit) {
        const cls = activeClass();
        const title = h('input', { type: 'text', value: unit.title });
        const theme = select(Object.entries(PixelArt.THEMES).map(([k, t]) => [k, t.label]), unit.theme);
        const unlock = h('input', { type: 'checkbox', checked: cls.unlocked.includes(unit.id) });
        openModal('Edit unit', h('div', { class: 'form' },
            field('Unit title', title),
            field('Scenery', theme),
            h('label', { class: 'check' }, unlock, ` Unlock for ${cls.name} even if the previous unit isn't finished`)),
        [
            {
                label: 'Save', primary: true, action: () => {
                    unit.title = title.value.trim() || unit.title;
                    unit.theme = theme.value;
                    delete unit.sample;
                    cls.unlocked = cls.unlocked.filter(id => id !== unit.id);
                    if (unlock.checked) cls.unlocked.push(unit.id);
                    save(); closeModal(); render();
                }
            },
            {
                label: 'Delete unit', danger: true, action: () => {
                    if (!confirm(`Delete "${unit.title}" and all its lessons? This cannot be undone.`)) return;
                    forgetDecks(unit.lessons);
                    state.units = state.units.filter(u => u.id !== unit.id);
                    save(); closeModal(); go('#/world');
                }
            }
        ]);
    }

    // A checkpoint is just a lesson title (the lesson itself lives in the teacher's slides).
    function openCheckpointEditor(unit, lesson) {
        const isNew = !lesson;
        const title = h('input', { type: 'text', value: lesson ? lesson.title : '', placeholder: 'Lesson title' });
        const goals = h('textarea', { rows: '4', placeholder: 'One per line, e.g. Name the parts of a plant' });
        goals.value = ((lesson && lesson.goals) || []).join('\n');
        const goalList = () => goals.value.split('\n').map(g => g.trim()).filter(Boolean).slice(0, 6);
        openModal(isNew ? 'ADD LESSON' : 'EDIT LESSON', h('div', { class: 'form' },
            field('Lesson title', title),
            field('Goals for the class (up to 6)', goals),
            h('p', { class: 'muted small', text: `In ${unitLabel(unit)}: ${unit.title}` })),
        [
            {
                label: 'Save', primary: true, action: () => {
                    const t = title.value.trim();
                    if (!t) { title.focus(); toast('Give the lesson a title.'); return; }
                    if (isNew) unit.lessons.push({ id: uid(), title: t, goals: goalList() });
                    else { lesson.title = t; lesson.goals = goalList(); }
                    save(); closeModal(); render();
                }
            },
            isNew ? null : {
                label: 'Delete lesson', danger: true, action: () => {
                    if (!confirm(`Delete "${lesson.title}"?`)) return;
                    forgetDecks([lesson]);
                    unit.lessons = unit.lessons.filter(l => l.id !== lesson.id);
                    save(); closeModal(); go(`#/unit/${unit.id}`);
                }
            }
        ]);
    }

    function openTeamsEditor() {
        const cls = activeClass();
        const className = h('input', { type: 'text', value: cls.name });
        const list = h('div', { class: 'team-rows' });
        let resetAll = false;
        const row = (t, i) => {
            const emoji = h('input', { type: 'text', value: t.emoji, class: 'emoji-in', 'aria-label': 'Icon (any emoji)', maxlength: '4' });
            const colour = h('input', { type: 'color', class: 'colour-in', value: teamColour(t, i ?? list.children.length), 'aria-label': 'Team colour', title: 'Team colour' });
            const picker = h('div', { class: 'emoji-pick', hidden: true }, TEAM_ICONS.flatMap(set => set.icons).map(e => h('button', {
                type: 'button', text: e, 'aria-label': e, onclick: () => { emoji.value = e; picker.hidden = true; }
            })));
            const r = h('div', { class: 'team-row-wrap' },
                h('div', { class: 'team-row' },
                    emoji,
                    h('button', { class: 'tool-btn', type: 'button', title: 'Pick an icon', 'aria-label': 'Pick an icon', onclick: () => { picker.hidden = !picker.hidden; } }, icon('fa-face-smile')),
                    colour,
                    h('input', { type: 'text', value: t.name, 'aria-label': 'Team name', class: 'name-in' }),
                    h('input', { type: 'number', value: String(t.xp), 'aria-label': 'XP', class: 'xp-in' }),
                    h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Remove team', onclick: () => r.remove() }, icon('fa-trash'))),
                picker);
            r.team = t;
            return r;
        };
        list.append(...cls.teams.map(row));
        const sets = h('div', { class: 'icon-sets' }, h('span', { class: 'muted small', text: 'Icon sets:' }),
            TEAM_ICONS.map(set => h('button', {
                class: 'btn small ghost', type: 'button', title: `Give every team a ${set.name.toLowerCase()} icon`,
                onclick: () => Array.from(list.children).forEach((r, i) => { r.querySelector('.emoji-in').value = set.icons[i % set.icons.length]; })
            }, `${set.icons[0]} ${set.name}`)));
        const map = mapChoice(cls.mapId);
        openModal('Teams and classes', h('div', { class: 'form' },
            field('Class name', className),
            map.nodes,
            h('p', { class: 'muted', text: 'Teams only, no learner names: nothing personal is stored. Reset points clears XP, coins, badges and the class goal.' }),
            sets,
            list,
            h('div', { class: 'row-actions' },
                h('button', { class: 'btn ghost', type: 'button', onclick: () => list.append(row({ name: `G${list.children.length + 1}`, emoji: '⭐', xp: 0 }, list.children.length)) }, icon('fa-plus'), ' Add team'),
                h('button', {
                    class: 'btn ghost', type: 'button', onclick: () => {
                        list.querySelectorAll('.xp-in').forEach(i => { i.value = '0'; });
                        resetAll = true;
                    }
                }, icon('fa-rotate-left'), ' Reset points'))),
        [
            {
                label: 'Save', primary: true, action: () => {
                    cls.name = className.value.trim() || cls.name;
                    cls.mapId = map.take();
                    lastMascot = null;
                    cls.teams = Array.from(list.children).map(r => {
                        const q = sel => r.querySelector(sel);
                        return {
                            ...r.team, emoji: q('.emoji-in').value.trim() || '⭐', name: q('.name-in').value.trim() || 'Team',
                            color: q('.colour-in').value, xp: Number(q('.xp-in').value) || 0, coins: resetAll ? 0 : r.team.coins
                        };
                    });
                    if (resetAll) { cls.log = []; cls.goal.base = 0; cls.goal.reached = false; }
                    window.QuestPoints.ensure(state);
                    save(); closeModal(); render();
                }
            },
            { label: 'Add another class', action: openNewClass },
            state.classes.length > 1 ? {
                label: 'Delete this class', danger: true, action: () => {
                    if (!confirm(`Delete ${cls.name} and its progress?`)) return;
                    state.classes = state.classes.filter(c => c.id !== cls.id);
                    state.activeClassId = state.classes[0].id;
                    save(); closeModal(); render();
                }
            } : null
        ]);
    }

    function openBackup() {
        const fileInput = h('input', { type: 'file', accept: 'application/json,.json' });
        fileInput.addEventListener('change', () => {
            const file = fileInput.files[0];
            if (!file) return;
            file.text().then(text => {
                let data;
                try { data = JSON.parse(text); } catch (e) { toast('That file is not a Quest Map backup.'); return; }
                if (!validState(data)) { toast('That file is not a Quest Map backup.'); return; }
                if (!confirm('Replace everything here with this backup?')) return;
                state = prepare(data);
                save(); closeModal(); go('#/world');
                toast('Backup restored.');
            });
        });
        openModal('Backup', h('div', { class: 'form' },
            h('p', { text: 'Progress is saved in this browser only. Download a backup to move it to another computer or keep it safe. PowerPoints are not inside it: keep your own files.' }),
            field('Restore from a backup file', fileInput)),
        [{
            label: 'Download backup', primary: true, action: () => {
                const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
                const a = h('a', { href: URL.createObjectURL(blob), download: `pixelearn-quest-${new Date().toISOString().slice(0, 10)}.json` });
                document.body.append(a);
                a.click();
                setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
            }
        }]);
    }

    // ---------------------------------------------------------------- leaderboard

    function renderLeaderboard() {
        renderTopbar([{ label: 'Champions' }]);
        app().replaceChildren(window.QuestPoints.leaderboardView());
        renderTeams();
    }

    function renderShop() {
        renderTopbar([{ label: 'Reward shop' }]);
        app().replaceChildren(window.QuestPoints.shopView());
        renderTeams();
    }

    // ---------------------------------------------------------------- teacher desk

    function openTeacherDesk() {
        const tile = (iconName, title, text, action) => h('button', { class: 'desk-tile', type: 'button', onclick: () => { closeModal(); action(); } },
            icon(iconName), h('strong', { text: title }), h('span', { text }));
        openModal('TEACHER DESK', h('div', { class: 'desk' },
            tile('fa-palette', 'Appearance', 'Choose a look (pixel, clean, chalkboard…), colour, text size, effects.', openAppearance),
            tile('fa-people-group', 'Teams and classes', 'Team names, icons and colours; reset points; add a class.', openTeamsEditor),
            tile('fa-hand-sparkles', 'Behaviour points', 'The reasons you give or take points for, and how many.', () => window.QuestPoints.openReasonsEditor()),
            tile('fa-store', 'Reward shop', 'The privileges teams can buy with their coins.', () => window.QuestPoints.openRewardsEditor()),
            tile('fa-flag-checkered', 'Class goal', 'One shared XP bar towards a whole-class reward.', () => window.QuestPoints.openGoalEditor()),
            tile('fa-map', 'Maps', 'Your courses: rename them, or save and open map files.', openMaps),
            tile('fa-music', 'Sound and music', 'Turn music and sound effects on or off, set the volume.', openSoundSettings),
            tile('fa-floppy-disk', 'Backup', 'Download or restore everything.', openBackup)), []);
    }

    function openAppearance() {
        Looks.openPanel(next => {
            state.look = next;
            save();
            render();
        });
    }

    /* ---- classes and maps ---- */

    function switchClass(id) {
        if (!state.classes.some(c => c.id === id)) return;
        state.activeClassId = id;
        lastMascot = null;
        sagaCache = null;
        save();
        if (parseRoute().view === 'world') render(); else go('#/world');
    }

    // The first lesson a class has not finished, on its own map.
    function nextLessonOf(cls) {
        const all = mapOf(state, cls).units.flatMap(u => u.lessons);
        if (!all.length) return 'No lessons yet';
        const l = all.find(x => !lessonDone(cls, x));
        return l ? l.title : 'All lessons done';
    }

    function classList() {
        return state.classes.map(c => ({ id: c.id, name: c.name, map: mapOf(state, c).name, next: nextLessonOf(c) }));
    }

    function openClassPicker() {
        openModal('WHICH CLASS?', h('div', { class: 'class-cards' }, classList().map(c => h('button', {
            class: 'class-card' + (c.id === state.activeClassId ? ' on' : ''), type: 'button',
            onclick: () => { closeModal(); switchClass(c.id); toast(`Now playing with ${c.name}`); }
        }, h('strong', { text: c.name }), h('span', { text: c.map }), h('span', { class: 'class-next', text: `Next: ${c.next}` })))), []);
    }

    function newTeams() {
        return [['G1', '🦁'], ['G2', '🐯'], ['G3', '🐻'], ['G4', '🐱'], ['G5', '🐸'], ['G6', '🦊']].map(([name, emoji]) => ({ name, emoji, xp: 0 }));
    }

    // "Which map does this class follow?": an existing one, or a new empty one.
    function mapChoice(current) {
        const pick = h('select', { 'aria-label': 'Map' },
            state.maps.map(m => h('option', { value: m.id, selected: m.id === current, text: m.name })),
            h('option', { value: 'new', text: '+ New empty map' }));
        const name = h('input', { type: 'text', class: 'map-name', placeholder: 'e.g. Grade 7 Science' });
        const nameField = field('Name of the new map', name);
        nameField.hidden = true;
        pick.addEventListener('change', () => { nameField.hidden = pick.value !== 'new'; });
        const take = () => {
            if (pick.value !== 'new') return pick.value;
            const map = newMap(name.value.trim() || `Map ${state.maps.length + 1}`);
            state.maps.push(map);
            return map.id;
        };
        return { nodes: [field('Map this class follows', pick), nameField], take };
    }

    function openNewClass() {
        const name = h('input', { type: 'text', class: 'class-name', placeholder: 'e.g. 7B' });
        const map = mapChoice(activeClass().mapId);
        openModal('NEW CLASS', h('div', { class: 'form' }, field('Class name', name), map.nodes), [{
            label: 'Add class', primary: true, action: () => {
                if (!name.value.trim()) { name.focus(); toast('Give the class a name.'); return; }
                const c = { id: uid(), name: name.value.trim(), mapId: map.take(), teams: newTeams(), progress: {}, unlocked: [] };
                state.classes.push(c);
                window.QuestPoints.ensure(state);
                closeModal();
                switchClass(c.id);
                toast(`${c.name} added. Its points and progress are separate.`);
            }
        }]);
    }

    // A map as a file, to give to another teacher: units, lesson titles and goals. No ids,
    // no progress, no class, no PowerPoint.
    function mapFile(id) {
        const map = state.maps.find(m => m.id === id);
        return map && {
            pixelearnMap: 1, name: map.name,
            units: map.units.map(u => ({
                label: u.label, title: u.title, theme: u.theme,
                lessons: u.lessons.map(l => ({ title: l.title, goals: l.goals || [] }))
            }))
        };
    }

    // Returns the new map, or null when this is not a map file.
    function addMapFile(data) {
        const text = v => (typeof v === 'string' ? v.trim().slice(0, 120) : '');
        if (!data || data.pixelearnMap !== 1 || !Array.isArray(data.units)) return null;
        const units = data.units.filter(u => u && Array.isArray(u.lessons)).slice(0, 60).map(u => Object.assign({
            id: uid(), title: text(u.title) || 'Unit', theme: PixelArt.THEMES[u.theme] ? u.theme : 'city',
            lessons: u.lessons.filter(l => l && text(l.title)).slice(0, 80).map(l => ({
                id: uid(), title: text(l.title), goals: (Array.isArray(l.goals) ? l.goals : []).map(text).filter(Boolean).slice(0, 6)
            }))
        }, text(u.label) ? { label: text(u.label) } : null));
        const map = newMap(text(data.name) || 'Map from a file', units);
        state.maps.push(map);
        save();
        return map;
    }

    function saveFile(filename, data) {
        const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: filename });
        document.body.append(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }

    function openMapPicker() {
        const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
        input.addEventListener('change', () => {
            if (!input.files[0]) return;
            input.files[0].text().then(t => {
                let map = null;
                try { map = addMapFile(JSON.parse(t)); } catch (e) { map = null; }
                if (!map) { toast('That file is not a Pixelearn map.'); return; }
                const cls = activeClass();
                if (confirm(`"${map.name}" is added. Use it for ${cls.name} now?`)) {
                    cls.mapId = map.id;
                    delete state.welcome;
                    save(); closeModal(); switchClass(cls.id);
                } else openMaps();
            });
        });
        return { input, open: () => input.click() };
    }

    function openMaps() {
        const picker = openMapPicker();
        const rows = state.maps.map(map => {
            const users = state.classes.filter(c => c.mapId === map.id).map(c => c.name);
            const lessons = map.units.reduce((n, u) => n + u.lessons.length, 0);
            const name = h('input', { type: 'text', value: map.name, 'aria-label': 'Map name' });
            name.addEventListener('change', () => { map.name = name.value.trim() || map.name; name.value = map.name; save(); });
            return h('div', { class: 'map-row' },
                h('div', { class: 'field' }, name),
                h('span', { class: 'muted small', text: `${map.units.length} units, ${lessons} lessons. ${users.length ? 'Used by ' + users.join(', ') : 'No class uses it'}` }),
                h('div', { class: 'row-actions' },
                    h('button', { class: 'btn small ghost', type: 'button', onclick: () => saveFile(`${map.name.replace(/[\\/:*?"<>|]+/g, ' ')}.json`, mapFile(map.id)) }, icon('fa-floppy-disk'), ' Save as file'),
                    users.length ? null : h('button', {
                        class: 'btn small ghost', type: 'button', onclick: () => {
                            if (!confirm(`Delete the map "${map.name}"? This cannot be undone.`)) return;
                            forgetDecks(map.units.flatMap(u => u.lessons));
                            state.maps = state.maps.filter(m => m !== map);
                            save(); openMaps();
                        }
                    }, icon('fa-trash'), ' Delete')));
        });
        openModal('MAPS', h('div', { class: 'form' },
            h('p', { text: 'A map is one course: your units, lessons and goals. Classes on the same map share the lessons, not the points or progress. To choose a class\'s map, open Teams and classes.' }),
            rows,
            h('p', { class: 'muted small', text: 'A map file holds titles and goals only: no points, names or PowerPoints.' }),
            picker.input),
        [{ label: 'Open a map file', action: picker.open }]);
    }

    // First run: the teacher names their class and their map. Nothing is filled in for them.
    function openWelcome() {
        const cls = activeClass();
        const name = h('input', { type: 'text', placeholder: 'e.g. 7B' });
        const map = h('input', { type: 'text', placeholder: 'e.g. Grade 7 Science' });
        const picker = openMapPicker();
        openModal('WELCOME', h('div', { class: 'form' },
            field('Your class', name),
            field('Name of its map (your course)', map),
            picker.input),
        [
            { label: 'I have a map file', action: picker.open },
            {
                label: 'Start', primary: true, action: () => {
                    cls.name = name.value.trim() || cls.name;
                    mapOf(state, cls).name = map.value.trim() || mapOf(state, cls).name;
                    delete state.welcome;
                    save(); closeModal(); render();
                }
            }
        ]);
    }

    function openSoundSettings() {
        const A = window.QuestAudio;
        if (!A) return;
        const now = A.settings();
        const row = (label, key, volKey, test) => {
            const on = h('input', { type: 'checkbox', checked: now[key] });
            const vol = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(now[volKey] * 100)), 'aria-label': `${label} volume` });
            on.addEventListener('change', () => { A.configure({ [key]: on.checked }); renderTopbarOnly(); });
            vol.addEventListener('input', () => A.configure({ [volKey]: Number(vol.value) / 100 }));
            vol.addEventListener('change', test);
            return h('div', { class: 'sound-row' },
                h('label', { class: 'check' }, on, ` ${label}`),
                vol,
                h('button', { class: 'btn small ghost', type: 'button', onclick: test }, icon('fa-play'), ' Test'));
        };
        openModal('SOUND AND MUSIC', h('div', { class: 'form' },
            row('Music', 'music', 'musicVol', () => toast('Music plays on the map, and in a level while the mission clock runs.')),
            row('Sound effects', 'sfx', 'sfxVol', () => play('coin')),
            h('p', { class: 'muted small', text: 'All sound is made live in the browser (chiptune), so it works offline. Music pauses while the noise meter listens. Shortcut: M turns music on or off.' })), []);
    }

    // ---------------------------------------------------------------- boot

    function render() {
        const r = parseRoute();
        setTimeout(musicForRoute, 0);
        if (sagaShowing()) sagaCache.scroll = app().scrollTop;
        document.body.classList.toggle('teacher', !!state.teacherMode);
        keepAwake(true); // the app is on the projector all lesson
        app().classList.toggle('slides-mode', r.view === 'slides');
        if (r.view !== 'slides') window.QuestSlides.leave();
        if (r.view === 'slides') { renderTopbar([{ label: 'Slides' }]); window.QuestSlides.render(app()); renderTeams(); scrollMain(0); }
        else if (r.view === 'leaderboard') { renderLeaderboard(); scrollMain(0); }
        else if (r.view === 'shop') { renderShop(); scrollMain(0); }
        else renderSaga(r.view === 'unit' ? r.a : null); // old lesson/side links land on the map
    }

    // ---------------------------------------------------------------- classroom controls

    // Keep the projector from dimming while a lesson is on screen.
    let wakeLock = null;
    let wantAwake = false;
    async function keepAwake(on) {
        wantAwake = on;
        if (!('wakeLock' in navigator)) return;
        try {
            if (on && !wakeLock && document.visibilityState === 'visible') {
                wakeLock = await navigator.wakeLock.request('screen');
                wakeLock.addEventListener('release', () => { wakeLock = null; });
            } else if (!on && wakeLock) {
                const w = wakeLock;
                wakeLock = null;
                await w.release();
            }
        } catch (e) { /* the browser may refuse (battery saver); the lesson still works */ }
    }

    const SHORTCUTS = [
        ['→  ←  or  clicker', 'Slides: next click or slide / previous slide'],
        ['A', 'Slides: play or pause the slide\'s audio'],
        ['Q', 'Ask the class: thinking time, then a team and a number'],
        ['W', 'Mode of work: individual → pair → group → off'],
        ['R', 'Connect your phone (QR code)'],
        ['Space', 'Start or pause the timer'],
        ['P  or  Page Down', 'Pick a random team (works with a presenter clicker)'],
        ['D', 'Roll the dice'],
        ['G', 'Make random groups'],
        ['T', 'Open or close the toolbox'],
        ['C', 'Champions board'],
        ['S', 'Reward shop'],
        ['M', 'Music on or off'],
        ['F', 'Full screen'],
        ['Esc  or  Back', 'Close the open window'],
        ['?', 'This list']
    ];

    function openShortcuts() {
        openModal('SHORTCUTS', h('table', { class: 'ranking shortcuts' },
            h('tbody', {}, SHORTCUTS.map(([k, what]) => h('tr', {}, h('td', {}, h('kbd', { text: k })), h('td', { text: what }))))), []);
    }

    function onKey(e) {
        if (e.key === 'Escape') {
            if (document.querySelector('.pair-overlay')) { window.QuestRemote.closePair(); return; }
            const open = document.querySelector('.modal, .game-overlay, .board-overlay, .px-list') || window.QuestToolbox.isOpen();
            if (!open && parseRoute().view === 'slides') { go('#/world'); return; }
            closeModal();
            return;
        }
        if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
        if (t && t.closest && t.closest('.px-select, .px-list')) return;
        if (document.querySelector('.modal, .game-overlay, .board-overlay, .px-list')) return;
        const key = e.key;
        if (key === '?') { e.preventDefault(); openShortcuts(); return; }
        if (key === 'r' || key === 'R') { e.preventDefault(); window.QuestRemote.showPair(); return; }
        if (key === 'f' || key === 'F') { e.preventDefault(); toggleFullscreen(); return; }
        if ((key === 'w' || key === 'W') && window.WorkMode) { e.preventDefault(); window.WorkMode.cycle(); return; }
        if (key === 'm' || key === 'M') { e.preventDefault(); toggleMusic(); return; }
        if (key === 't' || key === 'T') {
            e.preventDefault();
            if (window.QuestToolbox.isOpen()) window.QuestToolbox.close(); else window.QuestToolbox.open();
            return;
        }
        const TB = window.QuestToolbox;
        if (key === 'q' || key === 'Q') { e.preventDefault(); window.ClassAsk.ask(); return; }
        if (key === ' ' && !(t && t.tagName === 'BUTTON')) { e.preventDefault(); TB.toggleTimer(); return; }
        if (TB.isOpen()) return;
        if (parseRoute().view === 'slides' && window.QuestSlides.key(e)) { e.preventDefault(); return; }
        if (key === 'p' || key === 'P' || key === 'PageDown' || key === 'ArrowRight') { e.preventDefault(); pickTeam(); return; }
        if (key === 'd' || key === 'D') { e.preventDefault(); TB.open('dice'); TB.rollDice(); return; }
        if (key === 'g' || key === 'G') { e.preventDefault(); TB.open('groups'); return; }
        if (key === 'c' || key === 'C') { e.preventDefault(); go('#/leaderboard'); return; }
        if (key === 's' || key === 'S') { e.preventDefault(); go('#/shop'); return; }
    }

    // Ask "Which class?" once per browser session, not on every reload in the middle of a lesson.
    function classChosen() {
        try {
            if (sessionStorage.getItem('pixelearnClassChosen')) return true;
            sessionStorage.setItem('pixelearnClassChosen', '1');
        } catch (e) { /* private window: ask */ }
        return false;
    }

        function boot() {
        state = loadState();
        if (window.QuestAudio) {
            if (!state.audio) state.audio = { music: true, sfx: !state.muted, musicVol: 0.45, sfxVol: 0.8 };
            delete state.muted;
            window.QuestAudio.configure(state.audio);
            window.QuestAudio.onChange(sett => { state.audio = sett; save(); });
        }
        Looks.apply(state.look);
        document.body.classList.toggle('hide-scores', !!state.hideScores);
        save();
        window.addEventListener('hashchange', () => transition(render));
        document.addEventListener('keydown', onKey);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && wantAwake) keepAwake(true); });
        // Ask the browser not to clear saved progress when disk space runs low.
        if (navigator.storage && navigator.storage.persist) {
            navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
        }
        render();
        if (state.welcome) openWelcome();
        else if (state.classes.length > 1 && !classChosen()) openClassPicker();
        const splash = document.getElementById('splash');
        if (splash) {
            splash.classList.add('gone');
            setTimeout(() => splash.remove(), calm() ? 0 : 450);
        }
    }

    // Exposed for tests and the console; not needed by the page itself.
    // The API the toolbox, mini-games and documents use.
    window.Quest = {
        get state() { return state; },
        activeClass: () => activeClass(),
        save: () => save(),
        awardXP: (i, n, el) => awardXP(i, n, el),
        renderTeams: i => renderTeams(i),
        play: (name, arg) => play(name, arg),
        themeOf: unit => themeOf(unit),
        levelNumber: lesson => levelNumber(lesson),
        unitLabel: unit => unitLabel(unit),
        floatText: (el, text) => floatText(el, text),
        render: () => render(),
        pickTeam: () => pickTeam(),
        lastPick: () => pickTeam.last || null,
        currentLesson: () => currentLesson(),
        finishCurrentLesson: (stars, bonus, marks) => finishCurrentLesson(stars, bonus, marks),
        lessonInfo: id => lessonInfo(id),
        classList: () => classList(),
        switchClass: id => switchClass(id),
        openNewClass: () => openNewClass(),
        mapFile: id => mapFile(id),
        addMapFile: data => addMapFile(data),
        checkLesson: id => checkLesson(id),
        startLesson: id => startLesson(id),
        attachSlides: (id, file) => attachSlides(id, file),
        teamColour: (team, i) => teamColour(team, i),
        go: hash => go(hash)
    };

    window.PixelearnQuest = {
        getState: () => state, render, sagaLayout,
        openLevel: (u, l) => { const p = sagaLayout().points.find(x => x.unit === state.units[u] && x.j === l); if (p) openLevelCard(p); }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
