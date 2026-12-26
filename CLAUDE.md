# Pixelearn: read this first

Pixelearn is a presentation app for teachers. It opens their own PowerPoint natively and
adds team games, classroom tools and a phone remote. One laptop, one projector, one phone.
For now it is free, for teachers of any subject, in Morocco or anywhere. Selling is on hold.

Read before working: `docs/FRAME.md` (standards), `docs/ROADMAP.md` (what is next, and its
gate), `docs/DECISIONS.md` (settled and open questions). Market and pricing background:
`docs/business-plan.html`. If they disagree, FRAME and DECISIONS win. `v2/CLAUDE.md`
describes an older Laravel rebuild that is not on this machine: background only.

## Never
1. Store, send or ask for student names, photos, voices or individual scores. Teams only.
2. Record with the camera or microphone. (The noise meter reads loudness and keeps nothing.)
3. Need the internet to teach a lesson. No CDN, no outside fonts or scripts.
4. Turn slides into pictures. We read the .pptx itself: that is the foundation.
5. Leave anything on the projector that is not the lesson or a sign the teacher switched on.
6. Store textbook pages, texts or pictures. Unit titles and objectives only.
7. Commit, push, publish, contact anyone, or take money without the owner asking for it.
   The GitHub repo is PUBLIC: a push publishes the code.
8. Test against the owner's running app (port 3000), browser data or paired phones.

## Working
- Run it: `./start-pixelearn.sh`. Check it: `node tests/run.js` (about 25 s; first time:
  `cd tests && npm install`). It uses ports 3100 and 3101 and a throwaway home folder.
- Every change: a failing check first when it is a bug, all suites green, then look at the
  projector and the phone. A check that fails "sometimes" is a bug until explained.
- Keep durable files in the project. The temporary folder is wiped at restart.
- One slice of ROADMAP at a time. New ideas go in its "Later" list, not into the code.
- Settled a question? Add a line to DECISIONS with the date and the reason.
- Plain JavaScript, no framework, no build step for the app.
- Arabic text is unreviewed until a native-speaking colleague checks it: say so.

## Talking to the owner
An English teacher, not a programmer. Short answers, plain words, result first. Messages
are often dictated: when a word looks wrong, say how you understood it. Say what was tested
and what was not.
