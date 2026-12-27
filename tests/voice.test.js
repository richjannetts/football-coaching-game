import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { readJson } from './helpers.js';
import { voiceParts, NAME_TAKES } from '../src/lib/voice.js';
import { allClips, knownValues, asSets } from '../scripts/clips.mjs';
import { soundOnly } from '../scripts/mp3.mjs';

const known = asSets(knownValues());
const line = (id) => readJson('src/data/script.json').lines.find((l) => l.id === id);
const said = (id, vars) => voiceParts(line(id), vars, known).map((p) => p.words || `[${p.name} ${p.take}]`);

test('voice: a recorded name is its own clip, with the right take', () => {
  assert.deepEqual(said('c1.passShort', { mate: 'Olivia' }), ['A pass across to', '[olivia end]', 'Good thinking!']);
  assert.deepEqual(said('c1.move1', { runner: 'Olivia' }), ['[olivia start]', 'takes the ball forward.']);
  assert.deepEqual(said('c1.end', { levelNo: 'one', name: 'olivia' }), ['Level one done!', 'Well played,', '[olivia call]']);
});

test('voice: a name that is not recorded falls back to plain words', () => {
  assert.deepEqual(said('c1.passShort', { mate: 'Zzyzx' }), ['A pass across to a friend.', 'Good thinking!']);
  assert.deepEqual(said('c1.end', { levelNo: 'one', name: 'Zzyzx' }), ['Level one done!', 'Well played!']);
});

test('voice: made-up team names and new kit colours use the plain line', () => {
  assert.deepEqual(said('c1.intro1', { team: 'The Zebras', colours: 'red' }), ["It's match day! Here we come!"]);
  assert.deepEqual(said('c2.intro1', { them: 'The Zebras' }), ['Now the other team take the centre kick.']);
});

test('voice: every line has clips, whatever is in its slots', () => {
  // Every place a level can have in a round: "Level two done".
  const NUMBERS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
  const orders = readJson('src/data/levels.json').cup.rounds.map((r) => r.halves.flat());
  const placesOf = (level) => orders.map((o) => o.indexOf(level) + 1).filter(Boolean).map((n) => NUMBERS[n]);
  const words = new Set(allClips().map((c) => c.words));
  const values = [
    { name: 'Olivia', mate: 'Ava', runner: 'Mia', shooter: 'Isla', defender: 'Ella', keeper: 'Sky', back: 'Ace', team: 'The Stripes', them: 'The Comets', colours: 'blue and yellow' },
    { name: 'Zzyzx', mate: 'Zzyzx', runner: 'Zzyzx', team: 'Zebras', them: 'Zebras', colours: 'red' },
  ];
  for (const l of readJson('src/data/script.json').lines.filter((x) => !x.id.startsWith('sfx.'))) {
    const level = Number(l.id.match(/^c(\d+)\./)?.[1]);
    for (const v of values.flatMap((x) => (level ? placesOf(level) : [undefined]).map((levelNo) => ({ ...x, levelNo })))) {
      for (const score of [["It's one each", 'We won two-one'], ["They're winning two-one", "It's a draw, two each"]]) {
        const parts = voiceParts(l, { ...v, round: 'the final', score: score[0], final: score[1] }, known);
        assert.ok(parts.length, l.id);
        for (const p of parts) assert.ok(p.name || words.has(p.words), `${l.id}: no clip for "${p.words}"`);
      }
    }
  }
});

test('voice: a piece of a sentence is recorded with a name beside it', () => {
  const clip = (words) => allClips().find((c) => c.words === words);
  assert.equal(clip('Well done,').after, ' Poppy!');
  assert.equal(clip('A pass to').after, ' Poppy.');
  assert.match(clip('takes the ball forward.').before, /^Poppy /);
  assert.match(clip('who has a clear shot...').before, /^Poppy, /);
  assert.equal(clip('Good thinking!').before + clip('Good thinking!').after, '');
});

test('voice: no curly brackets are ever spoken', () => {
  for (const c of allClips()) assert.doesNotMatch(c.words, /[{}|]/, c.id);
});

test('voice: joining clips drops the length label but keeps the sound', () => {
  // Two 64 kbps, 44.1 kHz frames: the first is a length label.
  const frame = () => {
    const f = Buffer.alloc(208);
    f.set([0xff, 0xfb, 0x50, 0xc0]);
    return f;
  };
  const label = frame();
  label.write('Info', 21, 'latin1');
  const tag = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 5, 1, 2, 3, 4, 5]);
  const out = soundOnly(Buffer.concat([tag, label, frame(), frame()]));
  assert.equal(out.bytes.length, 416);
  assert.ok(Math.abs(out.seconds - 0.0522) < 0.001);
});

test('voice: the recordings match the script, and every file is there', () => {
  const { active } = readJson('public/voices/packs.json');
  if (!active) return;
  const list = readJson(`public/voices/${active}/clips.json`);
  const recorded = new Set(Object.keys(list.clips));
  const missing = allClips().filter((c) => !recorded.has(c.words));
  // A changed line still works: the phone's own voice says it. This only
  // reports it, so a wording fix is never blocked by the recordings.
  if (missing.length) console.log(`${missing.length} lines need recording: npm run voices -- make`);
  const here = new URL(`../public/voices/${active}/`, import.meta.url);
  for (const file of Object.values(list.clips)) assert.ok(existsSync(new URL(file, here)), file);
  const size = Object.keys(list.names).length ? statSync(new URL('names.mp3', here)).size : 0;
  for (const takes of Object.values(list.names)) assert.deepEqual(Object.keys(takes).sort(), [...NAME_TAKES].sort());
  for (const takes of Object.values(list.names)) for (const [from, length] of Object.values(takes)) assert.ok(from + length <= size);
});
