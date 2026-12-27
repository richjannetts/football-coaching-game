// Works out which recorded clips make up a spoken line.
//
// Most lines are one clip. A line with a player's name or the score in it is
// a few clips played back to back: "A pass across to" + "Olivia" + "Good
// thinking!". Clips are looked up by their words, so a line whose words have
// changed can never play an old recording.
//
// No imports, so it is easy to test. The game (narrator.js) and the clip
// maker (scripts/voices.mjs) both use it, so they always agree.

// Slots filled with one of our players' names.
const NAME_SLOTS = ['name', 'mate', 'runner', 'shooter', 'defender', 'keeper', 'back'];
// Slots filled with a whole short sentence, such as "It's one each".
const PHRASE_SLOTS = ['score', 'final'];
// Slots she can change to anything. Only the game's own values are recorded.
const FREE_SLOTS = { team: 'our team', them: 'the other team', colours: null };

export const NAME_TAKES = ['call', 'start', 'end'];

const SLOT = /(,?\s*)\{(\w+)(?:\|([^}]*))?\}/g;

// The words of a clip, tidied: no stray punctuation or spaces at the start.
const tidy = (words) => words.replace(/^[\s.,!?]+/, '').replace(/\s+/g, ' ').trim();

export const nameKey = (name) => String(name || '').trim().toLowerCase();

// line: { text, plain? } from script.json.
// vars: the values for its slots.
// known: { names: Set of nameKey, team: Set, them: Set, colours: Set }: what has been recorded.
// Returns clips in order: { words } or { name, take }. A name sounds different
// in different places, so it has three takes: 'call' is said to her ("Well
// done, Olivia!"), 'start' runs on into the next word ("Olivia takes..."), and
// 'end' comes before a pause ("A pass to Olivia.").
export function voiceParts(line, vars, known) {
  const value = (key) => String(vars[key] || '').trim();
  const unknown = Object.keys(FREE_SLOTS).some((key) => line.text.includes(`{${key}`) && value(key) && !known[key].has(value(key)));
  const text = unknown && line.plain ? line.plain : line.text;

  const cut = text.includes('{');
  const parts = [];
  let words = '';
  const flush = () => {
    // A line with slots is cut at the end of each sentence, so versions of
    // it can share clips. A line without slots stays as one clip.
    for (const sentence of cut ? words.split(/(?<=[.!?])\s+/) : [words]) {
      const w = tidy(sentence);
      if (w) parts.push({ words: w });
    }
    words = '';
  };
  let at = 0;
  for (const m of text.matchAll(SLOT)) {
    const [all, before, key, fallback = ''] = m;
    words += text.slice(at, m.index);
    at = m.index + all.length;
    const v = value(key);
    if (NAME_SLOTS.includes(key)) {
      if (v && known.names.has(nameKey(v))) {
        words += before;
        flush();
        const pause = at >= text.length || /[.,!?]/.test(text[at]);
        parts.push({ name: nameKey(v), take: key === 'name' ? 'call' : pause ? 'end' : 'start' });
      } else if (key !== 'name') {
        words += before + fallback;
      } // her own name is simply left out, with the comma before it
    } else if (PHRASE_SLOTS.includes(key)) {
      words += before;
      flush();
      parts.push({ words: `${v || fallback}.` });
    } else if (key in FREE_SLOTS) {
      words += before + (v && known[key].has(v) ? v : fallback || FREE_SLOTS[key]);
    } else {
      words += before + (v || fallback);
    }
  }
  words += text.slice(at);
  flush();
  return parts;
}

// Every slot in a line: ['mate', 'name'].
export const slotsIn = (text) => [...text.matchAll(SLOT)].map((m) => m[2]);
export const isNameSlot = (key) => NAME_SLOTS.includes(key);
