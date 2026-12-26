/* ==========================================================================
   Pixelearn — the side menu
   The same menu on every screen: which class, where to go, teacher tools, sound.
   Hidden while slides are showing (only the lesson belongs on the projector).
   Styles: styles/shell.css
   ========================================================================== */
(function () {
    'use strict';

    const { h, icon, toast } = window.QuestUI;
    const Q = () => window.Quest;

    const PAGES = [
        ['home', 'fa-house', 'Home'],
        ['world', 'fa-map', 'Map'],
        ['slides', 'fa-person-chalkboard', 'Slides'],
        ['leaderboard', 'fa-trophy', 'Champions'],
        ['shop', 'fa-store', 'Shop'],
    ];

    // Old lesson and unit links land on the map.
    function here() {
        const view = location.hash.replace(/^#\/?/, '').split('/')[0] || 'home';
        return PAGES.some(([id]) => id === view) ? view : 'world';
    }

    function classPick() {
        const list = Q().classList(), active = Q().activeClass().id;
        const pick = h('select', {
            id: 'classSelect', 'aria-label': 'Active class',
            onchange: e => { Q().switchClass(e.target.value); toast(`Now playing with ${Q().activeClass().name}`); }
        }, list.map(c => h('option', { value: c.id, selected: c.id === active, text: c.name })));
        return h('label', { class: 'class-pick', title: 'Active class' }, icon('fa-users'), pick);
    }

    function render() {
        const side = document.getElementById('side');
        const had = side.contains(document.activeElement) ? document.activeElement.getAttribute('data-side') : null;
        const on = here(), teacher = !!Q().state.teacherMode, audio = Q().audioSettings();
        const item = (tag, id, ic, label, props) => h(tag, { class: 'side-item', 'data-side': id, title: label, ...props }, icon(ic), h('span', { text: label }));
        const button = (id, ic, label, onclick, props) => item('button', id, ic, label, { type: 'button', onclick, ...props });
        const small = (id, ic, label, onclick, props) => h('button', { type: 'button', class: 'side-small', 'data-side': id, title: label, 'aria-label': label, onclick, ...props }, icon(ic));
        const sound = (id, ic, label, isOn, onclick) => small(id, ic, `${label}: ${isOn ? 'on' : 'off'}`, onclick, { class: 'side-small' + (isOn ? '' : ' off') });

        side.replaceChildren(
            h('div', { class: 'side-brand' }, h('img', { class: 'brand-heart', src: window.Looks.img('heart', 1, '#ffffff'), alt: '' }), h('strong', { text: 'Pixelearn' })),
            classPick(),
            h('nav', { class: 'side-nav', 'aria-label': 'Main' },
                PAGES.map(([id, ic, label]) => item('a', id, ic, label, { href: '#/' + id, ...(id === on ? { 'aria-current': 'page' } : {}) })),
                button('toolbox', 'fa-toolbox', 'Toolbox', () => window.QuestToolbox.open())),
            h('div', { class: 'side-foot' },
                teacher ? button('desk', 'fa-briefcase', 'Teacher desk', () => Q().openTeacherDesk()) : null,
                button('mode', teacher ? 'fa-pen-ruler' : 'fa-chalkboard-user', teacher ? 'Teacher mode' : 'Class mode', () => Q().toggleTeacher(), {
                    class: 'side-item side-mode' + (teacher ? ' on' : ''), 'aria-pressed': String(teacher),
                    title: teacher ? 'Teacher mode: editing is on. Click for class mode.' : 'Class mode. Click for teacher mode (editing).'
                }),
                h('div', { class: 'side-icons' },
                    small('phone', 'fa-mobile-screen-button', 'Connect your phone (R)', () => window.QuestRemote.showPair(), { 'data-phone-btn': '' }),
                    sound('music', 'fa-music', 'Music (M)', audio.music, () => Q().toggleMusic()),
                    sound('sfx', audio.sfx ? 'fa-volume-high' : 'fa-volume-xmark', 'Sound effects', audio.sfx, () => Q().toggleSfx()),
                    small('full', 'fa-expand', 'Full screen (F)', () => Q().toggleFullscreen()))));
        window.QuestRemote.paintButtons();
        const again = had && side.querySelector(`[data-side="${had}"]`);
        if (again) again.focus();
    }

    window.QuestShell = { render };
})();
