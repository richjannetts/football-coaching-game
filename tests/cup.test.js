import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readCup, winRound, ladder, scoreBefore, roundProblems, storyScore, goalLevelsFor, roundLevels, emptyCup } from '../src/lib/cup.js';
import { readJson } from './helpers.js';

const levels = readJson('src/data/levels.json');
const cup = levels.cup;
const rounds = cup.rounds;
const allLevels = levels.matches.find((m) => m.id === cup.match).levels;

test('cup: four matches, ending with the final', () => {
  assert.deepEqual(rounds.map((r) => r.label), ['Round 1', 'Quarter-final', 'Semi-final', 'Final']);
  // A mistake can only cost something in the final.
  assert.deepEqual(rounds.filter((r) => r.consequences).map((r) => r.id), ['final']);
});

test('cup: every round is a match that makes sense, and we always win', () => {
  for (const r of rounds) assert.deepEqual(roundProblems(r, { allLevels, story: cup.story }), [], r.id);
});

test('cup: every match starts with our centre kick, and theirs starts the second half', () => {
  for (const r of rounds) {
    assert.equal(r.halves[0][0], 1, r.id);
    assert.equal(r.halves[1][0], 7, r.id);
  }
});

test('cup: each match is short, and only adds what is new', () => {
  for (const r of rounds) assert.ok(roundLevels(r).length <= 7, `${r.id} has ${roundLevels(r).length} moments`);
  const met = new Set();
  const news = rounds.map((r) => {
    const fresh = roundLevels(r).filter((n) => !met.has(n)).sort((a, b) => a - b);
    fresh.forEach((n) => met.add(n));
    return fresh;
  });
  // Centre kicks and goal kicks, then kick-ins, then corners, then the penalty.
  assert.deepEqual(news, [[1, 2, 3, 4, 7], [5, 6], [8, 9], [10]]);
  assert.deepEqual(allLevels.filter((n) => !met.has(n)), []);
  assert.equal(roundLevels(rounds.at(-1)).at(-1), 10);
});

test('cup: the round checker spots a broken story', () => {
  const opts = { allLevels, story: cup.story };
  // Their restart (2) without our goal just before it.
  assert.ok(roundProblems({ halves: [[2, 1], [3, 4]], goals: { 1: 'us' } }, opts).length > 0);
  // The penalty not last.
  assert.ok(roundProblems({ halves: [[1, 6], [9, 10, 7]], goals: { 1: 'us', 6: 'them', 10: 'us' } }, opts).length > 0);
  // A draw is not allowed.
  assert.ok(roundProblems({ halves: [[5, 6], [8, 9]], goals: { 6: 'them', 8: 'us' } }, opts).some((p) => p.includes('win') || p.includes('penalty')));
  // Level 6 always has their goal.
  assert.ok(roundProblems({ halves: [[1, 6], [3, 4]], goals: { 1: 'us' } }, opts).some((p) => p.includes('always scores')));
});

test('cup: the round checker wants our centre kick first, and our goal before level 2', () => {
  const opts = { allLevels, story: cup.story };
  assert.ok(roundProblems({ halves: [[3, 1], [7, 5]], goals: { 5: 'us' } }, opts).some((p) => p.includes('start the match')));
  assert.ok(roundProblems({ halves: [[1, 2], [7, 5]], goals: { 5: 'us' } }, opts).some((p) => p.includes('level 2')));
});

test('cup: the score follows each round story', () => {
  const quarter = rounds[1];
  const order = roundLevels(quarter);
  assert.deepEqual(scoreBefore(quarter.goals, order, 3), { us: 1, them: 0 });
  assert.deepEqual(scoreBefore(quarter.goals, order, 7), { us: 1, them: 1 });
  assert.deepEqual(rounds.map(storyScore), [{ us: 1, them: 0 }, { us: 2, them: 1 }, { us: 2, them: 0 }, { us: 2, them: 1 }]);
});

test('cup: a mistake only costs a goal when a comeback can follow', () => {
  const goalLevels = readJson('src/data/difficulty.json').consequences.goalLevels;
  for (const r of rounds) {
    const levels = goalLevelsFor(r, goalLevels, cup.comeback);
    const order = roundLevels(r);
    for (const n of levels) assert.ok(order.indexOf(n) < order.indexOf(cup.comeback), r.id);
  }
  assert.deepEqual(goalLevelsFor({ halves: [[1, 6], [7, 9, 10]] }, goalLevels, 8), []);
  assert.deepEqual(goalLevelsFor({ halves: [[1, 2], [7, 8]] }, goalLevels, 8), [2, 7]);
});

test('cup: winning rounds moves her on, and winning the final wins the cup', () => {
  let c = emptyCup();
  let r;
  for (let i = 1; i < rounds.length; i++) {
    r = winRound(c, rounds);
    assert.deepEqual(r, { cup: { round: i, won: 0, v: 2 }, cupWon: false });
    c = r.cup;
  }
  r = winRound(c, rounds);
  assert.equal(r.cupWon, true);
  // A new cup starts from Round 1.
  assert.deepEqual(r.cup, { round: 0, won: 1, v: 2 });
});

test('cup: the ladder shows won, now and still to come', () => {
  assert.deepEqual(ladder(rounds, { round: 1 }).map((r) => r.state), ['won', 'now', 'next', 'next']);
});

test('cup: a player from before the four matches starts at Round 1 and keeps her cups', () => {
  assert.deepEqual(readCup(null, rounds, false), { round: 0, won: 0, v: 2 });
  assert.deepEqual(readCup(null, rounds, true), { round: 0, won: 0, v: 2, moved: true });
  assert.deepEqual(readCup({ round: 2, won: 1 }, rounds), { round: 0, won: 1, v: 2, moved: true });
  // Once saved, she carries on from where she is.
  const saved = winRound(readCup({ round: 2, won: 1 }, rounds), rounds).cup;
  assert.deepEqual(readCup(saved, rounds), { round: 1, won: 1, v: 2, moved: true });
  assert.deepEqual(readCup({ round: 9, won: -1, v: 2 }, rounds), { round: 0, won: 0, v: 2 });
});

test('cup: every round has a spoken name and its own voice line', () => {
  const ids = new Set(readJson('src/data/script.json').lines.map((l) => l.id));
  for (const r of rounds) {
    assert.ok(r.spoken, `${r.id} has a spoken name`);
    assert.ok(ids.has(`cup.${r.id}`), `cup.${r.id} is in the script`);
  }
});
