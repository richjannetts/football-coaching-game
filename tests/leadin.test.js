import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readJson } from './helpers.js';

// The lead-in before each level (Rich asked, 8th December 2026): what the
// restart is, what the rule says, and how we play it in our team.
const leadIns = readJson('src/data/leadins.json').levels;
const lines = new Map(readJson('src/data/script.json').lines.map((l) => [l.id, l.text]));
const levels = readJson('src/data/levels.json').matches.flatMap((m) => m.levels);

test('lead-ins: every level has one', () => {
  for (const n of levels) assert.ok(leadIns[String(n)], `level ${n} has no lead-in`);
});

test('lead-ins: every line is in the script', () => {
  for (const [n, level] of Object.entries(leadIns)) {
    for (const page of level.pages) assert.ok(lines.has(page.line), `level ${n} speaks ${page.line}, which is not in the script`);
  }
  assert.ok(lines.has('lead.again'));
});

test('lead-ins: each has a "The rule says" page and an "In our team" page, and the short page is the rule', () => {
  for (const [n, level] of Object.entries(leadIns)) {
    const texts = level.pages.map((p) => lines.get(p.line));
    assert.ok(texts.some((t) => t.startsWith('The rule says')), `level ${n} has no rule page`);
    assert.ok(texts.some((t) => t.startsWith('In our team')), `level ${n} has no "In our team" page`);
    assert.ok(texts[level.short].startsWith('The rule says'), `level ${n}'s short page is not the rule`);
  }
});

test('lead-ins: three short pages, or four for the very first level', () => {
  for (const [n, level] of Object.entries(leadIns)) assert.equal(level.pages.length, n === '1' ? 4 : 3, `level ${n}`);
});

test('lead-ins: every picture is a known scene or stays on the board', () => {
  for (const [n, level] of Object.entries(leadIns)) {
    for (const { pic } of level.pages) {
      if (typeof pic === 'string') {
        assert.ok(['when', 'captains'].includes(pic), `level ${n}: unknown picture ${pic}`);
        continue;
      }
      const points = [pic.ball, pic.gk, pic.ringAt, ...(pic.us || []), ...(pic.them || []), ...(pic.arrows || []).flatMap((a) => [a.from, a.to]), ...(pic.guides || []).flatMap((g) => [g.from, g.to])].filter(Boolean);
      for (const [x, y] of points) assert.ok(x >= -2 && x <= 32 && y >= -2 && y <= 42, `level ${n}: ${x},${y} is off the board`);
    }
  }
});
