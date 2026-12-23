# Pixelearn v2

A lesson studio and classroom toolkit for Moroccan teachers. Laravel 12, PHP 8.3.
Rebuild of the static site at the repository root, which stays untouched.

Author: Zakaria Ghazali — English teacher, Jnan Deroua Middle School (Settat) and
Carré Vert. Teacher code ANG2 / ENG2. The product's defaults come from how he
actually plans, so treat the rules below as requirements, not preferences.

## Commands

```bash
composer install && npm install
php artisan key:generate
touch database/database.sqlite && php artisan migrate --seed
php artisan test
./vendor/bin/pint
npm run dev
```

SQLite by default; MySQL/MariaDB in production via `DB_CONNECTION`.

## The rule that matters most: three languages, kept apart

Mixing these produced the first real bug of the rebuild — an Arabic worksheet
generated for an English class because the interface happened to be Arabic.

- **Interface** (`en`/`fr`/`ar`): what the teacher reads in the app. Switchable.
- **Teaching language** (`PIXELEARN_TEACHING_LANGUAGE`, per lesson): what
  learners read. For an English class this is English, always, whatever the
  interface is set to. Handouts, lesson content, examples.
- **Document labels** (`PIXELEARN_DOCUMENT_LABELS`): the column headers of
  دفتر النصوص, the name/class/date line on a handout. Often Arabic even when the
  lesson is English.

`App\Support\DocumentLanguage` is the **only** place that decides which applies
where. Never call `app()->getLocale()` when building a document — use
`DocumentLanguage::teaching()`, `::labels()`, `::forLearners()`, `::label()`.
`tests/Feature/TeachingLanguageTest.php` fails if this leaks.

Administrative terms stay in Arabic in all three interface languages:
دفتر النصوص, الملف التربوي, استعمال الزمن, التقويم التشخيصي, الدعم و المعالجة.
Do not translate them.

## The research, enforced in code

`app/Support/LessonModels.php` holds seven frameworks. POHE is the default and
means **P**reparation, **O**bservation, **H**ypothesizing, **E**xperimenting
(the Moroccan usage, not Predict-Observe-Hypothesize-Explain).

Every framework has at least one stage marked `output` — where learners produce
free language. `App\Rules\CommunicativeOutputStage` requires that stage to be:

- pair or group work
- student to student (`S-S`)
- carrying at least one technique

A lesson will not reach `ready` otherwise. This is Hymes' communicative
competence as a check, and it is strict: a "production" stage that is a silent
worksheet is not production. Controlled practice, substitution tables included,
belongs on the stages *before* the output stage.

Two frameworks were named wrongly in v1 and are corrected; see
`LessonModels::CORRECTED`. ECRIF is Encounter, Clarify, Remember, Internalize,
Fluently use (Kurzweil & Scholl, 2007). What was labelled UDL is the BSCS 5E
cycle — UDL is a design framework, not a stage sequence. Do not "restore" the
old names.

## Document rules

**Handouts** (`resources/views/pdf/handout.blade.php`, `resources/css/print.css`):
black and white only, emphasis by bold and underline, never colour. One A4 page.
A line-art icon beside every instruction. Grayscale avatars and line-art icons in
word boxes and picture-matching. True/false items use plain, well-spaced `T` and
`F` letters in a column before each statement for the learner to circle — tick
and cross boxes were tried and confused learners, do not reintroduce them. Every
writing task carries a skeleton (a sentence frame with key words and blanks);
`HandoutBuilder::problems()` reports any that does not. Add an example labelled
"How to answer" wherever an instruction could be read two ways.

**Lesson plans** (`resources/views/pdf/lesson-plan.blade.php`): bilingual MEN
header with Arabic on the right and French on the left — fixed sides, not logical
start/end. Stage activity descriptions are two or three sentences, no more. The
Assessment section lists assessment techniques and nothing else. The Reflection &
Notes box prints **empty** — the teacher writes it by hand after the lesson.
Never generate reflection text.

**دفتر النصوص entry** (`app/Services/RecordBookEntry.php`): four columns — Date &
Time, Unit, Content of the lesson, Reflection. The content cell holds the lesson
title, a "Lesson focus" line, then one line per stage giving the stage initial
and a short list of techniques only (`P: eliciting, video, drilling`). Not
sentences describing what happened. The Reflection column is written empty.

## Architecture notes

- The wizard is **Alpine, not Livewire**, on purpose: a teacher on school Wi-Fi
  must not lose a lesson when the connection drops. Autosave posts the form and
  retries. Keep state in the browser.
- **No CDN.** Fonts and icons are bundled via npm. Schools have weak internet.
- Press Start 2P is a **display face only** — brand and headings. It is
  unreadable at body size and has no Arabic glyphs. Body text is Inter (Latin) or
  Cairo (Arabic). v1 set it on `<body>` and had to override it everywhere.
- Use logical CSS properties (`margin-inline-start`, `ms-*`) so Arabic mirrors.
- PDFs use **mPDF**, not dompdf, because it shapes and joins Arabic.
- The curriculum bank stores unit titles and official objectives only. Never
  store Spotlight text or images — they are the publisher's copyright.

## State as of the last session

Written and statically verified; **not yet run against a real Laravel**.
`composer install` had never succeeded at the time of writing, so migrations,
Eloquent, Blade rendering and PHPUnit are all unexercised. Expect failures on
the first `php artisan test` and fix them before building anything new.

Verified without Composer: all PHP files lint clean; the communicative and
timing rules pass 14 checks; every framework fills its duration exactly at seven
lesson lengths; all 29 stage keys translated in three locales with none missing
or unused; routes, views and components resolve.

Next up is Phase 2 of `docs/PLAN.md`: class register, attendance, continuous
assessment, الملف التربوي checklist. Then the v1 games ported onto one engine.

Two decisions are open before real classes use it: how student data is handled
under Morocco's law 09-08 (CNDP), and keeping the curriculum bank to titles and
objectives. Both are in `docs/PLAN.md`.

The Arabic strings in `lang/ar/` are a best effort and have not been reviewed by
a Moroccan colleague or inspector. Flag this rather than assuming they are right.
