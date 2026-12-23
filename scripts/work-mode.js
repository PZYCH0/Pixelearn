/* Mode of work: tells the class how to work now (individual, pair or group work).
   Shown big on the projector for a moment, then kept as a small sign in the corner.
   Set from the phone, the W key, or the slides bar. Kept in memory only. */
(function (global) {
    'use strict';

    // Little people drawn in the accent colour, so they suit every look.
    function person(x, y, s) {
        return `<circle cx="${x}" cy="${y - 13 * s}" r="${7 * s}"/>` +
            `<path d="M${x - 12 * s} ${y + 14 * s} v-6 a${12 * s} ${11 * s} 0 0 1 ${24 * s} 0 v6 z"/>`;
    }
    const svg = (inner) => `<svg viewBox="0 0 64 40" aria-hidden="true" fill="currentColor">${inner}</svg>`;

    const MODES = {
        individual: { label: 'Individual work', short: 'Individual', hint: 'Work on your own', icon: svg(person(32, 22, 1)) },
        pair: { label: 'Pair work', short: 'Pairs', hint: 'Work with your partner', icon: svg(person(20, 22, 1) + person(44, 22, 1)) },
        group: {
            label: 'Group work', short: 'Groups', hint: 'Work with your group',
            icon: svg(`<g opacity=".55">${person(18, 17, 0.8) + person(46, 17, 0.8)}</g>` + person(32, 24, 1)),
        },
    };
    const ORDER = ['individual', 'pair', 'group'];

    let mode = null;
    let badge = null;
    let splash = null;
    let splashTimer = 0;
    const listeners = [];

    function el(cls, html) {
        const d = document.createElement('div');
        d.className = cls;
        d.innerHTML = html;
        return d;
    }

    function clearSplash() {
        clearTimeout(splashTimer);
        if (splash) { splash.remove(); splash = null; }
    }

    function set(m) {
        const next = MODES[m] ? m : null;
        if (next === mode) return;
        mode = next;
        clearSplash();
        if (badge) { badge.remove(); badge = null; }
        if (mode) {
            const M = MODES[mode];
            splash = el('work-splash', `<div class="work-splash-card"><div class="work-icon">${M.icon}</div><div class="work-label"></div><div class="work-hint"></div></div>`);
            splash.querySelector('.work-label').textContent = M.label;
            splash.querySelector('.work-hint').textContent = M.hint;
            splash.addEventListener('click', clearSplash);
            document.body.append(splash);
            splashTimer = setTimeout(clearSplash, 2600);

            badge = el('work-badge', `<span class="work-icon">${M.icon}</span><span class="work-badge-text"></span>`);
            badge.querySelector('.work-badge-text').textContent = M.label;
            badge.title = 'Mode of work (W to change). Click to hide.';
            badge.setAttribute('role', 'status');
            badge.addEventListener('click', () => set(null));
            document.body.append(badge);
            if (global.QuestAudio) global.QuestAudio.sfx('open');
        }
        document.querySelectorAll('[data-work-btn]').forEach((b) => b.classList.toggle('on', !!mode));
        listeners.forEach((fn) => { try { fn(mode); } catch (e) { /* ignore */ } });
    }

    // W: individual → pair → group → none
    function cycle() {
        const i = ORDER.indexOf(mode);
        set(i === ORDER.length - 1 ? null : ORDER[i + 1]);
    }

    global.WorkMode = Object.freeze({
        set, cycle, MODES, ORDER,
        state: () => mode,
        onChange: (fn) => listeners.push(fn),
    });
})(window);
