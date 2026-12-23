const { open, sleep, suite } = require('./common.js');
const jsdomLib = require('jsdom');
class NoCurricula extends jsdomLib.ResourceLoader { fetch(url, o) { if (url.endsWith('curricula.js')) return Promise.resolve(Buffer.from('')); return super.fetch(url, o); } }
const { ok, done } = suite();
(async () => {
  let { w, d, errs, click } = await open();
  const st = w.Quest.state;
  ok(st.units.length === 7 && st.units.reduce((n, u) => n + u.lessons.length, 0) === 49, 'fresh start: Spotlight 1, 7 units, 49 lessons');
  ok([...d.querySelectorAll('.ep-num')].map(e => e.textContent.split(' · ')[0]).join('|') === 'WELCOME MINI-UNIT|UNIT 1|UNIT 2|UNIT 3|UNIT 4|UNIT 5|UNIT 6', 'banners: Welcome mini-unit, then Units 1–6');
  ok(st.units[1].lessons[0].title === 'Hi! How are you?' && Object.keys(st.units[1].lessons[0]).sort().join() === 'id,title', 'lessons are checkpoints: just a title');
  ok(d.querySelector('.gate-tag').textContent.trim() === 'Finish Welcome mini-unit', 'first gate: "Finish Welcome mini-unit"');
  const keys = new Set(w.PIXELEARN_CURRICULA.spotlight1.units.flatMap(u => u.lessons.flatMap(l => Object.keys(l))));
  ok([...keys].sort().join() === 'objectives,title', 'the bank holds titles and objectives only (no textbook content)');
  ok(errs.length === 0, 'no script errors');
  w.close();
  // an old map with lesson plans is cleaned to checkpoints, progress kept
  const old = { version: 1, activeClassId: 'c', teacherMode: false, classes: [{ id: 'c', name: 'X', teams: [{ name: 'G1', emoji: '⭐', xp: 12 }], progress: { L1: { complete: true, stars: 2 } }, unlocked: [] }],
    units: [{ id: 'u', title: 'Mine', theme: 'city', side: [{ id: 's' }], lessons: [{ id: 'L1', title: 'A', model: 'POHE', objectives: ['x'], stages: [{ stage: 'Preparation' }] }, { id: 'L2', title: 'B', stages: [] }] }] };
  ({ w, d } = await open({ storage: { pixelearnQuest: JSON.stringify(old) } }));
  const s2 = w.Quest.state;
  ok(s2.units[0].title === 'Mine' && JSON.stringify(s2.units[0].lessons) === JSON.stringify([{ id: 'L1', title: 'A' }, { id: 'L2', title: 'B' }]) && !s2.units[0].side, 'an older map keeps its units and titles; lesson plans and support quests are dropped');
  ok(s2.classes[0].progress.L1.complete && s2.classes[0].teams[0].xp === 12 && s2.classes[0].teams[0].coins === 12 && s2.reasons.length === 8, 'progress and XP are kept; teams get coins; default reasons are added');
  w.close();
  // the untouched sample map from an earlier version becomes Spotlight 1
  ({ w } = await open({ resources: new NoCurricula() }));
  const fallback = JSON.parse(w.localStorage.getItem('pixelearnQuest'));
  w.close();
  fallback.units = [{ id: 'x', title: 'Sample unit: My daily life', sample: true, theme: 'city', lessons: [{ id: 'y', title: 'Daily routines' }], side: [] }, { id: 'z', title: 'Unit 2', lessons: [], side: [] }];
  ({ w } = await open({ storage: { pixelearnQuest: JSON.stringify(fallback) } }));
  ok(w.Quest.state.units.length === 7 && w.Quest.state.migratedTo === 'spotlight1', 'the untouched demo map becomes Spotlight 1');
  w.close();
  done();
})();
