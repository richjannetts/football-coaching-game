import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkRule, checkShape, inZone, spreadMove } from '../src/lib/checks.js';
import { resolveRuleSet } from '../src/lib/rules.js';
import { resolveAt, buildSpots } from '../src/lib/geometry.js';
import { readJson } from './helpers.js';

const fa = readJson('src/data/rules/fa-2026-27-5v5.json');
const league = readJson('src/data/rules/shwgl-2026-27-u8.json');
const team = readJson('src/data/team.json');
const ruleSet = resolveRuleSet('shwgl-2026-27-u8', [fa, league]);
const centre = { x: 15, y: 20 };
const halfway = 20;
const grid = team.grid;
// Places named by the first grid's columns and rows, in yards. The game's
// grid has since changed, but these are good test positions.
const OLD = { cols: [4, 9, 15, 21, 26], rows: [1.5, 7.5, 11, 14, 18.5, 26, 33] };
const at = (col, row) => ({ x: OLD.cols[col], y: OLD.rows[row] });

// The coach's shapes, written out as spots, in the order a child might place them.
const ourShape = team.shapes.ourCentreKick.spots.map((s) => resolveAt(s.at, grid));
const theirShape = team.shapes.theirCentreKick.spots.map((s) => resolveAt(s.at, grid));

const ruleOurs = (players) => checkRule({ kind: 'ours', players, ruleSet, centre, halfway });
const ruleTheirs = (players) => checkRule({ kind: 'theirs', players, ruleSet, centre, halfway });

// ---------- The rule says: our centre kick ----------

test('rule, our kick: the coach shape obeys the rule', () => {
  assert.equal(ruleOurs(ourShape).ok, true);
});

test('rule, our kick: any layout in our half with one on the ball is legal', () => {
  const players = [centre, at(0, 0), at(4, 0), at(0, 3), at(4, 3)];
  assert.equal(ruleOurs(players).ok, true);
});

test('rule, our kick: a player in their half breaks the rule', () => {
  const players = [centre, at(1, 4), at(3, 5), at(2, 1), at(2, 0)];
  const result = ruleOurs(players);
  assert.equal(result.ok, false);
  assert.equal(result.problems[0].type, 'ownHalf');
  assert.deepEqual(result.problems[0].players, [2]);
  assert.equal(result.problems[0].line, 'rule.ownHalf');
});

test('rule, our kick: nobody on the ball breaks the rule', () => {
  const players = [at(2, 4), at(1, 4), at(3, 4), at(2, 1), at(2, 0)];
  const result = ruleOurs(players);
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems.map((p) => p.type), ['onBall']);
});

// ---------- The rule says: their centre kick ----------

test('rule, their kick: the coach shape obeys the rule', () => {
  assert.equal(ruleTheirs(theirShape).ok, true);
});

test('rule, their kick: a player inside five yards breaks the rule', () => {
  const players = [at(2, 4), at(1, 4), at(3, 4), at(2, 1), at(2, 0)]; // (15, 18.5) is 1.5 yards away
  const result = ruleTheirs(players);
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems.map((p) => p.type), ['ring']);
  assert.deepEqual(result.problems[0].players, [0]);
});

test('rule, their kick: standing on the centre mark breaks both parts', () => {
  const players = [centre, at(1, 4), at(3, 4), at(2, 1), at(2, 0)];
  const types = ruleTheirs(players).problems.map((p) => p.type);
  assert.deepEqual(types, ['ownHalf', 'ring']);
});

test('rule, their kick: a player in their half breaks the rule', () => {
  const players = [at(2, 3), at(1, 6), at(3, 4), at(2, 1), at(2, 0)];
  const result = ruleTheirs(players);
  assert.equal(result.problems[0].type, 'ownHalf');
  assert.deepEqual(result.problems[0].players, [1]);
});

test('rule, their kick: a legal layout that is not our shape still passes the rule', () => {
  const players = [at(0, 4), at(4, 4), at(0, 0), at(4, 0), at(2, 2)];
  assert.equal(ruleTheirs(players).ok, true);
  assert.equal(checkShape({ players, shape: team.shapes.theirCentreKick, grid }).ok, false);
});

// ---------- Our team does: our centre kick shape ----------

test('shape, our kick: the coach shape passes', () => {
  const result = checkShape({ players: ourShape, shape: team.shapes.ourCentreKick, grid });
  assert.equal(result.ok, true);
  assert.deepEqual(result.emptySpots, []);
});

test('shape, our kick: any player can fill any spot', () => {
  const reversed = [...ourShape].reverse();
  const shuffled = [ourShape[3], ourShape[0], ourShape[4], ourShape[2], ourShape[1]];
  for (const players of [reversed, shuffled]) {
    const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid });
    assert.equal(result.ok, true);
    // The kicker role is filled by whoever stands on the centre mark.
    const kicker = result.roles.find((r) => r.role === 'kicker');
    assert.deepEqual(players[kicker.player], centre);
  }
});

test('shape, our kick: no friend on one side names the friends hint', () => {
  const players = [centre, at(1, 4), at(3, 2), at(2, 1), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid });
  assert.equal(result.ok, false);
  assert.deepEqual(result.problems.map((p) => p.line), ['shape.c1.friends']);
  assert.deepEqual(result.strayPlayers, [2]);
});

test('shape, our kick: nobody in goal names the keeper hint', () => {
  const players = [centre, at(1, 4), at(3, 4), at(2, 1), at(2, 2)];
  const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid });
  assert.deepEqual(result.problems.map((p) => p.line), ['shape.keeper']);
});

test('shape, our kick: the same hint is not repeated for two empty spots', () => {
  const players = [centre, at(0, 0), at(4, 0), at(2, 1), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid });
  assert.equal(result.emptySpots.length, 2);
  assert.deepEqual(result.problems.map((p) => p.line), ['shape.c1.friends']);
});

// ---------- Our team does: their centre kick shape ----------

test('shape, their kick: the coach shape passes in any order', () => {
  const result = checkShape({ players: [...theirShape].reverse(), shape: team.shapes.theirCentreKick, grid });
  assert.equal(result.ok, true);
});

test('shape, their kick: front player too deep names the front player hint', () => {
  const players = [at(2, 2), at(1, 4), at(3, 4), at(2, 1), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.theirCentreKick, grid });
  assert.deepEqual(result.problems.map((p) => p.line), ['shape.c2.up']);
});

test('shape, their kick: wide players behind the front player names the wide players hint', () => {
  // The old shape (wide players deeper than the front player) is no longer ours.
  const players = [at(2, 3), at(1, 2), at(3, 2), at(2, 1), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.theirCentreKick, grid });
  assert.equal(ruleTheirs(players).ok, true);
  assert.deepEqual(result.problems.map((p) => p.line), ['shape.c2.middles']);
});

test('shape, their kick: two players on one spot area cannot both count', () => {
  const players = [at(2, 3), at(2, 3), at(3, 4), at(2, 1), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.theirCentreKick, grid });
  assert.equal(result.ok, false);
  assert.equal(result.emptySpots.length, 1);
});

test('shape is separate from the rule: our shape for their kick passes the rule too', () => {
  // Data check: if the coach ever moves a spot inside the ring, this fails.
  assert.equal(ruleTheirs(theirShape).ok, true);
  assert.equal(ruleOurs(ourShape).ok, true);
});

test('shapes: our wide players stand ahead of the front player when defending', () => {
  const spots = team.shapes.theirCentreKick.spots.map((s) => ({ ...resolveAt(s.at, grid), role: s.role }));
  const up = spots.find((s) => s.role === 'up');
  spots.filter((s) => s.role === 'middle').forEach((m) => assert.ok(m.y > up.y));
});

test('shapes: at our centre kick the friends stand close to halfway', () => {
  team.shapes.ourCentreKick.spots
    .filter((s) => s.role === 'side')
    .forEach((s) => assert.ok(halfway - resolveAt(s.at, grid).y <= 2));
});

// ---------- Our team does: a marked goalkeeper ----------

test('shape with a marked keeper: she must be the one in goal', () => {
  // Player 4 is the marked keeper. Here she is at the back and player 3 is in goal.
  const players = [centre, at(1, 4), at(3, 4), at(2, 0), at(2, 1)];
  const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid, keepers: [4] });
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((p) => p.line === 'shape.keeper'));
});

test('shape with a marked keeper: everyone else can still fill any spot', () => {
  const players = [at(1, 4), centre, at(2, 1), at(3, 4), at(2, 0)];
  const result = checkShape({ players, shape: team.shapes.ourCentreKick, grid, keepers: [4] });
  assert.equal(result.ok, true);
});

test('the squad marks exactly one keeper', () => {
  assert.equal(team.squad.filter((p) => p.keeper).length, 1);
});

test('shapes: wherever there is a back player, she stands on the penalty box line', () => {
  const box = ruleSet.rules['pitch.penaltyArea'].value;
  for (const shape of Object.values(team.shapes)) {
    const back = shape.spots.find((s) => s.role === 'back');
    if (!back) continue; // our goal kick spreads wide instead
    assert.equal(resolveAt(back.at, grid).y, box.depth);
  }
});

// ---------- The back player: penalty box line or one dot in front ----------
// Both count as right (Rich's choice, 27th November 2026).

for (const key of ['ourCentreKick', 'theirCentreKick']) {
  const base = team.shapes[key].spots.map((s) => resolveAt(s.at, grid));
  const backIndex = team.shapes[key].spots.findIndex((s) => s.role === 'back');

  test(`shape, ${key}: back player on the penalty box line passes`, () => {
    const players = base.map((p) => ({ ...p }));
    players[backIndex] = { x: grid.cols[2], y: grid.rows[2] };
    assert.equal(checkShape({ players, shape: team.shapes[key], grid }).ok, true);
  });

  test(`shape, ${key}: back player one dot in front also passes`, () => {
    const players = base.map((p) => ({ ...p }));
    players[backIndex] = { x: grid.cols[2], y: grid.rows[3] };
    const result = checkShape({ players, shape: team.shapes[key], grid });
    assert.equal(result.ok, true);
    // The story plays out from where she actually stands.
    const back = result.roles.find((r) => r.role === 'back');
    assert.equal(back.y, grid.rows[3]);
  });

}

test('shape, our kick: back player two dots in front does not pass', () => {
  const players = ourShape.map((p) => ({ ...p }));
  const backIndex = team.shapes.ourCentreKick.spots.findIndex((s) => s.role === 'back');
  players[backIndex] = { x: grid.cols[2], y: grid.rows[4] };
  assert.equal(checkShape({ players, shape: team.shapes.ourCentreKick, grid }).ok, false);
});

// ---------- Goal kicks (levels 3 and 4) ----------
// The retreat line: at their goal kick we all go back into our own half.

const shapeOf = (key) => team.shapes[key].spots.map((s) => resolveAt(s.at, grid));
const keeperIndex = (key) => team.shapes[key].spots.findIndex((s) => s.role === 'keeper');

test('rule, their goal kick: the coach shape is all in our own half', () => {
  const r = checkRule({ kind: 'theirGoalKick', players: shapeOf('theirGoalKick'), ruleSet, centre, halfway });
  assert.equal(r.ok, true);
});

test('rule, their goal kick: anyone on or over halfway breaks the rule', () => {
  const players = shapeOf('theirGoalKick');
  players[0] = { x: 15, y: 26 };
  const r = checkRule({ kind: 'theirGoalKick', players, ruleSet, centre, halfway });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.retreat');
  assert.deepEqual(r.problems[0].players, [0]);
});

test('rule, their goal kick: unlike a centre kick, there is no ring to keep out of', () => {
  // Standing near the centre mark is fine at a goal kick.
  const players = shapeOf('theirGoalKick');
  players[0] = { x: 15, y: 18.5 };
  assert.equal(checkRule({ kind: 'theirGoalKick', players, ruleSet, centre, halfway }).ok, true);
});

test('rule, our goal kick: the coach shape is all in our own half (club rule)', () => {
  const players = shapeOf('ourGoalKick');
  assert.equal(checkRule({ kind: 'ourGoalKick', players, ruleSet, centre, halfway }).ok, true);
});

test('rule, our goal kick: a player in their half breaks the club rule', () => {
  const players = shapeOf('ourGoalKick');
  players[4] = { x: 15, y: 26 };
  const r = checkRule({ kind: 'ourGoalKick', players, ruleSet, centre, halfway });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.goalKickOurs');
});

test('rule, our goal kick: the FA rule alone does not stop us going up', () => {
  const faOnly = resolveRuleSet('fa-2026-27-5v5', [fa]);
  const players = shapeOf('ourGoalKick');
  players[4] = { x: 15, y: 26 };
  assert.equal(checkRule({ kind: 'ourGoalKick', players, ruleSet: faOnly, centre, halfway }).ok, true);
});

test('shape, our goal kick: spread wide with the keeper in goal passes', () => {
  const players = shapeOf('ourGoalKick');
  const fit = checkShape({ players, shape: team.shapes.ourGoalKick, grid, keepers: [keeperIndex('ourGoalKick')] });
  assert.equal(fit.ok, true);
});

test('shape, our goal kick: the wide players can stand a dot further up', () => {
  const players = shapeOf('ourGoalKick');
  players[1] = at(0, 2);
  players[2] = at(4, 2);
  assert.equal(checkShape({ players, shape: team.shapes.ourGoalKick, grid }).ok, true);
});

test('shape, our goal kick: bunched in the middle asks us to spread wide', () => {
  const players = shapeOf('ourGoalKick');
  players[1] = at(2, 1);
  players[2] = at(2, 2);
  const fit = checkShape({ players, shape: team.shapes.ourGoalKick, grid });
  assert.equal(fit.ok, false);
  assert.equal(fit.problems[0].line, 'shape.c3.wide');
});

test('shape, their goal kick: the coach shape passes, and a front player too deep does not', () => {
  const players = shapeOf('theirGoalKick');
  assert.equal(checkShape({ players, shape: team.shapes.theirGoalKick, grid }).ok, true);
  players[0] = at(2, 2);
  players[3] = at(2, 3);
  assert.equal(checkShape({ players, shape: team.shapes.theirGoalKick, grid }).ok, false);
});

test('goal kicks: the other team starts where the story needs them', () => {
  // At their goal kick they wait in their own half; their keeper is in goal.
  const theirs = team.opponents.theirGoalKick;
  assert.equal(theirs.length, 5);
  assert.deepEqual(theirs[team.opponentKeeper.theirGoalKick], [15, 38.5]);
  assert.equal(team.opponents.ourGoalKick.length, 5);
});

// ---------- Kick-ins (levels 5 and 6) ----------
// FA pass-in or dribble-in: the ball sits on the side line where it went
// out, and the other team stands five yards back.

const LEFT = { x: 0.4, y: 24.5 };
const RIGHT = { x: 29.6, y: 14 };
const resolveShape = (key) => team.shapes[key].spots.map((s) => resolveAt(s.at, grid));

test('rule, our kick-in: the coach shape has one of us on the ball', () => {
  const r = checkRule({ kind: 'ourKickIn', players: resolveShape('ourKickIn'), ruleSet, centre, halfway, ball: LEFT });
  assert.equal(r.ok, true);
});

test('rule, our kick-in: nobody on the ball breaks the rule', () => {
  const players = resolveShape('ourKickIn');
  players[0] = at(0, 5);
  const r = checkRule({ kind: 'ourKickIn', players, ruleSet, centre, halfway, ball: LEFT });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.kickInOnBall');
});

test('rule, their kick-in: the coach shape keeps five yards from the ball', () => {
  const r = checkRule({ kind: 'theirKickIn', players: resolveShape('theirKickIn'), ruleSet, centre, halfway, ball: RIGHT });
  assert.equal(r.ok, true);
});

test('rule, their kick-in: a player inside five yards breaks the rule, and only she is ringed', () => {
  const players = resolveShape('theirKickIn');
  players[1] = at(4, 3); // 26, 14: under four yards from the ball
  const r = checkRule({ kind: 'theirKickIn', players, ruleSet, centre, halfway, ball: RIGHT });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.kickInRing');
  assert.deepEqual(r.problems[0].players, [1]);
});

test('rule, their kick-in: unlike a goal kick, we may stand in their half', () => {
  const players = resolveShape('theirKickIn');
  players[1] = at(3, 5);
  assert.equal(checkRule({ kind: 'theirKickIn', players, ruleSet, centre, halfway, ball: RIGHT }).ok, true);
});

test('shape, kick-ins: the coach shapes pass, and the other team starts five yards away', () => {
  for (const key of ['ourKickIn', 'theirKickIn']) {
    assert.equal(checkShape({ players: resolveShape(key), shape: team.shapes[key], grid }).ok, true, key);
  }
  const keeper = team.opponentKeeper.ourKickIn;
  team.opponents.ourKickIn.forEach(([x, y], i) => {
    if (i !== keeper) assert.ok(Math.hypot(x - LEFT.x, y - LEFT.y) >= 5, `their player ${i} is too close`);
  });
});

test('the kick-in spot on the side line only appears when a level asks for it', () => {
  const plain = buildSpots(grid);
  const withKickIn = buildSpots(grid, ['kick-in-left']);
  assert.equal(plain.some((s) => s.id === 'kick-in-left'), false);
  assert.equal(withKickIn.some((s) => s.id === 'kick-in-left'), true);
  assert.equal(withKickIn.find((s) => s.id === 'kick-in-left').optional, undefined);
});

// ---------- Corners (levels 8 and 9) ----------
// FA 5v5: the ball sits in the corner, and the other team stands five
// yards back until it is kicked.

const OUR_CORNER = { x: 29.4, y: 39.4 };
const THEIR_CORNER = { x: 0.4, y: 0.4 };
const cornerSpots = buildSpots(grid, ['corner-right']);
const resolveCorner = (key) => team.shapes[key].spots.map((s) => resolveAt(s.at, grid));

test('rule, our corner: the coach shape has one of us on the ball', () => {
  const r = checkRule({ kind: 'ourCorner', players: resolveCorner('ourCorner'), ruleSet, centre, halfway, ball: OUR_CORNER });
  assert.equal(r.ok, true);
});

test('rule, our corner: nobody in the corner breaks the rule', () => {
  const players = resolveCorner('ourCorner');
  players[0] = { x: 21, y: 32.5 };
  const r = checkRule({ kind: 'ourCorner', players, ruleSet, centre, halfway, ball: OUR_CORNER });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.cornerOnBall');
});

test('rule, their corner: the coach shape keeps five yards from the ball', () => {
  const r = checkRule({ kind: 'theirCorner', players: resolveCorner('theirCorner'), ruleSet, centre, halfway, ball: THEIR_CORNER });
  assert.equal(r.ok, true);
});

test('rule, their corner: a player inside five yards breaks the rule, and only she is ringed', () => {
  const players = resolveCorner('theirCorner');
  players[1] = { x: grid.cols[0], y: grid.rows[1] }; // 3, 4: under five yards from the corner
  const r = checkRule({ kind: 'theirCorner', players, ruleSet, centre, halfway, ball: THEIR_CORNER });
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.cornerRing');
  assert.deepEqual(r.problems[0].players, [1]);
});

test('shape, corners: the coach shapes pass, and the other team starts five yards away', () => {
  for (const key of ['ourCorner', 'theirCorner']) {
    assert.equal(checkShape({ players: resolveCorner(key), shape: team.shapes[key], grid }).ok, true, key);
  }
  const keeper = team.opponentKeeper.ourCorner;
  team.opponents.ourCorner.forEach(([x, y], i) => {
    if (i !== keeper) assert.ok(Math.hypot(x - OUR_CORNER.x, y - OUR_CORNER.y) >= 5, `their player ${i} is too close`);
  });
});

test('shape, our corner: putting the stay-back friend up in their box does not pass', () => {
  const players = resolveCorner('ourCorner');
  const stay = team.shapes.ourCorner.spots.findIndex((s) => s.role === 'stay');
  players[stay] = { x: 9, y: 36 };
  assert.equal(checkShape({ players, shape: team.shapes.ourCorner, grid }).ok, false);
});

test('the corner spot only appears when a level asks for it', () => {
  assert.equal(buildSpots(grid).some((s) => s.id === 'corner-right'), false);
  assert.equal(cornerSpots.some((s) => s.id === 'corner-right'), true);
});

// ---------- Our penalty (level 10) ----------
// FA Law 14: everyone except the kicker and the keepers stays outside the
// penalty area and at least five yards from the penalty mark.

const SPOT = { x: 15, y: 33 };
const AREA = { x: [7, 23], y: [32.5, 40] };
const rulePenalty = (players) => checkRule({ kind: 'ourPenalty', players, ruleSet, centre, halfway, ball: SPOT, area: AREA });

test('rule, our penalty: the coach shape obeys the rule', () => {
  assert.equal(rulePenalty(resolveShape('ourPenalty')).ok, true);
});

test('rule, our penalty: nobody on the spot breaks the rule', () => {
  const players = resolveShape('ourPenalty');
  players[0] = { x: 15, y: 29 };
  const r = rulePenalty(players);
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.penaltyOnBall');
});

test('rule, our penalty: a friend on the box line is inside the box', () => {
  const players = resolveShape('ourPenalty');
  players[1] = { x: 9, y: 32.5 };
  const r = rulePenalty(players);
  assert.equal(r.ok, false);
  assert.equal(r.problems[0].line, 'rule.penaltyOutside');
  assert.deepEqual(r.problems[0].players, [1]);
});

test('rule, our penalty: outside the box but inside five yards still breaks the rule', () => {
  const players = resolveShape('ourPenalty');
  players[3] = { x: 15, y: 29 }; // four yards behind the spot
  assert.deepEqual(rulePenalty(players).problems[0].players, [3]);
});

test('shape, our penalty: the coach shape passes, and the other team waits outside the box', () => {
  assert.equal(checkShape({ players: resolveShape('ourPenalty'), shape: team.shapes.ourPenalty, grid }).ok, true);
  const keeper = team.opponentKeeper.ourPenalty;
  team.opponents.ourPenalty.forEach(([x, y], i) => {
    if (i === keeper) return;
    const inArea = x >= AREA.x[0] && x <= AREA.x[1] && y >= AREA.y[0];
    assert.ok(!inArea && Math.hypot(x - SPOT.x, y - SPOT.y) >= 5, `their player ${i} is too close`);
  });
});

test('the penalty spot is seven yards out, and only appears in the penalty level', () => {
  assert.equal(ruleSet.rules['penalty.markDistance'].value, 7);
  const extra = team.grid.extra.find((e) => e.id === 'penalty-spot');
  assert.equal(extra.y, 40 - 7);
  assert.equal(buildSpots(grid).some((s) => s.id === 'penalty-spot'), false);
});

// ---------- Zones: anywhere in the right area counts ----------

test('zones: a friend one dot wider still counts at our centre kick', () => {
  const players = ourShape.map((p) => ({ ...p }));
  const side = team.shapes.ourCentreKick.spots.findIndex((s) => s.role === 'side');
  players[side] = { x: grid.cols[0], y: grid.rows[5] };
  assert.equal(checkShape({ players, shape: team.shapes.ourCentreKick, grid }).ok, true);
});

test('zones: at centre kicks the back player stays in the middle', () => {
  // Rich took the side dots off, 26th December 2026.
  const players = ourShape.map((p) => ({ ...p }));
  const backIndex = team.shapes.ourCentreKick.spots.findIndex((s) => s.role === 'back');
  players[backIndex] = { x: grid.cols[1], y: grid.rows[2] };
  assert.equal(checkShape({ players, shape: team.shapes.ourCentreKick, grid }).ok, false);
});

// The dots Rich chose on the positions board, 26th December 2026: a list of
// columns for each row. (The kicker and the corner taker are on the ball.)
const CHOSEN = {
  ourCentreKick: { 0: [2], 2: [2], 3: [2], 5: [0, 1, 3, 4] },
  theirCentreKick: { 0: [2], 2: [2], 3: [2], 4: [1, 2, 3], 5: [0, 1, 3, 4] },
  ourGoalKick: { 0: [2], 2: [0, 1, 2, 3, 4], 3: [0, 1, 2, 3, 4], 4: [1, 2, 3], 5: [1, 2, 3] },
  theirGoalKick: { 0: [2], 2: [1, 2, 3], 3: [0, 1, 2, 3, 4], 4: [0, 1, 2, 3, 4], 5: [0, 1, 2, 3, 4] },
  ourCorner: { 0: [2], 4: [1, 2, 3], 5: [1, 2, 3], 6: [1, 2, 3], 8: [1, 2, 3, 4], 9: [1, 2, 3, 4], 10: [3] },
};
test('zones: the dots that count are the ones Rich chose', () => {
  for (const [key, rows] of Object.entries(CHOSEN)) {
    const chosen = Object.entries(rows).flatMap(([row, cols]) => cols.map((col) => `c${col}r${row}`));
    const zones = team.shapes[key].spots.map((s) => s.zone).filter(Boolean);
    const counts = buildSpots(grid).filter((p) => p.id !== 'centre-mark' && zones.some((z) => inZone(p, z))).map((p) => p.id);
    assert.deepEqual(counts.sort(), chosen.sort(), key);
  }
});

// ---------- No bunching at goal kicks (Rich, 26th December 2026) ----------

const dot = (col, row) => ({ x: grid.cols[col], y: grid.rows[row] });

test('spread, our goal kick: one friend right in front of another is bunched', () => {
  const shape = team.shapes.ourGoalKick;
  const fit = checkShape({ players: [dot(2, 0), dot(0, 2), dot(4, 2), dot(2, 4), dot(2, 5)], shape, grid, keepers: [0] });
  assert.equal(fit.ok, false);
  assert.deepEqual(fit.emptySpots, []);
  assert.deepEqual(fit.problems.map((p) => [p.type, p.line]), [['spread', 'shape.spread.ours']]);
  assert.deepEqual(fit.bunched, [3, 4]);
});

test('spread, our goal kick: side by side is fine, and so is a friend near the keeper', () => {
  const shape = team.shapes.ourGoalKick;
  assert.equal(checkShape({ players: [dot(2, 0), dot(0, 2), dot(4, 2), dot(1, 5), dot(2, 5)], shape, grid, keepers: [0] }).ok, true);
  assert.equal(checkShape({ players: [{ x: 15, y: 2 }, dot(0, 2), dot(4, 2), { x: 15, y: 6.5 }, dot(2, 5)], shape, grid, keepers: [0] }).ok, true);
});

test('spread: only goal kicks have it, because centre kicks are tight on purpose', () => {
  assert.deepEqual(Object.keys(team.shapes).filter((k) => team.shapes[k].spread), ['ourGoalKick', 'theirGoalKick']);
  assert.equal(checkShape({ players: [dot(2, 4), dot(1, 5), dot(3, 5), dot(2, 3), dot(2, 0)], shape: team.shapes.theirCentreKick, grid, keepers: [4] }).ok, true);
});

test('spread: every bunched line-up can be put right one move at a time', () => {
  const spots = buildSpots(grid);
  for (const key of ['ourGoalKick', 'theirGoalKick']) {
    const shape = team.shapes[key];
    const keeper = shape.spots.findIndex((s) => s.role === 'keeper');
    const choices = shape.spots.map((s) => spots.filter((p) => inZone(p, s.zone)));
    let bunched = 0;
    const walk = (i, players) => {
      if (i < choices.length) return choices[i].forEach((p) => players.includes(p) || walk(i + 1, [...players, p]));
      const fit = checkShape({ players, shape, grid, keepers: [keeper] });
      if (fit.ok) return;
      bunched++;
      const move = spreadMove({ players, bunched: fit.bunched, spots, shape, grid, keepers: [keeper] });
      assert.ok(move, `${key} ${JSON.stringify(players.map((p) => p.id))}`);
      assert.notEqual(move.player, keeper);
      const after = checkShape({ players: players.map((p, k) => (k === move.player ? move.spot : p)), shape, grid, keepers: [keeper] });
      assert.deepEqual(after.emptySpots, []);
      assert.ok(after.bunched.length < fit.bunched.length, 'fewer are bunched after the move');
    };
    walk(0, []);
    assert.ok(bunched > 0, key);
  }
});

test('our centre kick: one of theirs stands straight in front of the ball, outside the ring', () => {
  const front = team.opponents.ourCentreKick[4];
  assert.equal(front[0], centre.x);
  assert.ok(front[1] - centre.y >= 5);
});

test('zones: every shape spot sits inside its own zone, on a grid dot', () => {
  for (const [key, shape] of Object.entries(team.shapes)) {
    for (const s of shape.spots) {
      if (!s.zone) continue;
      const p = resolveAt(s.at, grid);
      assert.ok(inZone(p, s.zone), `${key} ${s.role} is outside its zone`);
    }
  }
});

test('grid: the dots are evenly spaced', () => {
  const gaps = (list) => list.slice(1).map((v, i) => +(v - list[i]).toFixed(2));
  assert.equal(new Set(gaps(grid.cols)).size, 1);
  // Up the pitch: even, apart from the keeper's row on the goal line and
  // the step over the halfway line.
  const rows = gaps(grid.rows.slice(1));
  assert.ok(rows.every((g) => g === 3.5 || g === 4), rows.join(', '));
});

// Kick-ins: jobs, not spots (Rich's choice, 27th November 2026).
const KICK_IN_BALL = { x: 0.4, y: 24.5 };
const GK = { x: 15, y: 1 };
const ourKickIn = (taker, close, far, back) => [taker, close, far, back, GK];

test('jobs, our kick-in: different set-ups that do every job all count', () => {
  const shape = team.shapes.ourKickIn;
  const setups = [
    // Short pass down the line, long pass up the line, back player central.
    ourKickIn(KICK_IN_BALL, { x: 3, y: 18 }, { x: 3, y: 36 }, { x: 15, y: 8 }),
    // Short pass inside, long pass across to the middle.
    ourKickIn(KICK_IN_BALL, { x: 9, y: 25.5 }, { x: 21, y: 22 }, { x: 12, y: 11 }),
    // Short pass up the line, long pass into the middle up the pitch.
    ourKickIn(KICK_IN_BALL, { x: 3, y: 32.5 }, { x: 15, y: 32.5 }, { x: 21, y: 7.5 }),
  ];
  for (const players of setups) assert.equal(checkShape({ players, shape, grid, keepers: [4] }).ok, true, JSON.stringify(players));
});

test('jobs, our kick-in: a missing job is named', () => {
  const shape = team.shapes.ourKickIn;
  // Nobody close enough for a short pass.
  let fit = checkShape({ players: ourKickIn(KICK_IN_BALL, { x: 15, y: 18 }, { x: 15, y: 32.5 }, { x: 15, y: 8 }), shape, grid, keepers: [4] });
  assert.equal(fit.ok, false);
  assert.equal(fit.problems[0].line, 'shape.c5.close');
  // Nobody staying back.
  fit = checkShape({ players: ourKickIn(KICK_IN_BALL, { x: 3, y: 18 }, { x: 15, y: 32.5 }, { x: 21, y: 25.5 }), shape, grid, keepers: [4] });
  assert.equal(fit.ok, false);
  assert.equal(fit.problems[0].line, 'shape.c5.back');
  // Two close and nobody further away: no longer pass.
  fit = checkShape({ players: ourKickIn(KICK_IN_BALL, { x: 3, y: 18 }, { x: 3, y: 30 }, { x: 15, y: 8 }), shape, grid, keepers: [4] });
  assert.equal(fit.ok, false);
  assert.equal(fit.problems[0].line, 'shape.c5.inside');
});

test('jobs, their kick-in: each nearby player of theirs has one of ours goal side', () => {
  const shape = team.shapes.theirKickIn;
  const [, , downLine, upLine, insider] = team.opponents.theirKickIn;
  const marks = shape.spots.filter((sp) => sp.job?.mark).map((sp) => sp.job.mark);
  assert.deepEqual(marks, [downLine, upLine, insider]);
  const ok = [
    [GK, { x: 21, y: 7.5 }, { x: 21, y: 18 }, { x: 15, y: 14.5 }, { x: 15, y: 7.5 }],
    [GK, { x: 27, y: 4 }, { x: 22, y: 17 }, { x: 18, y: 13 }, { x: 12, y: 9 }],
  ];
  for (const players of ok) assert.equal(checkShape({ players, shape, grid, keepers: [0] }).ok, true, JSON.stringify(players));
  // Standing beside their up-the-line player but on the wrong side (nearer
  // their goal) does not count.
  const wrongSide = [GK, { x: 21, y: 7.5 }, { x: 23, y: 25 }, { x: 15, y: 14.5 }, { x: 15, y: 7.5 }];
  const fit = checkShape({ players: wrongSide, shape, grid, keepers: [0] });
  assert.equal(fit.ok, false);
  assert.equal(fit.problems[0].line, 'shape.c6.up');
});

test('jobs, kick-ins: every example place does its job and keeps the rule', () => {
  for (const key of ['ourKickIn', 'theirKickIn']) {
    const shape = team.shapes[key];
    const players = shape.spots.map((sp) => resolveAt(sp.at, grid));
    assert.equal(checkShape({ players, shape, grid }).ok, true, key);
  }
});
