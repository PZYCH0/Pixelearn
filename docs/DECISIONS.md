# Decisions

Newest first. To change one, add a new line; do not edit the old one.

## Open: the owner's answer is needed

1. **Can a public school teacher sell this, and how?** (lawyer) Article 15 forbids private paid
   work. The exception for authored works applies, according to Le360 (6 Dec 2026), when their
   commercial side is **not predominant**. A subscription business probably does not fit that. Ask:
   can someone else own and run the company; may the author receive royalties; what must be declared
   and to whom; does teaching in the same school as a customer matter?
2. **The public GitHub repo.** "Closed code" was chosen, but PZYCH0/Pixelearn is public and its old
   website is live. Recommended: a new private repo for the product; leave or close the old one.
   What is already public stays copied by whoever copied it.
3. **Prices.** Proposed: Free (one class, complete lessons), Pro 290 MAD per school year, School from
   3,000 MAD. To test in the beta by asking, not by charging.
4. **The name.** Check OMPIC and the domain before any public launch.

## Settled

| Date | Decision | Why |
|---|---|---|
| 2026-12-26 | Phone "More" tab: class, lessons, class goal, appearance, sound. Deleting, restoring a backup, writing lessons and team names, and adding slides stay on the laptop | Owner approved: a wrong tap in class must not lose work, and settings windows must not show on the projector |
| 2026-12-26 | One design on every screen, in every look, and on the phone: one side menu, main button last on the right, dangerous button on the left, titles in ordinary letters, one colour for "chosen". Checked by tests/consistency.js. Replaces "other screens keep their looks until the owner approves Home" | Owner: "assure that the UI is consistent across all pages and functions" |
| 2026-12-26 | A bright Home dashboard is the first screen (layout inspired by a picture the owner liked; our own name and art). Other screens keep their looks until the owner approves Home | Owner: "I love this design" |
| 2026-12-26 | For teachers of any subject, in any country. No book, level or map is preloaded or built in; a teacher names their own maps and each class picks one | Owner: "all subjects", "I don't want spotlight to be loaded" |
| 2026-12-26 | Book loading removed. A teacher adds a book by hand, or the owner builds the map and sends a map file. No payment in the app. Being paid for that work depends on open question 1 | Owner |
| 2026-12-24 | A lesson starts and ends on the map: goals, the teacher's PowerPoint, "Did we get there?", stars from the marks. Goals (topics from the book, editable) are back on the checkpoints | Owner: "Apply" |
| 2026-12-23 | Built early at the owner's request: Ask, quiet minus points, calm default look, Okabe–Ito teams, most improved, hide scores, private summary, look check | Owner: "update the app" |
| 2026-12-23 | Share Pixelearn as a web version (a link), not a download | Owner |
| 2026-12-23 | Selling is on hold. The goal now: a free app that fellow teachers can use. No payments, accounts or paid server. Open questions 1 and 3 wait until selling returns | Owner |
| 2026-12-23 | Tests live in `tests/`, run on private ports | A restart wiped them once; a test run unpaired the owner's phone once |
| 2026-12-23 | Nothing is filmed in a school for marketing. Demos are made at home with sample teams | Note 119X26; a teacher was suspended in Nov 2026 over classroom TikToks |
| 2026-12-23 | No pre-orders or payments in the beta | Open question 1 |
| 2026-12-23 | Proposed: free is limited by number of classes, not by tools | "A free lesson is a complete lesson" |
| 2026-12-23 | Team numbers are never saved | They could identify a student |
| 2026-12-23 | English teachers first, open to all subjects | Too few English teachers for a business alone |
| 2026-12-23 | Premium product, closed code, feedback button, owner ships updates | Owner |
| 2026-12-22 | Several looks; pixel is one of them | Owner: not everyone likes pixel art |
| 2026-12-22 | Students see only the slide | Owner: bars distract them |
| 2026-12-22 | Read .pptx natively, never convert to pictures | Owner: "this is the foundation" |
| 2026-12-22 | The phone is the remote, over hotspot, no internet | Owner |
| 2026-12-21 | Teams only, no student names | Owner; Law 09-08 |
| 2026-12-21 | No lesson plans or teaching jargon in the app | Owner: content comes from their own slides |
| 2026-12-21 | Works offline, nothing from a CDN | Weak school internet |
