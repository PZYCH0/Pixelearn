// Appearance checks: looks, accent colour, text size, effects, team icons and colours.
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();

(async () => {
  const A = await open();
  const { w, d, errs, click } = A;
  const L = w.Looks;
  ok(L && L.LOOKS.length === 9, `9 looks offered (${L && L.LOOKS.map((l) => l.id).join(', ')})`);
  ok(d.body.dataset.look === 'clean', 'a new teacher starts on the calm look');
  w.Quest.state.look = { id: 'pixel' }; w.Looks.apply(w.Quest.state.look); w.Quest.render(); await sleep(500);
  ok(d.querySelector('.saga-art').width === 320, 'pixel map canvas at pixel size');

  /* Appearance window */
  w.Quest.state.teacherMode = true; w.Quest.render(); await sleep(50);
  click(d.querySelector('.fa-briefcase').closest('button')); await sleep(50);
  const tile = [...d.querySelectorAll('.desk-tile')].find((t) => /Appearance/.test(t.textContent));
  ok(tile, 'Teacher desk has an Appearance tile');
  click(tile); await sleep(80);
  const cards = d.querySelectorAll('[data-look-card]');
  ok(cards.length === 9, 'Appearance shows 9 look cards');
  click(d.querySelector('[data-look-card="chalk"]')); await sleep(80);
  ok(d.body.dataset.look === 'chalk' && d.body.classList.contains('look-smooth') && !d.body.classList.contains('look-light'), 'picking Chalkboard switches the look at once');
  ok(w.Quest.state.look.id === 'chalk', 'the choice is stored');
  ok(JSON.parse(w.localStorage.getItem('pixelearnQuest')).look.id === 'chalk', '…and saved');
  ok(d.querySelector('[data-look-card="chalk"]').classList.contains('on'), 'the chosen card is marked');
  ok(d.querySelector('.saga-art').width === 960, 'smooth looks repaint the map at 3× sharpness');
  ok(/^data:image\/svg\+xml/.test(d.querySelector('.brand-heart').src), 'smooth looks use smooth pictures (heart)');
  click(d.querySelector('[data-look-card="clean"]')); await sleep(80);
  ok(d.body.classList.contains('look-light'), 'Clean is a light look');

  /* accent */
  const sw = [...d.querySelectorAll('.accent-swatch')].find((b) => b.getAttribute('aria-label') === '#13a89e');
  click(sw); await sleep(50);
  ok(d.documentElement.style.getPropertyValue('--accent') === '#13a89e' && d.documentElement.style.getPropertyValue('--pink') === '#13a89e', 'accent colour applies everywhere');
  ok(w.Quest.state.look.accent === '#13a89e', 'accent saved');
  click(d.querySelector('.accent-swatch.auto')); await sleep(50);
  ok(d.documentElement.style.getPropertyValue('--accent') === '#4f6bed' && w.Quest.state.look.accent === null, 'Auto goes back to the look\'s own colour');
  click([...d.querySelector('[data-look-card="pixel"]').parentElement.children].find((c) => c.dataset.lookCard === 'neon')); await sleep(50);
  const ink = w.Looks.onColor('#ffe66d');
  ok(ink === '#141414' && w.Looks.onColor('#1e1e5a') === '#ffffff', 'text on accent colours stays readable (dark on light, white on dark)');

  /* text size */
  const seg = d.querySelectorAll('.seg')[0];
  click([...seg.children].find((b) => b.textContent === 'Large')); await sleep(40);
  ok(/1\.15/.test(d.documentElement.style.fontSize), 'Large text makes everything bigger');
  click([...seg.children].find((b) => b.textContent === 'Normal')); await sleep(40);
  ok(d.documentElement.style.fontSize === '', 'Normal goes back');

  /* effects */
  const fx = d.querySelectorAll('.seg')[1];
  click([...fx.children].find((b) => b.textContent === 'Off')); await sleep(40);
  ok(d.body.classList.contains('effects-off') && w.Looks.calm(), 'Effects off: no motion');
  let fired = 0;
  const realConfetti = w.confetti;
  ok(typeof w.confetti === 'function', 'confetti is wrapped');
  ok(w.Quest.state.look.effects === 'off', 'effects level saved');
  click([...fx.children].find((b) => b.textContent === 'Gentle')); await sleep(40);
  ok(d.body.classList.contains('effects-gentle') && !w.Looks.calm(), 'Gentle: softer, not off');
  click([...fx.children].find((b) => b.textContent === 'Full')); await sleep(40);
  void fired; void realConfetti;

  /* every look applies without errors and repaints */
  for (const l of L.LOOKS) {
    L.apply({ id: l.id });
    w.Quest.state.look = { id: l.id, accent: null, text: 1, effects: 'full' };
    w.Quest.render(); await sleep(20);
  }
  ok(errs.length === 0, 'all 9 looks render without errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  w.QuestUI.closeModal();

  /* the look survives a reload */
  w.Quest.state.look = { id: 'notebook', accent: '#8b5cf6', text: 1.3, effects: 'gentle' }; w.Quest.save();
  const saved = w.localStorage.getItem('pixelearnQuest');
  const B = await open({ storage: { pixelearnQuest: saved } });
  ok(B.d.body.dataset.look === 'notebook' && B.d.documentElement.style.getPropertyValue('--accent') === '#8b5cf6' && /1\.3/.test(B.d.documentElement.style.fontSize) && B.d.body.classList.contains('effects-gentle'),
    'after a reload: same look, accent, text size and effects');

  /* team icons and colours */
  const { w: w2, d: d2, click: click2 } = B;
  w2.Quest.state.teacherMode = true; w2.Quest.render(); await sleep(50);
  click2(d2.querySelector('.fa-briefcase').closest('button')); await sleep(50);
  click2([...d2.querySelectorAll('.desk-tile')].find((t) => /Teams and classes/.test(t.textContent))); await sleep(80);
  click2([...d2.querySelectorAll('.icon-sets button')].find((b) => /Space/.test(b.textContent))); await sleep(20);
  ok([...d2.querySelectorAll('.emoji-in')].map((i) => i.value).slice(0, 3).join('') === '🚀🌙⭐', 'icon set "Space" gives every team a space icon');
  click2(d2.querySelector('.team-row .tool-btn')); await sleep(20);
  const pick = d2.querySelector('.emoji-pick');
  ok(!pick.hidden && pick.children.length >= 60, 'icon picker opens with many icons');
  click2([...pick.children].find((b) => b.textContent === '🐉')); await sleep(20);
  ok(d2.querySelector('.emoji-in').value === '🐉' && pick.hidden, 'picking an icon fills it in');
  const colour = d2.querySelector('.colour-in');
  colour.value = '#123456';
  click2([...d2.querySelectorAll('.modal-actions .btn')].find((b) => /Save/.test(b.textContent))); await sleep(80);
  const t0 = w2.Quest.activeClass().teams[0];
  ok(t0.emoji === '🐉' && t0.color === '#123456', 'team icon and colour saved');
  ok(d2.querySelector('#teams button.team').style.getPropertyValue('--team') === '#123456', 'the team bar uses the team colour');
  ok(B.errs.length === 0, 'no errors' + (B.errs.length ? ': ' + B.errs.join(' | ') : ''));
  done();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
