/* Ask the class: a few seconds of thinking time, then a fair draw of a team and a number.
   Teams take turns before anyone repeats, and so do the numbers inside a team.
   Numbers are the ones the teacher gives out in the lesson: who is number 4 is never known
   here, and nothing drawn is saved (FRAME: team numbers). */
(function (global) {
    'use strict';

    const KEY = 'pixelearnAsk';
    const THINK = [0, 3, 5, 10];
    const SIZES = [2, 3, 4, 5, 6, 7, 8];
    const settings = { think: 5, size: 5 };
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
        if (THINK.includes(saved.think)) settings.think = saved.think;
        if (SIZES.includes(saved.size)) settings.size = saved.size;
    } catch (e) { /* defaults */ }

    let classId = null, left = [], numbers = {}, asked = new Set();
    let timer = 0, overlay = null, result = null, pendingDraw = null;

    const cls = () => global.Quest.activeClass();
    const random = (list) => list[Math.floor(Math.random() * list.length)];

    function sync() {
        if (cls().id === classId) return;
        classId = cls().id; left = []; numbers = {}; asked = new Set(); result = null;
    }

    // The next team in a fair round: nobody twice before everybody once.
    function nextTeam() {
        sync();
        const n = cls().teams.length;
        left = left.filter((i) => i < n);
        const last = result ? result.index : -1;
        if (!left.length) left = [...Array(n).keys()];
        const choices = left.length > 1 ? left.filter((i) => i !== last) : left;
        const i = random(choices);
        left = left.filter((x) => x !== i);
        asked.add(i);
        return i;
    }

    function nextNumber(team) {
        let bag = (numbers[team] || []).filter((n) => n <= settings.size);
        if (!bag.length) bag = [...Array(settings.size).keys()].map((n) => n + 1);
        const n = random(bag);
        numbers[team] = bag.filter((x) => x !== n);
        return n;
    }

    function close() {
        clearTimeout(timer);
        pendingDraw = null;
        if (overlay) { overlay.remove(); overlay = null; }
    }

    function show(cardClass, ...children) {
        if (overlay) overlay.remove();
        const { h } = global.QuestUI;
        overlay = h('div', { class: 'pick-splash ask-splash', role: 'status' }, h('div', { class: 'pick-card ' + cardClass }, ...children));
        overlay.addEventListener('click', () => (pendingDraw ? pendingDraw() : close()));
        document.body.append(overlay);
        return overlay;
    }

    function draw() {
        clearTimeout(timer);
        pendingDraw = null;
        const { h } = global.QuestUI;
        const index = nextTeam();
        const team = cls().teams[index];
        const number = nextNumber(index);
        result = { index, number, at: Date.now() };
        show('ask-result',
            h('div', { class: 'pick-emoji', text: team.emoji }),
            h('div', { class: 'pick-name', text: team.name }),
            h('div', { class: 'ask-number', text: `number ${number}` }))
            .style.setProperty('--team', global.Quest.teamColour(team, index));
        global.Quest.play('pick');
        timer = setTimeout(close, 5000);
    }

    // First tap starts the thinking time; a second tap during it draws straight away.
    function ask() {
        sync();
        if (!cls().teams.length) return;
        if (pendingDraw) { draw(); return; }
        close();
        if (!settings.think) { draw(); return; }
        const { h } = global.QuestUI;
        const ring = h('div', { class: 'ask-ring' });
        ring.style.setProperty('--secs', settings.think + 's');
        show('ask-think', ring, h('div', { class: 'pick-name', text: 'Think…' })).style.setProperty('--team', 'var(--accent, #ff4fa3)');
        pendingDraw = draw;
        timer = setTimeout(draw, settings.think * 1000);
    }

    function configure(next) {
        if (THINK.includes(next.think)) settings.think = next.think;
        if (SIZES.includes(next.size)) settings.size = next.size;
        try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
    }

    global.ClassAsk = Object.freeze({
        ask, close, configure, nextTeam,
        state: () => {
            sync();
            return {
                think: settings.think, size: settings.size, thinking: !!pendingDraw, result,
                notAsked: cls().teams.map((t, i) => (asked.has(i) ? null : `${t.emoji} ${t.name}`)).filter(Boolean),
            };
        },
    });
})(window);
