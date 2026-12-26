// What a new or older teacher starts with: no book, no preset level, nothing lost on upgrade.
// (The file keeps its old name: it used to check that a book loaded by itself.)
const fs = require('fs');
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
(async () => {
  let { w, d, errs, click } = await open({ fresh: true });
  const st = w.Quest.state;
  ok(st.units.length === 0 && st.maps.length === 1, 'a new teacher starts with an empty map');
  ok(!w.PIXELEARN_CURRICULA && !fs.existsSync(__dirname + '/../scripts/curricula.js'), 'no book is built into the app');
  ok((d.querySelector('#modalTitle') || {}).textContent === 'WELCOME', 'first run asks for a class and a map name');
  const inputs = d.querySelectorAll('.modal input[type=text]');
  inputs[0].value = '7B'; inputs[1].value = 'Grade 7 Science';
  click([...d.querySelectorAll('.modal-actions button')].find((b) => b.textContent === 'Start')); await sleep(300);
  ok(w.Quest.activeClass().name === '7B' && st.maps[0].name === 'Grade 7 Science', 'the teacher names both');
  ok(!!d.querySelector('.map-empty'), 'the empty map invites the first unit');
  click(d.querySelector('.map-empty button')); await sleep(200);
  ok(st.units.length === 1 && d.querySelector('#modalTitle').textContent === 'Edit unit', 'one tap adds it');
  ok(st.reasons.some((r) => r.label === 'Taking part') && !st.reasons.some((r) => /English/.test(r.label)), 'points reasons fit any subject');
  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  w.close();
  // a map saved before there were several maps
  const old = { version: 1, activeClassId: 'c', teacherMode: false, classes: [{ id: 'c', name: 'X', teams: [{ name: 'G1', emoji: '⭐', xp: 12 }], progress: { L1: { complete: true, stars: 2 } }, unlocked: [] }],
    reasons: [{ id: 'speak', label: 'Speaking English', icon: 'fa-comments', pts: 1 }],
    units: [{ id: 'u', title: 'Mine', theme: 'city', side: [{ id: 's' }], lessons: [{ id: 'L1', title: 'A', model: 'POHE', stages: [] }, { id: 'L2', title: 'B', goals: ['g'], deck: { name: 'B deck' } }] }] };
  ({ w, d } = await open({ storage: { pixelearnQuest: JSON.stringify(old) } }));
  const s2 = w.Quest.state;
  ok(s2.version === 2 && s2.maps[0].name === 'My map' && s2.classes[0].mapId === s2.maps[0].id, 'an older map becomes "My map", used by every class');
  ok(JSON.stringify(s2.units[0].lessons) === JSON.stringify([{ id: 'L1', title: 'A', goals: [] }, { id: 'L2', title: 'B', goals: ['g'], deck: { name: 'B deck' } }]), 'units, titles, goals and slides are kept');
  ok(s2.classes[0].progress.L1.complete && s2.classes[0].teams[0].xp === 12, 'progress and points are kept');
  ok(s2.reasons[0].label === 'Speaking English', 'the teacher\'s own reasons are left alone');
  const stored = JSON.parse(w.localStorage.getItem('pixelearnQuest'));
  ok(!stored.units && stored.maps.length === 1, 'each unit is saved once, inside its map');
  w.close();
  done();
  process.exit(0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
