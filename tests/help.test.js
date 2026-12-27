// Help that fades for each restart (Rich, 27th December 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readHelp, restartOf, stepFor, recordHelp, LAST_STEP } from '../src/lib/help.js';
import { readJson } from './helpers.js';

const same = readJson('src/data/levels.json').cup.sameRestart;

test('help: a step for every entry in difficulty.json', () => {
  assert.equal(readJson('src/data/difficulty.json').order.length, LAST_STEP + 1);
});

test('help: full the first match, then one step less each match, never below the last', () => {
  let help = {};
  const steps = [];
  for (let match = 0; match < 5; match++) {
    steps.push(stepFor(help, '1', match));
    help = recordHelp(help, '1', match, false);
  }
  assert.deepEqual(steps, [0, 1, 2, 2, 2]);
});

test('help: never drops in the middle of a match', () => {
  const help = recordHelp({}, '2', 0, false);
  assert.equal(stepFor(help, '2', 0), 0);
  assert.equal(stepFor(help, '2', 1), 1);
});

test('help: stays the same if she needed the glowing spots last time', () => {
  let help = recordHelp({}, '3', 0, true);
  assert.equal(stepFor(help, '3', 1), 0);
  help = recordHelp(help, '3', 1, false);
  assert.equal(stepFor(help, '3', 2), 1);
});

test('help: their two centre kicks are the same restart', () => {
  assert.equal(restartOf(7, same), restartOf(2, same));
  assert.notEqual(restartOf(1, same), restartOf(2, same));
});

test('help: a player from before starts one step down on what she has finished', () => {
  const help = readHelp(null, { ch1: true, ch7: true, bonus3: true }, same);
  assert.equal(stepFor(help, '1', 5), 1);
  assert.equal(stepFor(help, '2', 5), 1);
  assert.equal(stepFor(help, '3', 5), 0);
  assert.deepEqual(readHelp({ 1: { step: 9 }, 2: 'x' }), { 1: { step: 2, match: -1, needed: false } });
});
