// Several classes, several maps, map files, and "Which class?".
const { open, sleep, suite, savedTeacher } = require('./common.js');
const { ok, done } = suite();
(async () => {
  const one = await open();
  ok(!one.d.querySelector('.modal'), 'one class: no "Which class?" question');
  one.w.close();

  const s = JSON.parse(savedTeacher());
  s.classes.push({ id: 'c2', name: '8A', teams: [{ name: 'G1', emoji: '⭐', xp: 0 }], progress: { 'l0-0': { complete: true, stars: 3 } }, unlocked: [] });
  const { w, d, errs, click, key } = await open({ storage: { pixelearnQuest: JSON.stringify(s) } });
  const st = () => w.Quest.state;
  const button = (text) => [...d.querySelectorAll('.modal button')].find((b) => b.textContent.includes(text));
  const title = () => (d.querySelector('#modalTitle') || {}).textContent;

  ok(title() === 'Which class?', 'two classes: the app asks which one');
  const cards = [...d.querySelectorAll('.class-card')];
  ok(cards.length === 2 && /Welcome to English/.test(cards[0].textContent) && /Hi! How are you\?/.test(cards[1].textContent), 'each class shows its next lesson');
  click(cards[1]); await sleep(300);
  ok(w.Quest.activeClass().name === '8A' && !d.querySelector('.modal'), 'one tap picks the class');
  ok(w.sessionStorage.getItem('pixelearnClassChosen') === '1', 'a reload does not ask again');

  /* a new class on a new, empty map */
  w.Quest.openNewClass(); await sleep(60);
  // jsdom cannot paint: this guards the rule that keeps a hidden field hidden
  const css = require('fs').readFileSync(__dirname + '/../styles/quest-map.css', 'utf8');
  ok(/\n\[hidden\]\s*\{\s*display:\s*none !important/.test(css), 'the new map\'s name box stays hidden until "New empty map" is chosen');
  d.querySelector('.modal input.class-name').value = 'Club';
  const sel = d.querySelector('.modal select'); sel.value = 'new'; sel.dispatchEvent(new w.Event('change', { bubbles: true }));
  d.querySelector('.modal input.map-name').value = 'Chess club';
  click(button('Add class')); await sleep(300);
  ok(w.Quest.activeClass().name === 'Club' && st().units.length === 0 && st().maps.length === 2, 'the new class follows its own empty map');
  w.Quest.switchClass('c1'); await sleep(300);
  ok(st().units.length === 7 && d.querySelectorAll('.node').length === 49, 'switching back shows the first map');

  /* map files */
  const file = w.Quest.mapFile(st().maps[0].id);
  ok(file.pixelearnMap === 1 && file.units.length === 7 && !JSON.stringify(file).includes('progress') && !('id' in file.units[0]), 'a map file holds units, lessons and goals only');
  ok(w.Quest.addMapFile({ nothing: true }) === null && st().maps.length === 2, 'a wrong file is refused');
  const added = w.Quest.addMapFile(Object.assign({}, file, { name: 'Copy' }));
  ok(added && added.units.length === 7 && added.units[0].lessons[0].id !== st().maps[0].units[0].lessons[0].id && added.units[1].lessons[0].goals.length === 4, 'opening a map file adds a new map');

  /* two classes on one map share lessons, not progress */
  ok(st().classes[1].mapId === st().classes[0].mapId && st().classes[1].progress['l0-0'].complete && !st().classes[0].progress['l0-0'], 'same map, separate progress');
  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  done();
  process.exit(0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
