// The Home screen: today's lesson, class tools, the teams and the class goal.
const { open, sleep, suite, savedTeacher } = require('./common.js');
const { ok, done } = suite();
(async () => {
  const { w, d, errs, click } = await open({ url: 'http://127.0.0.1:3101/index.html' });
  const $ = (s) => d.querySelector(s);
  const all = (s) => [...d.querySelectorAll(s)];
  const text = (s) => ($(s) || {}).textContent || '';
  const side = (label) => all('.side-nav button, .side-nav a').find((b) => b.textContent.trim() === label);

  ok(!!$('.home') && d.body.classList.contains('at-home'), 'the app opens on Home');
  ok(/My class/.test(text('.home-hero')) && /Welcome to English/.test(text('.home-hero')), 'it greets the class and names today\'s lesson');
  ok(all('.side-nav a, .side-nav button').map((b) => b.textContent.trim()).slice(0, 6).join() === 'Home,Map,Slides,Champions,Shop,Toolbox', 'side menu');
  ok(all('.home-team').length === 6 && !!$('.home-goal'), 'teams and the class goal on the right');
  ok(all('.home-tool').map((b) => b.querySelector('strong').textContent).join() === 'Ask the class,Timer,Random team,Groups', 'four class tools');

  w.QuestPoints.award(2, 5, null, null, true); await sleep(100);
  ok(/G3/.test(all('.home-team')[0].textContent) && /5/.test(all('.home-team')[0].textContent), 'points show at once, leading team first');
  w.QuestPoints.setHideScores(true); await sleep(100);
  ok(/G1/.test(all('.home-team')[0].textContent) && !all('.home-team-xp').length, '"Hide scores" hides them here too, with no ranking order');
  w.QuestPoints.setHideScores(false); await sleep(100);

  click(all('.home-team')[0]); await sleep(60);
  ok(!!$('.modal .reason'), 'tap a team to give points'); w.QuestUI.closeModal(); await sleep(60);
  click($('.home-next button')); await sleep(60);
  ok(!!$('.modal .level-card'), 'the lesson opens from Home'); w.QuestUI.closeModal(); await sleep(60);

  click(side('Map')); await sleep(300);
  ok(!$('.home') && !!$('.saga') && !d.body.classList.contains('at-home'), 'Map: the journey, with the usual bars');
  w.location.hash = '#/home'; await sleep(300);
  ok(!!$('.home'), 'and back Home');

  w.Quest.state.classes.push({ id: 'c2', name: '8A', mapId: w.Quest.activeClass().mapId, teams: [{ name: 'Z', emoji: '⭐', xp: 0 }], progress: {}, unlocked: [] });
  w.QuestPoints.ensure(w.Quest.state); w.Quest.render(); await sleep(60);
  click(all('.home-class').find((b) => /8A/.test(b.textContent))); await sleep(300);
  ok(w.Quest.activeClass().name === '8A' && /8A/.test(text('.home-hero')) && all('.home-team').length === 1, 'other classes: one tap switches, staying Home');

  w.Quest.state.units.length = 0; w.Quest.render(); await sleep(60);
  ok(/empty/i.test(text('.home-hero')), 'an empty map says so');
  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  done();
  process.exit(0);
})().catch((e) => { console.error('CRASH', e); process.exit(2); });
