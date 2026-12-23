// A projector kept alive for a phone screenshot: prints a fresh pairing URL.
const fs = require('fs');
const { open, sleep } = require('./common.js');
const toAB = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
(async () => {
  const lend = require('./remote-lend.js');
  const P = await open({ url: 'http://127.0.0.1:3100/index.html', before: lend, wait: 800 });
  P.w.location.hash = '#/slides'; await sleep(300);
  await P.w.QuestSlides.openFile(new P.w.File([new Uint8Array(toAB(fs.readFileSync(__dirname + '/fixtures/private/lesson5.pptx')))], 'Lesson 5.pptx'));
  await sleep(300); await P.w.QuestSlides.whenIdle(); await sleep(300);
  P.w.QuestSlides.go(5); P.w.QuestSlides.next(); P.w.QuestSlides.next();
  const r = await fetch('http://127.0.0.1:3100/api/pair/new', { method: 'POST' }); const j = await r.json();
  console.log(`URL http://${j.addresses[0]}:3100/remote?pair=${j.code}`);
  await sleep(45000); process.exit(0);
})();
