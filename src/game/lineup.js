// The line-up puzzle used by every level.
// The child places all five players, then taps the tick.
// First the rule is checked ("The rule says"), then our shape ("In our team").
// A wrong answer gets a friendly whistle and another go straight away. The
// first wrong try only gives a gentle nudge: "not quite", and which player
// or part of the pitch to think about, with no reasons or glowing spots
// (Rich, 27th November 2026). The players to look at give a little hop.
// After that the help steps up: a picture of why, then the glowing spots,
// then we do one together. How soon each step comes depends on the
// difficulty (src/data/difficulty.json). On Difficult, a first wrong try
// can also cost the ball or a goal, told kindly (see consequence.js).

import { checkRule, checkShape, spreadMove } from '../lib/checks.js';
import { nearestSpot } from '../lib/geometry.js';
import { gridSpots, ruleSet, team } from './content.js';
import { wait, motion } from '../lib/svg.js';
import { helpFor, consequenceFor } from '../lib/difficulty.js';
import { nudgeFor } from '../lib/nudge.js';
import difficulty from '../data/difficulty.json';

// ball: where the restart is taken from, for kick-ins (defaults to the centre mark).
// area: their penalty box in yards, for the penalty.
// coachIds: a line or two of positive game advice after a right line-up,
// such as "be first to the ball" (Rich, 27th November 2026).
export function runLineup(stage, { kind, shapeKey, promptIds, ball, area, coachIds = [] }) {
  const { pitch, placement, mode } = stage;
  const cfg = mode.cfg;
  const shape = team.shapes[shapeKey];
  let attempts = 0;
  // Our marked goalkeeper (from team.json), who must be the one in goal.
  const keepers = team.squad.map((p, i) => (p.keeper ? i : -1)).filter((i) => i >= 0);
  // The shape check. When every spot is filled but players are bunched, the
  // spot to help with is the nearest dot that would spread them out.
  const checkFit = (players) => {
    const fit = checkShape({ players, shape, grid: team.grid, keepers });
    const move = fit.bunched.length ? spreadMove({ players, bunched: fit.bunched, spots: gridSpots, shape, grid: team.grid, keepers }) : null;
    return move ? { ...fit, emptySpots: [move.spot], strayPlayers: [move.player] } : fit;
  };
  let hintsOn = false;
  let changed = true; // has a player moved since the last check?
  let lastTick = -Infinity;
  let lastFeedback = null;

  return new Promise((resolve) => {
    const start = () => {
      placement.enable();
      stage.showReady(true);
    };

    // The opening instruction. Not started from a tap, so it relies on
    // sound having been unlocked by the tap that opened the chapter.
    const opening = {
      [promptIds[0]]: () => stage.bounce(placement.onBench()),
      'place.ready': () => {
        stage.glowReady(true);
        setTimeout(() => stage.glowReady(false), 2500);
      },
    };
    stage.afterChange = () => {
      changed = true;
      if (hintsOn) pitch.showHints(checkFit(placement.positions()).emptySpots);
    };
    start();
    // She knows how to place players by now, so a repeat leaves that out.
    // The first time a restart has no dots, the voice says so.
    const prompts = promptIds.flatMap((id) => (id === 'place.how' ? (mode.dotsGone ? ['place.noDots'] : mode.repeat ? [] : [id]) : [id]));
    stage.play(prompts, opening).catch(() => {});

    stage.onReady = () => {
      const now = performance.now();
      if (now - lastTick < 300) return; // a double tap counts once
      lastTick = now;
      // Nothing moved since the last try: say the same help again, without
      // stepping the hints up. Hints only step up after a real new attempt.
      if (!changed && lastFeedback) {
        stage.say(lastFeedback);
        return;
      }
      const bench = placement.onBench();
      if (bench.length) {
        stage.say(['place.notAll'], {}, { remember: false });
        stage.bounce(bench);
        return;
      }
      const players = placement.positions();
      const rule = checkRule({ kind, players, ruleSet, centre: pitch.centre, halfway: pitch.halfway, ball, area });
      const fit = checkFit(players);
      stage.clearWhy();

      if (rule.ok && fit.ok) {
        placement.disable();
        stage.showReady(false);
        pitch.showHints([]);
        stage.onReady = null;
        stage.setBusy(true);
        stage.afterChange = null;
        stage.jump(stage.players.map((p) => p.el));
        stage.confetti(pitch.svg, 40);
        const roles = fit.roles.map((r) => ({ ...r, el: stage.players[r.player].el }));
        // The coaching tip comes with a little "ready" jump, as its picture.
        const ready = Object.fromEntries(coachIds.map((id) => [id, () => stage.jump(stage.players.map((p) => p.el))]));
        const spoken = stage.play(['sfx.cheer', attempts ? 'good.lineupEffort' : 'good.lineup', ...coachIds], ready);
        resolve({ roles, attempts, spoken });
        return;
      }

      attempts++;
      changed = false;
      const help = helpFor(cfg, attempts);
      const lose = consequenceFor({ cfg, rules: mode.goalLevels ? { ...difficulty.consequences, goalLevels: mode.goalLevels } : difficulty.consequences, enabled: mode.consequences, level: mode.level, kind, attempts, goalsAgainst: mode.goals.them });

      // The rule comes first: it is the same for every team.
      const problem = rule.ok ? fit.problems[0] : rule.problems[0];

      // On Easy, yellow circles flash for a moment on the places still to
      // fill, until the glowing spots take over (Rich's choice, 27th
      // November 2026). Never before her first try.
      if (cfg.flash && !help.show && !hintsOn && fit.emptySpots.length) pitch.flashSpots(fit.emptySpots);

      // The first wrong try: no reasons and no hints yet. A gentle nudge
      // names who or where to think about, and those players hop.
      if (help.nudgeOnly) {
        const nudge = nudgeFor(problem, { fromRule: !rule.ok, kind });
        lastFeedback = [nudge];
        if (lose) {
          loseThenRetry(lose);
          return;
        }
        stage.say(['sfx.whistle', nudge], { [nudge]: () => stage.bounce(problem?.players || []) });
        return;
      }

      problem.players.forEach((i) => stage.players[i].el.classList.add('is-wrong'));
      stage.shake(problem.players);
      pitch.setWhy(problem.type);

      const lines = ['sfx.whistle', problem.line];
      if (help.show || hintsOn) {
        hintsOn = true;
        stage.usedGlow = true;
        pitch.showHints(fit.emptySpots);
        if (help.showNow) lines.push('hint.show');
      }
      if (help.together) {
        lastFeedback = lines.filter((id) => id !== 'sfx.whistle');
        doOneTogether(fit, rule, lines);
      } else {
        lines.push('hint.tryAgain');
        lastFeedback = lines.filter((id) => id !== 'sfx.whistle');
        stage.say(lines);
      }
    };

    // Difficult only: show what the mistake cost, then try again.
    async function loseThenRetry(type) {
      try {
        await stage.consequence(type);
      } catch {
        return; // she left the level
      }
      if (!stage.alive) return;
      stage.setBusy(false);
      start();
    }

    // Move one player into place for the child, then hand back.
    async function doOneTogether(fit, rule, lines) {
      stage.setBusy(true);
      const spoken = stage.play([...lines, 'hint.together']).catch(() => {});
      // Pick a player and an empty spot that belong together: the keeper
      // goes in goal, anyone else goes to any other spot.
      let target = fit.emptySpots[0];
      const fitsSpot = (i, t) => !keepers.length || keepers.includes(i) === (t.role === 'keeper');
      let mover = fit.strayPlayers.find((i) => target && fitsSpot(i, target));
      if (mover === undefined) {
        for (const t of fit.emptySpots) {
          const i = fit.strayPlayers.find((k) => fitsSpot(k, t));
          if (i !== undefined) {
            mover = i;
            target = t;
            break;
          }
        }
      }
      if (mover === undefined) mover = fit.strayPlayers[0];
      if (mover === undefined || !target) {
        // Shape is right but the rule is not: only possible if data changes.
        mover = rule.problems[0]?.players[0] ?? 0;
        target = ball || pitch.centre;
      }
      await spoken;
      if (!stage.alive) return;
      const spot = nearestSpot(target, stage.spots);
      stage.clearWhy();
      await placement.moveTo(mover, spot.id);
      await wait(motion(400));
      if (!stage.alive) return;
      const rest = placement.positions();
      const now = checkFit(rest);
      pitch.showHints(now.emptySpots);
      stage.setBusy(false);
      changed = true;
      start();
      stage.say(now.ok ? ['place.ready'] : ['hint.yourTurn', 'place.ready']);
    }
  });
}
