const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
(async () => {
  for (const reduced of [false, true]) {
    const tag = reduced ? '[reduced motion]' : '[normal]';
    const { w, d, errs } = await open({ before: w => { w.matchMedia = q => ({ matches: reduced && q.includes('reduce'), addListener() {}, removeListener() {} }); } });
    const chip = () => d.querySelectorAll('.team:not(.team-board)')[0];
    w.QuestPoints.award(0, 5, 'speak', chip());
    if (!reduced) {
      ok(chip().classList.contains('bump'), `${tag} XP chip bounces`);
      ok(chip().querySelector('.team-xp').textContent !== '5', `${tag} the number counts up`);
    }
    await sleep(600);
    ok(chip().querySelector('.team-xp').textContent === '5', `${tag} XP lands on the exact total`);
    const st = w.Quest.state, cls = w.Quest.activeClass();
    cls.progress[st.units[0].lessons[0].id] = { complete: true, stars: 3, completedAt: new Date().toISOString() };
    w.location.hash = '#/leaderboard'; await sleep(150);
    w.location.hash = '#/world';
    let sawWalk = false;
    for (let t = 0; t < (reduced ? 200 : 2600); t += 50) { await sleep(50); if (d.querySelector('.mascot.walking')) sawWalk = true; }
    ok(sawWalk === !reduced, `${tag} ${reduced ? 'guide jumps straight to the next lesson' : 'guide walks the road to the next lesson'}`);
    const L = w.PixelearnQuest.sagaLayout();
    const p2 = L.points.find(p => p.lesson && p.lesson.id === st.units[1].lessons[0].id);
    ok(d.querySelector('.mascot').style.left === `${(p2.x / L.W) * 100}%`, `${tag} guide ends on the next lesson`);
    ok(errs.length === 0, `${tag} no script errors ${errs.slice(0, 2).join(' | ')}`);
    w.close();
  }
  done();
})();
