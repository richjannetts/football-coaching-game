// The lead-in before each level (Rich asked, 8th December 2026): a few
// picture pages that say what the restart is, what the rule says, and how
// we play it in our team, before the puzzle. The words and pictures are in
// src/data/leadins.json. This file picks the pages and draws the pictures.
//
// The pictures are like Coach's whiteboard: a small pitch, seen from
// above, with our goal at the bottom. They show the idea, never the exact
// spots, so the puzzle is still hers to solve.

import leadIns from '../data/leadins.json';
import { s, h } from './svg.js';
import { footballSvg } from './ball.js';
import { kitFor } from './teamState.js';
import { avatarSvg } from './avatar.js';

const LENGTH = 40;
const WIDTH = 30;
const BOX = { width: 16, depth: 7.5 };
const SPOT = 7; // the penalty spot, in yards from the goal line

// The pages for level n. full: every page, the first time she plays it.
// Otherwise only the rule page, with a way to hear it all again.
export function leadInPages(n, { full = true } = {}) {
  const level = leadIns.levels[String(n)];
  if (!level) return [];
  if (full) return level.pages;
  return [level.pages[level.short ?? 0]];
}

export const hasLeadIn = (n) => !!leadIns.levels[String(n)];

// Every line id the lead-ins speak, for the tests.
export const leadInLines = () => Object.values(leadIns.levels).flatMap((l) => l.pages.map((p) => p.line));

// The picture for one page. pic is a name ('when', 'captains') or a
// whiteboard drawing described in yards.
export function leadInPicture(pic, { profile, mates = [] } = {}) {
  if (pic === 'when') return whenPicture();
  if (pic === 'captains') return captainsPicture(profile, mates);
  return h('div', { class: 'story-pic lead-board' }, boardSvg(pic));
}

// ---------- The whiteboard pitch ----------

const Y = (y) => LENGTH - y;

function boardSvg(pic) {
  const svg = s('svg', { viewBox: `-2.5 -2.5 ${WIDTH + 5} ${LENGTH + 5}`, class: 'lead-pitch', 'aria-hidden': 'true' });
  const us = kitFor('us');
  const them = kitFor('them');
  const keeper = kitFor('keeper');

  // Grass, lines, boxes and goals.
  svg.append(s('rect', { x: 0, y: 0, width: WIDTH, height: LENGTH, rx: 0.6, class: 'lead-grass' }));
  if (pic.shade === 'ourHalf') svg.append(s('rect', { x: 0, y: LENGTH / 2, width: WIDTH, height: LENGTH / 2, class: 'lead-shade', fill: us.shirt }));
  if (pic.shade === 'theirBox') svg.append(s('rect', { x: WIDTH / 2 - BOX.width / 2, y: 0, width: BOX.width, height: BOX.depth, class: 'lead-shade lead-shade-box' }));
  svg.append(
    s('rect', { x: 0, y: 0, width: WIDTH, height: LENGTH, class: 'lead-line' }),
    s('line', { x1: 0, y1: LENGTH / 2, x2: WIDTH, y2: LENGTH / 2, class: 'lead-line' }),
    s('circle', { cx: WIDTH / 2, cy: LENGTH / 2, r: 0.45, class: 'lead-mark' }),
    s('rect', { x: WIDTH / 2 - BOX.width / 2, y: 0, width: BOX.width, height: BOX.depth, class: 'lead-line' }),
    s('rect', { x: WIDTH / 2 - BOX.width / 2, y: LENGTH - BOX.depth, width: BOX.width, height: BOX.depth, class: 'lead-line' }),
    s('rect', { x: WIDTH / 2 - 3, y: -1.4, width: 6, height: 1.4, class: 'lead-goal' }),
    s('rect', { x: WIDTH / 2 - 3, y: LENGTH, width: 6, height: 1.4, class: 'lead-goal' })
  );
  if (pic.spot) svg.append(s('circle', { cx: WIDTH / 2, cy: SPOT, r: 0.45, class: 'lead-mark' }));

  // A line that glows: the halfway line, an end line or a side line.
  const glow = {
    halfway: [0, LENGTH / 2, WIDTH, LENGTH / 2],
    ourEnd: [0, LENGTH, WIDTH, LENGTH],
    theirEnd: [0, 0, WIDTH, 0],
    left: [0, 0, 0, LENGTH],
  }[pic.glow];
  if (glow) svg.append(s('line', { x1: glow[0], y1: glow[1], x2: glow[2], y2: glow[3], class: 'lead-glow' }));

  // The dotted helper ring, five yards round the ball.
  const ringAt = pic.ringAt || pic.ball;
  if (pic.ring && ringAt) svg.append(s('circle', { cx: ringAt[0], cy: Y(ringAt[1]), r: 5, class: 'lead-ring' }));

  // Dotted guide lines, such as from their player to our goal.
  (pic.guides || []).forEach(({ from, to }) => svg.append(s('line', { x1: from[0], y1: Y(from[1]), x2: to[0], y2: Y(to[1]), class: 'lead-guide' })));

  // Arrows: a pass (solid), a run (dashed) or a kick we never do (crossed out).
  (pic.arrows || []).forEach((a) => svg.append(arrow(a)));

  // Players: round tokens in each team's shirt colours.
  const token = (x, y, kit, cls) => s('circle', { cx: x, cy: Y(y), r: 1.7, class: `lead-player ${cls}`, fill: kit.shirt, stroke: kit.stripe || '#fff' });
  (pic.them || []).forEach(([x, y]) => svg.append(token(x, y, { shirt: them.shirt, stripe: '#fff' }, 'is-them')));
  if (pic.gk) svg.append(token(pic.gk[0], pic.gk[1], { shirt: keeper.shirt, stripe: '#fff' }, 'is-keeper'));
  (pic.us || []).forEach(([x, y]) => svg.append(token(x, y, us, 'is-us')));

  if (pic.ball) {
    const ball = footballSvg(1.1, { cls: 'lead-ball' });
    ball.setAttribute('transform', `translate(${pic.ball[0]} ${Y(pic.ball[1])})`);
    svg.append(ball);
  }
  return svg;
}

function arrow({ from, to, kind = 'pass', side = 'us' }) {
  const [x1, y1] = [from[0], Y(from[1])];
  const [x2, y2] = [to[0], Y(to[1])];
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = [0.5, -0.5].map((t) => `${(x2 - 2 * Math.cos(a + t)).toFixed(2)},${(y2 - 2 * Math.sin(a + t)).toFixed(2)}`);
  const cls = `lead-arrow is-${kind} is-${side}`;
  const g = s(
    'g',
    { class: cls },
    s('line', { x1, y1, x2: x2 - 1 * Math.cos(a), y2: y2 - 1 * Math.sin(a), class: 'lead-arrow-line' }),
    s('polygon', { points: `${x2},${y2} ${head.join(' ')}`, class: 'lead-arrow-head' })
  );
  if (kind === 'no') {
    // A red cross on the middle of the arrow: we never do this.
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    g.append(s('path', { d: `M${mx - 2} ${my - 2} L${mx + 2} ${my + 2} M${mx + 2} ${my - 2} L${mx - 2} ${my + 2}`, class: 'lead-cross' }));
  }
  return g;
}

// ---------- When a centre kick happens ----------
// Three little cards: the start (a whistle), half-time (a drink) and after
// a goal (the ball in the net).
function whenPicture() {
  const card = (...kids) => h('span', { class: 'lead-when-card' }, s('svg', { viewBox: '0 0 60 60', 'aria-hidden': 'true' }, ...kids));
  const whistle = card(
    s('rect', { x: 10, y: 24, width: 30, height: 18, rx: 9, class: 'lead-icon-metal' }),
    s('rect', { x: 34, y: 24, width: 18, height: 9, rx: 3, class: 'lead-icon-metal' }),
    s('circle', { cx: 22, cy: 33, r: 4, class: 'lead-icon-dark' }),
    s('path', { d: 'M14 18 L10 10 M24 16 L24 7 M34 18 L38 10', class: 'lead-icon-lines' })
  );
  const drink = card(
    s('rect', { x: 22, y: 8, width: 16, height: 7, rx: 2, class: 'lead-icon-cap' }),
    s('path', { d: 'M20 15 H40 L42 22 V52 Q42 55 39 55 H21 Q18 55 18 52 V22 Z', class: 'lead-icon-bottle' }),
    s('rect', { x: 18, y: 30, width: 24, height: 10, class: 'lead-icon-label' })
  );
  const ball = footballSvg(9, { cls: 'lead-icon-ball' });
  ball.setAttribute('transform', 'translate(30 36)');
  const net = [];
  for (let x = 10; x <= 50; x += 8) net.push(`M${x} 14 V52`);
  for (let y = 14; y <= 52; y += 8) net.push(`M8 ${y} H52`);
  const goal = card(s('path', { d: net.join(' '), class: 'lead-icon-net' }), s('path', { d: 'M8 52 V12 H52 V52', class: 'lead-icon-frame' }), ball);
  return h('div', { class: 'story-pic story-panel lead-when' }, h('div', { class: 'lead-when-row' }, whistle, drink, goal));
}

// ---------- Rock, paper, scissors ----------
// Two captains: her player, and one of the other team.
function captainsPicture(profile, mates) {
  const look = profile || mates[0] || {};
  const other = mates[1] || mates[0] || look;
  const fig = (l, kit, id) => h('span', { class: 'story-figure' }, avatarSvg(l, { size: 70, kit, idSuffix: id }));
  const hands = h('span', { class: 'lead-hands', 'aria-hidden': 'true' }, '✊', '✋', '✌️');
  return h('div', { class: 'story-pic story-panel' }, h('div', { class: 'story-grass lead-captains' }, fig(look, 'us', 'lead-cap-us'), hands, fig(other, 'them', 'lead-cap-them')));
}
