/* ==========================================================================
   Pixelearn — Slides screen (#/slides)
   Opens a PowerPoint deck with Pixelearn's own reader and shows it inside
   the app, with the team bar and classroom tools still around it.
   The last deck is kept in the browser (IndexedDB) so a reload keeps it, and a
   lesson on the map can keep its own deck: Start shows the goals, then the slides,
   and after the last one asks "Did we get there?".
   Presenting is clean: only the slide shows. Moving the mouse brings the
   controls and the team bar in for a few seconds; a random pick shows the
   team bar while it spins. Click reveals, timer bars and audio play through
   SlidePlayer.
   ========================================================================== */
(function () {
    'use strict';

    const { h, icon, toast } = window.QuestUI;

    /* ---------------- storage: the current deck, as the original file ---------------- */

    const DB = 'pixelearn-slides', STORE = 'decks';
    function db() {
        return new Promise((res, rej) => {
            const r = indexedDB.open(DB, 1);
            r.onupgradeneeded = () => r.result.createObjectStore(STORE);
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        });
    }
    async function dbPut(key, value) {
        const d = await db();
        return new Promise((res, rej) => {
            const tx = d.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(value, key);
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
        });
    }
    async function dbGet(key) {
        const d = await db();
        return new Promise((res, rej) => {
            const r = d.transaction(STORE).objectStore(STORE).get(key);
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        });
    }

    async function dbDelete(key) {
        const d = await db();
        return new Promise((res, rej) => {
            const tx = d.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(key);
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
        });
    }

    /* ---------------- state ---------------- */

    let deck = null;          // parsed deck from PptxReader
    let deckName = '';
    let index = 0;
    let loading = null;       // promise while opening
    let triedStored = false;
    let view = null;          // current screen element
    let player = null;        // SlidePlayer for the slide on screen
    let lessonId = null;      // the map lesson these slides belong to, if any
    let cover = false;        // the lesson's goals are showing, before slide 1

    const fileInput = h('input', { type: 'file', accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', hidden: true });
    fileInput.addEventListener('change', () => { if (fileInput.files[0]) openFile(fileInput.files[0]); fileInput.value = ''; });
    document.body.append(fileInput);

    async function openBuffer(buf, name, keep, from) {
        const prev = deck;
        loading = window.PptxReader.open(buf);
        rerender();
        try {
            const d = await loading;
            if (!d.slides.length) throw new Error('This deck has no slides.');
            deck = d;
            deckName = name;
            index = 0;
            lessonId = (from && from.lessonId) || null;
            cover = !!(from && from.cover);
            if (window.QuestRemote) window.QuestRemote.shareDeck(buf, name);
            if (prev && prev !== d) prev.close();
            if (keep) {
                try { await dbPut('current', { name, buf, opened: Date.now(), lessonId }); }
                catch (e) { toast('Opened, but the browser could not keep a copy for next time.'); }
            }
        } catch (e) {
            toast(e && e.message ? e.message : 'Could not open this file.');
            console.error(e);
        } finally {
            loading = null;
            rerender();
        }
    }

    function isPptx(file) {
        if (/\.pptx$/i.test(file.name)) return true;
        toast(/\.ppt$/i.test(file.name) ? 'Old .ppt files: save as .pptx in PowerPoint first.' : 'Choose a PowerPoint file (.pptx).');
        return false;
    }

    async function openFile(file) {
        if (!isPptx(file)) return;
        const buf = await file.arrayBuffer();
        openBuffer(buf, file.name.replace(/\.pptx$/i, ''), true);
    }

    /* ---------------- a lesson's own deck ---------------- */

    /** Keep a copy of this PowerPoint with a lesson. Returns its name, or null if it could not. */
    async function attach(id, file) {
        if (!isPptx(file)) return null;
        const name = file.name.replace(/\.pptx$/i, '');
        try {
            const buf = await file.arrayBuffer();
            const check = await window.PptxReader.open(buf);
            const empty = !check.slides.length;
            check.close();
            if (empty) throw new Error('This deck has no slides.');
            await dbPut('lesson:' + id, { name, buf });
            return name;
        } catch (e) {
            console.warn(e);
            toast('Could not keep this PowerPoint: ' + (e && e.message ? e.message : 'try again.'));
            return null;
        }
    }

    function forget(id) {
        if (lessonId === id) { lessonId = null; cover = false; }
        dbDelete('lesson:' + id).catch(() => {});
    }

    /** Open a lesson's deck on its first slide. False when the browser no longer has the file. */
    async function openLesson(id, withGoals) {
        let saved = null;
        try { saved = await dbGet('lesson:' + id); } catch (e) { /* handled below */ }
        if (!saved || !saved.buf) return false;
        triedStored = true;   // the kept deck must not replace this one
        await openBuffer(saved.buf, saved.name, true, { lessonId: id, cover: withGoals });
        return lessonId === id;
    }

    const lessonInfo = () => (lessonId && window.Quest ? window.Quest.lessonInfo(lessonId) : null);

    async function restore() {
        triedStored = true;
        try {
            const saved = await dbGet('current');
            if (saved && saved.buf) await openBuffer(saved.buf, saved.name, false, { lessonId: saved.lessonId });
            else rerender();
        } catch (e) { rerender(); }
    }

    /* ---------------- screen ---------------- */

    function rerender() {
        if (view && view.isConnected) render(view.parentElement);
    }

    function emptyScreen() {
        const drop = h('div', { class: 'slides-empty' },
            h('div', { class: 'slides-empty-card' },
                h('div', { class: 'slides-empty-icon', 'aria-hidden': 'true' }, icon('fa-person-chalkboard')),
                h('h2', { text: 'Show your slides' }),
                h('p', { class: 'muted', text: 'Open a PowerPoint (.pptx). Made in Google Slides? Download it as .pptx first.' }),
                h('button', { class: 'btn go big', type: 'button', onclick: () => fileInput.click() }, icon('fa-folder-open'), ' Open a deck'),
                h('p', { class: 'muted small', text: 'Or drop the file here. It stays on this computer.' })));
        return drop;
    }

    function loadingScreen() {
        return h('div', { class: 'slides-empty' }, h('div', { class: 'slides-empty-card' },
            h('div', { class: 'slides-empty-icon spin', 'aria-hidden': 'true' }, icon('fa-spinner')),
            h('h2', { text: 'Opening your deck…' })));
    }

    function go(i, revealed) {
        if (!deck) return;
        const n = Math.max(0, Math.min(deck.slides.length - 1, i));
        if (n === index && !cover) return;
        cover = false;
        index = n;
        drawSlide(revealed);
    }
    const atEnd = () => index === deck.slides.length - 1 && !(player && player.clicksLeft);
    function next() {
        if (cover) { cover = false; drawSlide(); return; }
        if (player && player.next()) { updateBar(); return; }
        const info = lessonInfo();
        if (info && !info.done && atEnd()) { window.Quest.checkLesson(lessonId); return; }
        go(index + 1);
    }
    const prev = () => go(index - 1, true);

    function stopPlayer() { if (player) { player.stop(); player = null; } }

    function drawSlide(revealed) {
        if (!view || !deck) return;
        stopPlayer();
        const stage = view.querySelector('.slides-stage');
        const info = cover ? lessonInfo() : null;
        if (info) {
            stage.replaceChildren(h('div', { class: 'goals-cover' },
                h('h2', { text: info.lesson.title }),
                h('p', { text: 'Today' }),
                h('ul', {}, info.lesson.goals.map((g) => h('li', { text: g })))));
            updateBar();
            return;
        }
        cover = false;
        const el = window.SlideRender.mount(stage, deck, index);
        const slide = Object.assign({ deckHeight: deck.height }, deck.slides[index]);
        player = window.SlidePlayer.attach(el, slide, {
            revealed,
            onTimeUp: () => { if (window.Quest) window.Quest.play('alarm'); },
        });
        updateBar();
    }

    function updateBar() {
        if (!view || !deck) return;
        const count = view.querySelector('.slides-count');
        if (count) count.textContent = cover ? 'Goals' : `${index + 1} / ${deck.slides.length}`;
        view.querySelector('.slides-prev').disabled = index === 0;
        const info = lessonInfo();
        const open = !!(info && !info.done);
        view.querySelector('.slides-next').disabled = !cover && !open && atEnd();
        const s = deck.slides[index];
        const extras = view.querySelector('.slides-extras');
        extras.replaceChildren(...[
            s.media.length ? h('button', { class: 'btn small ghost', type: 'button', title: 'Play or pause (A)', onclick: () => player && player.toggleAudio() },
                icon(s.media[0].kind === 'audio' ? 'fa-volume-high' : 'fa-film'), s.media[0].kind === 'audio' ? ' Audio' : ' Video') : null,
            open ? h('button', { class: 'btn small ghost slides-finish', type: 'button', title: 'Finish the lesson', onclick: () => window.Quest.checkLesson(lessonId) }, icon('fa-flag-checkered'), ' Finish lesson') : null,
            player && player.clicksLeft ? h('span', { class: 'slides-chip', title: 'Click, → or the clicker shows the next one' }, icon('fa-hand-pointer'), ` ${player.clicksLeft} to reveal`) : null].filter(Boolean));
    }

    /* ---- presenting: hide everything but the slide until the teacher moves the mouse ---- */
    let peekTimer = 0;
    function peek() {
        if (!document.body.classList.contains('presenting')) return;
        document.body.classList.add('peek');
        clearTimeout(peekTimer);
        peekTimer = setTimeout(() => {
            if (document.querySelector('.modal, .px-list, #teams:hover, .slides-bar:hover, .slides-unfold:hover')) { peek(); return; }
            document.body.classList.remove('peek');
        }, 3000);
    }
    document.addEventListener('mousemove', peek, { passive: true });

    function leave() {
        stopPlayer();
        document.body.classList.remove('presenting', 'peek');
    }

    // The bar folds away to a small arrow; the choice is remembered for the next lesson.
    const BAR_KEY = 'pixelearnBarFolded';
    let barFolded = false;
    try { barFolded = localStorage.getItem(BAR_KEY) === '1'; } catch (e) { /* private window */ }
    function foldBar(folded) {
        barFolded = folded;
        try { localStorage.setItem(BAR_KEY, folded ? '1' : '0'); } catch (e) { /* ignore */ }
        const v = document.querySelector('.slides-view');
        if (v) v.classList.toggle('bar-folded', folded);
    }

    function viewer() {
        const v = h('div', { class: 'slides-view' + (barFolded ? ' bar-folded' : '') },
            h('button', { class: 'btn small ghost slides-unfold', type: 'button', title: 'Show the controls', 'aria-label': 'Show the controls', onclick: () => foldBar(false) }, icon('fa-chevron-down')),
            h('div', { class: 'slides-stage', onclick: (e) => { if (!e.target.closest('a,button,.pxs-media,.pxs-linked')) next(); } }),
            h('div', { class: 'slides-bar' },
                h('a', { class: 'btn small ghost', href: '#/world', title: 'Stop presenting (Esc)' }, icon('fa-xmark'), ' Exit'),
                h('button', { class: 'btn small ghost slides-prev', type: 'button', 'aria-label': 'Previous slide', onclick: prev }, icon('fa-chevron-left')),
                h('span', { class: 'slides-count', 'aria-live': 'polite' }),
                h('button', { class: 'btn small ghost slides-next', type: 'button', 'aria-label': 'Next', onclick: next }, icon('fa-chevron-right')),
                h('span', { class: 'slides-name', title: deckName, text: deckName }),
                h('span', { class: 'slides-extras' }),
                h('button', { class: 'btn small ghost' + (window.WorkMode && window.WorkMode.state() ? ' on' : ''), type: 'button', 'data-work-btn': '', title: 'Mode of work: individual, pair, group (W)', onclick: () => window.WorkMode && window.WorkMode.cycle() }, icon('fa-people-group'), ' Mode'),
                h('button', { class: 'btn small ghost', type: 'button', 'data-phone-btn': '', title: 'Connect your phone (R)', onclick: () => window.QuestRemote && window.QuestRemote.showPair() }, icon('fa-mobile-screen-button'), ' Phone'),
                h('button', { class: 'btn small ghost', type: 'button', title: 'Full screen (F)', onclick: () => {
                    if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
                } }, icon('fa-expand')),
                h('button', { class: 'btn small ghost', type: 'button', onclick: () => fileInput.click() }, icon('fa-folder-open'), ' Open another'),
                h('button', { class: 'btn small ghost slides-fold', type: 'button', title: 'Fold the controls away', 'aria-label': 'Fold the controls away', onclick: () => foldBar(true) }, icon('fa-chevron-up'))));
        return v;
    }

    function render(app) {
        // Already presenting this deck here: keep the slide as it is (reveals, timer bar, audio).
        if (deck && !loading && view && view.isConnected && view.parentElement === app && view.classList.contains('slides-view')) {
            document.body.classList.add('presenting');
            updateBar();
            return;
        }
        if (!deck && !loading && !triedStored) restore();
        const screen = loading ? loadingScreen() : deck ? viewer() : emptyScreen();
        view = screen;
        screen.addEventListener('dragover', (e) => { e.preventDefault(); screen.classList.add('drag'); });
        screen.addEventListener('dragleave', () => screen.classList.remove('drag'));
        screen.addEventListener('drop', (e) => {
            e.preventDefault();
            screen.classList.remove('drag');
            const f = e.dataTransfer.files && e.dataTransfer.files[0];
            if (f) openFile(f);
        });
        app.replaceChildren(screen);
        document.body.classList.toggle('presenting', !!(deck && !loading));
        if (deck && !loading) {
            stopPlayer(); drawSlide(); peek();
            if (window.QuestRemote) { window.QuestRemote.paintButtons(); window.QuestRemote.presentingStarted(); }
        }
    }

    /** Keys while the Slides screen is showing. Returns true when it used the key. */
    function key(e) {
        if (!deck || loading) return false;
        const k = e.key;
        if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === 'n' || k === 'N' || k === 'Enter') { next(); return true; }
        if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') { prev(); return true; }
        if (k === 'Home') { go(0); return true; }
        if (k === 'End') { go(deck.slides.length - 1, true); return true; }
        if (k === 'a' || k === 'A') { if (player) player.toggleAudio(); return true; }
        if (k === 'Escape') { location.hash = '#/world'; return true; }
        return false;
    }

    // Opening Pixelearn with a deck already kept: start on its first slide.
    if (!location.hash || location.hash === '#' || location.hash === '#/') {
        dbGet('current').then((saved) => { if (saved && saved.buf && !location.hash.replace(/^#\/?/, '')) location.hash = '#/slides'; }).catch(() => {});
    }

    window.QuestSlides = {
        render, key, openFile, leave, next, prev, attach, forget, openLesson,
        refresh: updateBar,
        get lessonId() { return lessonId; },
        get cover() { return cover; },
        get player() { return player; },
        get name() { return deckName; },
        get deck() { return deck; },
        get index() { return index; },
        go,
        whenIdle: () => loading || Promise.resolve(),
    };
})();
