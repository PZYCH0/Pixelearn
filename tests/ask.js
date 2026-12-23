// Ask the class, quiet minus points, calm start, team colours, most improved, hide scores.
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();

(async () => {
  const P = await open();
  const { w, d } = P;
  const Q = w.Quest, A = w.ClassAsk;
  ok(d.body.dataset.look === 'clean', 'a new teacher starts on the calm look');
  const colours = [...d.querySelectorAll('#teams button.team')].map((b) => b.style.getPropertyValue('--team').toUpperCase());
  ok(colours[0] === '#E69F00' && colours[1] === '#56B4E9' && new Set(colours).size === 6, 'colour-blind-safe team colours');

  A.configure({ think: 3, size: 4 });
  A.ask();
  ok(d.querySelector('.ask-think') && !d.querySelector('.ask-number'), 'Ask gives thinking time first');
  A.ask();
  ok(/number [1-4]$/.test(d.querySelector('.ask-number').textContent), 'a second tap draws a team and a number');
  A.close(); A.configure({ think: 0 });
  const teams = [A.state().result.index], nums = {};
  for (let k = 1; k < 24; k++) { A.ask(); const r = A.state().result; teams.push(r.index); (nums[r.index] = nums[r.index] || []).push(r.number); }
  ok(new Set(teams.slice(0, 6)).size === 6 && new Set(teams.slice(6, 12)).size === 6, 'every team gets a turn before any repeats');
  ok(Object.values(nums).every((l) => new Set(l.slice(-3)).size === 3), 'numbers inside a team do not repeat straight away');
  ok(!/number|result/.test(w.localStorage.getItem('pixelearnAsk')) && A.state().notAsked.length === 0, 'nothing drawn is saved');
  A.close();

  const played = [];
  const sfx = () => w.QuestAudio && w.QuestAudio.state();
  const chip = () => d.querySelectorAll('#teams button.team')[0];
  w.QuestPoints.award(0, 3, null, chip()); await sleep(50);
  const floats = d.querySelectorAll('.float-xp').length;
  d.querySelectorAll('.float-xp').forEach((e) => e.remove());
  w.QuestPoints.award(0, -1, null, chip()); await sleep(50);
  ok(floats === 1 && !d.querySelector('.float-xp') && !d.querySelector('#teams .dip'), 'a minus point shows nothing to the class');
  ok(Q.activeClass().teams[0].xp === 2, '…but it still counts');

  const log = Q.activeClass().log, t = Q.activeClass().teams, day = 86400000;
  log.push({ t: Date.now() - 10 * day, team: t[1].id, reason: null, pts: 1 });
  w.QuestPoints.award(1, 6, null, null, true);
  w.location.hash = '#/leaderboard'; await sleep(400);
  ok(d.querySelector('.most-improved') && d.querySelector('.most-improved').textContent.includes(t[1].name), 'Champions shows the most improved team');
  d.querySelector('.hide-scores-btn').click(); await sleep(400);
  ok(d.body.classList.contains('hide-scores') && !d.querySelector('.podium') && !d.querySelector('.ranking') && !d.querySelector('.most-improved'), 'Hide scores removes the ranking');
  ok(Q.state.hideScores === true, '…and is remembered');
  d.querySelector('.hide-scores-btn').click(); await sleep(400);
  ok(d.querySelector('.podium') && !d.body.classList.contains('hide-scores'), '…and comes back');

  const saved = JSON.parse(w.localStorage.getItem('pixelearnQuest'));
  delete saved.look;
  const B = await open({ storage: { pixelearnQuest: JSON.stringify(saved) } });
  ok(B.d.body.dataset.look === 'pixel', 'a teacher who was already using pixel keeps it');
  ok(!P.errs.length && !B.errs.length, 'no errors ' + P.errs.concat(B.errs).join(' | '));
  done(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
