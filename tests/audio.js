const { open, sleep, suite } = require('./common.js');
const { ok, done } = suite();
function fakeAudio(log) {
  const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {} });
  const node = extra => Object.assign({ connect() {}, disconnect() {} }, extra);
  return class {
    constructor() { this.state = 'suspended'; this.sampleRate = 8000; this.destination = node(); this._t0 = Date.now(); }
    get currentTime() { return (Date.now() - this._t0) / 1000; }
    resume() { this.state = 'running'; log.push({ kind: 'resume' }); return Promise.resolve(); }
    createGain() { return node({ gain: param() }); }
    createDynamicsCompressor() { return node({}); }
    createBiquadFilter() { return node({ frequency: param(), type: '' }); }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; }
    createOscillator() { const o = node({ type: '', frequency: param(), start: t => log.push({ kind: 'osc', t }), stop() {} }); return o; }
    createBufferSource() { return node({ buffer: null, start: t => log.push({ kind: 'noise', t }), stop() {} }); }
  };
}
(async () => {
  const log = [];
  const { w, d, errs, click, key } = await open({ wait: 500, before: w => { w.AudioContext = fakeAudio(log); } });
  const A = () => w.QuestAudio.state();
  ok(!A().unlocked && !log.some(e => e.kind === 'osc'), 'silent until the teacher first clicks or presses a key');
  d.body.dispatchEvent(new w.Event('pointerdown', { bubbles: true })); await sleep(400);
  ok(A().playing === 'map', 'first click: the map theme plays');
  const n0 = log.filter(e => e.kind === 'osc').length; await sleep(1200);
  ok(log.filter(e => e.kind === 'osc').length > n0 + 3 && log.some(e => e.kind === 'noise'), 'the theme keeps scheduling notes and darbuka hits');
  const n1 = log.length; w.QuestPoints.award(0, 1, 'speak', d.querySelector('.team:not(.team-board)')); await sleep(30);
  ok(log.slice(n1).filter(e => e.kind === 'osc').length >= 2, 'a point plays the coin');
  key(' '); await sleep(80);
  ok(A().playing === 'mission', 'starting the timer starts the focus music');
  w.QuestToolbox._setRemaining(31); await sleep(1150);
  ok(A().playing === 'boss', 'the last 30 seconds switch to the boss track');
  key(' '); await sleep(80);
  ok(A().playing === 'map', 'pausing the timer brings the map theme back');
  w.QuestTicTacTense.open(); await sleep(60);
  ok(A().playing === 'arcade', 'Tic-Tac-Tense plays the arcade track');
  w.QuestToolbox.toggleTimer(); await sleep(60); // the teacher starts the timer during the game
  w.QuestTicTacTense.close(); await sleep(60);
  ok(A().playing === 'boss', 'closing the game keeps the timer\'s music (its last 30 s: the boss track); tracks do not cancel each other');
  w.QuestToolbox.toggleTimer(); await sleep(60);
  w.QuestAudio.duck(true); await sleep(30);
  ok(A().playing === null, 'music pauses while the noise meter listens');
  w.QuestAudio.duck(false); await sleep(30);
  key('m'); await sleep(30);
  ok(A().playing === null && w.Quest.state.audio.music === false, 'M turns music off and remembers it');
  key('m'); await sleep(30);
  w.QuestAudio.configure({ music: false, sfx: false }); await sleep(200); const n2 = log.length;
  w.QuestPoints.award(0, 1, 'speak'); await sleep(40);
  ok(log.slice(n2).filter(e => e.kind === 'osc').length === 0, 'sound effects off: silent');
  ok(errs.length === 0, 'no script errors ' + errs.slice(0, 2).join(' | '));
  w.close(); done(); process.exit(0);
})();
