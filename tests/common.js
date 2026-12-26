// Shared test helpers: open the app in jsdom with confetti stubbed (it cannot draw there).
const { JSDOM, VirtualConsole } = require('jsdom');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function suite() {
  let pass = 0, fail = 0;
  const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m); };
  const done = () => { console.log(`${pass} passed, ${fail} failed`); };
  return { ok, done };
}
// A teacher who already has a map: most checks need lessons to work with.
function savedTeacher() {
  const map = require('./fixtures/sample-map.json');
  const units = map.units.map((u, i) => ({ id: 'u' + i, label: u.label, title: u.title, theme: u.theme,
    lessons: u.lessons.map((l, j) => ({ id: `l${i}-${j}`, title: l.title, goals: l.goals })) }));
  const teams = [['G1', '🦁'], ['G2', '🐯'], ['G3', '🐻'], ['G4', '🐱'], ['G5', '🐸'], ['G6', '🦊']].map(([name, emoji]) => ({ name, emoji, xp: 0 }));
  return JSON.stringify({ version: 1, look: { id: 'clean' }, units, teacherMode: false, activeClassId: 'c1', classes: [{ id: 'c1', name: 'My class', teams, progress: {}, unlocked: [] }] });
}
async function open(opts = {}) {
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => { if (!/getContext|Not implemented/.test(e.message)) errs.push(e.message.slice(0, 200)); });
  const dom = await JSDOM.fromURL(opts.url || 'http://127.0.0.1:3101/index.html#/world', { runScripts: 'dangerously', resources: opts.resources || 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w, 'confetti', { configurable: true, get() { return () => {}; }, set() {} });
      w.scrollTo = () => {}; w.confirm = () => true; w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      if (!opts.fresh && !(opts.storage && opts.storage.pixelearnQuest)) w.localStorage.setItem('pixelearnQuest', savedTeacher());
      if (opts.storage) for (const [k, v] of Object.entries(opts.storage)) w.localStorage.setItem(k, v);
      if (opts.before) opts.before(w);
    } });
  const w = dom.window, d = w.document;
  await new Promise(r => w.addEventListener('load', r)); await sleep(opts.wait || 600);
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const key = (k, target) => (target || d.body).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { w, d, errs, click, key };
}
module.exports = { open, sleep, suite, savedTeacher };
