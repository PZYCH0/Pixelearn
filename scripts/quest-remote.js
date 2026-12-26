/* ==========================================================================
   Pixelearn — phone remote, projector side
   When Pixelearn runs from server.py, the projector listens for the teacher's
   phone (see remote.html) and does what it asks: next click / slide, audio,
   random team, dice, timer, points. Everything happens on the projector, so
   the class sees it. The projector sends its state back so the phone shows
   the slide number, the teams and the last result.
   Opened any other way (a plain file server), this module stays quiet.
   ========================================================================== */
(function () {
    'use strict';

    const { h, icon, toast, closeModal } = window.QuestUI;
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    let available = false;
    let connected = 0;     // phones listening right now
    let phones = 0;        // phones ever paired (remembered by the server)
    let source = null;
    let lastSent = '';
    let pairBox = null;
    let autoShown = false;
    let sharedId = null;      // id of the deck shared with the phone
    let pendingDeck = null;   // a deck opened before the server answered
    let lastDeck = null;      // the deck on screen, re-sent if the server restarts
    let attention = null;     // 'black' | 'eyes' | null
    let lastUndo = null;

    const Q = () => window.Quest;
    const TB = () => window.QuestToolbox;
    const S = () => window.QuestSlides;

    /* ---------------- talking to the server ---------------- */

    function send(msg) {
        if (!available) return;
        fetch('/api/send?from=display', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(msg) }).catch(() => {});
    }

    // The colours of the chosen look, so the phone always matches the laptop.
    const COLOURS = ['--night-1', '--panel', '--panel-hi', '--panel-lo', '--line', '--text', '--muted', '--accent', '--on-accent', '--gold', '--mint', '--red'];
    let coloursFor = null, colours = {};   // read again only when the look changes
    function lookColours() {
        const key = JSON.stringify(Q().state.look || {});
        if (key === coloursFor) return colours;
        coloursFor = key;
        // the accent is set on the page itself, the rest by the look
        const page = document.documentElement.style, css = getComputedStyle(document.body), out = {};
        COLOURS.forEach((k) => { const v = (page.getPropertyValue(k) || css.getPropertyValue(k)).trim(); if (/^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\))$/i.test(v)) out[k] = v; });
        colours = out;
        return colours;
    }

    function snapshot() {
        const st = Q().state;
        const cls = Q().activeClass();
        const deck = S().deck;
        const player = S().player;
        const slideIndex = S().index;
        const slide = deck && deck.slides[slideIndex];
        const last = Q().lastPick && Q().lastPick();
        return {
            type: 'state',
            presenting: document.body.classList.contains('presenting'),
            slides: deck ? {
                name: S().name || '', index: slideIndex, total: deck.slides.length, deckId: sharedId,
                notes: slide ? slide.notes || '' : '',
                clicksLeft: player ? player.clicksLeft : 0,
                cover: !!S().cover,
                media: slide && slide.media.length ? slide.media[0].kind : null,
                playing: !!document.querySelector('.slides-stage .pxs-media.playing'),
            } : null,
            className: cls.name,
            classId: cls.id,
            classes: Q().classList(),
            teams: cls.teams.map((t, i) => ({ i, name: t.name, emoji: t.emoji, xp: t.xp, coins: t.coins || 0, rank: window.QuestPoints.rankOf(t.xp).name })),
            reasons: (st.reasons || []).map((r) => ({ id: r.id, label: r.label, pts: r.pts })),
            timer: TB().timerState(),
            dice: TB().diceState(),
            pick: last ? { index: last.index, at: last.at } : null,
            toolbox: TB().isOpen(),
            route: (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'home',
            attention: attention,
            workMode: window.WorkMode ? window.WorkMode.state() : null,
            message: !!document.querySelector('.board-overlay'),
            lesson: (() => {
                const c = Q().currentLesson && Q().currentLesson();
                if (!c) return null;
                return {
                    id: c.lesson.id, number: c.number, title: c.lesson.title, goals: c.lesson.goals || [],
                    hasSlides: !!c.lesson.deck, onSlides: S().lessonId === c.lesson.id && document.body.classList.contains('presenting'),
                };
            })(),
            groups: TB().groupsState ? TB().groupsState() : [],
            undo: lastUndo,
            ask: window.ClassAsk.state(),
            today: window.QuestPoints.todaySummary(),
            hideScores: !!st.hideScores,
            colours: lookColours(),
            look: window.Looks.settings,
            audio: Q().audioSettings(),
            goal: { label: cls.goal.label, target: cls.goal.target, got: window.QuestPoints.goalProgress(cls) },
        };
    }

    // Push the state when something changed (checked twice a second while a phone listens).
    function pushState(force) {
        if (!available || !connected) return;
        let snap;
        try { snap = snapshot(); } catch (e) { return; }
        const json = JSON.stringify(snap);
        if (!force && json === lastSent) return;
        lastSent = json;
        send(snap);
    }
    setInterval(() => pushState(false), 500);

    // What the phone's More tab needs once, when it is opened (too long for every state message).
    function sendMore() {
        const { LOOKS, ACCENTS, TEXT_SIZES, EFFECTS } = window.Looks;
        const progress = Q().activeClass().progress;
        send({
            type: 'more', classId: Q().activeClass().id,
            units: Q().state.units.map((u) => ({
                title: `${Q().unitLabel(u)}: ${u.title}`,
                lessons: u.lessons.map((l) => ({ id: l.id, title: l.title, slides: !!l.deck, done: !!(progress[l.id] && progress[l.id].complete) })),
            })),
            looks: LOOKS.map((l) => [l.id, l.name]), accents: ACCENTS,
            sizes: TEXT_SIZES, effects: EFFECTS.map(([id, name]) => [id, name]),
        });
    }

    // Only values the app itself offers are accepted.
    function setLook(m) {
        const { LOOKS, ACCENTS, TEXT_SIZES, EFFECTS } = window.Looks;
        const next = { ...window.Looks.settings };
        if (LOOKS.some((l) => l.id === m.id)) { next.id = m.id; next.accent = null; }
        if (m.accent === null || ACCENTS.includes(m.accent)) next.accent = m.accent;
        if (TEXT_SIZES.some(([v]) => v === m.text)) next.text = m.text;
        if (EFFECTS.some(([v]) => v === m.effects)) next.effects = m.effects;
        closeModal();   // an open Appearance window would still show the old choice
        window.Looks.apply(next);
        Q().state.look = next;
        Q().save();
        Q().render();
    }

    function setAudio(m) {
        const next = {}, vol = (v) => typeof v === 'number' && v >= 0 && v <= 1;
        ['music', 'sfx'].forEach((k) => { if (typeof m[k] === 'boolean') next[k] = m[k]; });
        ['musicVol', 'sfxVol'].forEach((k) => { if (vol(m[k])) next[k] = m[k]; });
        window.QuestAudio.configure(next);
        window.QuestShell.render();
    }

    /* ---------------- commands from the phone ---------------- */

    function peekTeams(ms) {
        document.body.classList.add('peek-teams');
        clearTimeout(peekTeams.t);
        peekTeams.t = setTimeout(() => document.body.classList.remove('peek-teams'), ms);
    }

    function onCommand(m) {
        const onSlides = location.hash.startsWith('#/slides');
        // Moving on puts the "who answers" card away.
        if (['next', 'prev', 'goto', 'go'].includes(m.cmd)) window.ClassAsk.close();
        switch (m.cmd) {
            case 'next':
                if (!onSlides) { location.hash = '#/slides'; break; }
                if (TB().isOpen()) TB().close();
                S().next(); break;
            case 'prev':
                if (onSlides) S().prev(); break;
            case 'audio':
                if (S().player) S().player.toggleAudio(); break;
            case 'pick':
                closeModal(); Q().pickTeam(); break;
            case 'dice':
                closeModal(); TB().open('dice'); TB().rollDice(); break;
            case 'timer':
                if (m.minutes) { TB().setTimerMinutes(m.minutes); TB().toggleTimer(); }
                else TB().toggleTimer();
                break;
            case 'close':
                closeModal(); if (TB().isOpen()) TB().close(); break;
            case 'award': {
                const i = Number(m.team);
                const pts = Number(m.pts);
                if (!Number.isFinite(i) || !Number.isFinite(pts) || Math.abs(pts) > 20) break;
                if (pts > 0) peekTeams(2600);  // a minus point stays between the teacher and the phone
                const chip = document.querySelectorAll('#teams button.team')[i];
                window.QuestPoints.award(i, pts, m.reason || null, chip);
                break;
            }
            case 'ask': closeModal(); if (TB().isOpen()) TB().close(); window.ClassAsk.ask(); break;
            case 'askSettings': window.ClassAsk.configure({ think: Number(m.think), size: Number(m.size) }); break;
            case 'hideScores': window.QuestPoints.setHideScores(!!m.on); break;
            case 'qr': showPair(); break;
            case 'goto':
                if (!onSlides) location.hash = '#/slides';
                if (Number.isInteger(m.slide)) S().go(m.slide);
                break;
            case 'laser': laser(m); break;
            case 'work': if (window.WorkMode) window.WorkMode.set(m.mode); break;
            case 'attention': setAttention(['black', 'eyes'].includes(m.mode) ? m.mode : null); break;
            case 'message':
                if (m.text && String(m.text).trim()) TB().showMessage(String(m.text).slice(0, 400)); else TB().closeMessage();
                break;
            case 'undo': {
                const u = window.QuestPoints.undoLast();
                if (u) {
                    if (u.pts < 0) { lastUndo = { at: Date.now(), team: u.everyone ? 'Every team' : u.team.name, pts: u.pts }; break; }
                    peekTeams(2600);
                    const who = u.everyone ? 'every team' : `${u.team.emoji} ${u.team.name}`;
                    toast(`Undone: ${u.pts > 0 ? '−' : '+'}${Math.abs(u.pts)} ${who}`);
                    lastUndo = { at: Date.now(), team: u.everyone ? 'Every team' : u.team.name, pts: u.pts };
                }
                break;
            }
            case 'all': {
                const pts = Number(m.pts) || 1;
                if (Math.abs(pts) > 10) break;
                peekTeams(2600);
                const batch = 'all-' + Date.now();
                Q().activeClass().teams.forEach((t, i) => window.QuestPoints.award(i, pts, null, document.querySelectorAll('#teams button.team')[i], i > 0, batch));
                break;
            }
            case 'lesson': {
                const cur = Q().currentLesson();
                if (cur && (!m.id || m.id === cur.lesson.id)) Q().finishCurrentLesson(Number(m.stars) || 3, !!m.bonus, m.marks);
                break;
            }
            case 'class': closeModal(); if (TB().isOpen()) TB().close(); window.ClassAsk.close(); Q().switchClass(m.id); break;
            case 'startLesson': {
                const wanted = Q().lessonInfo(m.id);   // any lesson on this class's map
                if (!wanted || !wanted.lesson.deck) break;
                closeModal(); if (TB().isOpen()) TB().close();
                Q().startLesson(m.id);
                break;
            }
            case 'more': sendMore(); return;
            case 'look': setLook(m); break;
            case 'sound': setAudio(m); break;
            case 'goal': if (m.classId === Q().activeClass().id) window.QuestPoints.setGoal(m); break;
            case 'minute': TB().addMinute(); break;
            case 'groups':
                if (Array.isArray(m.names) && m.names.length <= 60) TB().makeGroupsFor(m.names, Number(m.size));
                break;
            case 'noise': closeModal(); TB().openNoise(); break;
            case 'go':
                if (['leaderboard', 'shop', 'slides', 'world', 'home'].includes(m.route)) { closeModal(); if (TB().isOpen()) TB().close(); location.hash = '#/' + m.route; }
                break;
        }
        setTimeout(() => pushState(true), 60);
    }

    function onMessage(e) {
        let m;
        try { m = JSON.parse(e.data); } catch (err) { return; }
        if (m.type === 'hello') { if (lastDeck && !sharedId) shareDeck(lastDeck.buf, lastDeck.name); pushState(true); return; }
        if (m.type === 'remotes') {
            const before = connected;
            connected = m.count;
            if (connected > before) toast('📱 Phone connected');
            paintButtons();
            if (connected) pushState(true);
            return;
        }
        if (m.type === 'paired') { phones += 1; closePair(); return; }
        if (m.cmd) onCommand(m);
    }

    /* ---------------- laser pointer and attention screens ---------------- */

    let dot = null, dotTimer = 0;
    function laser(m) {
        const holder = document.querySelector('.slides-stage .pxs-holder');
        if (m.off || !holder) { if (dot) dot.classList.remove('on'); return; }
        const x = Math.max(0, Math.min(1, Number(m.x))), y = Math.max(0, Math.min(1, Number(m.y)));
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (!dot) { dot = h('div', { class: 'laser-dot', 'aria-hidden': 'true' }); document.body.append(dot); }
        const r = holder.getBoundingClientRect();
        dot.style.left = `${r.left + x * r.width}px`;
        dot.style.top = `${r.top + y * r.height}px`;
        dot.classList.add('on');
        clearTimeout(dotTimer);
        dotTimer = setTimeout(() => dot.classList.remove('on'), 2500);
    }

    let attentionEl = null;
    function setAttention(mode) {
        attention = mode;
        if (attentionEl) { attentionEl.remove(); attentionEl = null; }
        if (!mode) return;
        attentionEl = h('div', { class: 'attention-overlay ' + mode, role: 'presentation' },
            mode === 'eyes' ? [h('div', { class: 'attention-eyes', text: '👀' }), h('div', { class: 'attention-text', text: 'Eyes on me' })] : null);
        document.body.append(attentionEl);
    }

    /* ---------------- the deck, shared with the phone for previews ---------------- */

    async function shareDeck(buf, name) {
        lastDeck = { buf, name };
        if (!available) { pendingDeck = { buf, name }; return; }
        pendingDeck = null;
        try {
            const r = await fetch('/api/deck', { method: 'POST', headers: { 'X-Deck-Name': encodeURIComponent(name || '').slice(0, 180) }, body: buf });
            const j = await r.json();
            sharedId = r.ok ? (j.id || null) : null;
            pushState(true);
        } catch (e) { /* previews are optional */ }
    }

    /* ---------------- pairing (QR code on the projector) ---------------- */

    async function showPair() {
        if (!available) {
            toast('To use your phone, start Pixelearn with server.py (see README).');
            return;
        }
        closePair();
        let info;
        try {
            const r = await fetch('/api/pair/new', { method: 'POST' });
            info = await r.json();
        } catch (e) { toast('Could not make a pairing code.'); return; }
        const addr = info.addresses && info.addresses[0];
        if (!addr) {
            pairBox = overlay(h('p', { text: 'This laptop is not on a Wi-Fi network. Connect it to your phone\'s hotspot (or the same Wi-Fi as your phone), then try again.' }));
            return;
        }
        const url = `http://${addr}:${info.port}/remote?pair=${encodeURIComponent(info.code)}`;
        pairBox = overlay(
            TB().qrImage(url),
            h('p', { class: 'pair-steps', text: 'Phone on the same Wi-Fi or hotspot as this laptop → open the camera → scan.' }),
            h('p', { class: 'muted small pair-url', text: url }),
            h('p', { class: 'muted small', text: 'This code works once: after your phone connects, nobody else can use it.' }),
            phones || connected ? h('button', { class: 'btn small danger', type: 'button', onclick: forget }, icon('fa-link-slash'), ' Forget all phones') : null);
    }

    function overlay(...content) {
        const box = h('div', { class: 'pair-overlay', role: 'dialog', 'aria-label': 'Connect your phone' },
            h('div', { class: 'pair-card' },
                h('h2', {}, icon('fa-mobile-screen-button'), ' Connect your phone'),
                ...content,
                h('button', { class: 'btn ghost', type: 'button', onclick: closePair }, 'Close')));
        box.addEventListener('click', (e) => { if (e.target === box) closePair(); });
        document.body.append(box);
        return box;
    }

    function closePair() { if (pairBox) { pairBox.remove(); pairBox = null; } }

    async function forget() {
        await fetch('/api/pair/forget', { method: 'POST' }).catch(() => {});
        phones = 0;
        closePair();
        toast('All phones forgotten. Scan a new code to connect again.');
    }

    function paintButtons() {
        document.querySelectorAll('[data-phone-btn]').forEach((b) => {
            b.classList.toggle('on', connected > 0);
            b.title = connected ? 'Phone connected (R shows a new code)' : 'Connect your phone (R)';
        });
    }

    /* ---------------- start ---------------- */

    async function start() {
        if (!local || !window.EventSource) return;
        try {
            const r = await fetch('/api/info');
            if (!r.ok) return;
            const info = await r.json();
            phones = info.phones || 0;
            connected = info.connected || 0;
        } catch (e) { return; }
        available = true;
        if (pendingDeck) shareDeck(pendingDeck.buf, pendingDeck.name);
        source = new EventSource('/api/events?role=display');
        source.onmessage = onMessage;
        // The server keeps the deck in memory only: after it restarts, send it again.
        let opens = 0;
        source.onopen = () => { if (opens++ && lastDeck) { sharedId = null; shareDeck(lastDeck.buf, lastDeck.name); } };
        paintButtons();
    }

    // First time presenting with no phone ever paired: offer the QR code once.
    function presentingStarted() {
        if (!available || autoShown || phones || connected) return;
        autoShown = true;
        showPair();
    }

    window.QuestRemote = {
        showPair, closePair, presentingStarted, paintButtons, shareDeck, setAttention,
        get available() { return available; },
        get connected() { return connected; },
        _onMessage: (m) => onMessage({ data: JSON.stringify(m) }),
        _snapshot: snapshot,
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
