// Tidies one recording so it joins up well with the others: cuts the silence
// off both ends, brings every clip to the same loudness, and leaves a short
// pause after a sentence. Needs the free ffmpeg program.
import { spawnSync } from 'node:child_process';
import { soundOnly, FRAME, LEAD_IN } from './mp3.mjs';

const RATE = 44100;
const STEP = 441; // look at the sound in hundredths of a second
const EDGE = 400; // a hundredth of a second of quiet, so the first sound is not clipped
const LOUDNESS = 0.11; // average level of the speaking parts, where 1 is the most a file can hold

function ffmpeg(args, input) {
  const run = spawnSync('ffmpeg', ['-loglevel', 'error', ...args], { input, maxBuffer: 1 << 28 });
  if (run.error) throw new Error('Making the voice needs ffmpeg, a free sound tool. It is not installed here.');
  if (run.status) throw new Error(`ffmpeg: ${run.stderr}`);
  return run.stdout;
}

// Seconds of quiet to leave after a clip, from how its words end.
export const pauseAfter = (words) => (/[.!?]$/.test(words) ? 0.3 : /,$/.test(words) ? 0.08 : 0.02);

// The pause after a name, or before one, measured from the same voice reading
// whole sentences.
export const NAME_PAUSE = 0.18;

function listen(mp3) {
  const raw = ffmpeg(['-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1'], mp3);
  const sound = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const levels = [];
  for (let i = 0; i < sound.length; i += STEP) {
    const part = sound.subarray(i, i + STEP);
    levels.push(Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length));
  }
  const loudest = Math.max(...levels);
  if (!(loudest > 0.0005)) throw new Error('A recording came back silent.');
  const speaking = levels.filter((level) => level > loudest * 0.1);
  const gain = LOUDNESS / Math.sqrt(speaking.reduce((sum, x) => sum + x * x, 0) / speaking.length);
  return { sound, levels, loudest, gain };
}

export function tidy(mp3, pause) {
  const { sound, levels, loudest, gain } = listen(mp3);
  const heard = (level) => level > loudest * 0.012;
  const from = Math.max(0, levels.findIndex(heard) - 2) * STEP;
  const to = Math.min(sound.length, (levels.findLastIndex(heard) + 4) * STEP);
  const out = new Float32Array(to - from + Math.round(pause * RATE));
  const fade = STEP / 2;
  for (let i = from; i < to; i++) {
    const edge = Math.min(1, (i - from) / fade, (to - i) / fade); // no clicks at the cuts
    out[i - from] = sound[i] * gain * edge;
  }
  return soundOnly(toMp3(out));
}

function toMp3(out) {
  return ffmpeg(
    ['-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-i', 'pipe:0', '-af', 'alimiter=limit=0.89:level=0', '-c:a', 'libmp3lame', '-b:a', '64k', '-reservoir', '0', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'],
    Buffer.from(out.buffer),
  );
}

// Cuts one piece out of a longer recording, to join on to another piece with
// no gap. cut: [from, to] in seconds, where null means that end of the
// recording. The piece keeps the loudness it had in its sentence.
export function snip(mp3, [cutFrom, cutTo], pause = 0) {
  const { sound, levels, loudest, gain } = listen(mp3);
  const heard = (level) => level > loudest * 0.01;
  // Where another piece joins straight on, the last faint murmur goes too.
  const heardAtEnd = (level) => level > loudest * (cutTo == null ? 0.01 : 0.04);
  // Cut at the quietest moment near the edge of the word. The letter times can
  // be a little late, so look back further than forward. back: how far, in
  // hundredths of a second.
  const quietest = (seconds, back) => {
    const near = Math.round((seconds * RATE) / STEP);
    let best = Math.min(near, levels.length - 1);
    for (let i = Math.max(0, near - back); i <= Math.min(levels.length - 1, near + 2); i++) if (levels[i] < levels[best]) best = i;
    return best;
  };
  let a = cutFrom == null ? 0 : quietest(cutFrom, 20); // there is a silence before the piece
  let b = cutTo == null ? levels.length : quietest(cutTo, 6);
  while (a < b && !heard(levels[a])) a++; // no silence left at either end
  while (b > a && !heardAtEnd(levels[b - 1])) b--;
  if (b - a < 5) throw new Error('A cut left nothing to hear.');
  const from = Math.max(0, a - 1) * STEP;
  const to = Math.min(sound.length, (b + (cutTo == null ? 3 : 1)) * STEP); // let a soft ending fade
  const frames = Math.ceil((LEAD_IN + EDGE + to - from + pause * RATE) / FRAME);
  const out = new Float32Array(frames * FRAME - LEAD_IN);
  const fade = STEP / 2;
  for (let i = from; i < to; i++) {
    out[EDGE + i - from] = sound[i] * gain * Math.min(1, (i - from) / fade, (to - i) / fade);
  }
  return soundOnly(toMp3(out), [1, frames]);
}
