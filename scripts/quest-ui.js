/*
 * Pixelearn Quest: small UI helpers shared by the map, the toolbox, the mini-games and
 * the documents. Text always goes through textContent, never innerHTML.
 */
(function (global) {
    'use strict';

    function uid() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    }

    function readJSON(key) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (e) {
            toast('Could not save in this browser (storage full or blocked).');
            return false;
        }
    }

    // Build DOM safely: text always goes through textContent.
    function h(tag, attrs, ...children) {
        const el = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs || {})) {
            if (v === false || v === null || v === undefined) continue;
            if (k === 'class') el.className = v;
            else if (k === 'text') el.textContent = v;
            else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
            else if (k === 'style' && typeof v === 'object') {
                // Custom properties (--x) need setProperty; Object.assign ignores them.
                for (const [prop, val] of Object.entries(v)) {
                    if (prop.startsWith('--')) el.style.setProperty(prop, val);
                    else el.style[prop] = val;
                }
            }
            else el.setAttribute(k, v === true ? '' : v);
        }
        for (const child of children.flat(Infinity)) {
            if (child === null || child === undefined || child === false) continue;
            el.append(child instanceof Node ? child : document.createTextNode(String(child)));
        }
        return el;
    }

    function icon(name) {
        return h('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' });
    }

    function minutesOf(value) {
        const m = String(value || '').match(/\d+/);
        return m ? parseInt(m[0], 10) : 0;
    }

    // Planner archive text is HTML-escaped and may hold markup; keep plain text only.
    function plainText(html) {
        const doc = new DOMParser().parseFromString(`<body>${String(html || '').replace(/<br\s*\/?>/gi, '\n')}</body>`, 'text/html');
        return (doc.body.textContent || '').replace(/\[image[^\]]*\]/gi, '').trim();
    }

    function toast(message) {
        const t = h('div', { class: 'toast', role: 'status', text: message });
        document.body.append(t);
        setTimeout(() => t.classList.add('show'), 10);
        setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
    }

    // ------------------------------------------------------------ app-like Back
    // Every window (modal, toolbox, game, board) adds a history entry while it is open, so
    // the browser's Back button closes the window instead of leaving the screen.

    const overlays = [];   // close functions of open windows, top last
    let backPending = false;
    let queuedRoute = null;

    function overlayOpened(closeFromHistory) {
        overlays.push(closeFromHistory);
        try { history.pushState({ questOverlay: overlays.length }, '', location.href); } catch (e) { /* ignore */ }
    }

    // A window was closed from inside the page (button, Escape, click outside).
    function overlayClosed(closeFromHistory) {
        const i = overlays.lastIndexOf(closeFromHistory);
        if (i < 0) return;
        overlays.splice(i, 1);
        if (history.state && history.state.questOverlay) {
            backPending = true;
            history.back();
        }
    }

    // In-app navigation; waits for our own history.back() to land first.
    function navigate(hash) {
        if (backPending) { queuedRoute = hash; return false; }
        if (location.hash === hash) return true; // same route: caller re-renders
        location.hash = hash;
        return false;
    }

    global.addEventListener('popstate', e => {
        if (backPending) {
            backPending = false;
            if (queuedRoute) {
                const r = queuedRoute;
                queuedRoute = null;
                if (location.hash === r) {
                    // Same route: no hashchange would fire, so ask the app to re-render.
                    let ev;
                    try { ev = new HashChangeEvent('hashchange'); } catch (err) { ev = new Event('hashchange'); }
                    global.dispatchEvent(ev);
                } else {
                    location.hash = r;
                }
            }
            return;
        }
        // Back pressed (or a link followed) while a window is open: close the top window.
        if (overlays.length && !(e.state && e.state.questOverlay >= overlays.length)) {
            const close = overlays.pop();
            close();
        }
    });

    // ------------------------------------------------------------ modal

    let modalCloser = null;

    function removeModal() {
        document.querySelectorAll('.modal').forEach(m => m.remove());
    }

    // The same order in every window: dangerous on the left, then the others, the main one last.
    function inOrder(actions) {
        const rank = a => (a.primary ? 2 : a.danger ? 0 : 1);
        return (actions || []).filter(Boolean).sort((a, b) => rank(a) - rank(b));
    }
    const actionButton = a => h('button', { class: 'btn ' + (a.primary ? 'go' : a.danger ? 'danger' : 'ghost'), type: 'button', onclick: a.action }, a.label);

    // "Are you sure?" in our own window, on top of the open one. Resolves to true or false.
    function askFirst(question, yes, { no = 'Keep it', danger = true } = {}) {
        return new Promise(resolve => {
            const before = document.activeElement;
            const answer = value => { box.remove(); if (before && before.isConnected) before.focus(); resolve(value); };
            const box = h('div', { class: 'modal ask-first', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'askFirstText' },
                h('div', { class: 'modal-box' },
                    h('p', { id: 'askFirstText', text: question }),
                    h('div', { class: 'modal-actions' },
                        h('button', { class: 'btn ' + (danger ? 'danger' : 'go'), type: 'button', onclick: () => answer(true) }, yes),
                        h('button', { class: 'btn ask-no ' + (danger ? 'go' : 'ghost'), type: 'button', onclick: () => answer(false) }, no))));
            document.body.append(box);
            box.querySelector('.ask-no').focus();
        });
    }

    function openModal(title, body, actions) {
        // Replacing one window with another keeps the same history entry.
        removeModal();
        if (!modalCloser) {
            modalCloser = () => { modalCloser = null; removeModal(); sound('close'); };
            overlayOpened(modalCloser);
            sound('open');
        }
        const dialog = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'modalTitle' },
            h('div', { class: 'modal-box' },
                h('div', { class: 'modal-head' },
                    h('h2', { id: 'modalTitle', text: title }),
                    h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Close', onclick: closeModal }, icon('fa-xmark'))),
                h('div', { class: 'modal-body' }, body),
                h('div', { class: 'modal-actions' }, inOrder(actions).map(actionButton))));
        dialog.addEventListener('click', e => { if (e.target === dialog) closeModal(); });
        document.body.append(dialog);
        const first = dialog.querySelector('input, textarea, select, button.go');
        if (first) first.focus();
    }

    function closeModal() {
        removeModal();
        if (modalCloser) {
            const c = modalCloser;
            modalCloser = null;
            overlayClosed(c);
            sound('close');
        }
    }

    function sound(name) {
        if (global.QuestAudio) global.QuestAudio.sfx(name);
    }

    function field(label, control) {
        return h('label', { class: 'field' }, h('span', { text: label }), control);
    }

    function select(options, value) {
        return h('select', {}, options.map(([v, t]) => h('option', { value: v, selected: v === value, text: t })));
    }

    function fmt(sec) {
        const s = Math.max(0, Math.round(sec));
        return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }


    // ------------------------------------------------------------ pixel dropdowns
    // Native <select> menus are drawn by the operating system and cannot be styled, so every
    // select gets a pixel dropdown on top. The native select stays (hidden) and keeps the
    // value, so forms and code that read it are unchanged. Full keyboard and screen reader
    // support: arrows, Home/End, Enter/Space, Esc, type a letter to jump.

    let openListState = null;

    function closeList(returnFocus) {
        if (!openListState) return;
        const { list, btn, cleanup } = openListState;
        openListState = null;
        list.remove();
        cleanup();
        btn.setAttribute('aria-expanded', 'false');
        if (returnFocus) btn.focus();
    }

    function openList(sel, btn, refresh) {
        closeList(false);
        const opts = Array.from(sel.options);
        let active = Math.max(0, sel.selectedIndex);
        const uidBase = 'pxo-' + Math.random().toString(36).slice(2, 7);
        const items = opts.map((o, i) => h('li', {
            role: 'option', id: `${uidBase}-${i}`, 'aria-selected': String(i === sel.selectedIndex),
            class: (i === sel.selectedIndex ? 'on' : '') + (o.disabled ? ' disabled' : ''), text: o.text
        }));
        const list = h('ul', { class: 'px-list', role: 'listbox', tabindex: '-1' }, items);
        if (btn.getAttribute('aria-label')) list.setAttribute('aria-label', btn.getAttribute('aria-label'));

        const paintActive = () => {
            items.forEach((li, i) => li.classList.toggle('active', i === active));
            list.setAttribute('aria-activedescendant', items[active] ? items[active].id : '');
            if (items[active] && items[active].scrollIntoView) items[active].scrollIntoView({ block: 'nearest' });
        };
        const choose = i => {
            if (!opts[i] || opts[i].disabled) return;
            const changed = sel.selectedIndex !== i;
            sel.selectedIndex = i;
            closeList(true);
            refresh();
            if (changed) {
                sel.dispatchEvent(new Event('input', { bubbles: true }));
                sel.dispatchEvent(new Event('change', { bubbles: true }));
            }
        };

        let typed = '', typedAt = 0;
        list.addEventListener('keydown', e => {
            e.stopPropagation(); // keys in the list never reach app shortcuts
            const k = e.key;
            if (k === 'ArrowDown') { active = Math.min(items.length - 1, active + 1); paintActive(); e.preventDefault(); }
            else if (k === 'ArrowUp') { active = Math.max(0, active - 1); paintActive(); e.preventDefault(); }
            else if (k === 'Home') { active = 0; paintActive(); e.preventDefault(); }
            else if (k === 'End') { active = items.length - 1; paintActive(); e.preventDefault(); }
            else if (k === 'Enter' || k === ' ') { choose(active); e.preventDefault(); }
            else if (k === 'Escape') { closeList(true); e.preventDefault(); }
            else if (k === 'Tab') { closeList(false); }
            else if (k.length === 1) {
                const now = Date.now();
                typed = (now - typedAt < 700 ? typed : '') + k.toLowerCase();
                typedAt = now;
                const hit = opts.findIndex(o => o.text.toLowerCase().startsWith(typed));
                if (hit >= 0) { active = hit; paintActive(); }
            }
        });
        items.forEach((li, i) => {
            li.addEventListener('mousemove', () => { if (active !== i) { active = i; paintActive(); } });
            li.addEventListener('click', () => choose(i));
        });

        document.body.append(list);
        // Place under the button, or above it when there is no room below.
        const r = btn.getBoundingClientRect();
        list.style.minWidth = `${Math.max(r.width, 160)}px`;
        list.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - list.offsetWidth - 8))}px`;
        const below = window.innerHeight - r.bottom;
        if (below < Math.min(list.offsetHeight, 320) + 12 && r.top > below) {
            list.style.bottom = `${window.innerHeight - r.top + 6}px`;
            list.classList.add('up');
        } else {
            list.style.top = `${r.bottom + 6}px`;
        }

        const outside = e => { if (!list.contains(e.target) && e.target !== btn && !btn.contains(e.target)) closeList(false); };
        const away = e => { if (!list.contains(e.target)) closeList(false); };
        document.addEventListener('pointerdown', outside, true);
        window.addEventListener('resize', away);
        document.addEventListener('scroll', away, true);
        openListState = {
            list, btn,
            cleanup: () => {
                document.removeEventListener('pointerdown', outside, true);
                window.removeEventListener('resize', away);
                document.removeEventListener('scroll', away, true);
            }
        };
        btn.setAttribute('aria-expanded', 'true');
        paintActive();
        list.focus();
    }

    function labelFor(sel) {
        if (sel.getAttribute('aria-label')) return sel.getAttribute('aria-label');
        const wrap = sel.closest('label');
        const span = wrap && wrap.querySelector('span');
        return span ? span.textContent.trim() : '';
    }

    function enhanceSelect(sel) {
        if (sel.dataset.px) return;
        sel.dataset.px = '1';
        const label = labelFor(sel);
        const value = h('span', { class: 'px-select-value' });
        const btn = h('button', { type: 'button', class: 'px-select', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
            value, icon('fa-caret-down'));
        const refresh = () => {
            const o = sel.options[sel.selectedIndex];
            value.textContent = o ? o.text : '';
            btn.setAttribute('aria-label', (label ? label + ': ' : '') + (o ? o.text : ''));
            btn.disabled = sel.disabled;
        };
        sel.classList.add('px-native');
        sel.tabIndex = -1;
        sel.setAttribute('aria-hidden', 'true');
        sel.after(btn);
        sel.addEventListener('change', refresh);
        if (global.MutationObserver) new MutationObserver(refresh).observe(sel, { childList: true, subtree: true, attributes: true });
        btn.addEventListener('click', () => (openListState && openListState.btn === btn ? closeList(true) : openList(sel, btn, refresh)));
        btn.addEventListener('keydown', e => {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); e.stopPropagation(); openList(sel, btn, refresh); }
        });
        refresh();
    }

    function enhanceAll(root) {
        if (!root || !root.querySelectorAll) return;
        if (root.tagName === 'SELECT') enhanceSelect(root);
        root.querySelectorAll('select:not([data-px])').forEach(enhanceSelect);
    }

    // Every select, now and later (modals, editors, the game), gets the pixel dropdown.
    function watchSelects() {
        enhanceAll(document.body);
        if (!global.MutationObserver) return;
        new MutationObserver(records => {
            records.forEach(r => r.addedNodes.forEach(n => { if (n.nodeType === 1) enhanceAll(n); }));
        }).observe(document.body, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSelects);
    else watchSelects();

    global.QuestUI = Object.freeze({ uid, readJSON, writeJSON, h, icon, minutesOf, plainText, toast, openModal, askFirst, closeModal, field, select, fmt, overlayOpened, overlayClosed, navigate });
})(window);
