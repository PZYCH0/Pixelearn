/*
 * Pixelearn Quest: chiptune music and sound effects, synthesized live with Web Audio.
 * No sound files: works offline, no copyright, and matches the pixel art.
 *
 * Music follows the classroom, not just the screen:
 *   map        "Medina": Hijaz scale over a maqsum darbuka rhythm
 *   mission    a calm focus loop, only while the mission clock runs
 *   boss       a tense track, only while the boss mission's clock runs
 *   arcade     Tic-Tac-Tense
 *   fanfare    one-shot, when a level is beaten
 * Music pauses while the noise meter listens. Browsers only allow sound after the first
 * click or key press, so nothing plays before the teacher touches the page.
 */
(function (global) {
    'use strict';

    // ------------------------------------------------------------ settings + logical state
    // (kept separate from the audio graph, so it works and can be tested without sound)

    const settings = { music: true, sfx: true, musicVol: 0.45, sfxVol: 0.8 };
    let wanted = null;        // track the app wants right now
    const stack = [];         // tracks pushed by overlays (the game), restored on pop
    let ducked = false;       // paused for the noise meter
    let onChange = () => {};

    // ------------------------------------------------------------ audio graph

    const AC = global.AudioContext || global.webkitAudioContext;
    let ctx = null, master = null, musicBus = null, sfxBus = null, noiseBuf = null;
    let unlocked = false;

    function graph() {
        if (!AC) return null;
        if (!ctx) {
            try { ctx = new AC(); } catch (e) { return null; }
            master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
            const comp = ctx.createDynamicsCompressor(); comp.connect(master);
            musicBus = ctx.createGain(); musicBus.connect(comp);
            sfxBus = ctx.createGain(); sfxBus.connect(comp);
            noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
            const d = noiseBuf.getChannelData(0);
            for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
            applyVolumes();
        }
        return ctx;
    }

    function applyVolumes() {
        if (!ctx) return;
        const t = ctx.currentTime;
        musicBus.gain.setTargetAtTime(settings.music && !ducked ? settings.musicVol * 0.55 : 0, t, 0.08);
        sfxBus.gain.setTargetAtTime(settings.sfx ? settings.sfxVol * sfxScale : 0, t, 0.02);
    }
    // The Appearance "effects" level scales sound effects: full 1, gentle 0.5, off 0.
    let sfxScale = 1;
    function setSfxScale(k) { sfxScale = Math.max(0, Math.min(1, Number(k) || 0)); applyVolumes(); }

    // The first click or key press unlocks audio (browser autoplay rules).
    function unlock() {
        if (unlocked) return;
        const c = graph();
        if (!c) return;
        unlocked = true;
        if (c.state === 'suspended') c.resume();
        syncMusic();
    }
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev => global.addEventListener(ev, unlock, { capture: true, passive: true }));

    const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);
    const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
    function midiOf(name) {
        const m = /^([A-G])(#|b)?(\d)$/.exec(name);
        if (!m) return null;
        return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    }

    // One synth voice: oscillator with a short envelope (and an optional pitch slide).
    function tone(bus, { type = 'square', f, t, d = 0.1, v = 0.2, a = 0.004, r = 0.06, slide = null }) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f, t);
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + d);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(v, t + a);
        g.gain.setValueAtTime(v, t + Math.max(a, d - r));
        g.gain.exponentialRampToValueAtTime(0.0001, t + d + r);
        o.connect(g); g.connect(bus);
        o.start(t); o.stop(t + d + r + 0.02);
    }

    function noise(bus, { t, d = 0.05, v = 0.2, hp = 2000, lp = 12000 }) {
        const s = ctx.createBufferSource(), g = ctx.createGain();
        const hpf = ctx.createBiquadFilter(), lpf = ctx.createBiquadFilter();
        s.buffer = noiseBuf;
        hpf.type = 'highpass'; hpf.frequency.value = hp;
        lpf.type = 'lowpass'; lpf.frequency.value = lp;
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        s.connect(hpf); hpf.connect(lpf); lpf.connect(g); g.connect(bus);
        s.start(t, Math.random() * 0.5); s.stop(t + d + 0.02);
    }

    function kick(bus, t, v = 0.5) { tone(bus, { type: 'sine', f: 140, slide: 45, t, d: 0.16, v, r: 0.04 }); }
    function doum(bus, t) { tone(bus, { type: 'sine', f: 110, slide: 60, t, d: 0.22, v: 0.45, r: 0.08 }); }
    function tek(bus, t, v = 0.12) { noise(bus, { t, d: 0.04, v, hp: 3500 }); tone(bus, { type: 'triangle', f: 900, t, d: 0.02, v: v * 0.4, r: 0.02 }); }
    function hat(bus, t, v = 0.06) { noise(bus, { t, d: 0.03, v, hp: 7000 }); }
    function snare(bus, t, v = 0.18) { noise(bus, { t, d: 0.12, v, hp: 1200, lp: 9000 }); tone(bus, { type: 'triangle', f: 220, slide: 120, t, d: 0.06, v: v * 0.6 }); }

    // ------------------------------------------------------------ sound effects

    const SFX = {
        click: t => tone(sfxBus, { f: 1320, t, d: 0.025, v: 0.06 }),
        open: t => { tone(sfxBus, { type: 'triangle', f: hz(84), t, d: 0.05, v: 0.12 }); tone(sfxBus, { type: 'triangle', f: hz(91), t: t + 0.05, d: 0.07, v: 0.12 }); },
        close: t => { tone(sfxBus, { type: 'triangle', f: hz(91), t, d: 0.04, v: 0.1 }); tone(sfxBus, { type: 'triangle', f: hz(84), t: t + 0.04, d: 0.06, v: 0.1 }); },
        swoosh: t => noise(sfxBus, { t, d: 0.18, v: 0.05, hp: 600, lp: 5000 }),
        tick: t => tone(sfxBus, { f: 1800, t, d: 0.015, v: 0.05 }),
        coin: t => { tone(sfxBus, { f: hz(83), t, d: 0.06, v: 0.13 }); tone(sfxBus, { f: hz(88), t: t + 0.06, d: 0.22, v: 0.13 }); },
        down: t => { tone(sfxBus, { f: hz(76), t, d: 0.07, v: 0.11 }); tone(sfxBus, { f: hz(71), t: t + 0.07, d: 0.14, v: 0.11 }); },
        pick: t => [72, 76, 79, 84].forEach((m, i) => tone(sfxBus, { f: hz(m), t: t + i * 0.06, d: 0.08, v: 0.13 })),
        mission: t => {
            [72, 76, 79, 84, 88].forEach((m, i) => tone(sfxBus, { f: hz(m), t: t + i * 0.055, d: 0.07, v: 0.12 }));
            tone(sfxBus, { type: 'triangle', f: hz(96), t: t + 0.3, d: 0.25, v: 0.08 });
        },
        boss: t => {
            noise(sfxBus, { t, d: 0.35, v: 0.22, hp: 80, lp: 900 });
            [57, 56, 55, 50].forEach((m, i) => tone(sfxBus, { type: 'sawtooth', f: hz(m), t: t + i * 0.14, d: 0.16, v: 0.08 }));
        },
        wrong: t => { tone(sfxBus, { f: 180, slide: 90, t, d: 0.28, v: 0.12 }); tone(sfxBus, { type: 'sawtooth', f: 120, slide: 70, t, d: 0.28, v: 0.06 }); },
        alarm: t => [0, 0.22, 0.44].forEach(o => { tone(sfxBus, { f: hz(88), t: t + o, d: 0.12, v: 0.15 }); tone(sfxBus, { f: hz(84), t: t + o + 0.1, d: 0.08, v: 0.12 }); }),
        star: (t, n = 1) => tone(sfxBus, { f: hz(76 + n * 5), slide: hz(88 + n * 5), t, d: 0.12, v: 0.12 }),
        step: t => tone(sfxBus, { type: 'triangle', f: 520, slide: 380, t, d: 0.04, v: 0.08 }),
        dice: t => { for (let i = 0; i < 3; i++) noise(sfxBus, { t: t + i * 0.035, d: 0.03, v: 0.12, hp: 1500 }); },
        unlock: t => {
            [67, 71, 74, 79, 83, 86].forEach((m, i) => tone(sfxBus, { type: 'triangle', f: hz(m), t: t + i * 0.05, d: 0.08, v: 0.1 }));
            noise(sfxBus, { t: t + 0.3, d: 0.25, v: 0.05, hp: 6000 });
        },
        fanfare: t => {
            const lead = [[67, 0, 1], [72, 1, 1], [76, 2, 1], [79, 3, 2], [76, 5, 1], [79, 6, 4]];
            const beat = 0.13;
            lead.forEach(([m, s, l]) => tone(sfxBus, { f: hz(m), t: t + s * beat, d: l * beat * 0.95, v: 0.14 }));
            [[48, 0, 3], [55, 3, 3], [48, 6, 4]].forEach(([m, s, l]) => tone(sfxBus, { type: 'triangle', f: hz(m), t: t + s * beat, d: l * beat, v: 0.2 }));
            [0, 3, 6].forEach(s => snare(sfxBus, t + s * beat, 0.1));
        }
    };

    function sfx(name, arg) {
        if (!settings.sfx || !sfxScale || !unlocked || !SFX[name] || !graph()) return;
        try { SFX[name](ctx.currentTime + 0.005, arg); } catch (e) { /* sound is optional */ }
    }

    // ------------------------------------------------------------ music

    // Each token is an eighth note: a note name starts a note, '-' holds it, '.' is a rest.
    function parse(line) {
        const tokens = line.replace(/\|/g, ' ').trim().split(/\s+/);
        const notes = [];
        tokens.forEach((tk, i) => {
            if (tk === '-' || tk === '.') return;
            let len = 1;
            while (tokens[i + len] === '-') len += 1;
            notes.push({ step: i, midi: midiOf(tk), len });
        });
        return { notes, steps: tokens.length };
    }

    const SONGS = {
        // D Hijaz (D Eb F# G A Bb C) over a maqsum rhythm: doum tek . tek doum . tek .
        map: {
            bpm: 104,
            lead: { wave: 'square', v: 0.05, line: 'D5 - Eb5 F#5 G5 - F#5 Eb5 | D5 - - - . . A4 - | Bb4 - A4 G4 F#4 - G4 A4 | D4 - - - . . . . | A4 - Bb4 C5 D5 - C5 Bb4 | A4 - G4 - F#4 - Eb4 - | D4 - F#4 - G4 A4 Bb4 A4 | G4 F#4 Eb4 F#4 D4 - - -' },
            bass: { wave: 'triangle', v: 0.16, line: 'D3 - . D3 A2 - . A2 | D3 - . D3 A2 - . A2 | D3 - . D3 A2 - . A2 | D3 - . D3 A2 - . A2 | G2 - . G2 D3 - . D3 | A2 - . A2 Eb3 - . D3 | D3 - . D3 A2 - . A2 | G2 - . A2 D3 - . .' },
            drums: 'D T . T D . T .'
        },
        // calm C minor pentatonic, soft and sparse: background while learners work
        mission: {
            bpm: 84,
            lead: { wave: 'triangle', v: 0.07, line: 'C5 . Eb5 . G5 . Eb5 . | F5 . Eb5 . C5 . Bb4 . | C5 . Eb5 . G5 . Bb5 . | G5 - - . F5 . Eb5 .' },
            bass: { wave: 'triangle', v: 0.12, line: 'C3 - - - G2 - - - | Ab2 - - - Eb2 - - - | C3 - - - G2 - - - | Bb2 - - - G2 - - -' },
            drums: 'k . h . . . h .'
        },
        // the boss: A minor, driving
        boss: {
            bpm: 138,
            lead: { wave: 'square', v: 0.045, line: 'A4 . A4 C5 . A4 E5 D5 | C5 . B4 . A4 . E4 . | F4 . F4 A4 . F4 C5 B4 | A4 . G#4 . A4 - - .' },
            bass: { wave: 'sawtooth', v: 0.06, line: 'A2 A2 A3 A2 A2 A2 A3 A2 | A2 A2 A3 A2 A2 A2 A3 A2 | F2 F2 F3 F2 F2 F2 F3 F2 | E2 E2 E3 E2 G#2 G#2 E3 E2' },
            drums: 'k h s h k k s h'
        },
        // Tic-Tac-Tense: upbeat C major
        arcade: {
            bpm: 150,
            lead: { wave: 'square', v: 0.045, line: 'C5 E5 G5 E5 C6 . G5 . | A5 G5 E5 C5 D5 . . . | F5 A5 C6 A5 F5 . E5 . | D5 E5 F5 D5 C5 . . .' },
            bass: { wave: 'triangle', v: 0.15, line: 'C3 . G2 . C3 . G2 . | A2 . E2 . G2 . . . | F2 . C3 . F2 . C3 . | G2 . G2 . C3 . . .' },
            drums: 'k h s h k h s h'
        }
    };
    Object.values(SONGS).forEach(s => { s.leadP = parse(s.lead.line); s.bassP = parse(s.bass.line); });

    let playing = null;   // { name, song, gain, step, nextTime, timer }

    function startTrack(name) {
        const song = SONGS[name];
        if (!song || !graph()) return;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 0.6);
        gain.connect(musicBus);
        const p = { name, song, gain, step: 0, nextTime: ctx.currentTime + 0.08 };
        const eighth = 60 / song.bpm / 2;
        const total = song.leadP.steps;
        const lead = {}; song.leadP.notes.forEach(n => { lead[n.step] = n; });
        const bass = {}; song.bassP.notes.forEach(n => { bass[n.step] = n; });
        const drums = song.drums.split(/\s+/);
        // Look-ahead scheduler: steady timing even if the page is busy.
        p.timer = setInterval(() => {
            while (p.nextTime < ctx.currentTime + 0.12) {
                const s = p.step % total, t = p.nextTime;
                const l = lead[s], b = bass[s % song.bassP.steps], d = drums[s % drums.length];
                if (l && l.midi) tone(gain, { type: song.lead.wave, f: hz(l.midi), t, d: l.len * eighth * 0.92, v: song.lead.v, r: 0.04 });
                if (b && b.midi) tone(gain, { type: song.bass.wave, f: hz(b.midi), t, d: b.len * eighth * 0.9, v: song.bass.v, r: 0.03 });
                if (d === 'D') doum(gain, t);
                else if (d === 'T') tek(gain, t);
                else if (d === 'k') kick(gain, t, 0.35);
                else if (d === 's') snare(gain, t, 0.09);
                else if (d === 'h') hat(gain, t);
                p.step += 1;
                p.nextTime += eighth;
            }
        }, 25);
        playing = p;
    }

    function stopTrack() {
        if (!playing) return;
        const p = playing;
        playing = null;
        clearInterval(p.timer);
        try {
            p.gain.gain.cancelScheduledValues(ctx.currentTime);
            p.gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.12);
            setTimeout(() => p.gain.disconnect(), 800);
        } catch (e) { /* ignore */ }
    }

    function currentWanted() {
        return stack.length ? stack[stack.length - 1] : wanted;
    }

    function syncMusic() {
        const name = settings.music && !ducked ? currentWanted() : null;
        if (!unlocked || !graph()) return;
        if (playing && playing.name === name) return;
        stopTrack();
        if (name) startTrack(name);
    }

    function music(name) { wanted = name || null; syncMusic(); }
    function pushMusic(name) { stack.push(name); syncMusic(); }
    function popMusic() { stack.pop(); syncMusic(); }
    // Remove one named track wherever it is in the stack (the timer and the game can overlap).
    function releaseMusic(name) {
        const i = stack.lastIndexOf(name);
        if (i >= 0) stack.splice(i, 1);
        syncMusic();
    }
    function duck(on) { ducked = !!on; applyVolumes(); syncMusic(); }

    // Fanfare: the music steps aside, the fanfare plays, the music comes back.
    function fanfare() {
        const resume = !!playing;
        if (resume) stopTrack();
        sfx('fanfare');
        if (resume) setTimeout(syncMusic, 1500);
    }

    function configure(next) {
        Object.assign(settings, next || {});
        applyVolumes();
        syncMusic();
        onChange(settings);
    }

    global.QuestAudio = Object.freeze({
        sfx, music, pushMusic, popMusic, releaseMusic, duck, fanfare, configure, setSfxScale,
        settings: () => ({ ...settings }),
        onChange: fn => { onChange = fn || (() => {}); },
        // for tests and the console
        state: () => ({ wanted: currentWanted(), ducked, playing: playing ? playing.name : null, unlocked }),
        songs: Object.keys(SONGS)
    });
})(window);
