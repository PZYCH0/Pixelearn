/*
 * Pixelearn Quest: the classroom toolbox.
 * A drawer over any screen with the tools a teacher reaches for mid-lesson:
 * timer and stopwatch, noise meter with traffic light, random picker, dice, QR code,
 * and a board for showing text in big type. Replaces the old Classroom Screen,
 * Activity Timer and Wheel of Names pages.
 *
 * Nothing here is stored: names typed in the picker and microphone levels stay in the
 * page and are gone when it closes.
 */
(function (global) {
    'use strict';

    const { h, icon, toast, fmt, overlayOpened, overlayClosed } = global.QuestUI;
    const Q = () => global.Quest;

    const TOOLS = [
        ['timer', 'fa-hourglass-half', 'Timer'],
        ['noise', 'fa-wave-square', 'Noise'],
        ['picker', 'fa-shuffle', 'Picker'],
        ['dice', 'fa-dice', 'Dice'],
        ['groups', 'fa-people-arrows', 'Groups'],
        ['qr', 'fa-qrcode', 'QR code'],
        ['board', 'fa-chalkboard', 'Board']
    ];

    let current = 'timer';
    let drawer = null;

    // ------------------------------------------------------------ timer (keeps running when closed)

    const timer = { mode: 'countdown', total: 300, remaining: 300, elapsed: 0, running: false, id: null };

    function tick() {
        if (timer.mode === 'countdown') {
            timer.remaining -= 1;
            if (timer.remaining > 0 && timer.remaining <= 10) Q().play('tick');
            if (timer.remaining === 30) timerMusic(); // the last 30 seconds get the boss track
            if (timer.remaining <= 0) {
                timer.remaining = 0;
                stopTimer();
                Q().play('end');
                toast('Time is up!');
            }
        } else {
            timer.elapsed += 1;
        }
        paintTimer();
    }

    function startTimer() {
        if (timer.running) return;
        if (timer.mode === 'countdown' && timer.remaining <= 0) timer.remaining = timer.total;
        timer.running = true;
        timer.id = setInterval(tick, 1000);
        Q().play('click');
        timerMusic();
        paintTimer();
    }

    function stopTimer() {
        clearInterval(timer.id);
        timer.id = null;
        timer.running = false;
        timerMusic();
        paintTimer();
    }

    // Music while the timer runs: focus music, then the tense boss track for the last 30 s.
    function timerMusic() {
        const A = global.QuestAudio;
        if (!A) return;
        A.releaseMusic('mission');
        A.releaseMusic('boss');
        if (!timer.running) return;
        A.pushMusic(timer.mode === 'countdown' && timer.remaining <= 30 ? 'boss' : 'mission');
    }

    function toggleTimer() {
        if (timer.running) stopTimer(); else startTimer();
    }

    function timerText() {
        return fmt(timer.mode === 'countdown' ? timer.remaining : timer.elapsed);
    }

    function paintTimer() {
        document.querySelectorAll('[data-timer-display]').forEach(el => {
            el.textContent = timerText();
            el.classList.toggle('low', timer.mode === 'countdown' && timer.remaining > 0 && timer.remaining <= 30);
            el.classList.toggle('over', timer.mode === 'countdown' && timer.remaining === 0 && !timer.running);
        });
        document.querySelectorAll('[data-timer-toggle]').forEach(el => el.replaceChildren(icon(timer.running ? 'fa-pause' : 'fa-play'), timer.running ? ' Pause' : ' Start'));
        let pill = document.getElementById('timerPill');
        const show = timer.running && !drawer;
        if (show && !pill) {
            pill = h('button', { id: 'timerPill', class: 'timer-pill', type: 'button', 'aria-label': 'Timer, open the toolbox', onclick: () => open('timer') },
                icon('fa-hourglass-half'), h('span', { 'data-timer-display': '', text: timerText() }));
            document.body.append(pill);
        } else if (!show && pill) {
            pill.remove();
        }
    }

    function timerTool() {
        const minutes = h('input', { type: 'number', min: '1', max: '90', value: String(Math.round(timer.total / 60)), 'aria-label': 'Minutes', class: 'tb-num' });
        const setMinutes = m => {
            stopTimer();
            timer.mode = 'countdown';
            timer.total = Math.max(1, Math.min(90, m)) * 60;
            timer.remaining = timer.total;
            minutes.value = String(Math.round(timer.total / 60));
            render();
        };
        return [
            h('div', { class: 'tb-tabs', role: 'tablist' },
                ['countdown', 'stopwatch'].map(m => h('button', {
                    class: 'tb-tab' + (timer.mode === m ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(timer.mode === m),
                    onclick: () => { stopTimer(); timer.mode = m; timer.elapsed = 0; timer.remaining = timer.total; render(); }
                }, m === 'countdown' ? 'Countdown' : 'Stopwatch'))),
            h('div', { class: 'tb-big', 'data-timer-display': '', text: timerText() }),
            timer.mode === 'countdown' ? h('div', { class: 'tb-row' },
                [1, 3, 5, 10, 15].map(m => h('button', { class: 'btn small ghost', type: 'button', onclick: () => setMinutes(m) }, `${m} min`)),
                minutes,
                h('button', { class: 'btn small ghost', type: 'button', onclick: () => setMinutes(Number(minutes.value) || 5) }, 'Set')) : null,
            h('div', { class: 'tb-row' },
                h('button', { class: 'btn go', type: 'button', 'data-timer-toggle': '', onclick: () => (timer.running ? stopTimer() : startTimer()) },
                    icon(timer.running ? 'fa-pause' : 'fa-play'), timer.running ? ' Pause' : ' Start'),
                h('button', {
                    class: 'btn ghost', type: 'button',
                    onclick: () => { stopTimer(); timer.remaining = timer.total; timer.elapsed = 0; paintTimer(); }
                }, icon('fa-rotate-left'), ' Reset')),
            h('p', { class: 'muted small', text: 'The timer keeps running when you close the toolbox.' })
        ];
    }

    // ------------------------------------------------------------ noise meter + traffic light

    const noise = { stream: null, ctx: null, raf: null, level: 0, limit: 55, light: 'green', manual: null };

    async function startNoise() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('This browser cannot use the microphone.'); return; }
        try {
            noise.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (e) {
            toast('Microphone permission was refused.');
            return;
        }
        const AC = global.AudioContext || global.webkitAudioContext;
        if (global.QuestAudio) global.QuestAudio.duck(true);
        noise.ctx = new AC();
        const analyser = noise.ctx.createAnalyser();
        analyser.fftSize = 1024;
        noise.ctx.createMediaStreamSource(noise.stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        const loop = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (const v of data) sum += ((v - 128) / 128) ** 2;
            const rms = Math.sqrt(sum / data.length);
            noise.level = noise.level * 0.8 + Math.min(100, rms * 400) * 0.2;
            if (!noise.manual) noise.light = noise.level > noise.limit ? 'red' : noise.level > noise.limit * 0.7 ? 'amber' : 'green';
            paintNoise();
            noise.raf = requestAnimationFrame(loop);
        };
        loop();
        render();
    }

    function stopNoise() {
        if (noise.raf) cancelAnimationFrame(noise.raf);
        if (noise.stream) noise.stream.getTracks().forEach(t => t.stop());
        if (noise.ctx) noise.ctx.close();
        noise.stream = noise.ctx = noise.raf = null;
        noise.level = 0;
        if (global.QuestAudio) global.QuestAudio.duck(false);
        render();
    }

    function paintNoise() {
        const bar = document.getElementById('noiseBar');
        if (bar) bar.style.width = `${Math.round(noise.level)}%`;
        const light = document.getElementById('trafficLight');
        if (light) light.dataset.light = noise.light;
    }

    function noiseTool() {
        const slider = h('input', {
            type: 'range', min: '15', max: '95', value: String(noise.limit), 'aria-label': 'How loud is too loud',
            oninput: e => { noise.limit = Number(e.target.value); }
        });
        return [
            h('div', { class: 'traffic', id: 'trafficLight', 'data-light': noise.light, role: 'img', 'aria-label': `Traffic light: ${noise.light}` },
                h('span', { class: 'lamp red' }), h('span', { class: 'lamp amber' }), h('span', { class: 'lamp green' })),
            h('div', { class: 'tb-row' },
                [['green', 'Talk'], ['amber', 'Whisper'], ['red', 'Silent']].map(([l, label]) => h('button', {
                    class: 'btn small' + (noise.manual === l ? ' go' : ' ghost'), type: 'button',
                    onclick: () => { noise.manual = noise.manual === l ? null : l; noise.light = noise.manual || noise.light; paintNoise(); render(); }
                }, label))),
            h('div', { class: 'meter' }, h('span', { id: 'noiseBar', style: { width: `${Math.round(noise.level)}%` } })),
            h('label', { class: 'field' }, h('span', { text: 'Too loud above' }), slider),
            h('div', { class: 'tb-row' },
                noise.stream
                    ? h('button', { class: 'btn ghost', type: 'button', onclick: stopNoise }, icon('fa-microphone-slash'), ' Stop listening')
                    : h('button', { class: 'btn go', type: 'button', onclick: startNoise }, icon('fa-microphone'), ' Listen to the room')),
            h('p', { class: 'muted small', text: 'The light follows the room\'s noise, or pick Talk, Whisper or Silent yourself. Nothing is recorded.' })
        ];
    }

    // ------------------------------------------------------------ random picker

    const picker = { mode: 'team', names: '', removePicked: true, history: [] };

    function pickerTool() {
        const result = h('div', { class: 'tb-big pick', 'aria-live': 'polite', text: picker.history[0] || '?' });
        const area = h('textarea', { rows: '6', placeholder: 'One name per line, or separated by commas', 'aria-label': 'Names' });
        area.value = picker.names;
        area.addEventListener('input', () => { picker.names = area.value; });

        const go = btn => {
            if (picker.mode === 'team') {
                const teams = Q().activeClass().teams;
                if (!teams.length) return;
                btn.disabled = true;
                const target = Math.floor(Math.random() * teams.length);
                let k = 0;
                const steps = teams.length * 3 + target;
                const spin = () => {
                    Q().renderTeams(k % teams.length);
                    result.textContent = `${teams[k % teams.length].emoji} ${teams[k % teams.length].name}`;
                    if (k < steps) Q().play('tick');
                    if (k >= steps) { Q().play('pick'); picker.history.unshift(result.textContent); btn.disabled = false; return; }
                    k += 1;
                    setTimeout(spin, 50 + k * 8);
                };
                spin();
                return;
            }
            const names = picker.names.split(/\r?\n|,/).map(n => n.trim()).filter(Boolean);
            if (!names.length) { toast('Type some names first.'); return; }
            btn.disabled = true;
            const target = Math.floor(Math.random() * names.length);
            let k = 0;
            const steps = Math.min(names.length * 2, 24) + target;
            const spin = () => {
                result.textContent = names[k % names.length];
                if (k < steps) Q().play('tick');
                if (k >= steps) {
                    const pick = names[target];
                    result.textContent = pick;
                    Q().play('pick');
                    picker.history.unshift(pick);
                    if (picker.removePicked) {
                        picker.names = names.filter((n, i) => i !== target).join('\n');
                        area.value = picker.names;
                    }
                    btn.disabled = false;
                    return;
                }
                k += 1;
                setTimeout(spin, 45 + k * 6);
            };
            spin();
        };

        return [
            h('div', { class: 'tb-tabs', role: 'tablist' },
                [['team', 'A team'], ['names', 'A learner']].map(([m, label]) => h('button', {
                    class: 'tb-tab' + (picker.mode === m ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(picker.mode === m),
                    onclick: () => { picker.mode = m; render(); }
                }, label))),
            result,
            picker.mode === 'names' ? [
                area,
                h('label', { class: 'check' }, h('input', {
                    type: 'checkbox', checked: picker.removePicked, onchange: e => { picker.removePicked = e.target.checked; }
                }), ' Take picked names off the list'),
                h('p', { class: 'muted small', text: 'Names are not saved anywhere; they disappear when the page closes.' })
            ] : null,
            h('div', { class: 'tb-row' }, h('button', { class: 'btn go', type: 'button', onclick: e => go(e.currentTarget) }, icon('fa-shuffle'), ' Pick')),
            picker.history.length > 1 ? h('p', { class: 'muted small', text: `Before: ${picker.history.slice(1, 6).join(', ')}` }) : null
        ];
    }

    // ------------------------------------------------------------ dice

    const dice = { count: 2, values: [3, 5] };
    const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

    function die(v) {
        return h('div', { class: 'die', role: 'img', 'aria-label': String(v) },
            Array.from({ length: 9 }, (_, i) => h('span', { class: PIPS[v].includes(i + 1) ? 'pip' : '' })));
    }

    function diceTool() {
        const row = h('div', { class: 'dice-row' }, dice.values.slice(0, dice.count).map(die));
        const total = h('div', { class: 'muted', 'aria-live': 'polite', text: dice.count > 1 ? `Total: ${dice.values.slice(0, dice.count).reduce((a, b) => a + b, 0)}` : '' });
        const roll = btn => {
            btn.disabled = true;
            let k = 0;
            const spin = () => {
                dice.values = dice.values.map(() => 1 + Math.floor(Math.random() * 6));
                row.replaceChildren(...dice.values.slice(0, dice.count).map(die));
                Q().play('dice');
                if (k++ < 10) { setTimeout(spin, 60 + k * 10); return; }
                total.textContent = dice.count > 1 ? `Total: ${dice.values.slice(0, dice.count).reduce((a, b) => a + b, 0)}` : '';
                dice.rolledAt = Date.now();
                Q().play('click');
                btn.disabled = false;
            };
            spin();
        };
        return [
            h('div', { class: 'tb-tabs', role: 'tablist' },
                [1, 2].map(n => h('button', {
                    class: 'tb-tab' + (dice.count === n ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(dice.count === n),
                    onclick: () => { dice.count = n; render(); }
                }, n === 1 ? 'One die' : 'Two dice'))),
            row, total,
            h('div', { class: 'tb-row' }, h('button', { class: 'btn go', type: 'button', onclick: e => roll(e.currentTarget) }, icon('fa-dice'), ' Roll'))
        ];
    }

    // ------------------------------------------------------------ QR code

    let qrText = '';

    function qrImage(text) {
        if (typeof global.qrcode !== 'function') return null;
        const qr = global.qrcode(0, 'M');
        qr.addData(unescape(encodeURIComponent(text)));
        qr.make();
        return h('img', { class: 'qr-img', src: qr.createDataURL(8, 2), alt: `QR code for ${text}` });
    }

    function qrTool() {
        const out = h('div', { class: 'qr-out' }, qrText ? qrImage(qrText) : h('p', { class: 'muted', text: 'Paste a link (a video, a form, a document) to show it as a QR code.' }));
        const input = h('input', { type: 'text', value: qrText, placeholder: 'https://…', 'aria-label': 'Link or text for the QR code' });
        const make = () => { qrText = input.value.trim(); out.replaceChildren(qrText ? qrImage(qrText) : ''); };
        input.addEventListener('keydown', e => { if (e.key === 'Enter') make(); });
        return [input, h('div', { class: 'tb-row' }, h('button', { class: 'btn go', type: 'button', onclick: make }, icon('fa-qrcode'), ' Make QR code')), out];
    }

    // ------------------------------------------------------------ board (big text)

    let boardText = '';

    function showBoard() {
        if (!boardText.trim()) { toast('Type something to show first.'); return; }
        const fromHistory = () => overlay.remove();
        const shut = () => { overlay.remove(); overlayClosed(fromHistory); };
        const overlay = h('div', { class: 'board-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Board', tabindex: '-1' },
            h('div', { class: 'board-text', text: boardText }),
            h('button', { class: 'btn', type: 'button', onclick: shut }, icon('fa-xmark'), ' Close'));
        overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } });
        document.body.append(overlay);
        overlayOpened(fromHistory);
        overlay.focus();
    }

    function boardTool() {
        const area = h('textarea', { rows: '7', placeholder: 'Instructions, key words, a question for the class…', 'aria-label': 'Text for the board' });
        area.value = boardText;
        area.addEventListener('input', () => { boardText = area.value; });
        return [area, h('div', { class: 'tb-row' }, h('button', { class: 'btn go', type: 'button', onclick: showBoard }, icon('fa-expand'), ' Show big on screen'))];
    }

    // ------------------------------------------------------------ drawer

    // ------------------------------------------------------------ group maker

    const groups = { size: 3, result: [] };

    function makeGroups() {
        const names = picker.names.split(/\r?\n|,/).map(n => n.trim()).filter(Boolean);
        if (names.length < 2) { toast('Type the learners\' names first (they are not saved).'); return; }
        for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]]; }
        const count = Math.max(1, Math.round(names.length / groups.size));
        groups.result = Array.from({ length: count }, () => []);
        names.forEach((n, i) => groups.result[i % count].push(n));
        Q().play('pick');
        render();
    }

    function groupsTool() {
        const area = h('textarea', { rows: '5', placeholder: 'Learners\' names, one per line or separated by commas', 'aria-label': 'Names' });
        area.value = picker.names;
        area.addEventListener('input', () => { picker.names = area.value; });
        return [
            h('div', { class: 'tb-tabs', role: 'tablist', 'aria-label': 'Group size' },
                [2, 3, 4].map(n => h('button', {
                    class: 'tb-tab' + (groups.size === n ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(groups.size === n),
                    onclick: () => { groups.size = n; render(); }
                }, n === 2 ? 'Pairs' : `Groups of ${n}`))),
            area,
            h('div', { class: 'tb-row' }, h('button', { class: 'btn go', type: 'button', onclick: makeGroups }, icon('fa-shuffle'), groups.result.length ? ' Shuffle again' : ' Make groups')),
            groups.result.length ? h('div', { class: 'group-cards' }, groups.result.map((g, i) => h('div', { class: 'group-card' },
                h('strong', { text: `Group ${i + 1}` }), h('span', { text: g.join(' · ') })))) : null,
            h('p', { class: 'muted small', text: 'Same name list as the Picker. Names are not saved anywhere.' })
        ];
    }

    function rollDice() {
        if (current !== 'dice') { current = 'dice'; render(); }
        const btn = drawer && Array.from(drawer.querySelectorAll('.tb-body .btn')).find(b => b.textContent.includes('Roll'));
        if (btn && !btn.disabled) btn.click();
    }

    const BUILDERS = { timer: timerTool, noise: noiseTool, picker: pickerTool, dice: diceTool, groups: groupsTool, qr: qrTool, board: boardTool };

    function render() {
        if (!drawer) return;
        const body = drawer.querySelector('.tb-body');
        body.replaceChildren(...[BUILDERS[current]()].flat(Infinity).filter(Boolean));
        drawer.querySelectorAll('.tb-nav button').forEach(b => {
            const on = b.dataset.tool === current;
            b.classList.toggle('on', on);
            b.setAttribute('aria-selected', String(on));
        });
        paintNoise();
    }

    function open(tool) {
        if (tool) current = tool;
        if (!drawer) {
            drawer = h('aside', { class: 'toolbox', role: 'dialog', 'aria-label': 'Toolbox' },
                h('div', { class: 'tb-head' },
                    h('h2', {}, icon('fa-toolbox'), ' TOOLBOX'),
                    h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Close the toolbox', onclick: close }, icon('fa-xmark'))),
                h('div', { class: 'tb-nav', role: 'tablist' }, TOOLS.map(([key, ic, label]) => h('button', {
                    type: 'button', role: 'tab', 'data-tool': key, onclick: () => { current = key; render(); Q().play('click'); }
                }, icon(ic), h('span', { text: label })))),
                h('div', { class: 'tb-body' }));
            drawer.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
            document.body.append(drawer);
            overlayOpened(closeFromHistory);
            Q().play('open');
        }
        render();
        paintTimer();
        const first = drawer.querySelector('.tb-nav button.on');
        if (first) first.focus();
    }

    function removeDrawer() {
        if (drawer) drawer.remove();
        drawer = null;
        paintTimer();
    }

    function closeFromHistory() { removeDrawer(); Q().play('close'); }

    function close() {
        if (!drawer) return;
        removeDrawer();
        overlayClosed(closeFromHistory);
        Q().play('close');
    }

    function isOpen() { return !!drawer; }

    // ---- for the phone remote ----
    function addMinute() {
        if (timer.mode !== 'countdown') return;
        timer.remaining += 60;
        timer.total = Math.max(timer.total, timer.remaining);
        if (timer.remaining > 30) timerMusic();
        paintTimer();
    }
    function showMessage(text) {
        closeMessage();
        boardText = String(text || '').slice(0, 400);
        if (boardText.trim()) showBoard();
    }
    function closeMessage() {
        const open = document.querySelector('.board-overlay');
        if (open) open.querySelector('button').click();
    }
    // Names come from the phone and are only used for this shuffle: never saved.
    function makeGroupsFor(names, size) {
        picker.names = (names || []).map(n => String(n).slice(0, 40)).join('\n');
        groups.size = [2, 3, 4, 5, 6].includes(size) ? size : 3;
        open('groups');
        makeGroups();
    }
    function openNoise() { open('noise'); startNoise(); }

    // Countdown to `m` minutes, stopped (the phone remote's 1/2/3/5 min buttons).
    function setTimerMinutes(m) {
        stopTimer();
        timer.mode = 'countdown';
        timer.total = Math.max(1, Math.min(90, m)) * 60;
        timer.remaining = timer.total;
        if (drawer && current === 'timer') render();
        paintTimer();
    }

    global.QuestToolbox = Object.freeze({
        open, close, isOpen, toggleTimer, rollDice, setTimerMinutes, qrImage, addMinute, showMessage, closeMessage, makeGroupsFor, openNoise,
        groupsState: () => groups.result.map(g => g.slice()),
        timerState: () => ({ running: timer.running, mode: timer.mode, remaining: timer.remaining, elapsed: timer.elapsed, total: timer.total }),
        diceState: () => ({ values: dice.values.slice(0, dice.count), at: dice.rolledAt || 0 }),
        // for tests: jump the countdown without waiting
        _setRemaining: sec => { timer.mode = 'countdown'; timer.remaining = sec; paintTimer(); }
    });
})(window);
