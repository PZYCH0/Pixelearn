# The Pixelearn frame

The standards every feature, screen, price and message must meet. Version 1, 23 December 2026.
Items marked **(ours)** are targets we chose, to correct with real classroom evidence.

## 1. Why we exist

**Mission:** give every teacher first-class classroom tools that work in the classroom they
really have: about 40 students, one projector, weak internet, no student devices.

**The change we want to see:** more students speaking and taking part, less time lost, and a
teacher who walks among the students instead of standing at the laptop.

**The business:** teachers use it because the lesson goes better. They pay to use it with all
their classes, all year. Schools pay to give it to everyone.

When these conflict, the order is: **students' safety and dignity → the teacher's lesson →
the law and Ministry rules → the business → our own convenience.**

## 2. The feature test

A feature is built only if all five answers are yes. Write them in the ROADMAP slice.

1. **Lesson:** does it take work away from the teacher, or get more students taking part?
2. **Glance:** can it be used in one or two taps while looking at the class?
3. **Real room:** does it work offline, on an old laptop, from the back row?
4. **Rules:** does it pass section 5 with no student data?
5. **Worth it:** will it help teachers start, stay or pay? Which one?

Not sure about 1 or 5? Ask three teachers before building.

## 3. Classroom standards (the pedagogy)

Pixelearn serves the teacher's method and never imposes one. No lesson plan to fill in, and no
teaching jargon on screen. It must fit explicit teaching (model, guided practice, independent
practice), which the Ministry's pioneer schools use, as well as communicative teaching.

| Standard | What it means in the product |
|---|---|
| Everyone must be ready | Draw a team, then a number inside the team. Teams get credit for what any member can do |
| Time to think | A question gets 3–5 seconds of silence before anyone is picked |
| Fair turns | Teams already picked wait until the others have had a turn |
| Praise is specific | Every point has a reason: "+1 Speaking English" |
| Correct quietly | A minus point makes no sound and no animation on the projector |
| Nobody is ranked alone | Teams only. Show progress and the shared class goal beside the ranking |
| Rewards are privileges | Choosing a song or a game, not objects or money, and never marks |
| The slide is the star | Overlays come when called and leave by themselves |
| Seconds, not minutes | Games take seconds. A full lesson gives points in under 2 minutes total **(ours)** |

**Honesty rule:** the research supports small positive effects for games in general. We never say
"Pixelearn improves results" until a study of Pixelearn shows it.

## 4. Experience standards

**Projector (students read it)**
- Text at least 6% of the screen height; timer digits at least 25% **(ours, confirm in class)**.
- Text contrast 7:1; icons and graphics 3:1.
- A team is always colour + icon + name, never colour alone.
- Movement up to 0.4 s, celebrations up to 2 s, nothing flashes more than 3 times a second.
  "Effects: off" and the system's reduce-motion setting are obeyed.
- Works at 1366×768 and 1280×720, with 8 teams.

**Laptop and phone (the teacher uses them)**
- WCAG 2.2 AA. Phone buttons at least 44 px, main actions at the bottom, one thumb.
- Every action that changes something can be undone, or asks first.
- A tap shows on the phone at once, on the projector in under 0.3 s **(ours)**. If it cannot
  arrive, the phone says so. A quick second tap always means "undo that".
- Laptop on to first slide: under 60 s **(ours)**. First lesson: no account needed.
- A mouse, a keyboard and a presenter clicker can do every essential action, so the lesson never
  depends on a phone.

**Words:** short, plain, kind. The interface, the lesson and official documents each have their
own language setting: an Arabic interface never changes an English lesson. Administrative terms
stay in Arabic. New screens use logical CSS properties so right-to-left works.

**Looks:** new teachers start with a calm, high-contrast look. Pixel is one choice among several.
Every look passes the same rules, or it does not ship. New screens take colours, corners and
fonts from the look, never their own.

## 5. Rules and policy

Sources are press reports unless noted. **Get the official text before relying on any of these.**

| Rule | What it means for us |
|---|---|
| **Note 119X26, 14 Dec 2026** (press): no filming, recording or publishing students without written parental consent and the administration's approval; no commercial use of their images, voices or data; school premises are not for making entertainment content; staff phones for teaching and administrative needs only | The phone remote is a teaching tool: it has no camera or recording and shows only controls. **No marketing is ever filmed in a school**, even with empty chairs |
| **2018 phone ban**, recalled in 2025 with exceptions for teaching (press) | Offer the clicker as an equal way to work. Give teachers a one-page note for their director. Local academy circulars may be stricter |
| **Law 09-08** (personal data) | No student data. Teacher accounts need a CNDP notification, and a server abroad needs its own approval |
| **Civil service statute, art. 15** | See DECISIONS, open question 1. No selling before the answer |
| **Copyright** | Titles and objectives only from books. Every sound, icon and font must allow commercial use, with its licence kept |
| **Pioneer schools** (about half of collèges in 2026–27, press) | Fit explicit teaching. Never claim the Ministry approves us unless it does in writing |

**Team numbers:** a number inside a team is used for the draw and forgotten when the lesson ends.
It is never saved or exported: with a class list it could point to a student.

## 6. Money standards

- **A free lesson is a complete lesson.** Free covers one class with every classroom tool. Pro is
  for scale and safety: all classes, backup and sync, the map library, all looks. Never cut
  something out of a lesson to sell it.
- **Teachers keep their data.** If they stop paying, they can still open, export and teach.
- **No ads, no selling data, no student or parent marketing.**
- **One clear price** per school year, in dirhams, no automatic traps, easy to cancel.
- **Proof before spending:** no paid server, advert or hire until its gate in ROADMAP is passed.
- **Never call it "the cheapest"**: ClassDojo is free. Our difference is your own slides, offline,
  with no student devices and no student data.

## 7. Engineering standards

- **The deck comes first.** If a slide is drawn wrong, nothing else matters. Every wrong slide a
  teacher reports becomes a permanent check.
- **Never lose a class.** Saved data has a version; every update opens data from the previous one,
  and that is tested. Backup works before any risky change.
- **Fail softly.** If the phone, sound or network fails, the slides keep going.
- **Safe by default.** Pairing codes work once; phones can do only the listed commands; every
  value from a phone or a file is checked; a deck can never run code.
- **Small and fast.** Budgets on an old school laptop **(ours)**: app open in 3 s, a 10 MB deck in
  5 s, next slide in 0.1 s.
- **Releases:** version number, plain-words change list, all checks green, one real lesson taught on
  the beta version before everyone gets it, and a way back to the last version. No release on a
  Sunday evening or during exam weeks.

**Done means:** the five answers are written · checks added and all green · seen on projector and
phone · works offline · looks and small screen checked · undo works · README updated · owner has
tried it.

## 8. How we decide

Before a slice starts, look at it from five seats, and write one line for any that objects:

| Seat | Question |
|---|---|
| Teacher | Would I use this on a bad Monday with 40 students? |
| Student | Is it fair, and could it embarrass someone? |
| Project manager | Is it the next most useful thing, and what do we drop for it? |
| Engineer | What breaks, and how will we know? |
| Business | Does it bring teachers in, keep them, or make them pay? |

**The owner decides:** money, prices, law, public messages, the name, commits and releases, removing
a feature, anything students see for the first time. **The builder decides:** code structure, tests,
bug fixes, small wording. Everything decided goes in DECISIONS.

## 9. What we measure

**The one number: lessons taught with Pixelearn each week by teachers who are not the owner.**

Supporting it: first deck and first point in the first session; still teaching with it four weeks
later; set-up time; wrong slides reported; teachers who pay again next September. Counts are
anonymous and only with permission. Student results are never collected.
