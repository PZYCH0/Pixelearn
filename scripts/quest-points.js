/*
 * Pixelearn: the gamification layer.
 *
 * - Behaviour points: one-tap reasons (+1 Speaking English, -1 Off-task...), editable.
 * - Two counters per team: XP (lifetime, drives ranks) and coins (spent in the shop).
 * - Ranks: Bronze, Silver, Gold, Platinum, Diamond, Legend, with a celebration on rank-up.
 * - Badges: collect a reason 5 / 15 / 30 times for bronze / silver / gold; weekly crowns for
 *   the team with the most of a reason in the last 7 days ("Speakers of the week").
 * - Reward shop: teams spend coins on privileges the teacher defines.
 * - Class goal: one shared XP bar towards a whole-class reward.
 * Teams only: no learner names are stored.
 */
(function (global) {
    'use strict';

    const { uid, h, icon, toast, openModal, closeModal, field, select } = global.QuestUI;
    const Q = () => global.Quest;

    const ICONS = [
        ['fa-comments', 'Speech'], ['fa-people-group', 'Team'], ['fa-hand-holding-heart', 'Helping'], ['fa-lightbulb', 'Idea'],
        ['fa-dumbbell', 'Effort'], ['fa-clock', 'Clock'], ['fa-star', 'Star'], ['fa-book-open', 'Book'], ['fa-pen', 'Pen'],
        ['fa-face-smile', 'Smile'], ['fa-face-meh', 'Meh'], ['fa-volume-high', 'Noise'], ['fa-mobile-screen', 'Phone'],
        ['fa-music', 'Music'], ['fa-chair', 'Chair'], ['fa-gamepad', 'Game'], ['fa-hourglass-half', 'Time'], ['fa-gift', 'Gift']
    ];

    const DEFAULT_REASONS = [
        { id: 'speak', label: 'Taking part', icon: 'fa-comments', pts: 1 },
        { id: 'team', label: 'Teamwork', icon: 'fa-people-group', pts: 1 },
        { id: 'help', label: 'Helping others', icon: 'fa-hand-holding-heart', pts: 2 },
        { id: 'answer', label: 'Great answer', icon: 'fa-lightbulb', pts: 1 },
        { id: 'effort', label: 'Hard work', icon: 'fa-dumbbell', pts: 1 },
        { id: 'ontime', label: 'Ready on time', icon: 'fa-clock', pts: 1 },
        { id: 'offtask', label: 'Off-task', icon: 'fa-face-meh', pts: -1 },
        { id: 'noise', label: 'Too noisy', icon: 'fa-volume-high', pts: -1 }
    ];

    const CROWN_TITLES = {
        speak: 'Most active this week', team: 'Team players of the week', help: 'Helpers of the week',
        answer: 'Bright sparks of the week', effort: 'Hard workers of the week', ontime: 'Early birds of the week'
    };

    const DEFAULT_REWARDS = [
        { id: uid(), label: 'Choose the song', icon: 'fa-music', cost: 20 },
        { id: uid(), label: "Teacher's helper", icon: 'fa-star', cost: 25 },
        { id: uid(), label: 'Sit together', icon: 'fa-chair', cost: 30 },
        { id: uid(), label: 'Pick the next game', icon: 'fa-gamepad', cost: 40 },
        { id: uid(), label: '5 minutes free time', icon: 'fa-hourglass-half', cost: 50 }
    ];

    const RANKS = [
        { name: 'Bronze', min: 0, color: '#d08a4e' },
        { name: 'Silver', min: 50, color: '#cfd8e6' },
        { name: 'Gold', min: 120, color: '#ffd23f' },
        { name: 'Platinum', min: 220, color: '#7fe8d8' },
        { name: 'Diamond', min: 350, color: '#7cc8ff' },
        { name: 'Legend', min: 500, color: '#ff4fa3' }
    ];

    const TIERS = [{ n: 5, name: 'Bronze', color: '#d08a4e' }, { n: 15, name: 'Silver', color: '#cfd8e6' }, { n: 30, name: 'Gold', color: '#ffd23f' }];
    const WEEK = 7 * 24 * 3600 * 1000;

    // ------------------------------------------------------------ data

    function S() { return Q().state; }
    function cls() { return Q().activeClass(); }

    // Fill in anything older saves do not have yet.
    function ensure(state) {
        state.reasons = state.reasons || DEFAULT_REASONS.map(r => ({ ...r }));
        state.rewards = state.rewards || DEFAULT_REWARDS.map(r => ({ ...r }));
        state.classes.forEach(c => {
            c.log = c.log || [];
            c.teams.forEach(t => {
                t.id = t.id || uid();
                if (typeof t.coins !== 'number') t.coins = Math.max(0, t.xp || 0);
            });
            if (!c.goal) c.goal = { label: 'Class party', target: 300, base: c.teams.reduce((n, t) => n + (t.xp || 0), 0), reached: false };
        });
        return state;
    }

    function rankOf(xp) {
        let r = RANKS[0];
        RANKS.forEach(k => { if (xp >= k.min) r = k; });
        return r;
    }

    function nextRank(xp) {
        return RANKS.find(k => k.min > xp) || null;
    }

    function reasonById(id) {
        return S().reasons.find(r => r.id === id);
    }

    function countFor(c, teamId, reasonId, since) {
        return c.log.filter(e => e.team === teamId && e.reason === reasonId && (!since || e.t >= since)).length;
    }

    function badgesOf(c, team) {
        return S().reasons.filter(r => r.pts > 0).map(r => {
            const n = countFor(c, team.id, r.id);
            const tier = [...TIERS].reverse().find(t => n >= t.n);
            return tier ? { reason: r, tier, n } : null;
        }).filter(Boolean);
    }

    function crownsOf(c, team) {
        const since = Date.now() - WEEK;
        return S().reasons.filter(r => r.pts > 0).map(r => {
            const counts = c.teams.map(t => ({ id: t.id, n: countFor(c, t.id, r.id, since) }));
            const best = counts.reduce((a, b) => (b.n > a.n ? b : a), { n: 0 });
            const tie = counts.filter(x => x.n === best.n).length > 1;
            return best.id === team.id && best.n >= 3 && !tie ? { reason: r, title: CROWN_TITLES[r.id] || `${r.label}: team of the week` } : null;
        }).filter(Boolean);
    }

    function goalProgress(c) {
        const total = c.teams.reduce((n, t) => n + t.xp, 0);
        return Math.max(0, Math.min(c.goal.target, total - c.goal.base));
    }

    // ------------------------------------------------------------ celebrations

    function burst(colors, y) {
        if (typeof global.confetti !== 'function') return;
        global.confetti({ particleCount: 90, spread: 75, startVelocity: 35, origin: { y: y || 0.7 }, colors });
    }

    function banner(text, sub, color) {
        const b = h('div', { class: 'celebrate', role: 'status', style: { '--c': color || 'var(--gold)' } },
            h('strong', { text }), sub ? h('span', { text: sub }) : null);
        document.body.append(b);
        setTimeout(() => b.classList.add('out'), 2400);
        setTimeout(() => b.remove(), 2900);
    }

    // ------------------------------------------------------------ awarding

    // quiet: no floating number and no coin sound (used when every team gets a bonus at once)
    function award(teamIndex, pts, reasonId, anchorEl, quiet, batch) {
        const c = cls();
        const team = c.teams[teamIndex];
        if (!team) return;
        const before = { rank: rankOf(team.xp), badges: badgesOf(c, team).map(b => `${b.reason.id}:${b.tier.name}`), goal: goalProgress(c) };
        team.xp += pts;
        team.coins = Math.max(0, team.coins + pts);
        c.log.push({ t: Date.now(), team: team.id, reason: reasonId || null, pts, ...(batch ? { b: batch } : {}) });
        if (c.log.length > 3000) c.log.splice(0, c.log.length - 3000);
        Q().save();
        Q().renderTeams();

        const r = reasonId && reasonById(reasonId);
        // Minus points are quiet: the class sees and hears nothing.
        if (anchorEl && !quiet && pts > 0) Q().floatText(anchorEl, `+${pts}${r ? ' ' + r.label : ''}`);
        if (!quiet && pts > 0) Q().play('coin');

        const after = rankOf(team.xp);
        if (after.min > before.rank.min) {
            setTimeout(() => {
                Q().play('unlock');
                banner(`${team.emoji} ${team.name}: ${after.name}!`, 'New rank', after.color);
                burst([after.color, '#ffffff', '#ff4fa3']);
            }, 350);
        }
        const newBadge = badgesOf(c, team).find(b => !before.badges.includes(`${b.reason.id}:${b.tier.name}`));
        if (newBadge) {
            setTimeout(() => {
                Q().play('star', 3);
                banner(`${team.emoji} ${newBadge.tier.name} badge`, `${newBadge.reason.label} × ${newBadge.tier.n}`, newBadge.tier.color);
            }, after.min > before.rank.min ? 2700 : 350);
        }
        if (!c.goal.reached && goalProgress(c) >= c.goal.target) {
            c.goal.reached = true;
            Q().save();
            setTimeout(() => {
                Q().play('win');
                banner('Class goal reached!', c.goal.label, '#3ee07a');
                burst(['#3ee07a', '#ffd23f', '#ff4fa3', '#3ba7ff'], 0.6);
            }, 500);
        }
        renderGoalBar();
        if (location.hash === '#/leaderboard') Q().render();
    }

    // The points picker: tap a team, tap a reason.
    function openAward(teamIndex, anchorEl) {
        const c = cls();
        const team = c.teams[teamIndex];
        if (!team) return;
        const tile = r => h('button', {
            class: 'reason' + (r.pts < 0 ? ' minus' : ''), type: 'button',
            onclick: () => { closeModal(); award(teamIndex, r.pts, r.id, anchorEl); }
        }, icon(r.icon), h('span', { class: 'reason-label', text: r.label }), h('span', { class: 'reason-pts', text: `${r.pts > 0 ? '+' : ''}${r.pts}` }));
        const rank = rankOf(team.xp), next = nextRank(team.xp);
        openModal(`${team.emoji} ${team.name}`, h('div', { class: 'award' },
            h('div', { class: 'award-head' },
                rankBadge(team.xp),
                h('span', { class: 'award-xp', text: `${team.xp} XP` }),
                h('span', { class: 'award-coins' }, icon('fa-coins'), ` ${team.coins}`),
                next ? h('span', { class: 'muted', text: `${next.min - team.xp} XP to ${next.name}` }) : h('span', { class: 'muted', text: 'Top rank!' })),
            h('div', { class: 'reasons' },
                S().reasons.filter(r => r.pts > 0).map(tile),
                h('button', { class: 'reason bonus', type: 'button', onclick: () => { closeModal(); award(teamIndex, 5, null, anchorEl); } },
                    icon('fa-gift'), h('span', { class: 'reason-label', text: 'Bonus' }), h('span', { class: 'reason-pts', text: '+5' }))),
            h('div', { class: 'reasons minus-row' }, S().reasons.filter(r => r.pts < 0).map(tile))), []);
    }

    function rankBadge(xp, small) {
        const r = rankOf(xp);
        return h('span', { class: 'rank-badge' + (small ? ' small' : ''), style: { '--rank': r.color }, title: `${r.name} rank` },
            icon(r.name === 'Legend' ? 'fa-crown' : r.name === 'Diamond' ? 'fa-gem' : 'fa-medal'), small ? null : ` ${r.name}`);
    }

    // ------------------------------------------------------------ class goal bar (in the team HUD)

    function renderGoalBar() {
        const holder = document.getElementById('goalbar');
        if (!holder) return;
        const c = cls();
        const p = goalProgress(c);
        const pct = Math.round((p / c.goal.target) * 100);
        holder.replaceChildren(h('button', {
            class: 'goal' + (c.goal.reached ? ' reached' : ''), type: 'button',
            title: `Class goal: ${c.goal.label}`, 'aria-label': `Class goal: ${c.goal.label}, ${p} of ${c.goal.target} XP`,
            onclick: () => (S().teacherMode ? openGoalEditor() : toast(`Class goal: ${c.goal.label}. ${c.goal.target - p} XP to go!`))
        },
        h('span', { class: 'goal-label' }, icon(c.goal.reached ? 'fa-trophy' : 'fa-flag-checkered'), ' ', c.goal.label),
        h('span', { class: 'goal-track' }, h('span', { class: 'goal-fill', style: { width: `${pct}%` } })),
        h('span', { class: 'goal-num', text: `${p}/${c.goal.target}` })));
    }

    // ------------------------------------------------------------ champions (leaderboard)

    function setHideScores(on) {
        S().hideScores = !!on;
        document.body.classList.toggle('hide-scores', !!on);
        Q().save();
        if (location.hash === '#/leaderboard') Q().render();
        else window.QuestHome.refresh();
    }

    // The team that earned most more this week than the week before.
    function mostImproved(c) {
        const week = 7 * 86400000, now = Date.now();
        const sum = (id, from, to) => c.log.reduce((n, e) => (e.team === id && !e.reward && e.t > from && e.t <= to ? n + e.pts : n), 0);
        if (!c.log.some(e => !e.reward && e.t <= now - week)) return null;  // nothing to compare with yet
        return c.teams.map(team => ({ team, gain: sum(team.id, now - week, now) - sum(team.id, now - 2 * week, now - week) }))
            .filter(x => x.gain > 0).sort((a, b) => b.gain - a.gain)[0] || null;
    }

    // Today's points, for the teacher's phone only.
    function todaySummary() {
        const start = new Date().setHours(0, 0, 0, 0);
        const mine = cls().log.filter(e => !e.reward && e.t >= start && !String(e.b || '').startsWith('lesson'));
        const reasons = {};
        mine.forEach(e => { const r = e.reason && reasonById(e.reason); if (r) reasons[r.label] = (reasons[r.label] || 0) + 1; });
        return { praise: mine.filter(e => e.pts > 0).length, fix: mine.filter(e => e.pts < 0).length, reasons };
    }

    function leaderboardView() {
        const c = cls();
        const ranked = c.teams.map((t, i) => ({ t, i })).sort((a, b) => b.t.xp - a.t.xp);
        const order = [1, 0, 2].filter(k => ranked[k]);
        const place = ['1st', '2nd', '3rd'];
        const podium = h('div', { class: 'podium', 'aria-label': 'Top three teams' }, order.map(k => {
            const { t } = ranked[k];
            return h('div', { class: `podium-col p${k + 1}` },
                h('span', { class: 'podium-emoji', text: t.emoji }),
                h('span', { class: 'podium-name', text: t.name }),
                rankBadge(t.xp),
                h('span', { class: 'podium-xp', text: `${t.xp} XP` }),
                h('div', { class: 'podium-block' }, h('span', { text: place[k] })));
        }));
        const table = h('table', { class: 'ranking' },
            h('thead', {}, h('tr', {}, ['#', 'Team', 'Rank', 'XP', 'Coins', 'Badges', ''].map(x => h('th', { text: x })))),
            h('tbody', {}, ranked.map(({ t, i }, pos) => {
                const next = nextRank(t.xp);
                const crowns = crownsOf(c, t);
                return h('tr', {},
                    h('td', { class: 'rank', text: String(pos + 1) }),
                    h('td', {}, h('span', { class: 'team-emoji', text: t.emoji }), ' ', h('strong', { text: t.name }),
                        crowns.map(cr => h('span', { class: 'crown', title: cr.title }, icon('fa-crown'), ' ', cr.title))),
                    h('td', {}, rankBadge(t.xp),
                        next ? h('span', { class: 'to-next' }, h('span', { class: 'to-next-fill', style: { width: `${Math.round(((t.xp - rankOf(t.xp).min) / (next.min - rankOf(t.xp).min)) * 100)}%`, background: next.color } })) : null),
                    h('td', { class: 'xp', text: String(t.xp) }),
                    h('td', { class: 'coins' }, icon('fa-coins'), ` ${t.coins}`),
                    h('td', { class: 'badges' }, badgesOf(c, t).map(b => h('span', {
                        class: 'badge', style: { '--tier': b.tier.color }, title: `${b.tier.name}: ${b.reason.label} × ${b.tier.n}`
                    }, icon(b.reason.icon)))),
                    h('td', {}, h('button', { class: 'btn small go', type: 'button', onclick: e => openAward(i, e.currentTarget) }, icon('fa-plus'), ' Points')));
            })));
        const hidden = !!S().hideScores;
        const hideBtn = h('button', { class: 'btn hide-scores-btn', type: 'button', 'aria-pressed': String(hidden), onclick: () => setHideScores(!hidden) },
            icon(hidden ? 'fa-eye' : 'fa-eye-slash'), hidden ? ' Show scores' : ' Hide scores');
        if (hidden) return h('section', { class: 'board-view' },
            h('h1', { class: 'board-title', text: `${c.name}: Champions` }),
            h('p', { class: 'muted', text: 'Scores are hidden. Everyone is working towards the class goal below.' }),
            h('div', { class: 'board-actions' }, hideBtn));
        const rising = mostImproved(c);
        return h('section', { class: 'board-view' },
            h('h1', { class: 'board-title', text: `${c.name}: Champions` }),
            podium,
            rising ? h('p', { class: 'most-improved' }, icon('fa-arrow-trend-up'), ` Most improved this week: ${rising.team.emoji} ${rising.team.name} (+${rising.gain})`) : null,
            h('div', { class: 'board-actions' },
                h('a', { class: 'btn', href: '#/shop' }, icon('fa-store'), ' Reward shop'),
                h('button', { class: 'btn', type: 'button', onclick: () => global.QuestToolbox.open('groups') }, icon('fa-people-arrows'), ' Make groups'),
                hideBtn),
            table,
            h('p', { class: 'muted small', text: `Ranks: ${RANKS.map(r => `${r.name} ${r.min}`).join(' · ')} XP. Badges: a reason collected 5, 15 or 30 times. Crowns: most of a reason in the last 7 days.` }));
    }

    // ------------------------------------------------------------ reward shop

    let shopTeam = 0;

    function shopView() {
        const c = cls();
        shopTeam = Math.min(shopTeam, c.teams.length - 1);
        const team = c.teams[shopTeam];
        const picker = h('div', { class: 'shop-teams', role: 'tablist', 'aria-label': 'Which team is buying' }, c.teams.map((t, i) => h('button', {
            class: 'shop-team' + (i === shopTeam ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': String(i === shopTeam),
            onclick: () => { shopTeam = i; Q().play('click'); Q().render(); }
        }, h('span', { text: `${t.emoji} ${t.name}` }), h('span', { class: 'shop-coins' }, icon('fa-coins'), ` ${t.coins}`))));
        const cards = h('div', { class: 'shop-grid' }, S().rewards.map(rw => {
            const can = team && team.coins >= rw.cost;
            return h('button', {
                class: 'shop-card' + (can ? '' : ' locked'), type: 'button', 'aria-disabled': String(!can),
                onclick: () => buy(rw)
            }, h('span', { class: 'shop-icon' }, icon(rw.icon)), h('strong', { text: rw.label }),
            h('span', { class: 'shop-cost' }, icon('fa-coins'), ` ${rw.cost}`),
            can ? null : h('span', { class: 'shop-need', text: `${rw.cost - (team ? team.coins : 0)} more to go` }));
        }));
        return h('section', { class: 'board-view shop' },
            h('h1', { class: 'board-title', text: `${c.name}: Reward shop` }),
            picker, cards,
            h('p', { class: 'muted small', text: 'Teams earn a coin for every point. Spending coins never lowers XP or rank.' + (S().teacherMode ? ' Edit the rewards in Teacher desk → Reward shop.' : '') }));
    }

    function buy(rw) {
        const c = cls();
        const team = c.teams[shopTeam];
        if (!team) return;
        if (team.coins < rw.cost) { Q().play('wrong'); toast(`${team.name} needs ${rw.cost - team.coins} more coins.`); return; }
        openModal('Buy this?', h('div', { class: 'level-card' },
            h('span', { class: 'shop-icon big' }, icon(rw.icon)),
            h('p', { class: 'big-line', text: rw.label }),
            h('p', { text: `${team.emoji} ${team.name} pays ${rw.cost} coins (has ${team.coins}).` })),
        [{
            label: 'Buy it!', primary: true, action: () => {
                team.coins -= rw.cost;
                c.log.push({ t: Date.now(), team: team.id, reward: rw.id, pts: 0, coins: -rw.cost });
                Q().save();
                closeModal();
                Q().play('pick');
                banner(`${team.emoji} ${team.name} bought:`, rw.label, '#ffd23f');
                burst(['#ffd23f', '#ff9f1c', '#ffffff']);
                Q().render();
            }
        }]);
    }

    // ------------------------------------------------------------ teacher editors

    function listEditor(title, items, fields, add, onSave, note) {
        const rows = h('div', { class: 'team-rows' });
        const row = item => {
            const inputs = fields.map(f => {
                if (f.type === 'icon') return select(ICONS.map(([v, t]) => [v, t]), item[f.key]);
                return h('input', { type: f.type || 'text', value: String(item[f.key] ?? ''), 'aria-label': f.label, class: f.cls || '' });
            });
            const r = h('div', { class: 'team-row editor-row' }, inputs,
                h('button', { class: 'tool-btn', type: 'button', 'aria-label': 'Remove', onclick: () => r.remove() }, icon('fa-trash')));
            r.read = () => {
                const out = { ...item };
                fields.forEach((f, i) => { out[f.key] = f.type === 'number' ? Number(inputs[i].value) || 0 : inputs[i].value.trim(); });
                return out;
            };
            return r;
        };
        rows.append(...items.map(row));
        openModal(title, h('div', { class: 'form' },
            note ? h('p', { class: 'muted', text: note }) : null,
            h('div', { class: 'editor-head' }, fields.map(f => h('span', { class: f.cls || '', text: f.label })), h('span')),
            rows,
            h('div', { class: 'row-actions' }, h('button', { class: 'btn ghost', type: 'button', onclick: () => rows.append(row(add())) }, icon('fa-plus'), ' Add'))),
        [{ label: 'Save', primary: true, action: () => { onSave(Array.from(rows.children).map(r => r.read()).filter(x => x.label)); Q().save(); closeModal(); Q().render(); toast('Saved.'); } }]);
    }

    function openReasonsEditor() {
        listEditor('Behaviour points', S().reasons,
            [{ key: 'icon', label: 'Icon', type: 'icon', cls: 'col-icon' }, { key: 'label', label: 'Reason' }, { key: 'pts', label: 'Points', type: 'number', cls: 'xp-in' }],
            () => ({ id: uid(), label: '', icon: 'fa-star', pts: 1 }),
            list => { S().reasons = list; },
            'Negative points (e.g. −1) appear in their own row. Each positive reason also earns badges and weekly crowns.');
    }

    function openRewardsEditor() {
        listEditor('Reward shop', S().rewards,
            [{ key: 'icon', label: 'Icon', type: 'icon', cls: 'col-icon' }, { key: 'label', label: 'Reward' }, { key: 'cost', label: 'Coins', type: 'number', cls: 'xp-in' }],
            () => ({ id: uid(), label: '', icon: 'fa-gift', cost: 20 }),
            list => { S().rewards = list; },
            'Privileges your school allows. Teams pay with coins; their XP and rank never drop.');
    }

    // From the laptop's window or the phone.
    function setGoal({ label, target, restart }) {
        const c = cls();
        c.goal.label = String(label || '').trim().slice(0, 80) || c.goal.label;
        c.goal.target = Math.min(100000, Math.max(10, Math.round(Number(target)) || c.goal.target));
        if (restart) { c.goal.base = c.teams.reduce((n, t) => n + t.xp, 0); c.goal.reached = false; }
        Q().save();
        renderGoalBar();
        window.QuestHome.refresh();
    }

    function openGoalEditor() {
        const c = cls();
        const label = h('input', { type: 'text', value: c.goal.label });
        const target = h('input', { type: 'number', min: '10', value: String(c.goal.target) });
        const restart = h('input', { type: 'checkbox', checked: c.goal.reached });
        openModal('Class goal', h('div', { class: 'form' },
            h('p', { class: 'muted', text: 'Every point any team earns fills one shared bar. When it is full, the whole class wins the reward.' }),
            field('Reward', label),
            field('XP needed', target),
            h('label', { class: 'check' }, restart, ' Start a new goal from zero now')),
        [{
            label: 'Save', primary: true, action: () => {
                setGoal({ label: label.value, target: target.value, restart: restart.checked });
                closeModal(); toast('Class goal saved.');
            }
        }]);
    }

    // Take back the most recent points (not shop purchases): a mis-tap on the phone.
    // Takes back the last thing the teacher did: one award, or a whole "everyone" batch.
    function undoLast() {
        const c = cls();
        for (let i = c.log.length - 1; i >= 0; i--) {
            const last = c.log[i];
            if (last.reward || !last.pts) continue;
            const entries = last.b ? c.log.filter(e => e.b === last.b) : [last];
            c.log = c.log.filter(e => !entries.includes(e));
            let team = null;
            entries.forEach(e => {
                const t = c.teams.find(x => x.id === e.team);
                if (!t) return;
                team = t;
                t.xp -= e.pts;
                t.coins = Math.max(0, t.coins - e.pts);
            });
            if (!team) return null;
            Q().save();
            Q().renderTeams();
            return { team, pts: last.pts, everyone: entries.length > 1 };
        }
        return null;
    }

    global.QuestPoints = Object.freeze({
        ensure, award, undoLast, setHideScores, todaySummary, openAward, rankOf, nextRank, rankBadge, badgesOf, crownsOf, goalProgress,
        renderGoalBar, leaderboardView, shopView, openReasonsEditor, openRewardsEditor, setGoal, openGoalEditor,
        RANKS, TIERS
    });
})(window);
