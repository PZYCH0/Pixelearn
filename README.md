# Pixelearn

A gamified classroom-management app for English teachers in Morocco. The lesson itself is
taught from the teacher's own slides; Pixelearn runs alongside on the projector and turns
the classroom into a game: team points, ranks, badges, a reward shop, a class goal, random
picks, dice, timers and a pixel-art journey through the school year.

**Start it:** the **Pixelearn** icon in the app menu (or `./start-pixelearn.sh`). It starts a
small server on this laptop (`server.py`, Python only) and opens the app. No internet, no
account, no CDN.

## In class

- **Slides**: open your own PowerPoint (.pptx; from Google Slides, download as .pptx) and
  present it inside Pixelearn. Pixelearn reads the file itself (no conversion, no internet):
  text, pictures, shapes, tables, theme colours and fonts. Presenting shows only the slide;
  move the mouse for the controls and team bar. Click reveals play one by one, timer bars run,
  audio plays when you click it (or press A), and a sound marks the end of a timer bar.
  Opening Pixelearn with a kept deck starts on its first slide. Esc goes back to the map.
- **Phone remote**: phone and laptop on the same Wi-Fi or the phone's hotspot (no mobile data
  is used). Press **R** (or **Phone** in the slide controls) and scan the QR code. The QR code
  works once, so a student who photographs it can't connect. Other devices on the network can
  open only the phone page, never your files. Use your own phone's hotspot: the link is not encrypted. Four tabs, with Back / Next
  always at the bottom:
  - **Slides**: preview of the slide with the answers shown (your view only), the next slide,
    all slides to jump to, speaker notes, a **laser pointer** (drag on the preview), **black
    screen**, **Eyes on me**, a **message** in big letters, audio, and the **mode of work**
    (individual / pair / group work: shown big on the projector, then kept as a small sign in
    the corner; tap again to hide). On the laptop: **W** or **Mode** in the slide controls.
  - **Class**: tap a team for +1, hold it for the reasons; +1 everyone; undo last; lesson done
    (mark the goals); open Champions or the shop on the projector.
  - **Tools**: timer (presets, +1 minute, the phone vibrates when time is up), random team,
    dice, group maker (names typed on the phone, never saved), noise meter.
  - **More**: open Home or the map, change class, start any lesson that has slides, class goal,
    appearance, sound and volume. Changed on the phone: no settings window opens on the projector.
- **Ask the class** (phone Class tab, or **Q**): a few seconds to think, then a team and a
  number. Give each student a number inside their team at the start of the lesson. Teams and
  numbers take turns, and nothing drawn is saved.
- **Quiet minus points**: the class sees and hears nothing. **Hide scores** (Champions or the
  phone) and a private **Today** summary on the phone.
- **Team bar** (bottom): tap a team, tap a reason: +1 Speaking English, +1 Teamwork,
  +2 Helping others, −1 Off-task… Every point is XP (for ranks) and a coin (for the shop).
- **Ranks**: Bronze, Silver (50), Gold (120), Platinum (220), Diamond (350), Legend (500),
  celebrated on every rank-up.
- **Badges**: collect a reason 5, 15 or 30 times for bronze, silver or gold. **Crowns**: the
  team with the most of a reason in the last 7 days ("Speakers of the week").
- **Reward shop**: teams spend coins on privileges you choose. Spending never lowers XP or rank.
- **Class goal**: one shared bar; when every team's points fill it, the whole class wins.
- **Home**: the first screen. The class, today's lesson and a Start button, four class tools
  (Ask, Timer, Random team, Groups), the teams, the class goal and your other classes.
- **Maps and classes**: nothing is preloaded. A **map** is one course in your own words
  ("Grade 7 Science", "Chess club"): units, lessons and goals. Each **class** follows the map
  you choose and keeps its own teams, points and progress. With two classes or more, Pixelearn
  asks **Which class?** when it opens, and the phone can switch class (tap its name).
  A map can be saved as a file and opened by another teacher (titles and goals only).
- **The journey**: each unit is a region of the map, each lesson a checkpoint with its goals.
  Finish a unit's last lesson to open the gate to the next one.
- **A lesson from the map**: tap a checkpoint and **Add PowerPoint** (once). In class, **Start**
  shows the goals, then your slides. After the last slide comes **Did we get there?**: mark each
  goal Not yet, Almost or Yes. The marks make the stars, and you are back on the map. **Finish
  lesson** in the slide bar does the same if you stop early. The phone can start the lesson and
  mark the goals. To add slides to a locked lesson ahead of time, switch to Teacher mode.
  Pixelearn keeps a copy of each PowerPoint in this browser: after editing a file, use
  **Change** to add it again, and keep your originals (a Backup does not include them).
- **Toolbox**: timer and stopwatch, noise meter with traffic light, random picker, dice,
  group maker (pairs, 3s, 4s), QR code, big-text board.
- **Tic-Tac-Tense**: two teams, verb tenses, XP for the winners.
- **Music and sound**: chiptune, made live in the browser. The map theme plays on the map;
  the timer plays focus music, then a tense track for its last 30 seconds.

Shortcuts: → ← or clicker: slides · A slide audio · R connect phone · Space timer · P or Page Down random team (works with a presenter clicker) ·
D dice · G groups · T toolbox · C champions · S shop · M music · F full screen · ? help.

## Appearance

Teacher desk → **Appearance**: nine looks (Pixel Quest, Clean, Playful, High contrast, Dark
minimal, Chalkboard, Notebook, Neon arcade, Comic book). Each has its own fonts, colours and
map style. Also an accent colour, text size (small to extra large) and effects (full, gentle,
off: confetti, motion and sound effects). Saved in this browser. Your slides are never changed.
Team icons (8 icon sets or any emoji) and colours are in **Teams and classes**.

## Teacher mode

Switch from Class mode to Teacher mode in the side menu for the **Teacher desk**: teams and classes,
behaviour points (reasons and values), reward shop, class goal, maps (rename, save as a
file, open a file); edit a lesson to change its goals, sound and music, backup.

Everything is saved in this browser, per class. Use **Backup** to move it to another
computer. Teams only: no learner names are stored (Morocco's law 09-08); names typed into
the picker or group maker are never saved.

## Files

```
index.html                    the app (projector)
remote.html                   the phone remote (+ scripts/remote-app.js, styles/remote.css)
server.py                     serves the app, pairs the phone, relays its commands (stdlib only)
start-pixelearn.sh            starts the server if needed and opens the app
styles/quest-map.css          all styles
scripts/pptx-reader.js        reads a .pptx in the browser (zip, XML, inheritance, theme) into a slide model
scripts/slide-render.js       draws a slide from that model as HTML/SVG (text stays text)
scripts/slide-player.js       plays a slide's animations (click reveals, timer bars) and its audio/video
scripts/quest-slides.js       the Slides screen (#/slides): open, keep, flip through a deck
scripts/quest-remote.js       projector side of the phone remote (QR pairing, commands, state)
scripts/quest-map.js          state, the journey map, checkpoints, editors, routing, shortcuts
scripts/quest-points.js       points, coins, ranks, badges, crowns, reward shop, class goal
scripts/quest-toolbox.js      classroom toolbox (timer, noise, picker, dice, groups, QR, board)
scripts/quest-tictactense.js  the mini-game (+ tic-tac-tense-data.js, 242 questions)
scripts/quest-audio.js        chiptune music and sound effects, synthesized live
scripts/quest-ui.js           DOM helpers, pixel dropdowns, Back-aware windows
scripts/pixel-art.js          sprites and scenery, drawn on a canvas (no image files)
scripts/shell.js              the side menu, the same on every screen
styles/shell.css              the side menu, cards and "Are you sure?" window
scripts/looks.js              the nine looks, accent, text size, effects; smooth map painter
styles/looks.css              colours, fonts and shapes for every look except pixel
assets/vendor/                fonts (Carlito for Calibri decks, plus the looks' fonts, all OFL), icons, confetti, QR code library, bundled
```

Run by hand: `python3 server.py` in this folder, then open http://localhost:3000. (A plain file
server also works, without the phone remote.) Paired phones are remembered in
`~/.config/pixelearn/remote.json`.
