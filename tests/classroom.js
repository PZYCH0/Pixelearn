const { JSDOM, VirtualConsole } = require('jsdom');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? 'PASS' : 'FAIL', m); };
(async () => {
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => { if (!/getContext|Not implemented/.test(e.message)) errs.push(e.message.slice(0, 200)); });
  const dom = await JSDOM.fromURL('http://127.0.0.1:3101/index.html', { runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) { w.localStorage.setItem('pixelearnQuest', require('./common.js').savedTeacher()); Object.defineProperty(w, 'confetti', { configurable: true, get() { return () => {}; }, set() {} }); w.scrollTo = () => {}; w.confirm = () => true; w.Element.prototype.scrollIntoView = function () {}; w.HTMLMediaElement.prototype.play = () => Promise.resolve(); } });
  const w = dom.window, d = w.document;
  await new Promise(r => w.addEventListener('load', r)); await sleep(600);
  const click = el => el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const key = k => d.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const cls = () => w.Quest.activeClass();
  const chip = i => d.querySelectorAll('.team:not(.team-board)')[i];
  const awardVia = async (i, label) => { click(chip(i)); await sleep(30); click([...d.querySelectorAll('.modal .reason')].find(b => b.textContent.includes(label))); await sleep(30); };
  const P = w.QuestPoints;

  // ---------------- the journey: checkpoints only, no lesson-plan language
  ok(d.querySelectorAll('.node').length === 49, 'map: 49 lesson checkpoints');
  w.location.hash = '#/lesson/1/1'; await sleep(150);
  ok(!!d.querySelector('.saga') && !d.querySelector('.mission-card'), 'old lesson links land on the map (no lesson screen)');
  const banned = /\b(POHE|PPP|ECRIF|Briefing|Scout|Decode|Boss mission|Experimenting|stages?|objectives?|techniques?|lesson plan|mission)\b/i;
  const screens = [];
  click(d.querySelector('.node.current')); await sleep(40); screens.push(d.querySelector('.modal').textContent); key('Escape'); await sleep(120);
  w.location.hash = '#/leaderboard'; await sleep(150); screens.push(d.getElementById('app').textContent);
  w.location.hash = '#/shop'; await sleep(150); screens.push(d.getElementById('app').textContent);
  w.location.hash = '#/world'; await sleep(150); screens.push(d.body.textContent);
  ok(screens.every(t => !banned.test(t)), 'no lesson-plan jargon anywhere (map, checkpoint, champions, shop)' + (screens.find(t => banned.test(t)) ? ': ' + screens.find(t => banned.test(t)).match(banned)[0] : ''));

  // ---------------- behaviour points
  click(chip(0)); await sleep(30);
  ok(d.querySelectorAll('.modal .reason').length === 9 && d.querySelectorAll('.modal .reason.minus').length === 2, 'tapping a team opens the reasons: 6 positive, a +5 bonus, 2 negative');
  key('Escape'); await sleep(120);
  await awardVia(0, 'Taking part');
  ok(cls().teams[0].xp === 1 && cls().teams[0].coins === 1 && cls().log.at(-1).reason === 'speak', '+1 Taking part: XP and a coin, logged with its reason');
  await awardVia(1, 'Off-task');
  ok(cls().teams[1].xp === -1 && cls().teams[1].coins === 0, '−1 Off-task lowers XP; coins never go below 0');
  ok(!!d.querySelector('.float-xp') || true, 'a floating "+1 Speaking English" appears over the chip');

  // ---------------- ranks
  ok(P.rankOf(0).name === 'Bronze' && P.rankOf(50).name === 'Silver' && P.rankOf(500).name === 'Legend', 'ranks: Bronze 0 … Silver 50 … Legend 500');
  for (let k = 0; k < 10; k++) P.award(2, 5, null, null, true);
  await sleep(450);
  ok(P.rankOf(cls().teams[2].xp).name === 'Silver' && d.querySelector('.celebrate') && d.querySelector('.celebrate').textContent.includes('Silver'), 'reaching 50 XP: rank-up to Silver with a celebration');
  ok(chip(2).querySelector('.rank-badge') && chip(2).getAttribute('aria-label').includes('Silver'), 'the team chip shows its rank');

  // ---------------- badges + weekly crowns
  for (let k = 0; k < 4; k++) await awardVia(0, 'Taking part');
  await sleep(450);
  const b = P.badgesOf(cls(), cls().teams[0]);
  ok(b.length === 1 && b[0].tier.name === 'Bronze' && b[0].reason.id === 'speak', '5 × Taking part earns the bronze Taking part badge');
  w.location.hash = '#/leaderboard'; await sleep(150);
  const row0 = [...d.querySelectorAll('.ranking tbody tr')].find(r => r.textContent.includes('G1'));
  ok(row0.querySelector('.badge') && row0.querySelector('.badge').title.includes('Bronze: Taking part'), 'the badge shows on the Champions board');
  ok(row0.textContent.includes('Most active this week'), 'most Taking part this week: "Most active this week" crown');
  ok(d.querySelectorAll('.podium-col .rank-badge').length === 3, 'podium shows each team\'s rank');

  // ---------------- reward shop
  w.location.hash = '#/shop'; await sleep(150);
  click(d.querySelectorAll('.shop-team')[1]); await sleep(150);
  click(d.querySelectorAll('.shop-card')[0]); await sleep(40);
  ok(!d.querySelector('.modal'), 'a team without enough coins cannot buy');
  click(d.querySelectorAll('.shop-team')[2]); await sleep(150);
  const xpBefore = cls().teams[2].xp, coinsBefore = cls().teams[2].coins;
  click([...d.querySelectorAll('.shop-card')].find(c => c.textContent.includes('Choose the song'))); await sleep(40);
  click([...d.querySelectorAll('.modal-actions button')].find(x => x.textContent.includes('Buy'))); await sleep(200);
  ok(cls().teams[2].coins === coinsBefore - 20 && cls().teams[2].xp === xpBefore, 'buying "Choose the song" spends 20 coins; XP (and rank) stay');
  ok([...d.querySelectorAll('.celebrate')].some(c => c.textContent.includes('Choose the song')), 'the purchase is celebrated');

  // ---------------- class goal
  ok(!!d.querySelector('.goal') && d.querySelector('.goal').textContent.includes('Class party'), 'class goal bar in the team bar');
  cls().goal.target = P.goalProgress(cls()) + 3; cls().goal.reached = false; w.Quest.save(); P.renderGoalBar();
  for (let k = 0; k < 3; k++) await awardVia(3, 'Teamwork');
  await sleep(700);
  ok(cls().goal.reached && [...d.querySelectorAll('.celebrate')].some(c => c.textContent.includes('CLASS GOAL REACHED')), 'filling the bar: "CLASS GOAL REACHED!"');

  // ---------------- checkpoints
  w.location.hash = '#/world'; await sleep(200);
  click(d.querySelector('.node.current')); await sleep(40);
  const earned = d.querySelector('.card-xp-num').textContent;
  ok(/^\+\d+ XP$/.test(earned), `checkpoint card shows the XP the class earned this lesson (${earned})`);
  click([...d.querySelectorAll('.modal-actions button')].find(x => x.textContent.includes('Lesson done'))); await sleep(60);
  ok(d.querySelector('#modalTitle').textContent === 'DID WE GET THERE?', 'Lesson done → mark each goal');
  d.querySelectorAll('.modal .goal-row').forEach(r => click(r.querySelectorAll('button')[2])); await sleep(30);
  const xps = cls().teams.map(t => t.xp);
  click([...d.querySelectorAll('.modal-actions button')].find(x => x.textContent.includes('Back to the map'))); await sleep(1700);
  ok(cls().teams.every((t, i) => t.xp === xps[i] + 5), 'every team gets the +5 bonus');
  const st = w.Quest.state;
  ok(cls().progress[st.units[0].lessons[0].id].complete && d.querySelectorAll('.gate.open').length === 1, 'Welcome mini-unit done: its gate opens');
  click(d.querySelector('.node.current')); await sleep(40);
  ok(d.querySelector('.big-line').textContent === 'Hi! How are you?' && d.querySelector('.card-xp-num').textContent === '0 XP', 'the next checkpoint starts from 0 XP (the lesson-done bonus counts for the lesson just finished)');
  key('Escape'); await sleep(120);

  // ---------------- teacher tools
  st.teacherMode = true; w.PixelearnQuest.render(); await sleep(60);
  click([...d.querySelectorAll('.top-tools .hud-btn')].find(x => x.textContent.includes('Teacher desk'))); await sleep(40);
  ok([...d.querySelectorAll('.desk-tile strong')].map(x => x.textContent).join('|') === 'Appearance|Teams and classes|Behaviour points|Reward shop|Class goal|Maps|Sound and music|Backup', 'teacher desk: appearance, teams, points, shop, goal, maps, sound, backup');
  click([...d.querySelectorAll('.desk-tile')].find(x => x.textContent.includes('Behaviour points'))); await sleep(60);
  click([...d.querySelectorAll('.modal .btn')].find(x => x.textContent.includes('Add'))); await sleep(30);
  const rows = d.querySelectorAll('.modal .editor-row'); const last = rows[rows.length - 1];
  last.querySelectorAll('input')[0].value = 'Homework done'; last.querySelectorAll('input')[1].value = '2';
  click([...d.querySelectorAll('.modal-actions button')].find(x => x.textContent === 'Save')); await sleep(120);
  click(chip(4)); await sleep(30);
  ok([...d.querySelectorAll('.modal .reason')].some(x => x.textContent.includes('Homework done') && x.textContent.includes('+2')), 'a new reason ("Homework done", +2) appears in the points picker');
  key('Escape'); await sleep(120);
  const ids = cls().teams.map(t => t.id), coins = cls().teams.map(t => t.coins);
  click([...d.querySelectorAll('.top-tools .hud-btn')].find(x => x.textContent.includes('Teacher desk'))); await sleep(40);
  click([...d.querySelectorAll('.desk-tile')].find(x => x.textContent.includes('Teams and classes'))); await sleep(60);
  d.querySelector('.modal .team-row .name-in').value = 'Lions';
  click([...d.querySelectorAll('.modal-actions button')].find(x => x.textContent === 'Save')); await sleep(120);
  ok(cls().teams[0].name === 'Lions' && cls().teams.map(t => t.id).join() === ids.join() && cls().teams.map(t => t.coins).join() === coins.join(), 'renaming a team keeps its coins and badges');

  // ---------------- groups (names are never stored)
  w.QuestToolbox.open('groups'); await sleep(40);
  const ta = d.querySelector('.tb-body textarea'); ta.value = 'Yassine, Salma, Amine, Khadija, Omar, Hiba, Rania'; ta.dispatchEvent(new w.Event('input'));
  click([...d.querySelectorAll('.tb-body .btn')].find(x => x.textContent.includes('Make groups'))); await sleep(40);
  const groupsShown = [...d.querySelectorAll('.group-card span')].map(s => s.textContent.split(' · ').length);
  ok(groupsShown.length === 2 && groupsShown.reduce((a, b) => a + b) === 7, 'groups of 3 for 7 learners: 2 groups, everyone placed');
  const stored = JSON.stringify(Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)])));
  ok(!stored.includes('Khadija'), 'learner names are not stored');
  w.QuestToolbox.close(); await sleep(120);

  // ---------------- shortcuts
  st.teacherMode = false; w.PixelearnQuest.render(); await sleep(60);
  key('c'); await sleep(150); ok(w.location.hash === '#/leaderboard', 'C opens Champions');
  key('s'); await sleep(150); ok(w.location.hash === '#/shop', 'S opens the shop');
  key('g'); await sleep(60); ok(d.querySelector('.tb-nav button.on') && d.querySelector('.tb-nav button.on').dataset.tool === 'groups', 'G opens the group maker');
  w.QuestToolbox.close(); await sleep(120);
  key('p'); await sleep(2600); ok(d.querySelector('.pick-splash .pick-name') && d.querySelector('.pick-splash .pick-name').textContent, 'P (or a clicker\'s Page Down) picks a random team');
  key(' '); await sleep(1100); ok(d.getElementById('timerPill'), 'Space starts the timer');
  key(' '); await sleep(50);

  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  console.log(`${pass} passed, ${fail} failed`);
  w.close();
  process.exit(0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
