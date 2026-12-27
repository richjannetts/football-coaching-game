// How much help she gets, restart by restart (Rich, 27th December 2026).
// The first match with a restart gives full help. Each new match with it
// gives a little less, but only if she managed last time without the
// glowing spots. Help never drops in the middle of a match.
//
// Steps: 0 full help, 1 less help, 2 least help. What each step does is in
// src/data/difficulty.json (its 'order').
//
// What is saved (store key 'help'), for each restart she has finished:
//   { "3": { step: 1,        the help she had last time
//            match: 4,       the match that was in
//            needed: false } the glowing spots came on last time }
// No imports, so it is easy to test.

export const LAST_STEP = 2;

// Two levels can be the same restart, such as their two centre kicks.
export const restartOf = (level, same = {}) => String(same[level] ?? level);

// Tidy whatever was saved. A player from before this was saved has already
// met every restart she has finished, so she starts one step down.
export function readHelp(saved, progress = {}, same = {}) {
  const out = {};
  if (saved && typeof saved === 'object') {
    for (const [id, r] of Object.entries(saved)) {
      if (!r || !Number.isInteger(r.step)) continue;
      out[id] = { step: Math.min(LAST_STEP, Math.max(0, r.step)), match: Number.isInteger(r.match) ? r.match : -1, needed: !!r.needed };
    }
    return out;
  }
  for (const key of Object.keys(progress)) {
    const level = key.match(/^ch(\d+)$/)?.[1];
    if (level && progress[key]) out[restartOf(level, same)] = { step: 0, match: -1, needed: false };
  }
  return out;
}

// The help for a restart in this match.
export function stepFor(help, restart, match) {
  const last = help[restart];
  if (!last) return 0;
  if (last.match === match || last.needed) return last.step;
  return Math.min(LAST_STEP, last.step + 1);
}

// She finished it. needed: did the glowing spots come on?
export function recordHelp(help, restart, match, needed) {
  return { ...help, [restart]: { step: stepFor(help, restart, match), match, needed: !!needed } };
}
