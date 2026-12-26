// The lesson loop: checkpoint → goals → its own PowerPoint → "Did we get there?" → map.
const fs = require('fs');
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
const b = fs.readFileSync(__dirname + '/fixtures/features.pptx');
const deck = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

// jsdom has no IndexedDB: a small in-memory one, enough for the deck store.
const files = new Map();
function fakeDB() {
  const later = (req, value) => { setTimeout(() => { req.result = value; req.onsuccess && req.onsuccess(); }, 0); return req; };
  const db = {
    createObjectStore() {},
    transaction() {
      const tx = { objectStore: () => ({
        put: (v, k) => { files.set(k, v); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return {}; },
        delete: (k) => { files.delete(k); setTimeout(() => tx.oncomplete && tx.oncomplete(), 0); return {}; },
        get: (k) => later({}, files.get(k)),
      }) };
      return tx;
    },
  };
  return { open: () => later({}, db) };
}
const before = (w) => {
  w.indexedDB = fakeDB();
  w.DecompressionStream = DecompressionStream; w.ReadableStream = ReadableStream; w.TextDecoder = TextDecoder;
  w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {};
  if (!w.Blob.prototype.arrayBuffer) w.Blob.prototype.arrayBuffer = function () {
    return new Promise((res) => { const fr = new w.FileReader(); fr.onload = () => res(fr.result); fr.readAsArrayBuffer(this); });
  };
};

(async () => {
  const { w, d, errs, click, key } = await open({ before });
  const st = () => w.Quest.state;
  const cls = () => w.Quest.activeClass();
  const lessonAt = (u, l) => st().units[u].lessons[l];
  const button = (text) => [...d.querySelectorAll('.modal button')].find((x) => x.textContent.includes(text));
  // opening a deck takes longer on a busy machine: wait for it, not for a fixed time
  const presented = async () => { for (let i = 0; i < 100 && !(d.body.classList.contains('presenting') && d.querySelector('.slides-count')); i++) await sleep(50); await sleep(100); };
  const title = () => (d.querySelector('#modalTitle') || {}).textContent;
  const count = () => (d.querySelector('.slides-count') || {}).textContent;
  const openNode = async () => { w.location.hash = '#/world'; await sleep(200); click(d.querySelector('.node.current')); await sleep(60); };
  const mark = async (values) => {
    const rows = d.querySelectorAll('.modal .goal-row');
    rows.forEach((r, i) => click(r.querySelectorAll('button')[values[i]]));
    await sleep(30);
  };

  await openNode();
  ok(d.querySelectorAll('.modal .goal-list li').length === 4, 'checkpoint card lists the lesson\'s goals');
  ok(!button('Start') && !!button('Add PowerPoint'), 'no slides yet: "Add PowerPoint", no Start');

  const first = lessonAt(0, 0);
  await w.Quest.attachSlides(first.id, new w.File([new Uint8Array([1, 2, 3])], 'notes.txt'));
  ok(!first.deck && !files.has('lesson:' + first.id), 'a wrong file is not attached');
  await w.Quest.attachSlides(first.id, new w.File([new Uint8Array(deck)], 'Welcome.pptx'));
  await sleep(60);
  ok(first.deck && first.deck.name === 'Welcome' && files.has('lesson:' + first.id), 'the PowerPoint is kept with its lesson');
  ok(!!button('Start') && /Welcome/.test(d.querySelector('.modal .lesson-deck').textContent), 'the card now shows the file and Start');
  key('Escape'); await sleep(120);
  ok(!!d.querySelector('.node.has-slides'), 'the map shows which checkpoints have slides');

  await openNode();
  click(button('Start')); await presented();
  ok(w.location.hash === '#/slides' && d.body.classList.contains('presenting'), 'Start presents the lesson');
  ok(d.querySelectorAll('.goals-cover li').length === 4, 'the goals come first');
  key('ArrowRight'); await sleep(60);
  ok(!d.querySelector('.goals-cover') && d.querySelector('.slides-stage .pxs-slide') && /^1 \//.test(count()), 'next: slide 1');
  w.QuestSlides.go(w.QuestSlides.deck.slides.length - 1); await sleep(60);
  for (let i = 0; i < 12 && !d.querySelector('.modal'); i++) { key('ArrowRight'); await sleep(40); }
  ok(title() === 'Did we get there?', 'after the last slide: "Did we get there?"');
  w.QuestSlides.next(); await sleep(60);
  ok(d.querySelectorAll('.modal').length === 1, 'pressing next again does not stack a second window');
  const save = () => button('Back to the map');
  ok(save().disabled, 'cannot finish before every goal is marked');
  await mark([2, 2, 1, 1]);
  ok(!save().disabled, 'all marked: can finish');
  const xp = cls().teams.map((t) => t.xp);
  click(save()); await sleep(500);
  const p = cls().progress[first.id];
  ok(p && p.complete && p.stars === 2, `stars come from the marks (${p && p.stars})`);
  ok(p && p.marks.length === 4 && p.marks[0].mark === 2 && p.marks[0].goal === first.goals[0], 'each goal\'s mark is remembered');
  ok(cls().teams.every((t, i) => t.xp === xp[i] + 5), 'the class bonus still applies');
  ok(w.location.hash.startsWith('#/unit/') && !d.body.classList.contains('presenting'), 'and we are back on the map');

  // a second class starts from its own place, with the same file
  st().classes.push({ id: 'b', name: '1AC2', mapId: cls().mapId, teams: [{ name: 'G1', emoji: '⭐', xp: 0 }], progress: {}, unlocked: [] });
  w.QuestPoints.ensure(st()); st().activeClassId = 'b'; w.Quest.save(); w.Quest.render(); await sleep(150);
  await openNode();
  ok(!!button('Start') && !cls().progress[first.id], 'another class: same slides, its own progress');
  click(d.querySelector('.modal input[type=checkbox]')); click(button('Start')); await presented();
  ok(!d.querySelector('.goals-cover') && !!d.querySelector('.pxs-slide'), '"Show the goals first" can be switched off');
  ok(!!d.querySelector('.slides-finish'), 'the slide bar can finish a lesson early');
  click(d.querySelector('.slides-finish')); await sleep(60);
  ok(title() === 'Did we get there?', '…with the same check');
  key('Escape'); await sleep(120);
  ok(!cls().progress[first.id], 'closing the check records nothing');

  // a deck opened by hand belongs to no lesson
  await w.QuestSlides.openFile(new w.File([new Uint8Array(deck)], 'Other.pptx'));
  await sleep(300);
  ok(!d.querySelector('.slides-finish'), 'a deck opened by hand has no lesson to finish');

  // a lesson without goals keeps the three stars
  w.location.hash = '#/world'; await sleep(200);
  lessonAt(0, 0).goals = []; w.Quest.save(); w.Quest.render(); await sleep(100);
  await openNode(); click(button('Lesson done')); await sleep(60);
  ok(title() === 'Lesson complete!' && !!d.querySelector('.star-pick'), 'no goals: the teacher picks the stars, as before');
  key('Escape'); await sleep(120);

  await openNode(); click(button('Remove')); await sleep(80);
  ok(!first.deck && !files.has('lesson:' + first.id) && !button('Start'), 'the slides can be removed from a lesson');
  key('Escape'); await sleep(120);

  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  done();
  process.exit(0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
