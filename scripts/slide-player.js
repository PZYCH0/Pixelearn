/* ==========================================================================
   Pixelearn — slide player
   Plays a slide's PowerPoint animations on the HTML slide drawn by
   SlideRender: things that appear on click, things that run by themselves
   when the slide opens (like a timer bar wiping away over 4 minutes), and
   audio/video placed on the slide.

     const player = SlidePlayer.attach(slideEl, slide, { revealed, onTimeUp })
     player.next()   // play the next click; returns false when the slide is done
     player.stop()   // leaving the slide: stop timers, sounds, animations
   ========================================================================== */
(function () {
    'use strict';

    const shapesFor = (root, id) => [...root.querySelectorAll('.pxs-shape[data-id]')].filter((el) => el.dataset.id === String(id));
    const calm = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ---------------- effects ---------------- */

    function wipeFrames(filter, entering) {
        const dir = ((filter || '').match(/wipe\((\w+)\)/) || [])[1] || 'right';
        // the edge travels in `dir`: entering uncovers from the far side, leaving covers from the near side
        const covered = { right: 'inset(0 100% 0 0)', left: 'inset(0 0 0 100%)', down: 'inset(0 0 100% 0)', up: 'inset(100% 0 0 0)' }[dir];
        const gone = { right: 'inset(0 0 0 100%)', left: 'inset(0 100% 0 0)', down: 'inset(100% 0 0 0)', up: 'inset(0 0 100% 0)' }[dir];
        return entering ? [{ clipPath: covered }, { clipPath: 'inset(0 0 0 0)' }] : [{ clipPath: 'inset(0 0 0 0)' }, { clipPath: gone }];
    }

    function flyFrames(subtype, entering, slideH) {
        // PowerPoint subtypes: 1 top, 2 right, 4 bottom, 8 left (corners are sums)
        const d = slideH * 1.1;
        const x = (subtype & 2 ? d : 0) - (subtype & 8 ? d : 0);
        const y = (subtype & 4 ? d : 0) - (subtype & 1 ? d : 0);
        const off = { translate: `${x || 0}px ${y || (x ? 0 : d)}px` };
        const on = { translate: '0 0' };
        return entering ? [off, on] : [on, off];
    }

    function framesFor(fx, entering, slideH) {
        if (fx.preset === 1) return null; // Appear / Disappear: instant
        if (fx.filter && /^wipe/.test(fx.filter)) return wipeFrames(fx.filter, entering);
        if (fx.preset === 2 || fx.preset === 47 || fx.preset === 42) return flyFrames(fx.subtype || 4, entering, slideH);
        if ([53, 23, 21, 31].includes(fx.preset)) {
            const a = { opacity: 0, scale: '0.3' }, b = { opacity: 1, scale: '1' };
            return entering ? [a, b] : [b, a];
        }
        return entering ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 1 }, { opacity: 0 }]; // fade and everything else
    }

    /* ---------------- player ---------------- */

    function attach(root, slide, opts) {
        opts = opts || {};
        const steps = (slide.timing && slide.timing.steps) || [];
        const slideH = slide.deckHeight || 720;
        const pending = new Set();   // click effects waiting for their delay: { t, fx, auto }
        const autoTimers = new Set();
        const running = new Set();   // animations started by clicks (finished early on the next click)
        const longRuns = new Set();  // animations that run by themselves (timer bars)
        let pos = 0;
        let stopped = false;

        // Initial state: anything whose first effect is an entrance starts hidden.
        const seen = new Set();
        for (const st of steps) for (const fx of st.effects) for (const id of fx.targets) {
            if (seen.has(id)) continue;
            seen.add(id);
            if (fx.cls === 'entr') shapesFor(root, id).forEach((el) => { el.style.visibility = 'hidden'; });
        }


        function apply(fx, instant, auto) {
            const entering = fx.cls === 'entr';
            if (fx.cls !== 'entr' && fx.cls !== 'exit') return; // emphasis / motion paths: not yet
            const frames = instant || calm() ? null : framesFor(fx, entering, slideH);
            const dur = Math.max(fx.dur || 0, 0);
            for (const id of fx.targets) shapesFor(root, id).forEach((el) => {
                if (!frames || dur < 20 || !el.animate) { el.style.visibility = entering ? 'visible' : 'hidden'; return; }
                el.style.visibility = 'visible';
                const anim = el.animate(frames, { duration: dur, easing: dur > 5000 ? 'linear' : 'ease-out', fill: 'forwards' });
                const set = auto && dur > 5000 ? longRuns : running;
                set.add(anim);
                anim.onfinish = () => {
                    set.delete(anim);
                    if (stopped) return;
                    if (!entering) el.style.visibility = 'hidden';
                    anim.cancel(); // keep the end state in style, not in a held animation
                    if (!entering && dur >= 20000 && opts.onTimeUp) opts.onTimeUp();
                };
            });
        }

        // Effects in one step: "with" starts with the previous one, "after" when it ends.
        function playStep(st, instant) {
            let prevStart = 0, prevEnd = 0;
            st.effects.forEach((fx, i) => {
                let start = i === 0 || fx.trigger === 'clickEffect' ? 0 : fx.trigger === 'withEffect' ? prevStart : prevEnd;
                start += fx.delay || 0;
                const end = start + (fx.dur || 0);
                prevStart = start;
                prevEnd = Math.max(prevEnd, end);
                const auto = !st.click;
                if (instant) apply(fx, true, auto);
                else if (start <= 0) apply(fx, false, auto);
                else if (auto) {
                    const t = setTimeout(() => { autoTimers.delete(t); if (!stopped) apply(fx, false, true); }, start);
                    autoTimers.add(t);
                } else {
                    const job = { fx };
                    job.t = setTimeout(() => { pending.delete(job); if (!stopped) apply(fx, false, false); }, start);
                    pending.add(job);
                }
            });
        }

        // Steps that run by themselves when the slide opens (before the first click)
        function runAuto() {
            while (pos < steps.length && !steps[pos].click) playStep(steps[pos++], false);
        }

        // The next click arrives early: jump the current click's animations to their end.
        function finishRunning() {
            for (const job of [...pending]) { clearTimeout(job.t); pending.delete(job); apply(job.fx, true, false); }
            for (const a of [...running]) a.finish();
        }

        /* ---- media (audio / video on the slide) ---- */
        const players = new Map();
        function mediaFor(el) {
            const id = el.dataset.id;
            if (players.has(id)) return players.get(id);
            const m = slide.media.find((x) => x.shapeId === id) || {};
            if (!m.url) return null;
            const media = m.kind === 'video' ? Object.assign(document.createElement('video'), { playsInline: true }) : new Audio();
            media.src = m.url;
            media.preload = 'auto';
            media.addEventListener('play', () => el.classList.add('playing'));
            media.addEventListener('pause', () => el.classList.remove('playing'));
            media.addEventListener('ended', () => el.classList.remove('playing'));
            if (m.kind === 'video') {
                media.className = 'pxs-video';
                el.appendChild(media);
            }
            players.set(id, media);
            return media;
        }
        function toggleMedia(el) {
            const media = mediaFor(el);
            if (!media) return false;
            if (media.paused) {
                for (const other of players.values()) if (other !== media) other.pause();
                media.play().catch(() => {});
            } else media.pause();
            return true;
        }
        root.querySelectorAll('.pxs-media').forEach((el) => {
            el.addEventListener('click', (e) => { e.stopPropagation(); toggleMedia(el); });
        });
        root.querySelectorAll('a.pxs-link[data-url], .pxs-linked').forEach((el) => {
            el.addEventListener('click', (e) => {
                const url = el.dataset.url || ((slide.links.find((l) => l.shapeId === el.dataset.id) || {}).url);
                if (!url) return;
                e.stopPropagation();
                window.open(url, '_blank', 'noopener');
            });
        });

        if (opts.revealed) { // coming back from the next slide: show the end state, like PowerPoint
            for (const st of steps) playStep(st, true);
            pos = steps.length;
        } else {
            runAuto();
        }

        return {
            /** Next click on this slide. Returns false when there is nothing left (go to the next slide). */
            next() {
                if (pos >= steps.length) return false;
                finishRunning();
                playStep(steps[pos++], false);
                runAuto(); // "after previous" steps chained to this click
                return true;
            },
            get clicksLeft() { return steps.slice(pos).filter((s) => s.click).length; },
            /** Play / pause the slide's first audio (or video). */
            toggleAudio() {
                const el = root.querySelector('.pxs-media');
                return el ? toggleMedia(el) : false;
            },
            stop() {
                stopped = true;
                for (const job of pending) clearTimeout(job.t);
                for (const t of autoTimers) clearTimeout(t);
                for (const a of [...running]) a.cancel();
                for (const a of [...longRuns]) a.cancel();
                for (const m of players.values()) { m.pause(); m.removeAttribute('src'); m.load(); }
                players.clear();
            },
        };
    }

    window.SlidePlayer = { attach };
})();
