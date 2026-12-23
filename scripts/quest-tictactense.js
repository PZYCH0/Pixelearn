/*
 * Pixelearn Quest: Tic-Tac-Tense, as a mini-game inside any mission.
 * Two teams of the active class play noughts and crosses: to claim a square, the team
 * fills the blank with the verb in the right tense. Correct answers earn XP, three in a
 * row wins the round, and mistakes are reviewed at the end. Replaces the v1
 * Tic-Tac-Tense pages; the questions come from both of them.
 */
(function (global) {
    'use strict';

    const { h, icon, toast, overlayOpened, overlayClosed } = global.QuestUI;
    const Q = () => global.Quest;
    const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
    const XP_CORRECT = 5;
    const XP_WIN = 20;

    let game = null;
    let overlay = null;

    function questions() {
        return global.TIC_TAC_TENSE_QUESTIONS || [];
    }

    function tenses() {
        return [...new Set(questions().map(q => q.tense))];
    }

    // Lenient on case, spacing and apostrophe style; strict on the verb form.
    function normalise(text) {
        return String(text || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();
    }

    function teardown() {
        if (game && game.timerId) clearInterval(game.timerId);
        if (overlay && global.QuestAudio) global.QuestAudio.releaseMusic('arcade');
        if (overlay) overlay.remove();
        overlay = null;
        game = null;
    }

    function closeFromHistory() { teardown(); }

    function close() {
        if (!overlay) return;
        teardown();
        overlayClosed(closeFromHistory);
    }

    function isOpen() { return !!overlay; }

    function shell(...children) {
        if (!overlay) {
            overlay = h('div', { class: 'game-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tic-Tac-Tense' });
            overlay.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
            document.body.append(overlay);
            overlayOpened(closeFromHistory);
            if (global.QuestAudio) global.QuestAudio.pushMusic('arcade');
            Q().play('open');
        }
        overlay.replaceChildren(h('div', { class: 'game-box' },
            h('div', { class: 'game-head' },
                h('h2', { text: 'TIC-TAC-TENSE' }),
                h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Close the game', onclick: close }, icon('fa-xmark'))),
            ...children));
    }

    // ------------------------------------------------------------ setup

    function open() {
        const teams = Q().activeClass().teams;
        if (teams.length < 2) { toast('You need at least two teams. Add them in Teacher desk → Teams and classes.'); return; }
        const teamSelect = (def, label) => h('select', { 'aria-label': label },
            teams.map((t, i) => h('option', { value: String(i), selected: i === def, text: `${t.emoji} ${t.name}` })));
        const x = teamSelect(0, 'Team playing X');
        const o = teamSelect(1, 'Team playing O');
        const boxes = tenses().map(t => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: t, checked: true }), ' ', t));
        const seconds = h('select', { 'aria-label': 'Time per question' }, [20, 30, 45, 60].map(n => h('option', { value: String(n), selected: n === 30, text: `${n} seconds` })));

        shell(h('div', { class: 'game-setup' },
            h('p', { class: 'game-lead', text: 'Claim a square by putting the verb in the right tense. Three in a row wins.' }),
            h('div', { class: 'game-teams' },
                h('label', { class: 'field' }, h('span', { class: 'mark x', text: 'X' }), x),
                h('span', { class: 'vs', text: 'VS' }),
                h('label', { class: 'field' }, h('span', { class: 'mark o', text: 'O' }), o)),
            h('fieldset', { class: 'tense-pick' }, h('legend', { text: 'Tenses in play' }), boxes),
            h('label', { class: 'field' }, h('span', { text: 'Time per question' }), seconds),
            h('div', { class: 'tb-row' }, h('button', {
                class: 'btn go big', type: 'button',
                onclick: () => {
                    const chosen = boxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.value);
                    if (x.value === o.value) { toast('Pick two different teams.'); return; }
                    if (!chosen.length) { toast('Pick at least one tense.'); return; }
                    start(Number(x.value), Number(o.value), chosen, Number(seconds.value));
                }
            }, icon('fa-play'), ' Start'))));
        overlay.focus();
    }

    // ------------------------------------------------------------ play

    function start(xTeam, oTeam, chosenTenses, seconds) {
        game = {
            teams: { X: xTeam, O: oTeam }, tenses: chosenTenses, seconds,
            board: Array(9).fill(null), turn: 'X', cell: null, question: null,
            left: 0, timerId: null, mistakes: [], used: new Set(), over: false
        };
        drawBoard();
    }

    function teamOf(mark) {
        return Q().activeClass().teams[game.teams[mark]];
    }

    function nextQuestion() {
        let pool = questions().filter(q => game.tenses.includes(q.tense) && !game.used.has(q));
        if (!pool.length) { game.used.clear(); pool = questions().filter(q => game.tenses.includes(q.tense)); }
        const q = pool[Math.floor(Math.random() * pool.length)];
        game.used.add(q);
        return q;
    }

    function drawBoard(message) {
        const winLine = LINES.find(([a, b, c]) => game.board[a] && game.board[a] === game.board[b] && game.board[a] === game.board[c]);
        const full = game.board.every(Boolean);
        game.over = !!winLine || full;

        const scoreboard = h('div', { class: 'game-score' }, ['X', 'O'].map(m => {
            const t = teamOf(m);
            return h('div', { class: `game-team ${m.toLowerCase()}` + (game.turn === m && !game.over ? ' turn' : '') },
                h('span', { class: `mark ${m.toLowerCase()}`, text: m }),
                h('span', { text: `${t.emoji} ${t.name}` }),
                h('span', { class: 'team-xp', text: `${t.xp} XP` }));
        }));

        const board = h('div', { class: 'ttt-board', role: 'grid', 'aria-label': 'Board' }, game.board.map((v, i) => h('button', {
            class: 'ttt-cell' + (v ? ` ${v.toLowerCase()}` : '') + (winLine && winLine.includes(i) ? ' win' : ''),
            type: 'button', role: 'gridcell', disabled: !!v || game.over,
            'aria-label': v ? `Square ${i + 1}: ${v}` : `Square ${i + 1}: empty`,
            onclick: () => { Q().play('click'); ask(i); }
        }, v || '')));

        let status;
        if (winLine) {
            const winner = game.board[winLine[0]];
            status = h('p', { class: 'game-status win', text: `${teamOf(winner).emoji} ${teamOf(winner).name} wins the round! +${XP_WIN} XP` });
        } else if (full) {
            status = h('p', { class: 'game-status', text: "It's a draw!" });
        } else {
            status = h('p', { class: 'game-status' }, message ? h('span', { class: 'game-msg', text: message + ' ' }) : null,
                `${teamOf(game.turn).emoji} ${teamOf(game.turn).name} (${game.turn}): choose a square.`);
        }

        const endButtons = game.over ? h('div', { class: 'tb-row' },
            h('button', { class: 'btn go', type: 'button', onclick: () => start(game.teams.X, game.teams.O, game.tenses, game.seconds) }, icon('fa-rotate-right'), ' Play again'),
            h('button', { class: 'btn ghost', type: 'button', onclick: open }, icon('fa-users'), ' Change teams'),
            h('button', { class: 'btn ghost', type: 'button', onclick: close }, ' Back to the mission')) : null;

        const review = game.over && game.mistakes.length ? h('details', { class: 'review', open: true },
            h('summary', { text: `Review: ${game.mistakes.length} mistake${game.mistakes.length > 1 ? 's' : ''}` }),
            h('ul', {}, game.mistakes.map(m => h('li', {},
                h('span', { text: m.sentence.replace(/_{3,}/, `[${m.answer}]`) }),
                m.given ? h('span', { class: 'muted', text: ` (answered "${m.given}")` }) : h('span', { class: 'muted', text: ' (time ran out)' }))))) : null;

        shell(scoreboard, board, status, endButtons, review);

        if (winLine && !game.rewarded) {
            game.rewarded = true;
            Q().awardXP(game.teams[game.board[winLine[0]]], XP_WIN);
            Q().play('win');
            if (typeof global.confetti === 'function') global.confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
            drawBoard();
        }
    }

    function ask(cell) {
        game.cell = cell;
        game.question = nextQuestion();
        game.left = game.seconds;
        const q = game.question;
        const parts = q.sentence.split(/_{3,}/);
        const input = h('input', { type: 'text', class: 'ttt-answer', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Your answer' });
        const clock = h('span', { class: 'ttt-clock', text: String(game.left) });
        const submit = () => answer(input.value);
        input.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });

        shell(h('div', { class: 'ttt-question' },
            h('p', { class: 'muted', text: `${teamOf(game.turn).emoji} ${teamOf(game.turn).name} (${game.turn}), square ${cell + 1}` }),
            h('p', { class: 'ttt-sentence' }, parts[0], h('span', { class: 'blank', text: '_____' }), parts.slice(1).join('_____')),
            h('p', { class: 'ttt-hint' }, h('span', { class: 'chip', text: q.verb }), ' ', h('span', { class: 'chip tech', text: q.tense })),
            input,
            h('div', { class: 'tb-row' },
                h('button', { class: 'btn go big', type: 'button', onclick: submit }, icon('fa-check'), ' Check'),
                clock)));
        input.focus();
        game.timerId = setInterval(() => {
            game.left -= 1;
            clock.textContent = String(game.left);
            if (game.left > 0 && game.left <= 10) Q().play('tick');
            clock.classList.toggle('low', game.left <= 10);
            if (game.left <= 0) answer(null);
        }, 1000);
    }

    function answer(given) {
        clearInterval(game.timerId);
        game.timerId = null;
        const q = game.question;
        const right = given !== null && normalise(given) === normalise(q.answer);
        let message;
        if (right) {
            game.board[game.cell] = game.turn;
            Q().awardXP(game.teams[game.turn], XP_CORRECT);
            Q().play('pick');
            message = `Correct: "${q.answer}". +${XP_CORRECT} XP.`;
        } else {
            game.mistakes.push({ sentence: q.sentence, answer: q.answer, given: given === null ? '' : given.trim() });
            Q().play('wrong');
            message = given === null ? `Time's up! The answer was "${q.answer}".` : `Not quite: the answer was "${q.answer}".`;
        }
        const won = LINES.some(([a, b, c]) => game.board[a] && game.board[a] === game.board[b] && game.board[a] === game.board[c]);
        if (!won) game.turn = game.turn === 'X' ? 'O' : 'X';
        drawBoard(message);
    }

    global.QuestTicTacTense = Object.freeze({ open, close, isOpen, _normalise: normalise });
})(window);
