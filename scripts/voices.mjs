// Makes the recorded voice with ElevenLabs. See "The recorded voice" in README.md.
//
//   npm run voices                          what is missing, and the credits it needs. Free.
//   npm run voices -- list                  the voices saved in the account. Free.
//   npm run voices -- sample "Name" ...     the same few lines in each voice, to compare
//   npm run voices -- make "Name"           make every missing clip
//   npm run voices -- make "Name" --lines   ... but leave the players' names for later
//   npm run voices -- make "Name" --all     start again, for a new voice or new settings
//   npm run voices -- tidy                  redo the volume and gaps from the saved originals. Free.
//
// Only missing or changed lines are made, so it is safe to stop and run again.
// The key never goes in the code. It is added to each request outside this
// program (a "network secret"), or read from ELEVENLABS_API_KEY.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allClips, knownValues } from './clips.mjs';
import { tidy, pauseAfter } from './tidy.mjs';
import { nameKey } from '../src/lib/voice.js';

const PACK = 'coach';
const API = 'https://api.elevenlabs.io/v1';
const SETTINGS = {
  model: 'eleven_multilingual_v2',
  format: 'mp3_44100_128',
  voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, speed: 0.95 },
};
const SAMPLE = [
  "It's match day! We're The Stripes, in blue and yellow.",
  'The rule says: stay five big steps away until the ball is kicked.',
  'Not quite. Have another look at our back player.',
  'Goal! We were ready, so we could pass and score.',
].join('\n\n');

const voicesDir = fileURLToPath(new URL('../public/voices/', import.meta.url));
const dir = `${voicesDir}${PACK}/`;
const listFile = `${dir}clips.json`;
const namesFile = `${dir}names.mp3`;
// The originals as ElevenLabs sent them, so changing the volume or the gaps
// never costs credits. Not in the repository.
const rawDir = process.env.VOICE_RAW_DIR || fileURLToPath(new URL('../.voice-raw/', import.meta.url));
const AT_ONCE = 3; // requests at the same time

const load = () => (existsSync(listFile) ? JSON.parse(readFileSync(listFile, 'utf8')) : { voice: null, settings: null, clips: {}, names: {} });
function save(list) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(listFile, `${JSON.stringify(list, null, 1)}\n`);
}

async function call(path, body) {
  const headers = { 'content-type': 'application/json' };
  if (process.env.ELEVENLABS_API_KEY) headers['xi-api-key'] = process.env.ELEVENLABS_API_KEY;
  for (let tries = 1; ; tries++) {
    const res = await fetch(`${API}${path}`, { method: body ? 'POST' : 'GET', headers, body: body && JSON.stringify(body) });
    if (res.ok) return res;
    if ((res.status === 429 || res.status >= 500) && tries < 5) {
      await new Promise((r) => setTimeout(r, 2000 * tries));
      continue;
    }
    throw new Error(`ElevenLabs said ${res.status}: ${(await res.text()).slice(0, 400)}`);
  }
}

async function speak(voiceId, text, around = {}) {
  const res = await call(`/text-to-speech/${voiceId}?output_format=${SETTINGS.format}`, { text, model_id: SETTINGS.model, voice_settings: SETTINGS.voice_settings, ...around });
  return Buffer.from(await res.arrayBuffer());
}

// A piece of a sentence sounds flat on its own, so we tell ElevenLabs what is
// said on the other side of it. Those extra words are not spoken.
const around = (words) => ({
  ...(/^[a-z]/.test(words) && { previous_text: 'Olivia ' }),
  ...(!/[.!?]$/.test(words) && { next_text: ' Olivia.' }),
});

async function each(jobs, work) {
  const queue = [...jobs];
  let done = 0;
  const worker = async () => {
    while (queue.length) {
      await work(queue.shift());
      if (++done % 50 === 0) console.log(`${done} of ${jobs.length}`);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
}

async function findVoice(wanted) {
  const { voices } = await (await call('/voices')).json();
  const w = wanted.toLowerCase();
  const hits = voices.filter((v) => v.voice_id === wanted || v.name.toLowerCase() === w);
  const found = hits.length ? hits : voices.filter((v) => v.name.toLowerCase().startsWith(w));
  if (found.length !== 1) throw new Error(`${found.length} voices match "${wanted}". Run: npm run voices -- list`);
  return found[0];
}

// What still needs making, and what is no longer used.
function plan(list) {
  const wanted = allClips();
  const words = new Set(wanted.map((c) => c.words));
  return {
    clips: wanted.filter((c) => !list.clips[c.words] || !existsSync(dir + list.clips[c.words])),
    stale: Object.keys(list.clips).filter((w) => !words.has(w)),
    names: knownValues().names.flatMap((name) => ['start', 'end'].filter((take) => !list.names[nameKey(name)]?.[take]).map((take) => ({ name, take }))),
  };
}
const letters = (texts) => texts.reduce((n, t) => n + t.length, 0);

async function make(voice, list, { linesOnly }) {
  const todo = plan(list);
  for (const w of todo.stale) {
    rmSync(dir + list.clips[w], { force: true });
    delete list.clips[w];
  }
  const { team, them, colours } = knownValues();
  Object.assign(list, { voice: { id: voice.voice_id, name: voice.name }, settings: SETTINGS, known: { team, them, colours } });
  save(list);

  mkdirSync(rawDir, { recursive: true });
  const used = new Set(Object.values(list.clips));
  for (const clip of todo.clips) {
    clip.file = list.clips[clip.words] || `${clip.id}.mp3`;
    if (!list.clips[clip.words]) for (let n = 2; used.has(clip.file); n++) clip.file = `${clip.id}-${n}.mp3`;
    used.add(clip.file);
  }
  await each(todo.clips, async ({ words, file }) => {
    const raw = await speak(voice.voice_id, words, around(words));
    writeFileSync(rawDir + file, raw);
    writeFileSync(dir + file, tidy(raw, pauseAfter(words)).bytes);
    list.clips[words] = file;
    save(list); // after every clip, so nothing paid for is lost
  });
  if (linesOnly) return;

  await each(todo.names, async ({ name, take }) => {
    const raw =
      take === 'start'
        ? await speak(voice.voice_id, name, { next_text: ' takes the ball forward.' })
        : await speak(voice.voice_id, `${name}!`, { previous_text: 'Well played, ' });
    writeFileSync(rawName(nameKey(name), take), raw);
    addName(list, nameKey(name), take, raw);
  });
}

// Names all go in one file, with a note of where each one starts.
const rawName = (key, take) => `${rawDir}name-${key}-${take}.mp3`;
function addName(list, key, take, raw) {
  const { bytes } = tidy(raw, take === 'end' ? pauseAfter('!') : 0);
  const at = existsSync(namesFile) ? statSync(namesFile).size : 0;
  appendFileSync(namesFile, bytes);
  (list.names[key] ||= {})[take] = [at, bytes.length];
  save(list);
}

function tidyAgain(list) {
  const takes = Object.entries(list.names).flatMap(([key, t]) => Object.keys(t).map((take) => [key, take]));
  const needed = [...Object.values(list.clips).map((f) => rawDir + f), ...takes.map(([key, take]) => rawName(key, take))];
  const missing = needed.filter((f) => !existsSync(f));
  if (missing.length) throw new Error(`${missing.length} originals are not in ${rawDir}.`);
  for (const [words, file] of Object.entries(list.clips)) writeFileSync(dir + file, tidy(readFileSync(rawDir + file), pauseAfter(words)).bytes);
  rmSync(namesFile, { force: true });
  list.names = {};
  for (const [key, take] of takes) addName(list, key, take, readFileSync(rawName(key, take)));
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const [command = 'plan', ...wanted] = args.filter((a) => !a.startsWith('--'));
  const list = load();

  if (command === 'plan') {
    const { clips, stale, names } = plan(list);
    const c = letters(clips.map((x) => x.words));
    const n = letters(names.map((x) => (x.take === 'end' ? `${x.name}!` : x.name)));
    console.log(`${clips.length} line clips to make: about ${c} credits.`);
    console.log(`${names.length} name takes to make: about ${n} credits.`);
    console.log(`${stale.length} old clips to remove. Total: about ${c + n} credits.`);
  } else if (command === 'list') {
    const { voices } = await (await call('/voices')).json();
    for (const v of voices) console.log(`${v.name}  (${v.labels?.gender || '?'}, ${v.labels?.accent || '?'})  ${v.voice_id}`);
  } else if (command === 'sample') {
    const out = process.env.SAMPLE_DIR || 'voice-samples';
    mkdirSync(out, { recursive: true });
    for (const name of wanted) {
      const voice = await findVoice(name);
      const file = `${out}/${voice.name.replace(/[^\w]+/g, '-').toLowerCase()}.mp3`;
      writeFileSync(file, tidy(await speak(voice.voice_id, SAMPLE), 0.3).bytes);
      console.log(file);
    }
  } else if (command === 'tidy') {
    tidyAgain(list);
    console.log('Done.');
  } else if (command === 'make') {
    if (!wanted[0] && !list.voice) throw new Error('Which voice? npm run voices -- make "Name"');
    const voice = await findVoice(wanted[0] || list.voice.id);
    const changed = list.voice && (list.voice.id !== voice.voice_id || JSON.stringify(list.settings) !== JSON.stringify(SETTINGS));
    if (changed && !flags.has('--all')) throw new Error('The voice or its settings changed. Add --all to make every clip again (this uses credits for all of them).');
    let start = list;
    if (flags.has('--all')) {
      rmSync(dir, { recursive: true, force: true });
      start = load();
    }
    await make(voice, start, { linesOnly: flags.has('--lines') });
    const packsFile = `${voicesDir}packs.json`;
    const packs = JSON.parse(readFileSync(packsFile, 'utf8'));
    packs.active = PACK;
    writeFileSync(packsFile, `${JSON.stringify(packs, null, 2)}\n`);
    console.log('Done. The game now uses this voice.');
  } else {
    throw new Error(`I do not know "${command}". The commands are at the top of scripts/voices.mjs.`);
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
