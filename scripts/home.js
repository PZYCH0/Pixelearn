/* ==========================================================================
   Pixelearn — Home (#/home)
   The first screen: the class, today's lesson, class tools, teams and the class
   goal. Teams only, never students. All art is drawn here (works offline).
   ========================================================================== */
(function () {
    'use strict';

    const { h, icon } = window.QuestUI;
    const Q = () => window.Quest;

    // Our own picture: the Pixelearn heart on the road to the next flag.
    const ART = `<svg viewBox="0 0 420 260" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">
<circle cx="352" cy="52" r="28" fill="#ffd45c"/>
<g fill="#fff"><ellipse cx="96" cy="56" rx="42" ry="14"/><ellipse cx="118" cy="46" rx="24" ry="16"/><ellipse cx="270" cy="30" rx="30" ry="10"/></g>
<path d="M0 214Q90 128 196 196T420 168V260H0z" fill="#9fdc9a"/>
<path d="M0 238Q120 186 240 230T420 214V260H0z" fill="#6cc47c"/>
<path d="M120 262C150 226 270 236 262 206S320 176 350 166" fill="none" stroke="#fff6dc" stroke-width="18" stroke-linecap="round"/>
<path d="M352 168V104" stroke="#35456b" stroke-width="6" stroke-linecap="round"/><path d="M355 106l44 14-44 16z" fill="#ff6b6b"/>
<g transform="translate(150 82)"><path d="M62 128C20 98 4 76 4 50 4 30 20 16 38 16c11 0 20 6 24 15 4-9 13-15 24-15 18 0 34 14 34 34 0 26-16 48-58 78z" fill="#ff5d86"/>
<ellipse cx="34" cy="36" rx="12" ry="8" fill="#fff" opacity=".5"/><circle cx="45" cy="60" r="7" fill="#2a1a2e"/><circle cx="79" cy="60" r="7" fill="#2a1a2e"/>
<path d="M48 76q14 13 28 0" fill="none" stroke="#2a1a2e" stroke-width="5" stroke-linecap="round"/>
<path d="M112 62q22-4 22-26" fill="none" stroke="#ff5d86" stroke-width="11" stroke-linecap="round"/></g></svg>`;

    const greeting = () => { const t = new Date().getHours(); return t < 12 ? 'Good morning' : t < 18 ? 'Good afternoon' : 'Good evening'; };

    // The next lesson, its place in the unit, and what to do with it.
    function lessonParts() {
        const st = Q().state;
        const cur = Q().currentLesson();
        const lessons = st.units.reduce((n, u) => n + u.lessons.length, 0);
        if (!lessons) return { empty: true };
        if (!cur) return { finished: true };
        const cls = Q().activeClass();
        const done = cur.unit.lessons.filter(l => cls.progress[l.id] && cls.progress[l.id].complete).length;
        return Object.assign({ done, total: cur.unit.lessons.length }, cur);
    }

    function hero(p) {
        const cls = Q().activeClass();
        const big = (ic, label, onclick) => h('button', { type: 'button', class: 'btn go big', onclick }, label, ' ', icon(ic));
        const art = h('div', { class: 'home-art' });
        art.innerHTML = ART;
        return h('section', { class: 'home-hero' }, art,
            h('a', { class: 'home-mapname', href: '#/world' }, icon('fa-map'), ` ${Q().mapName()}`),
            h('h1', {}, `${greeting()},`, h('br'), h('em', { text: cls.name })),
            p.empty ? h('p', { text: 'Your map is empty.' })
                : p.finished ? h('p', { text: 'Every lesson is done. Well played!' })
                    : h('p', {}, 'Today: ', h('b', { text: p.lesson.title })),
            p.empty ? big('fa-plus', 'Add your first unit', () => Q().addUnit())
                : p.finished ? big('fa-arrow-right', 'See the map', () => Q().go('#/world'))
                    : p.lesson.deck ? big('fa-play', 'Start the lesson', () => Q().startLesson(p.lesson.id))
                        : big('fa-arrow-right', 'Open the lesson', () => Q().openLessonCard(p.lesson.id)));
    }

    function nextCard(p) {
        if (p.empty || p.finished) return null;
        const pct = Math.round((p.done / p.total) * 100);
        return h('section', { class: 'home-next' },
            h('div', { class: 'home-num', 'aria-hidden': 'true', text: String(p.number) }),
            h('div', { class: 'home-next-text' },
                h('strong', { text: p.lesson.title }),
                h('span', { text: `${Q().unitLabel(p.unit)} · ${p.done} of ${p.total} lessons done` }),
                h('div', { class: 'home-bar' }, h('i', { style: { width: `${pct}%` } }))),
            h('button', { type: 'button', class: 'btn', onclick: () => Q().openLessonCard(p.lesson.id) }, icon(p.lesson.deck ? 'fa-file-powerpoint' : 'fa-folder-open'), p.lesson.deck ? ' Goals and slides' : ' Add slides'));
    }

    function tools() {
        const tool = (cls, ic, title, sub, onclick) => h('button', { type: 'button', class: 'home-tool ' + cls, onclick },
            h('i', { class: 'fa-solid ' + ic, 'aria-hidden': 'true' }), h('strong', { text: title }), h('span', { text: sub }));
        const TB = () => window.QuestToolbox;
        return h('section', {},
            h('h2', { text: 'In class' }),
            h('div', { class: 'home-tools' },
                tool('violet', 'fa-hand', 'Ask the class', 'Think, then answer', () => window.ClassAsk.ask()),
                tool('red', 'fa-clock', 'Timer', 'Count down', () => TB().open('timer')),
                tool('green', 'fa-shuffle', 'Random team', 'Fair turns', () => Q().pickTeam()),
                tool('orange', 'fa-people-group', 'Groups', 'Pairs, 3s, 4s', () => TB().open('groups'))));
    }

    function classes() {
        const list = Q().classList();
        const active = Q().activeClass().id;
        const others = list.filter(c => c.id !== active);
        if (!others.length && !Q().state.teacherMode) return null;
        return h('section', {},
            h('h2', { text: 'Your other classes' }),
            h('div', { class: 'home-classes' },
                others.map(c => h('button', { type: 'button', class: 'card home-class', onclick: () => Q().switchClass(c.id) },
                    h('strong', { text: c.name }), h('span', { text: c.next }))),
                Q().state.teacherMode ? h('button', { type: 'button', class: 'card home-class add', onclick: () => Q().openNewClass() }, h('strong', {}, icon('fa-plus'), ' Add a class')) : null));
    }

    function rightColumn() {
        const st = Q().state;
        const cls = Q().activeClass();
        const got = window.QuestPoints.goalProgress(cls);
        const pct = Math.round((got / cls.goal.target) * 100);
        // no ranking while scores are hidden: teams stay in their own order
        const teams = cls.teams.map((t, i) => ({ t, i }));
        if (!st.hideScores) teams.sort((a, b) => b.t.xp - a.t.xp);
        return h('div', { class: 'home-right' },
            h('section', { class: 'card home-goal' },
                h('h2', { text: 'Class goal' }),
                h('div', { class: 'home-ring', style: { '--pct': `${pct}%` } }, h('div', {}, h('b', { text: String(got) }), h('span', { text: `of ${cls.goal.target}` }))),
                h('p', { text: cls.goal.label })),
            h('section', { class: 'card home-board' },
                h('h2', { text: 'Teams' }),
                teams.map(({ t, i }, place) => h('button', {
                    type: 'button', class: 'home-team', style: { '--team': Q().teamColour(t, i) }, title: `Points for ${t.name}`,
                    onclick: e => window.QuestPoints.openAward(i, e.currentTarget)
                },
                    st.hideScores ? null : h('span', { class: 'home-place', text: String(place + 1) }),
                    h('span', { class: 'home-emoji', text: t.emoji }),
                    h('span', { class: 'home-team-name', text: t.name }),
                    st.hideScores ? null : h('b', { class: 'home-team-xp', text: String(t.xp) })))));
    }

    function render(container) {
        const p = lessonParts();
        container.replaceChildren(h('div', { class: 'home' },
            h('div', { class: 'home-main' }, hero(p), nextCard(p), tools(), classes()),
            rightColumn()));
    }

    // Redraw if it is on screen (points from the phone, a sound button, a new class…).
    function refresh() {
        const el = document.querySelector('#app .home');
        if (el) render(el.parentElement);
    }

    window.QuestHome = { render, refresh };
})();
