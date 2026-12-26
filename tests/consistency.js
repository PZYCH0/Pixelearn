// One design everywhere: the same menu, window rules, words and colours on every screen.
const fs = require('fs'), path = require('path');
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
(async () => {
  const { w, d, errs, click, key } = await open({ url: 'http://127.0.0.1:3101/index.html' });
  const $ = (s) => d.querySelector(s), all = (s) => [...d.querySelectorAll(s)];
  const Q = w.Quest;

  /* one menu, the same on every screen, showing where you are */
  const labels = {};
  for (const [hash, here] of [['#/home', 'Home'], ['#/world', 'Map'], ['#/slides', 'Slides'], ['#/leaderboard', 'Champions'], ['#/shop', 'Shop']]) {
    w.location.hash = hash; await sleep(300);
    labels[here] = all('#side .side-nav a, #side .side-nav button').map((b) => b.textContent.trim()).join();
    const on = all('#side [aria-current="page"]').map((a) => a.textContent.trim());
    ok(on.length === 1 && on[0] === here, `${here}: the menu marks this screen (${on})`);
    ok(!!$('#side #classSelect') && !!$('#side [data-phone-btn]'), `${here}: class choice and phone button in the menu`);
  }
  ok(new Set(Object.values(labels)).size === 1 && labels.Home === 'Home,Map,Slides,Champions,Shop,Toolbox', 'the menu never changes');
  ok(!$('#topbar') && all('nav').length === 1, 'only one menu');

  /* every window: sentence-case title, main button last, dangerous button apart */
  Q.state.classes.push({ id: 'c2', name: '8A', mapId: Q.activeClass().mapId, teams: [{ name: 'Z', emoji: '⭐', xp: 0 }], progress: {}, unlocked: [] });
  w.QuestPoints.ensure(Q.state); Q.state.teacherMode = true; Q.render(); await sleep(60);
  const seen = [];
  const inspect = (name) => {
    const title = $('#modalTitle') ? $('#modalTitle').textContent : '';
    const words = title.replace(/[^A-Za-z ]/g, '').trim();
    ok(title && !(words.length > 3 && words === words.toUpperCase()), `${name}: title "${title}"`);
    const b = all('.modal-actions button'), go = b.findIndex((x) => x.classList.contains('go')), bad = b.findIndex((x) => x.classList.contains('danger'));
    if (go >= 0 && go !== b.length - 1) ok(false, `${name}: main button is not last`);
    if (bad > 0) ok(false, `${name}: dangerous button is not first`);
    if (b.filter((x) => x.classList.contains('go')).length > 1) ok(false, `${name}: two main buttons`);
    seen.push(name);
  };
  const tiles = () => { Q.openTeacherDesk(); return all('.desk-tile'); };
  const n = tiles().length; inspect('Teacher desk');
  for (let i = 0; i < n; i++) { const t = tiles()[i]; const name = t.querySelector('strong').textContent; click(t); await sleep(60); inspect(name); w.QuestUI.closeModal(); await sleep(40); }
  w.location.hash = '#/world'; await sleep(300);
  Q.openLessonCard('l0-0'); inspect('Lesson'); ok(all('.modal-actions button.go').length === 1, 'the lesson card has one main button');
  Q.checkLesson('l0-0'); inspect('Check'); w.QuestPoints.openAward(0); inspect('Points'); Q.openNewClass(); inspect('New class');
  w.QuestUI.closeModal(); await sleep(40); key('?'); await sleep(40); inspect('Shortcuts'); w.QuestUI.closeModal(); await sleep(40);

  /* asking first happens in our own window, never the browser's grey box */
  Q.openTeacherDesk(); click(all('.desk-tile').find((t) => /Teams and classes/.test(t.textContent))); await sleep(60);
  click($('.modal-actions .danger')); await sleep(40);
  ok(!!$('.ask-first') && Q.state.classes.length === 2, 'deleting asks first, in our own window');
  key('Escape'); await sleep(40);
  ok(!$('.ask-first') && !!$('.modal') && Q.state.classes.length === 2, 'Esc keeps everything, and the window stays open');
  click($('.modal-actions .danger')); await sleep(40); click($('.ask-first .danger')); await sleep(200);
  ok(!$('.ask-first') && !$('.modal') && Q.state.classes.length === 1, 'yes deletes');
  ok(!fs.readdirSync(path.join(__dirname, '../scripts')).some((f) => /[^.\w](confirm|alert|prompt)\(/.test(read('scripts/' + f))), 'no browser pop-ups in the code');

  /* a hidden thing is hidden */
  ok(/\[hidden\]\s*\{\s*display:\s*none\s*!important/.test(read('styles/quest-map.css')), 'hidden parts stay hidden (the icon picker in the team editor)');

  /* the shop says what is missing */
  w.location.hash = '#/shop'; await sleep(300);
  ok(all('.shop-card.locked').length && all('.shop-card.locked').every((c) => /more/.test(c.textContent)), 'a reward a team cannot buy yet says how many coins are missing');

  /* one set of colours: screens take them from the look */
  const home = read('styles/home.css').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/--(blue|card|pale|soft):/.test(home) && !/font-family:\s*'Inter'/.test(home), 'Home uses the colours and font of the chosen look');
  ok(!/(outline|dashed)[^;]*var\(--gold\)/.test(read('styles/quest-map.css')), 'one focus ring colour');
  ok(!/Press Start/.test(read('styles/remote.css')), 'the phone has the same style, no pixel font');
  const ui = fs.readdirSync(path.join(__dirname, '../scripts')).map((f) => read('scripts/' + f).replace(/^\s*\*.*$|(^|\s)\/\/.*$/gm, '')).join('\n') + read('remote.html');
  ok(!/[Ll]earner|\b(this|your|a|no) deck\b/i.test(ui.replace("Error('no deck')", '')), 'one word for one thing: students, slides');
  const shout = ui.match(/['"`>][^'"`<\n]*\b[A-Z]{4,} [A-Z]{3,}[^'"`<\n]*/g) || [];
  ok(!shout.length && !/text-transform:\s*uppercase/.test(read('styles/quest-map.css') + read('styles/looks.css')), 'no shouting in capitals ' + shout);
  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  done(); process.exit(0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
