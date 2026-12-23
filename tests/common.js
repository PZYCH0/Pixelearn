// Shared test helpers: open the app in jsdom with confetti stubbed (it cannot draw there).
const { JSDOM, VirtualConsole } = require('jsdom');
const sleep = ms => new Promise(r => setTimeout(r, ms));
function suite() {
  let pass = 0, fail = 0;
  const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m); };
  const done = () => { console.log(`${pass} passed, ${fail} failed`); };
  return { ok, done };
}
async function open(opts = {}) {
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => { if (!/getContext|Not implemented/.test(e.message)) errs.push(e.message.slice(0, 200)); });
  const dom = await JSDOM.fromURL(opts.url || 'http://127.0.0.1:3101/index.html', { runScripts: 'dangerously', resources: opts.resources || 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w, 'confetti', { configurable: true, get() { return () => {}; }, set() {} });
      w.scrollTo = () => {}; w.confirm = () => true; w.Element.prototype.scrollIntoView = function () {};
      w.HTMLMediaElement.prototype.play = () => Promise.resolve();
      if (opts.storage) for (const [k, v] of Object.entries(opts.storage)) w.localStorage.setItem(k, v);
      if (opts.before) opts.before(w);
    } });
  const w = dom.window, d = w.document;
  await new Promise(r => w.addEventListener('load', r)); await sleep(opts.wait || 600);
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const key = (k, target) => (target || d.body).dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  return { w, d, errs, click, key };
}
module.exports = { open, sleep, suite };
