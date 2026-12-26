// Step 4 checks: phone remote end to end (server.py + projector page + phone page).
// Run with: node --experimental-eventsource remote.js
const fs = require('fs');
const { execSync } = require('child_process');
const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
const S = __dirname;
const IP = execSync("hostname -I | awk '{print $1}'").toString().trim();
const toAB = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const lesson = toAB(fs.readFileSync(S + '/fixtures/private/lesson5.pptx'));

// jsdom has no fetch/EventSource: lend Node's, resolving relative URLs against the page
function lend(w) {
  w.DecompressionStream = DecompressionStream; w.ReadableStream = ReadableStream; w.TextDecoder = TextDecoder;
  w.URL.createObjectURL = () => 'blob:test'; w.URL.revokeObjectURL = () => {};
  if (!w.Blob.prototype.arrayBuffer) w.Blob.prototype.arrayBuffer = function () {
    return new Promise((res) => { const fr = new w.FileReader(); fr.onload = () => res(fr.result); fr.readAsArrayBuffer(this); });
  };
  w.fetch = (u, o) => {
    if (o && o.body && typeof o.body !== 'string' && o.body.byteLength !== undefined) o = Object.assign({}, o, { body: Buffer.from(new Uint8Array(o.body)) });
    return fetch(new URL(u, w.location.href), o).then(async (r) => {
      const buf = await r.arrayBuffer();
      const text = Buffer.from(buf).toString();
      return { ok: r.ok, status: r.status, json: async () => JSON.parse(text), text: async () => text, arrayBuffer: async () => buf };
    });
  };
  const ES = EventSource;
  w.EventSource = class extends ES { constructor(u) { super(new URL(u, w.location.href).href); } };
  w.EventSource.CLOSED = 2;
  w.__buzz = 0; w.navigator.vibrate = () => { w.__buzz++; return true; };
  w.__plays = 0;
  w.HTMLMediaElement.prototype.play = function () { w.__plays++; this._on = true; return Promise.resolve(); };
  w.HTMLMediaElement.prototype.pause = function () { this._on = false; };
  Object.defineProperty(w.HTMLMediaElement.prototype, 'paused', { configurable: true, get() { return !this._on; } });
}
const until = async (fn, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50); } return false; };

(async () => {
  await fetch('http://127.0.0.1:3100/api/pair/forget', { method: 'POST' });
  const P = await open({ url: 'http://127.0.0.1:3100/index.html#/world', before: lend, wait: 800 });
  const pw = P.w, pd = P.d;
  ok(await until(() => pw.QuestRemote.available), 'projector finds the Pixelearn server');
  pw.location.hash = '#/slides'; await sleep(300);
  await pw.QuestSlides.openFile(new pw.File([new Uint8Array(lesson)], 'Lesson 5.pptx'));
  await sleep(200); await pw.QuestSlides.whenIdle(); await sleep(200);
  ok(await until(() => pd.querySelector('.pair-overlay .qr-img')), 'first time presenting: the QR code shows by itself');
  const url = pd.querySelector('.pair-url').textContent;
  ok(url.startsWith(`http://${IP}:3100/remote?pair=`), 'QR points to this laptop on the Wi-Fi: ' + url.replace(/pair=.*/, 'pair=…'));

  /* the phone scans */
  const F = await open({ url, before: lend, wait: 800 });
  const fw = F.w, fd = F.d;
  const $ = (id) => fd.getElementById(id);
  ok(await until(() => fw.localStorage.getItem('pixelearnRemoteToken')), 'phone pairs and keeps a token');
  ok(!/pair=/.test(fw.location.href), 'the spent code is removed from the phone\'s address bar');
  ok(await until(() => $('slideNum').textContent === '1 / 14'), 'phone shows the slide number: ' + $('slideNum').textContent);
  ok(await until(() => !pd.querySelector('.pair-overlay')), 'QR code closes on the projector once the phone is in');
  ok(await until(() => pw.QuestRemote.connected === 1), 'projector counts 1 phone');
  ok(/Connected/.test($('status').textContent) && $('teams').children.length === 6, 'phone: connected, 6 teams to give points');

  /* a student photographs the QR and tries later */
  const X = await open({ url, before: lend, wait: 800 });
  ok(await until(() => !X.d.getElementById('pairBox').hidden), 'a second phone with the same code is refused');
  ok(/already used|expired/.test(X.d.getElementById('pairMsg').textContent), 'and is told why');
  const bad = await fetch(`http://${IP}:3100/api/send?t=madeup`, { method: 'POST', body: '{"cmd":"next"}' });
  ok(bad.status === 401, 'commands without a real token are refused');
  X.w.close();

  const P2 = P; void P2;
  /* the deck reaches the phone: preview, next slide, notes */
  ok(await until(() => fw.PixelearnRemote.deck && fd.querySelector('#preview .pxs-slide'), 8000), 'phone gets the deck and draws the current slide');
  ok(fd.querySelector('#nextThumb .pxs-slide'), 'phone shows the next slide');
  ok(/Table manners/.test(fd.querySelector('#preview').textContent), 'preview is slide 1 (Table manners)');

  /* jump to any slide */
  F.click($('jump'));
  ok(await until(() => fd.querySelectorAll('.r-thumb').length === 14), 'All slides: 14 thumbnails');
  F.click(fd.querySelectorAll('.r-thumb')[5]);
  ok(await until(() => pw.QuestSlides.index === 5), 'tap thumbnail 6: the projector jumps to slide 6');
  ok(await until(() => $('slideNum').textContent === '6 / 14' && /Reveal \(9\)/.test($('nextLabel').textContent)), 'phone: slide 6, 9 to reveal');
  ok(await until(() => /Listen and circle/.test(fd.querySelector('#preview').textContent)), 'preview follows to slide 6');
  const hidden = (id) => pd.querySelector(`.slides-stage .pxs-shape[data-id="${id}"]`).style.visibility === 'hidden';
  F.click($('next'));
  ok(await until(() => !hidden('48')), 'NEXT reveals the first answer on the projector');
  ok(await until(() => !$('audio').disabled), 'audio button active on a slide with audio');
  F.click($('audio'));
  ok(await until(() => pw.__plays === 1), 'AUDIO plays on the laptop');

  /* attention */
  fw.PixelearnRemote.send('laser', { x: 0.5, y: 0.5 });
  ok(await until(() => pd.querySelector('.laser-dot.on')), 'laser: the red dot appears on the projector');
  fw.PixelearnRemote.send('laser', { off: true });
  ok(await until(() => !pd.querySelector('.laser-dot.on')), 'lift the finger: the dot goes');
  F.click($('laser'));
  ok($('preview').classList.contains('laser') && !$('laserBadge').hidden, 'Laser button turns the preview into a pointer pad');
  F.click($('laser'));
  F.click($('black'));
  ok(await until(() => pd.querySelector('.attention-overlay.black')), 'BLACK SCREEN blanks the projector');
  ok(await until(() => $('black').classList.contains('on')), 'phone shows black screen is on');
  F.click($('black'));
  ok(await until(() => !pd.querySelector('.attention-overlay')), 'tap again: the slide is back');
  F.click($('eyes'));
  ok(await until(() => pd.querySelector('.attention-overlay.eyes') && /Eyes on me/.test(pd.querySelector('.attention-overlay').textContent)), 'EYES ON ME fills the projector');
  F.click($('eyes'));
  ok(await until(() => !pd.querySelector('.attention-overlay')), '…and goes away');
  F.click($('msgBtn'));
  fd.getElementById('msgText').value = 'Open your books at page 23';
  F.click([...fd.querySelectorAll('#sheetBody .r-btn')].find((b) => /Show/.test(b.textContent)));
  ok(await until(() => pd.querySelector('.board-overlay') && /page 23/.test(pd.querySelector('.board-text').textContent)), 'MESSAGE shows big on the projector');
  ok(await until(() => $('msgBtn').classList.contains('on')), 'phone knows a message is up');
  F.click($('msgBtn'));
  ok(await until(() => !pd.querySelector('.board-overlay')), 'tap Message again: cleared');

  /* faster points */
  F.click(fd.querySelector('[data-tab="class"]'));
  ok(!$('tab-class').hidden && $('tab-slides').hidden, 'Class tab opens');
  const xp = () => pw.Quest.activeClass().teams.map((t) => t.xp);
  const before = xp();
  F.click($('teams').children[1]);
  ok(await until(() => xp()[1] === before[1] + 1), 'tap a team: +1 straight away');
  const tb = $('teams').children[2];
  tb.dispatchEvent(new fw.Event('pointerdown', { bubbles: true }));
  await sleep(600);
  ok(!$('sheet').hidden && /Helping/.test($('sheetBody').textContent), 'hold a team: the reasons come up');
  F.click([...fd.querySelectorAll('#sheetBody button')].find((b) => /Helping/.test(b.textContent)));
  ok(await until(() => xp()[2] === before[2] + 2), 'Helping others: +2');
  F.click($('undo'));
  ok(await until(() => xp()[2] === before[2]), 'UNDO takes the +2 back');
  ok(await until(() => /Undo|−2/.test($('result').textContent) || /−2/.test($('result').textContent)), 'phone confirms what was undone: ' + $('result').textContent.trim());
  const b2 = xp();
  F.click($('allPlus'));
  ok(await until(() => xp().every((v, i) => v === b2[i] + 1)), '+1 EVERYONE');
  const lessonBefore = pw.Quest.currentLesson();
  ok(await until(() => $('lessonTitle').textContent.includes(lessonBefore.lesson.title)), 'phone shows the lesson on the map: ' + $('lessonTitle').textContent);
  F.click($('lessonDone'));
  fd.querySelectorAll('#sheetBody .goal-row').forEach((r) => F.click(r.querySelectorAll('button')[1]));  // all "Almost"
  const b3 = xp();
  F.click([...fd.querySelectorAll('#sheetBody button')].find((b) => /Finish/.test(b.textContent)));
  ok(await until(() => { const p = pw.Quest.activeClass().progress[lessonBefore.lesson.id]; return p && p.complete && p.stars === 2; }), 'LESSON DONE from the phone: every goal "Almost" gives 2 stars');
  ok(xp().every((v, i) => v === b3[i] + 5), '…and +5 for every team');
  ok(await until(() => !$('lessonTitle').textContent.includes(lessonBefore.lesson.title)), 'phone moves on to the next lesson');
  ok(pw.location.hash.startsWith('#/slides'), 'the projector stays on the slides');

  /* a lesson with its own slides, started and finished from the phone */
  const attach = pw.Quest.currentLesson();
  ok($('lessonStart').hidden, 'no Start on the phone while the lesson has no slides');
  await pw.Quest.attachSlides(attach.lesson.id, new pw.File([new Uint8Array(lesson)], 'Lesson.pptx'));
  attach.lesson.deck = attach.lesson.deck || { name: 'Lesson' };   // jsdom keeps no files; the card only needs the name
  ok(await until(() => !$('lessonStart').hidden), 'the phone offers to start the lesson');
  // jsdom has no IndexedDB, so hand the projector the deck it would have read back
  const openLesson = pw.QuestSlides.openLesson;
  let asked = null;
  pw.QuestSlides.openLesson = async (id, goals) => { asked = { id, goals }; return true; };
  F.click($('lessonStart'));
  ok(await until(() => asked && asked.id === attach.lesson.id && asked.goals), 'Start on the phone opens that lesson, goals first');
  pw.QuestSlides.openLesson = openLesson;
  attach.lesson.goals = ['Greetings', 'Names'];
  ok(await until(() => { F.click($('lessonDone')); return fd.querySelectorAll('#sheetBody .goal-row').length === 2; }), 'the phone lists the goals to mark');
  const finishBtn = () => [...fd.querySelectorAll('#sheetBody button')].find((b) => /Finish/.test(b.textContent));
  ok(finishBtn().disabled, 'phone: every goal must be marked first');
  fd.querySelectorAll('#sheetBody .goal-row').forEach((r) => F.click(r.querySelectorAll('button')[2]));
  F.click(finishBtn());
  ok(await until(() => { const p = pw.Quest.activeClass().progress[attach.lesson.id]; return p && p.complete && p.stars === 3 && p.marks.length === 2; }), 'marked from the phone: stars and marks are saved');
  F.click(fd.querySelector('[data-route="leaderboard"]'));
  ok(await until(() => pw.location.hash === '#/leaderboard'), 'CHAMPIONS opens on the projector');
  ok(await until(() => /Back to slides/.test($('nextLabel').textContent)), 'phone NEXT becomes "Back to slides"');
  F.click($('next'));
  ok(await until(() => pw.location.hash.startsWith('#/slides') && pw.QuestSlides.index === 5), '…and takes the class back to the same slide');

  /* tools */
  F.click(fd.querySelector('[data-tab="tools"]'));
  F.click([...$('timerPresets').children].find((b) => b.textContent === '3 min'));
  ok(await until(() => pw.QuestToolbox.timerState().running && pw.QuestToolbox.timerState().total === 180), '3 min: the countdown runs on the projector');
  F.click($('timerPlus'));
  ok(await until(() => pw.QuestToolbox.timerState().remaining > 200), '+1 MINUTE');
  ok(await until(() => /^[34]:\d\d$/.test($('timeBig').textContent)), 'phone shows the big countdown: ' + $('timeBig').textContent);
  pw.QuestToolbox._setRemaining(1);
  ok(await until(() => /Time is up/.test($('result').textContent), 5000), 'time up: the phone says so');
  ok(fw.__buzz > 0, '…and vibrates');
  F.click($('pick'));
  ok(await until(() => !$('result').hidden && /G\d|[A-Z]/.test($('result').textContent), 6000), 'RANDOM TEAM');
  F.click($('dice'));
  ok(await until(() => pw.QuestToolbox.isOpen()), 'DICE rolls on the projector');
  F.click($('groupsBtn'));
  fd.getElementById('grpNames').value = 'Amine\nSara\nYoussef\nNora\nKarim\nHiba';
  fd.getElementById('grpNames').dispatchEvent(new fw.Event('input'));
  F.click([...fd.querySelectorAll('#grpSize button')].find((b) => b.textContent === 'Pairs'));
  F.click([...fd.querySelectorAll('#sheetBody button')].find((b) => /Make groups/.test(b.textContent)));
  ok(await until(() => pw.QuestToolbox.groupsState().length === 3 && pd.querySelectorAll('.group-card').length === 3), 'GROUPS: 6 names in pairs, shown on the projector');
  ok(!/Amine/.test(fw.localStorage.getItem('pixelearnRemoteToken') + JSON.stringify(Object.assign({}, fw.localStorage))) && !/Amine/.test(pw.localStorage.getItem('pixelearnQuest')), 'names are not saved on the phone or the laptop');
  F.click($('noise'));
  ok(await until(() => pd.querySelector('.toolbox') && /Noise|noise/.test(pd.querySelector('.toolbox').textContent)), 'NOISE METER opens on the projector');
  F.click($('close'));
  ok(await until(() => !pw.QuestToolbox.isOpen()), 'CLOSE TOOLS');

  /* which class, from the phone */
  const home = pw.Quest.activeClass();
  pw.Quest.state.classes.push({ id: 'c9', name: '8A', mapId: home.mapId, teams: [{ name: 'G1', emoji: '⭐', xp: 0 }], progress: {}, unlocked: [] });
  pw.QuestPoints.ensure(pw.Quest.state);
  F.click(fd.querySelector('[data-tab="class"]'));
  ok(await until(() => { F.click($('className')); return [...fd.querySelectorAll('#sheetBody button')].some((b) => /8A/.test(b.textContent)); }), 'phone lists the classes');
  F.click([...fd.querySelectorAll('#sheetBody button')].find((b) => /8A/.test(b.textContent)));
  ok(await until(() => pw.Quest.activeClass().name === '8A' && $('className').textContent.includes('8A')), 'one tap switches class on the projector');
  ok(await until(() => $('teams').children.length === 1), 'and the phone shows that class\'s teams');
  pw.Quest.switchClass(home.id);
  ok(await until(() => $('teams').children.length === 6), 'back again');

  /* the phone wears the look chosen on the laptop */
  const lookWas = pw.Quest.state.look;
  pw.Quest.state.look = { id: 'clean', accent: '#8b5cf6' }; pw.Looks.apply(pw.Quest.state.look);
  ok(await until(() => fd.documentElement.style.getPropertyValue('--accent') === '#8b5cf6'), 'a new colour on the laptop reaches the phone');
  pw.Quest.state.look = lookWas; pw.Looks.apply(lookWas);

  /* More: settings changed on the phone, no window on the projector */
  const inSheet = (re) => [...fd.querySelectorAll('#sheetBody button')].find((b) => re.test(b.textContent));
  F.click(fd.querySelector('[data-tab="more"]'));
  ok(!$('tab-more').hidden && $('tab-class').hidden, 'phone: the More tab');
  F.click(fd.querySelector('[data-route="home"]'));
  ok(await until(() => pd.querySelector('.home')), 'Home opens on the projector');
  F.click($('openLessons'));
  ok(await until(() => fd.querySelectorAll('#sheetBody .r-row-btn').length === pw.Quest.state.units.flatMap((u) => u.lessons).length), 'the phone lists every lesson of this map');
  ok([...fd.querySelectorAll('#sheetBody .r-row-btn')].every((b) => b.disabled === /No slides yet/.test(b.textContent)), 'only lessons with slides can be started');
  const later = pw.Quest.state.units[1].lessons[0]; later.deck = { name: 'Later' }; let began = null;
  const openWas = pw.QuestSlides.openLesson; pw.QuestSlides.openLesson = async (id) => { began = id; return true; };
  F.click($('openLessons'));
  ok(await until(() => { const b = inSheet(new RegExp(later.title.replace(/[^\w ]/g, '.'))); if (b && !b.disabled) { F.click(b); return true; } return false; }), 'a later lesson with slides can be chosen');
  ok(await until(() => began === later.id), '…and starts on the projector');
  pw.QuestSlides.openLesson = openWas; delete later.deck;
  const musicWas = pw.Quest.audioSettings().music;
  F.click($('music'));
  ok(await until(() => pw.Quest.audioSettings().music === !musicWas && $('music').textContent === `Music: ${musicWas ? 'off' : 'on'}`), 'music on or off, and the phone shows it');
  $('sfxVol').value = '30'; $('sfxVol').dispatchEvent(new fw.Event('change'));
  ok(await until(() => pw.Quest.audioSettings().sfxVol === 0.3), 'volume');
  F.click($('openGoal')); $('goalLabel').value = 'A film'; $('goalTarget').value = '500'; F.click(inSheet(/^Save$/));
  ok(await until(() => pw.Quest.activeClass().goal.label === 'A film' && pw.Quest.activeClass().goal.target === 500), 'a new class goal');
  const lookBefore = pw.Quest.state.look;
  F.click($('openLook'));
  ok(await until(() => inSheet(/Chalkboard/)), 'the looks are listed on the phone'); F.click(inSheet(/Chalkboard/));
  ok(await until(() => pd.body.dataset.look === 'chalk' && pw.Quest.state.look.id === 'chalk'), 'a new look, at once and saved');
  F.click(inSheet(/^Large$/));
  ok(await until(() => pw.Quest.state.look.text === 1.15 && pw.Quest.state.look.id === 'chalk'), 'text size, keeping the look');
  F.click($('sheetClose'));
  ok(!pd.querySelector('.modal'), 'no settings window ever showed on the projector');
  pw.QuestRemote._onMessage({ cmd: 'look', id: 'nonsense', text: 99, accent: 'url(x)' }); pw.QuestRemote._onMessage({ cmd: 'goal', classId: pw.Quest.activeClass().id, label: '', target: -5 }); pw.QuestRemote._onMessage({ cmd: 'sound', sfxVol: 9 });
  ok(pw.Quest.state.look.id === 'chalk' && pw.Quest.state.look.text === 1.15 && !pw.Quest.state.look.accent && pw.Quest.activeClass().goal.label === 'A film' && pw.Quest.activeClass().goal.target >= 10 && pw.Quest.audioSettings().sfxVol === 0.3, 'nonsense values are ignored');
  pw.Looks.apply(lookBefore); pw.Quest.state.look = lookBefore; pw.location.hash = '#/slides'; await sleep(300);

  /* silly input */
  const tok = fw.localStorage.getItem('pixelearnRemoteToken');
  await fetch(`http://${IP}:3100/api/send?t=${tok}`, { method: 'POST', body: JSON.stringify({ cmd: 'award', team: 0, pts: 999 }) });
  await fetch(`http://${IP}:3100/api/send?t=${tok}`, { method: 'POST', body: JSON.stringify({ cmd: 'all', pts: 500 }) });
  await sleep(300);
  ok(xp()[0] < 400, 'silly amounts are ignored');
  const deckNoToken = await fetch(`http://${IP}:3100/api/deck`);
  ok(deckNoToken.status === 401, 'the deck is only given to a paired phone');
  const upload = await fetch(`http://${IP}:3100/api/deck`, { method: 'POST', body: 'x' });
  ok(upload.status === 403, 'only the laptop itself can share a deck');

  /* mode of work */
  ok($('workModes').children.length === 3, 'phone: 3 modes of work');
  F.click(fd.querySelector('#workModes [data-mode=pair]'));
  ok(await until(() => pd.querySelector('.work-splash') && /Pair work/.test(pd.querySelector('.work-splash').textContent)), 'PAIR WORK shows big on the projector');
  ok(await until(() => pd.querySelector('.work-badge') && /Pair work/.test(pd.querySelector('.work-badge').textContent)), 'and stays as a sign in the corner');
  ok(await until(() => fd.querySelector('#workModes [data-mode=pair]').classList.contains('on')), 'phone lights the Pairs button');
  F.click(fd.querySelector('#workModes [data-mode=group]'));
  ok(await until(() => pd.querySelectorAll('.work-badge').length === 1 && /Group work/.test(pd.querySelector('.work-badge').textContent)), 'switch to GROUP WORK');
  F.click(fd.querySelector('#workModes [data-mode=group]'));
  ok(await until(() => !pd.querySelector('.work-badge')), 'tap again: the sign goes away');
  pd.dispatchEvent(new pw.KeyboardEvent('keydown', { key: 'w', bubbles: true }));
  ok(/Individual/.test((pd.querySelector('.work-badge') || {}).textContent || ''), 'W key on the laptop: individual work');
  pw.WorkMode.set(null);

  /* what a stranger on the same network can open */
  for (const bad of ['.git/config', 'docs/business-plan.html', 'CLAUDE.md', 'README.md', 'server.py', 'tests/', 'tests/fixtures/private/lesson5.pptx', 'index.html', '', 'assets/', 'assets/..%2f.git/config', 'assets/%2e%2e/server.py']) {
    const r = await fetch(`http://${IP}:3100/${bad}`);
    const h = await fetch(`http://${IP}:3100/${bad}`, { method: 'HEAD' });
    ok(r.status === 404 && h.status === 404, `a phone without pairing cannot open /${bad} (${r.status})`);
  }
  for (const good of ['remote', 'styles/remote.css', 'scripts/remote-app.js', 'scripts/slide-render.js', 'scripts/pptx-reader.js', 'assets/vendor/fonts/fonts.css']) {
    ok((await fetch(`http://${IP}:3100/${good}`)).status === 200, 'the phone still gets /' + good);
  }

  /* team buttons survive a running timer, so a tap is never lost */
  const firstTeam = $('teams').children[0];
  pw.QuestToolbox.setTimerMinutes(1); pw.QuestToolbox.toggleTimer(); await sleep(1800);
  ok($('teams').children[0] === firstTeam, 'team buttons are not rebuilt while the timer runs');
  pw.QuestToolbox.toggleTimer();

  /* undo takes back the whole of "+1 everyone" */
  const u0 = xp();
  F.click($('allPlus'));
  ok(await until(() => xp().every((v, i) => v === u0[i] + 1)), '+1 everyone');
  F.click($('undo'));
  ok(await until(() => xp().every((v, i) => v === u0[i])), 'Undo takes the point back from every team (' + xp().join() + ' vs ' + u0.join() + ')');

  /* two quick taps: on, then off */
  F.click($('eyes')); F.click($('eyes')); await sleep(900);
  ok(!pd.querySelector('.attention-overlay'), 'quick double tap on Eyes on me leaves the slide showing');

  /* the class must see who was picked */
  F.click($('pick'));
  ok(await until(() => pd.querySelector('.pick-splash') && /G\d/.test(pd.querySelector('.pick-splash').textContent), 6000), 'the picked team fills the projector');

  /* Ask the class from the phone */
  pw.ClassAsk.configure({ think: 0 });
  F.click($('ask'));
  ok(await until(() => pd.querySelector('.ask-number'), 6000), 'ASK shows a team and a number on the projector');
  ok(await until(() => /number \d/.test($('result').textContent)), 'and tells the phone who');
  $('result').textContent = '';
  const lastAt = (pw.Quest.lastPick() || {}).at;
  pw.Quest.pickTeam();
  while ((pw.Quest.lastPick() || {}).at === lastAt) await sleep(5);
  pw.ClassAsk.ask();   // both reach the phone in one message
  ok(await until(() => $('result').textContent) && /number \d/.test($('result').textContent), 'a random team and then Ask, quickly: the phone shows who answers');
  F.click($('next'));
  ok(await until(() => !pd.querySelector('.ask-splash')), 'Next puts the card away');

  /* the server restarts (it keeps the deck in memory only) */
  const pid = execSync("ss -ltnp 'sport = :3100' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2").toString().trim();
  execSync('kill ' + pid); await sleep(500);
  execSync(`cd ${S}/.. && PIXELEARN_PORT=3100 nohup python3 server.py > /dev/null 2>&1 &`);
  let got = 0;
  for (let i = 0; i < 80 && got !== 200; i++) { await sleep(150); try { got = (await fetch(`http://${IP}:3100/api/deck?t=${tok}`)).status; } catch (e) {} }
  ok(got === 200, 'after a server restart the laptop sends the slides again by itself (' + got + ')');
  fw.document.querySelector('[data-tab=slides]') && F.click(fw.document.querySelector('[data-tab=slides]'));
  ok(await until(() => $('preview').querySelector('.pxs-slide'), 8000), 'and the phone draws the slide again');

  /* forget phones */
  await fetch('http://127.0.0.1:3100/api/pair/forget', { method: 'POST' });
  ok(await until(() => !$('pairBox').hidden), 'Forget all phones: the phone is told to scan again');
  ok(!fw.localStorage.getItem('pixelearnRemoteToken'), 'and drops its token');
  ok(P.errs.length === 0 && F.errs.length === 0, 'no errors' + (P.errs.concat(F.errs).length ? ': ' + P.errs.concat(F.errs).join(' | ') : ''));
  pw.QuestToolbox.setTimerMinutes(5);
  done();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
