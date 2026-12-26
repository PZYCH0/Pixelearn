// Runs every check on private servers with a private home folder.
//   node tests/run.js            all suites, in parallel
//   node tests/run.js slides     only the ones named
// Never touches the teacher's own server (port 3000) or paired phones.
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const REMOTE_PORT = 3100, STATIC_PORT = 3101;
const ALL = ['slides', 'ask', 'contrast', 'remote', 'classroom', 'lesson', 'maps', 'home', 'consistency', 'motion', 'appfeel', 'dropdown', 'audio', 'spotlight', 'looks'];
const NEEDS_LESSON = ['slides', 'remote'];
const TIMEOUT = 120000;

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pixelearn-test-'));
const env = { ...process.env, HOME: home, PIXELEARN_PORT: String(REMOTE_PORT) };

const answers = (port) => new Promise((res) => {
  const s = net.connect(port, '127.0.0.1', () => { s.destroy(); res(true); });
  s.on('error', () => res(false));
});
const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

function run(name) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn(process.execPath, ['--no-warnings', '--experimental-eventsource', name + '.js'], { cwd: __dirname, env });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => { out += '\nTIMED OUT'; p.kill('SIGKILL'); }, TIMEOUT);
    p.on('close', (code) => {
      clearTimeout(timer);
      const m = out.match(/(\d+) passed, (\d+) failed/);
      const good = code === 0 && !!m && m[2] === '0' && Number(m[1]) > 0;
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      console.log(`${good ? 'ok  ' : 'FAIL'} ${name.padEnd(10)} ${m ? m[0] : 'crashed (exit ' + code + ')'}  ${secs}s`);
      if (!good) console.log(out.split('\n').filter((l) => l && !l.startsWith('PASS')).slice(0, 25).map((l) => '       ' + l).join('\n'));
      resolve({ good, n: m ? Number(m[1]) : 0 });
    });
  });
}

(async () => {
  let names = process.argv.slice(2);
  if (names.some((n) => !ALL.includes(n))) { console.error('Suites: ' + ALL.join(', ')); process.exit(2); }
  if (!names.length) names = ALL;
  for (const port of [REMOTE_PORT, STATIC_PORT]) if (await answers(port)) { console.error(`Port ${port} is already in use. Stop that program first.`); process.exit(2); }

  const servers = [
    spawn('python3', ['server.py'], { cwd: ROOT, env, stdio: 'ignore' }),
    spawn('python3', ['-m', 'http.server', String(STATIC_PORT), '--bind', '127.0.0.1'], { cwd: ROOT, env, stdio: 'ignore' }),
  ];
  let bad = 1;
  try {
    if (!await until(async () => await answers(REMOTE_PORT) && await answers(STATIC_PORT), 8000)) throw new Error('The test servers did not start.');
    const lesson = fs.existsSync(path.join(__dirname, 'fixtures/private/lesson5.pptx'));
    const skipped = lesson ? [] : names.filter((n) => NEEDS_LESSON.includes(n));
    names = names.filter((n) => !skipped.includes(n));
    const results = await Promise.all(names.map(run));
    bad = results.filter((r) => !r.good).length + skipped.length;
    skipped.forEach((n) => console.log(`SKIP ${n}: needs tests/fixtures/private/lesson5.pptx (not kept in Git)`));
    console.log(`\n${results.reduce((a, r) => a + r.n, 0)} checks passed. ${bad ? bad + ' suite(s) NOT green.' : 'All suites green.'}`);
  } catch (e) { console.error(e.message); }
  // the remote suite restarts its server, so close whatever this run left on its port
  servers.forEach((s) => s.kill());
  if (await answers(REMOTE_PORT)) {
    const { execSync } = require('child_process');
    const pid = execSync(`ss -ltnp 'sport = :${REMOTE_PORT}' | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2`).toString().trim();
    if (pid) process.kill(Number(pid));
  }
  fs.rmSync(home, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
