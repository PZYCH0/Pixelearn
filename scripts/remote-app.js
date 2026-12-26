/* ==========================================================================
   Pixelearn — phone remote (runs on the teacher's phone, remote.html)
   Pairs once with a one-time code from the projector's QR code, then keeps a
   token on this phone. Buttons send commands; the projector does the work
   (the class sees it) and sends its state back.
   The deck is fetched from the laptop and drawn here with the same reader, for
   the slide preview (answers shown: teacher's view), next slide, all slides,
   speaker notes and the laser pointer.
   ========================================================================== */
(function () {
    'use strict';

    const $ = (id) => document.getElementById(id);
    const TOKEN_KEY = 'pixelearnRemoteToken';
    let token = localStorage.getItem(TOKEN_KEY) || '';
    let state = null;
    let source = null;
    let seenPick = 0, seenDice = 0, seenUndo = 0;
    let resultTimer = 0;
    let deck = null, deckId = null, deckLoading = null;
    let shownIndex = -1;
    let laserOn = false;
    let wasRunning = false;
    let groupNames = '';     // typed here, sent once to shuffle, never saved
    let groupSize = 3;

    // What a tap has just switched on or off. The laptop's next messages may be older than the tap,
    // so the phone keeps its own value until the laptop agrees (or two seconds pass).
    const pending = {};
    function claim(key, value) {
        if (state) state[key] = value;
        pending[key] = { value, until: Date.now() + 2000 };
    }
    function settle(s) {
        Object.keys(pending).forEach((key) => {
            if (s[key] === pending[key].value || Date.now() > pending[key].until) delete pending[key];
            else s[key] = pending[key].value;
        });
    }

    const buzz = (ms) => { if (navigator.vibrate) navigator.vibrate(ms || 15); };
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

    function status(text, ok) {
        $('status').textContent = text;
        $('dot').className = 'r-dot' + (ok ? ' ok' : '');
    }

    function showPair(msg) {
        $('main').hidden = true;
        $('bottom').hidden = true;
        $('pairBox').hidden = false;
        if (msg) $('pairMsg').textContent = msg;
        status('Not connected', false);
    }

    /* ---------------- pairing ---------------- */

    async function pair(code) {
        status('Pairing…', false);
        try {
            const r = await fetch('/api/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
            const data = await r.json();
            if (!r.ok || !data.token) throw new Error(data.error || 'Pairing failed.');
            token = data.token;
            localStorage.setItem(TOKEN_KEY, token);
            buzz(40);
            return true;
        } catch (e) {
            showPair(e.message);
            return false;
        }
    }

    /* ---------------- talking to the projector ---------------- */

    async function send(cmd, extra, quiet) {
        if (!quiet) buzz();
        // Say so if the laptop has not answered after a second: never fail silently.
        const slow = setTimeout(() => status('Sending…', false), 1000);
        try {
            const r = await fetch('/api/send?t=' + encodeURIComponent(token), {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ cmd }, extra || {})),
            });
            clearTimeout(slow);
            if (r.status === 401) forgetMe(); else status('Connected', true);
        } catch (e) { clearTimeout(slow); status('Lost the laptop… retrying', false); }
    }

    function forgetMe() {
        token = '';
        localStorage.removeItem(TOKEN_KEY);
        if (source) source.close();
        showPair('This phone is not connected any more. On the laptop press R and scan the new QR code.');
    }

    function listen() {
        if (source) source.close();
        source = new EventSource('/api/events?role=remote&t=' + encodeURIComponent(token));
        source.onopen = () => status('Connected', true);
        source.onerror = () => {
            status('Reconnecting…', false);
            if (source.readyState === EventSource.CLOSED) {
                fetch('/api/send?t=' + encodeURIComponent(token), { method: 'POST', body: '{"cmd":"noop"}' })
                    .then((r) => { if (r.status === 401) forgetMe(); else setTimeout(listen, 2000); })
                    .catch(() => setTimeout(listen, 2000));
            }
        };
        source.onmessage = (e) => {
            let m;
            try { m = JSON.parse(e.data); } catch (err) { return; }
            if (m.type === 'state') paint(m);
            if (m.type === 'more' && moreWaiting) { const show = moreWaiting; moreWaiting = null; show(m); }
            if (m.type === 'forgotten') forgetMe();
        };
        $('pairBox').hidden = true;
        $('main').hidden = false;
        $('bottom').hidden = false;
    }

    /* ---------------- the deck, drawn on the phone ---------------- */

    // One message in the preview box (the box may hold a slide, so rebuild it).
    function previewMsg(text) {
        $('preview').innerHTML = '';
        const p = document.createElement('p');
        p.className = 'r-muted r-center'; p.id = 'previewMsg'; p.textContent = text;
        $('preview').append(p);
    }

    async function loadDeck(id) {
        if (!window.PptxReader || !window.DecompressionStream) { previewMsg('This phone\'s browser cannot show slide previews (update Chrome).'); return; }
        if (deckLoading) return;
        deckLoading = (async () => {
            previewMsg('Loading the slides…');
            const r = await fetch('/api/deck?t=' + encodeURIComponent(token));
            if (!r.ok) throw new Error('no deck');
            const buf = await r.arrayBuffer();
            if (deck) deck.close();
            deck = await window.PptxReader.open(buf);
            deckId = id;
            shownIndex = -1;
        })().catch(() => { previewMsg('Could not load the slides. Reload Pixelearn on the laptop.'); }).finally(() => { deckLoading = null; if (state) paintSlides(state); });
    }

    function paintSlides(s) {
        const sl = s.slides;
        if (!sl) { deck = null; deckId = null; previewMsg('No slides open on the laptop.'); $('nextThumb').innerHTML = ''; return; }
        if (sl.deckId && sl.deckId !== deckId) { loadDeck(sl.deckId); return; }
        if (!sl.deckId) { previewMsg('Waiting for the laptop to send the slides… If this stays, reload Pixelearn on the laptop (Ctrl+Shift+R).'); $('nextThumb').innerHTML = ''; return; }
        if (!deck) return;
        if (sl.index !== shownIndex) {
            shownIndex = sl.index;
            teacherView(window.SlideRender.mount($('preview'), deck, sl.index), deck.slides[sl.index]);
            const nt = $('nextThumb');
            if (sl.index + 1 < deck.slides.length) window.SlideRender.mount(nt, deck, sl.index + 1); else nt.innerHTML = '<span class="r-muted small">End</span>';
            const notes = (sl.notes || '').trim();
            $('notesBox').hidden = !notes;
            $('notes').textContent = notes;
        }
    }

    // The teacher's preview shows the finished slide: everything a click reveals is in,
    // everything a click hides (the "?" marks) is out.
    function teacherView(el, slide) {
        const steps = (slide && slide.timing && slide.timing.steps) || [];
        const last = new Map();
        steps.filter((st) => st.click).forEach((st) => st.effects.forEach((fx) => fx.targets.forEach((id) => last.set(id, fx.cls))));
        el.querySelectorAll('.pxs-shape[data-id]').forEach((sh) => { if (last.get(sh.dataset.id) === 'exit') sh.style.visibility = 'hidden'; });
    }

    // Laser: drag on the preview, the red dot follows on the projector.
    let lastLaser = 0;
    function laserAt(e) {
        const holder = $('preview').querySelector('.pxs-holder');
        if (!holder) return;
        const r = holder.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        if (x < 0 || y < 0 || x > 1 || y > 1) return;
        let dot = $('preview').querySelector('.r-laser');
        if (!dot) { dot = document.createElement('span'); dot.className = 'r-laser'; $('preview').appendChild(dot); }
        const pr = $('preview').getBoundingClientRect();
        dot.style.left = `${e.clientX - pr.left}px`; dot.style.top = `${e.clientY - pr.top}px`;
        const now = Date.now();
        if (now - lastLaser < 45) return;
        lastLaser = now;
        send('laser', { x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }, true);
    }
    function laserOff() {
        const dot = $('preview').querySelector('.r-laser');
        if (dot) dot.remove();
        send('laser', { off: true }, true);
    }
    $('preview').addEventListener('pointerdown', (e) => { if (!laserOn) return; e.preventDefault(); $('preview').setPointerCapture(e.pointerId); laserAt(e); });
    $('preview').addEventListener('pointermove', (e) => { if (laserOn && e.buttons) laserAt(e); });
    $('preview').addEventListener('pointerup', () => { if (laserOn) laserOff(); });
    $('preview').addEventListener('pointercancel', () => { if (laserOn) laserOff(); });

    /* ---------------- screen ---------------- */

    function showResult(html) {
        const box = $('result');
        box.innerHTML = html;
        box.hidden = false;
        clearTimeout(resultTimer);
        resultTimer = setTimeout(() => { box.hidden = true; }, 5000);
    }

    let shownColours = '';
    function paintColours(colours) {
        const key = JSON.stringify(colours || {});
        if (key === shownColours) return;
        shownColours = key;
        for (const [name, value] of Object.entries(colours || {})) document.documentElement.style.setProperty(name, value);
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta && colours && colours['--night-1']) meta.content = colours['--night-1'];
    }

    function paint(s) {
        const first = !state;
        settle(s);
        state = s;
        status('Connected', true);
        paintColours(s.colours);
        $('className').textContent = !s.className ? '' : (s.classes || []).length > 1 ? `${s.className} ▾` : s.className;

        // bottom bar
        const sl = s.slides;
        $('slideNum').textContent = !sl ? '' : sl.cover ? 'Goals' : `${sl.index + 1} / ${sl.total}`;
        $('prev').disabled = !sl || sl.index === 0;
        $('nextLabel').textContent = !sl ? 'Show slides' : s.route !== 'slides' ? 'Back to slides' : sl.cover ? 'Slide 1' : sl.clicksLeft ? `Reveal (${sl.clicksLeft})` : atLessonEnd(s) ? 'Finish lesson' : sl.index + 1 >= sl.total ? 'End' : 'Next slide';

        // slides tab
        paintSlides(s);
        $('audio').disabled = !(sl && sl.media);
        $('audio').classList.toggle('on', !!(sl && sl.playing));
        $('audio').querySelector('span').textContent = sl && sl.playing ? 'Pause' : sl && sl.media === 'video' ? 'Video' : 'Audio';
        $('black').classList.toggle('on', s.attention === 'black');
        $('eyes').classList.toggle('on', s.attention === 'eyes');
        document.querySelectorAll('#workModes .r-btn').forEach((b) => b.classList.toggle('on', b.dataset.mode === s.workMode));
        $('msgBtn').classList.toggle('on', !!s.message);

        // class tab
        paintTeams(s.teams);
        $('lessonTitle').textContent = s.lesson ? `${s.lesson.number}. ${s.lesson.title}` : 'All lessons done';
        $('lessonDone').disabled = !s.lesson;
        $('lessonStart').hidden = !(s.lesson && s.lesson.hasSlides && !s.lesson.onSlides);
        document.querySelectorAll('[data-route]').forEach((b) => b.classList.toggle('on', b.dataset.route === s.route));

        // ask, today, hide scores
        const d = s.today;
        $('today').textContent = !d || !(d.praise + d.fix) ? 'No points yet today.'
            : `${d.praise} praise, ${d.fix} correction${d.fix === 1 ? '' : 's'}. ` + Object.entries(d.reasons).map(([k, n]) => `${k} ${n}`).join(' · ')
            + (s.ask && s.ask.notAsked.length ? `\nNot asked yet: ${s.ask.notAsked.join(', ')}` : '\nEvery team has been asked.');
        $('hideScores').classList.toggle('on', s.hideScores);
        $('hideScores').querySelector('span').textContent = s.hideScores ? 'Scores are hidden: show them' : 'Hide scores on the projector';

        // more tab
        $('classNow').textContent = s.className || '';
        $('openClass').disabled = (s.classes || []).length < 2;
        if (s.goal) $('goalNow').textContent = `${s.goal.got} of ${s.goal.target}`;
        if (s.audio) ['music', 'sfx'].forEach((k) => {
            $(k).classList.toggle('on', !!s.audio[k]);
            $(k).setAttribute('aria-pressed', String(!!s.audio[k]));
            $(k).textContent = `${k === 'music' ? 'Music' : 'Effects'}: ${s.audio[k] ? 'on' : 'off'}`;
            const slider = $(k + 'Vol');
            if (!sliding) slider.value = String(Math.round(s.audio[k + 'Vol'] * 100));
        });

        // tools tab
        const t = s.timer;
        if (t) {
            $('timeBig').textContent = fmt(t.mode === 'countdown' ? t.remaining : t.elapsed);
            $('timeBig').classList.toggle('low', t.running && t.mode === 'countdown' && t.remaining <= 30);
            $('timerToggle').innerHTML = t.running ? '<i class="fa-solid fa-pause"></i><span>Pause</span>' : '<i class="fa-solid fa-play"></i><span>Start</span>';
            if (wasRunning && !t.running && t.mode === 'countdown' && t.remaining === 0) { buzz([400, 150, 400, 150, 400]); showResult('⏰ Time is up!'); }
            wasRunning = t.running;
        }

        // results
        if (s.pick && s.pick.at !== seenPick) {
            if (!first) { const team = s.teams[s.pick.index]; if (team) showResult(`<span class="r-big">${team.emoji}</span> ${esc(team.name)}`); }
            seenPick = s.pick.at;
        }
        paintAsk(s.ask);   // after the random team: the one who must answer wins
        if (s.dice && s.dice.at && s.dice.at !== seenDice) {
            if (!first) showResult(`<i class="fa-solid fa-dice"></i> <span class="r-big">${s.dice.values.join(' + ')}</span>` + (s.dice.values.length > 1 ? ` = ${s.dice.values.reduce((a, b) => a + b, 0)}` : ''));
            seenDice = s.dice.at;
        }
        if (s.undo && s.undo.at !== seenUndo) {
            if (!first) showResult(`<i class="fa-solid fa-rotate-left"></i> ${esc(s.undo.team)} ${s.undo.pts > 0 ? '−' : '+'}${Math.abs(s.undo.pts)}`);
            seenUndo = s.undo.at;
        }
    }

    // The buttons are updated in place: rebuilding them would swallow a tap in progress.
    function paintTeams(teams) {
        const list = $('teams');
        if (list.children.length !== teams.length) list.replaceChildren(...teams.map((tm) => teamButton(tm.i)));
        teams.forEach((tm, i) => {
            const b = list.children[i];
            [['.r-emoji', tm.emoji], ['.r-tname', tm.name], ['.r-xp', String(tm.xp)]].forEach(([sel, text]) => {
                const el = b.querySelector(sel);
                if (el.textContent !== text) el.textContent = text;
            });
        });
    }

    let seenAsk = 0;
    function paintAsk(a) {
        if (!a) return;
        $('askLabel').textContent = a.thinking ? 'Pick now' : 'Ask the class';
        const chips = (box, values, current, label, key) => {
            if (box.dataset.current === String(current)) return;
            box.dataset.current = String(current);
            box.replaceChildren(...values.map((v) => sheetButton(label(v), 'r-chip' + (v === current ? ' on' : ''), () => send('askSettings', { think: a.think, size: a.size, [key]: v }), true)));
        };
        chips($('askThink'), [0, 3, 5, 10], a.think, (v) => (v ? `${v} s` : 'None'), 'think');
        chips($('askSize'), [3, 4, 5, 6, 7], a.size, String, 'size');
        if (a.result && a.result.at !== seenAsk) {
            const team = state.teams[a.result.index];
            if (seenAsk && team) showResult(`<span class="r-big">${esc(team.emoji)}</span> ${esc(team.name)}, number ${a.result.number}`);
            seenAsk = a.result.at;
        } else if (!seenAsk) seenAsk = 1;
    }

    // Team buttons: tap = +1, hold = reasons.
    function teamButton(index) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'r-btn r-team';
        b.innerHTML = '<span class="r-emoji"></span><span class="r-tname"></span><span class="r-xp"></span>';
        let timer = 0, held = false;
        b.addEventListener('pointerdown', () => { held = false; timer = setTimeout(() => { held = true; buzz(30); openReasons(state.teams[index]); }, 480); });
        const cancel = () => clearTimeout(timer);
        b.addEventListener('pointerleave', cancel);
        b.addEventListener('pointercancel', cancel);
        b.addEventListener('pointerup', cancel);
        b.addEventListener('click', () => {
            if (held) return;
            send('award', { team: index, pts: 1, reason: null });
            const plus = document.createElement('span');
            plus.className = 'r-plus1';
            plus.textContent = '+1';
            b.appendChild(plus);
            setTimeout(() => plus.remove(), 700);
        });
        b.addEventListener('contextmenu', (e) => e.preventDefault());
        return b;
    }

    /* ---------------- sheets ---------------- */

    function openSheet(title, content, cls) {
        $('sheetTitle').textContent = title;
        const body = $('sheetBody');
        body.className = cls || 'r-sheet-grid';
        body.replaceChildren(...[].concat(content));
        $('sheet').hidden = false;
    }
    const closeSheet = () => { $('sheet').hidden = true; $('sheetBody').replaceChildren(); };

    function sheetButton(html, cls, onclick, keepOpen) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'r-btn ' + (cls || '');
        b.innerHTML = html;
        b.onclick = () => { if (!keepOpen) closeSheet(); onclick(b); };
        return b;
    }

    function openReasons(team) {
        const reasons = (state && state.reasons) || [];
        const award = (pts, reason) => send('award', { team: team.i, pts, reason });
        openSheet(`${team.emoji} ${team.name}`, [
            ...reasons.filter((r) => r.pts > 0).map((r) => sheetButton(`<b>+${r.pts}</b> ${esc(r.label)}`, 'r-plus', () => award(r.pts, r.id))),
            sheetButton('<b>+5</b> Bonus', 'r-plus r-bonus', () => award(5, null)),
            ...reasons.filter((r) => r.pts < 0).map((r) => sheetButton(`<b>${r.pts}</b> ${esc(r.label)}`, 'r-minus', () => award(r.pts, r.id))),
        ]);
    }

    function openJump() {
        if (!deck) { showResult(state && state.slides && state.slides.deckId ? 'The slides are still loading…' : 'The laptop has not sent the slides yet.'); return; }
        const grid = document.createElement('div');
        grid.className = 'r-thumbs';
        const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => entries.forEach((en) => {
            if (en.isIntersecting && !en.target.dataset.done) { en.target.dataset.done = '1'; window.SlideRender.mount(en.target.querySelector('.r-thumb-slide'), deck, Number(en.target.dataset.i)); }
        }), { root: $('sheet') }) : null;
        deck.slides.forEach((sl, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'r-thumb' + (state && state.slides && state.slides.index === i ? ' on' : '');
            b.dataset.i = String(i);
            b.innerHTML = `<span class="r-thumb-slide"></span><span class="r-thumb-num">${i + 1}</span>`;
            b.onclick = () => { closeSheet(); send('goto', { slide: i }); };
            grid.appendChild(b);
        });
        openSheet('All slides', grid, 'r-sheet-plain');
        grid.querySelectorAll('.r-thumb').forEach((t) => { if (io) io.observe(t); else window.SlideRender.mount(t.querySelector('.r-thumb-slide'), deck, Number(t.dataset.i)); });
        const on = grid.querySelector('.r-thumb.on');
        if (on) on.scrollIntoView({ block: 'center' });
    }

    function openMessage() {
        const wrap = document.createElement('div');
        wrap.className = 'r-form';
        wrap.innerHTML = '<textarea id="msgText" rows="3" maxlength="400" placeholder="Open your books at page 23"></textarea><div class="r-chips" id="msgQuick"></div>';
        const quick = ['Open your books', 'Work in pairs', 'Listen carefully', 'Write it in your notebook', 'Silence, please 🤫', 'Well done! 👏'];
        const box = wrap.querySelector('#msgQuick');
        quick.forEach((q) => box.appendChild(sheetButton(esc(q), 'r-chip', () => { wrap.querySelector('#msgText').value = q; }, true)));
        const actions = document.createElement('div');
        actions.className = 'r-grid2';
        actions.append(
            sheetButton('<i class="fa-solid fa-display"></i> Show', 'r-go', () => { const v = $('msgText') ? $('msgText').value : ''; send('message', { text: v }); }, false),
            sheetButton('<i class="fa-solid fa-xmark"></i> Clear', '', () => send('message', { text: '' })));
        // read the text before the sheet closes
        actions.firstChild.onclick = () => { const v = wrap.querySelector('#msgText').value; closeSheet(); send('message', { text: v }); };
        wrap.appendChild(actions);
        openSheet('Message on the projector', wrap, 'r-sheet-plain');
    }

    function openGroups() {
        const wrap = document.createElement('div');
        wrap.className = 'r-form';
        wrap.innerHTML = '<textarea id="grpNames" rows="6" placeholder="Names, one per line (not saved anywhere)"></textarea><div class="r-chips" id="grpSize"></div>';
        wrap.querySelector('#grpNames').value = groupNames;
        wrap.querySelector('#grpNames').addEventListener('input', (e) => { groupNames = e.target.value; });
        const sizes = wrap.querySelector('#grpSize');
        const paintSizes = () => sizes.replaceChildren(...[2, 3, 4, 5].map((n) => sheetButton(n === 2 ? 'Pairs' : `Groups of ${n}`, 'r-chip' + (groupSize === n ? ' on' : ''), () => { groupSize = n; paintSizes(); }, true)));
        paintSizes();
        const go = sheetButton('<i class="fa-solid fa-shuffle"></i> Make groups on the projector', 'r-go r-wide', () => {
            const names = groupNames.split(/\r?\n|,/).map((n) => n.trim()).filter(Boolean);
            if (names.length < 2) { showResult('Type at least 2 names'); return; }
            send('groups', { names, size: groupSize });
        });
        wrap.appendChild(go);
        const p = document.createElement('p');
        p.className = 'r-muted small';
        p.textContent = 'Names stay in this phone\'s memory only until you close the page.';
        wrap.appendChild(p);
        openSheet('Group maker', wrap, 'r-sheet-plain');
    }

    // The last slide of a lesson started from the map: time to ask "Did we get there?".
    function atLessonEnd(s) {
        const sl = s && s.slides;
        return !!(sl && s.lesson && s.lesson.onSlides && !sl.cover && !sl.clicksLeft && sl.index + 1 >= sl.total);
    }

    function openLessonDone() {
        if (!state || !state.lesson) return;
        const { id, number, title, goals = [] } = state.lesson;
        let stars = 3, bonus = true;
        const marks = goals.map(() => null);
        const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' });
        const wrap = el('div', 'r-form');
        const bonusBtn = sheetButton('', 'r-chip on', (b) => { bonus = !bonus; b.classList.toggle('on', bonus); b.innerHTML = bonus ? '✓ +5 XP for every team' : '+5 XP for every team'; }, true);
        bonusBtn.innerHTML = '✓ +5 XP for every team';
        const ok = sheetButton('<i class="fa-solid fa-flag-checkered"></i> Finish the lesson', 'r-go r-wide', () => send('lesson', goals.length ? { id, marks, bonus } : { id, stars, bonus }));

        let question;
        if (goals.length) {
            const rows = el('div', 'goal-rows');
            const paintMarks = () => {
                rows.replaceChildren(...goals.map((goal, i) => {
                    const row = el('div', 'goal-row');
                    const buttons = el('div', 'r-marks');
                    buttons.append(...['Not yet', 'Almost', 'Yes'].map((label, m) => sheetButton(label, 'r-chip' + (marks[i] === m ? ' on' : ''), () => { marks[i] = m; paintMarks(); }, true)));
                    row.append(el('span', '', goal), buttons);
                    return row;
                }));
                ok.disabled = marks.some((m) => m === null);
            };
            paintMarks();
            question = [el('p', 'r-muted', 'Did we get there?'), rows];
        } else {
            const starRow = el('div', 'r-stars');
            const paintStars = () => starRow.replaceChildren(...[1, 2, 3].map((n) => sheetButton(n <= stars ? '⭐' : '☆', 'r-star', () => { stars = n; paintStars(); }, true)));
            paintStars();
            question = [el('p', 'r-muted', 'How did the class do?'), starRow];
        }
        wrap.append(...question, bonusBtn, ok);
        openSheet(`${number}. ${title}`, wrap, 'r-sheet-plain');
    }

    function openClasses() {
        if (!state || (state.classes || []).length < 2) return;
        openSheet('Which class?', state.classes.map((c) => sheetButton(
            `<b>${esc(c.name)}</b><br><span class="small">${esc(c.map)} · Next: ${esc(c.next)}</span>`,
            'r-wide' + (c.id === state.classId ? ' on' : ''), () => send('class', { id: c.id }))), 'r-sheet-plain r-classes');
    }

    /* ---------------- more: lessons, class goal, appearance, sound ---------------- */

    let moreWaiting = null, sliding = false;
    // Ask the laptop for its lists, then open the sheet with the answer.
    function withMore(show) { moreWaiting = show; send('more'); }

    const heading = (text) => Object.assign(document.createElement('h3'), { className: 'r-h3', textContent: text });
    const chipRow = (buttons) => { const d = document.createElement('div'); d.className = 'r-chips r-left'; d.append(...buttons); return d; };

    function openLessons(m) {
        const now = state && state.lesson && state.lesson.id;
        const parts = m.units.filter((u) => u.lessons.length).flatMap((u) => [heading(u.title), ...u.lessons.map((l) => {
            const b = sheetButton(`<span>${esc(l.title)}</span><small>${l.done ? '✓ Done' : ''}${l.done && !l.slides ? ' · ' : ''}${l.slides ? '' : 'No slides yet'}</small>`,
                'r-wide r-row-btn' + (l.id === now ? ' r-now' : ''), () => send('startLesson', { id: l.id }));
            b.disabled = !l.slides;
            return b;
        })]);
        const hint = Object.assign(document.createElement('p'), { className: 'r-hint', textContent: parts.length ? 'Tap a lesson to start it on the projector. Add slides on the laptop.' : 'This map has no lessons yet. Add them on the laptop.' });
        openSheet('Lessons', [hint, ...parts], 'r-sheet-plain');
        const mark = $('sheetBody').querySelector('.r-now');
        if (mark && mark.scrollIntoView) mark.scrollIntoView({ block: 'center' });
    }

    function openLook(m) {
        const now = { ...state.look };
        const wrap = document.createElement('div');
        const pick = (change) => { Object.assign(now, change); if (change.id) now.accent = null; send('look', change); draw(); };
        const chip = (label, on, change) => sheetButton(esc(label), 'r-chip' + (on ? ' on' : ''), () => pick(change), true);
        const draw = () => wrap.replaceChildren(
            heading('Look'), chipRow(m.looks.map(([id, name]) => chip(name, now.id === id, { id }))),
            heading('Colour'), chipRow([chip('Auto', !now.accent, { accent: null }), ...m.accents.map((c, i) => {
                const b = sheetButton('', 'r-swatch' + (now.accent === c ? ' on' : ''), () => pick({ accent: c }), true);
                b.style.background = c;
                b.setAttribute('aria-label', `Colour ${i + 1}`);
                return b;
            })]),
            heading('Text size'), chipRow(m.sizes.map(([v, name]) => chip(name, now.text === v, { text: v }))),
            heading('Effects'), chipRow(m.effects.map(([v, name]) => chip(name, now.effects === v, { effects: v }))));
        draw();
        openSheet('Appearance', wrap, 'r-sheet-plain');
    }

    function openGoal() {
        if (!state || !state.goal) return;
        const classId = state.classId;
        const wrap = document.createElement('div');
        wrap.className = 'r-form';
        wrap.innerHTML = '<label class="r-field">Reward<input type="text" id="goalLabel" maxlength="80"></label><label class="r-field">Points needed<input type="number" id="goalTarget" min="10" inputmode="numeric"></label>';
        const label = wrap.querySelector('#goalLabel'), target = wrap.querySelector('#goalTarget');
        label.value = state.goal.label;
        target.value = String(state.goal.target);
        let restart = false;
        const again = sheetButton('Start again from zero', 'r-chip', (b) => { restart = !restart; b.classList.toggle('on', restart); b.textContent = (restart ? '✓ ' : '') + 'Start again from zero'; }, true);
        wrap.append(again, sheetButton('Save', 'r-go r-wide', () => send('goal', { classId, label: label.value, target: Number(target.value), restart })));
        openSheet('Class goal', wrap, 'r-sheet-plain');
    }

    /* ---------------- buttons ---------------- */

    $('openClass').onclick = openClasses;
    $('openLessons').onclick = () => withMore(openLessons);
    $('openLook').onclick = () => withMore(openLook);
    $('openGoal').onclick = openGoal;
    ['music', 'sfx'].forEach((k) => {
        $(k).onclick = () => { if (state && state.audio) send('sound', { [k]: !state.audio[k] }); };
        const slider = $(k + 'Vol');
        slider.addEventListener('input', () => { sliding = true; });
        slider.addEventListener('change', () => { sliding = false; if (state && state.audio) state.audio[k + 'Vol'] = Number(slider.value) / 100; send('sound', { [k + 'Vol']: Number(slider.value) / 100 }); });
    });

    $('next').onclick = () => {
        const away = state && state.route !== 'slides' && state.slides;
        send(away ? 'goto' : 'next', away ? { slide: state.slides.index } : {});
        if (atLessonEnd(state)) openLessonDone();  // mark the goals here; the projector asks the class too
    };
    $('prev').onclick = () => send('prev');
    $('audio').onclick = () => send('audio');
    $('pick').onclick = () => send('pick');
    $('dice').onclick = () => send('dice');
    $('close').onclick = () => send('close');
    $('noise').onclick = () => send('noise');
    $('groupsBtn').onclick = openGroups;
    $('jump').onclick = openJump;
    $('msgBtn').onclick = () => { if (state && state.message) send('message', { text: '' }); else openMessage(); };
    // Mode of work: tap one to show it on the projector, tap it again to hide it.
    const WORK = [
        ['individual', 'Individual', '<circle cx="32" cy="9" r="7"/><path d="M20 36v-6a12 11 0 0 1 24 0v6z"/>'],
        ['pair', 'Pairs', '<circle cx="20" cy="9" r="7"/><path d="M8 36v-6a12 11 0 0 1 24 0v6z"/><circle cx="44" cy="9" r="7"/><path d="M32 36v-6a12 11 0 0 1 24 0v6z"/>'],
        ['group', 'Groups', '<g opacity=".55"><circle cx="18" cy="6.6" r="5.6"/><path d="M8.4 28.2v-4.8a9.6 8.8 0 0 1 19.2 0v4.8z"/><circle cx="46" cy="6.6" r="5.6"/><path d="M36.4 28.2v-4.8a9.6 8.8 0 0 1 19.2 0v4.8z"/></g><circle cx="32" cy="11" r="7"/><path d="M20 38v-6a12 11 0 0 1 24 0v6z"/>'],
    ];
    WORK.forEach(([mode, label, icon]) => {
        const b = document.createElement('button');
        b.className = 'r-btn'; b.type = 'button'; b.dataset.mode = mode;
        b.innerHTML = `<svg class="r-work-icon" viewBox="0 0 64 40" fill="currentColor" aria-hidden="true">${icon}</svg><span>${label}</span>`;
        b.onclick = () => {
            const next = state && state.workMode === mode ? null : mode;
            claim('workMode', next);  // light it now, before the projector answers
            document.querySelectorAll('#workModes .r-btn').forEach((x) => x.classList.toggle('on', x.dataset.mode === next));
            send('work', { mode: next });
        };
        $('workModes').append(b);
    });
    // Light the button before the projector answers, so a quick second tap switches it off.
    const toggleAttention = (mode) => {
        const next = state && state.attention === mode ? null : mode;
        claim('attention', next);
        ['black', 'eyes'].forEach((m) => $(m).classList.toggle('on', m === next));
        send('attention', { mode: next });
    };
    $('black').onclick = () => toggleAttention('black');
    $('eyes').onclick = () => toggleAttention('eyes');
    $('laser').onclick = () => {
        laserOn = !laserOn;
        $('laser').classList.toggle('on', laserOn);
        $('laserBadge').hidden = !laserOn;
        $('preview').classList.toggle('laser', laserOn);
        if (!laserOn) laserOff();
    };
    $('ask').onclick = () => send('ask');
    $('hideScores').onclick = () => send('hideScores', { on: !(state && state.hideScores) });
    $('allPlus').onclick = () => send('all', { pts: 1 });
    $('undo').onclick = () => send('undo');
    $('lessonDone').onclick = openLessonDone;
    $('className').onclick = openClasses;
    $('lessonStart').onclick = () => { if (state && state.lesson) send('startLesson', { id: state.lesson.id }); };
    document.querySelectorAll('[data-route]').forEach((b) => { b.onclick = () => send('go', { route: b.dataset.route }); });
    $('timerToggle').onclick = () => send('timer');
    $('timerPlus').onclick = () => send('minute');
    $('timerPresets').replaceChildren(...[1, 2, 3, 5, 10].map((m) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'r-btn r-chip'; b.textContent = `${m} min`;
        b.onclick = () => send('timer', { minutes: m });
        return b;
    }));
    $('sheetClose').onclick = closeSheet;
    $('sheet').onclick = (e) => { if (e.target === $('sheet')) closeSheet(); };
    document.querySelectorAll('[data-tab]').forEach((b) => {
        b.onclick = () => {
            document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
            ['slides', 'class', 'tools', 'more'].forEach((t) => { $('tab-' + t).hidden = t !== b.dataset.tab; });
            if (b.dataset.tab === 'slides') { shownIndex = -1; if (state) paintSlides(state); }
        };
    });

    // When the phone wakes up, the stream may be stale: reconnect.
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && token && (!source || source.readyState === EventSource.CLOSED)) listen();
    });

    /* ---------------- start ---------------- */

    (async () => {
        const params = new URLSearchParams(location.search);
        const code = params.get('pair');
        if (code) {
            history.replaceState(null, '', location.pathname);
            const fresh = await pair(code);
            if (!fresh && !token) return;
        }
        if (!token) { showPair(); return; }
        listen();
    })();

    window.PixelearnRemote = { send, get state() { return state; }, get deck() { return deck; } };
})();
