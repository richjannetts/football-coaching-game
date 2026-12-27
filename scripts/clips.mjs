// Lists every clip the game can ever ask for, from the game's own data.
import { readFileSync } from 'node:fs';
import { voiceParts, slotsIn, isNameSlot, nameKey } from '../src/lib/voice.js';
import { scoreWords, finalWords } from '../src/lib/difficulty.js';
import { kitWords, ourKitChoice } from '../src/lib/myteam.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../src/data/${path}`, import.meta.url), 'utf8'));

const PLACES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const CUSTOM = 'A name she made up'; // stands for any value we have not recorded

// What the recordings know. Saved in clips.json, so the game knows it too.
export function knownValues() {
  const team = read('team.json');
  return {
    names: [...new Set([...team.squad.map((p) => p.name).filter(Boolean), ...read('voice-names.json').names])],
    team: [team.teamName],
    them: [team.opponentName, ...read('replays.json').opponents.map((o) => o.name)],
    colours: [kitWords(team, ourKitChoice(team, null))],
  };
}

export const asSets = (k) => ({
  names: new Set(k.names.map(nameKey)),
  team: new Set(k.team),
  them: new Set(k.them),
  colours: new Set(k.colours),
});

// A name the voice says next to a piece of a sentence, so the piece sounds
// natural. It is cut off again afterwards. Poppy, because lips close for the
// P, which leaves a clean place to cut.
const STAND_IN = 'Poppy';
// A short silence, in words ElevenLabs understands. It marks a clean place to
// cut before sounds that would otherwise run together. Never heard in the game.
export const GAP = '<break time="0.25s" /> ';

// Returns [{ id, words, before, after, beforeName }]: each different clip once,
// with the first line that needs it. before and after are what to say around
// a piece of a sentence. beforeName: a name comes straight after the clip. Every line's usual wording comes first, so if credits run out
// part way the most useful clips already exist.
export function allClips(known = knownValues()) {
  const sets = asSets(known);
  const { rounds } = read('levels.json').cup;
  const scores = (say) => [0, 1, 2, 3].flatMap((us) => [0, 1, 2].map((them) => say(us, them)));

  const valuesFor = (key, id) => {
    if (isNameSlot(key)) return ['', known.names[0]];
    if (key in { team: 1, them: 1, colours: 1 }) return [...known[key], CUSTOM];
    if (key === 'round') return rounds.map((r) => r.spoken);
    if (key === 'score') return scores(scoreWords);
    if (key === 'final') return scores(finalWords);
    if (key === 'levelNo') {
      // "Level two done" says the moment's place in its round.
      const level = Number(id.match(/^c(\d+)\./)[1]);
      return [...new Set(rounds.map((r) => r.halves.flat().indexOf(level) + 1).filter(Boolean))].map((n) => PLACES[n]);
    }
    throw new Error(`Line ${id} has a new kind of slot, {${key}}. Tell scripts/clips.mjs what it can say.`);
  };

  // Game sounds (sfx) are made in code, not spoken.
  const perLine = read('script.json').lines.filter((line) => !line.id.startsWith('sfx.')).map((line) => {
    let sets2 = [{}];
    for (const key of new Set(slotsIn(line.text))) {
      sets2 = valuesFor(key, line.id).flatMap((v) => sets2.map((s) => ({ ...s, [key]: v })));
    }
    return sets2.map((vars) => {
      const parts = voiceParts(line, vars, sets);
      return parts.flatMap((p, i) => (p.words ? [{ id: line.id, words: p.words, ...around(p.words, parts[i - 1], parts[i + 1]) }] : []));
    });
  });

  const seen = new Map();
  const add = (clips) =>
    clips.forEach((c) => {
      if (!seen.has(c.words)) seen.set(c.words, c);
      else if (c.beforeName) seen.get(c.words).beforeName = true;
    });
  perLine.forEach((versions) => add(versions[0]));
  perLine.forEach((versions) => versions.forEach(add));
  return [...seen.values()];
}

function around(words, last, next) {
  const after = { call: `${STAND_IN}!`, end: `${STAND_IN}.`, start: `${STAND_IN} is ready.` };
  return {
    before: last?.name && /^[a-z]/.test(words) ? `${STAND_IN}${last.take === 'end' ? ',' : ''} ${GAP}` : '',
    after: next?.name && !/[.!?]$/.test(words) ? ` ${after[next.take]}` : '',
    beforeName: !!next?.name,
  };
}
