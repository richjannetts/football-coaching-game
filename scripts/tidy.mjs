// Tidies one recording so it joins up well with the others: cuts the silence
// off both ends, brings every clip to the same loudness, and leaves a short
// pause after a sentence. Needs the free ffmpeg program.
import { spawnSync } from 'node:child_process';
import { soundOnly } from './mp3.mjs';

const RATE = 44100;
const STEP = 441; // look at the sound in hundredths of a second
const LOUDNESS = 0.11; // average level of the speaking parts, where 1 is the most a file can hold

function ffmpeg(args, input) {
  const run = spawnSync('ffmpeg', ['-loglevel', 'error', ...args], { input, maxBuffer: 1 << 28 });
  if (run.error) throw new Error('Making the voice needs ffmpeg, a free sound tool. It is not installed here.');
  if (run.status) throw new Error(`ffmpeg: ${run.stderr}`);
  return run.stdout;
}

// Seconds of quiet to leave after a clip, from how its words end.
export const pauseAfter = (words) => (/[.!?]$/.test(words) ? 0.3 : /,$/.test(words) ? 0.08 : 0.02);

export function tidy(mp3, pause) {
  const raw = ffmpeg(['-i', 'pipe:0', '-f', 'f32le', '-ac', '1', '-ar', String(RATE), 'pipe:1'], mp3);
  const sound = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const levels = [];
  for (let i = 0; i < sound.length; i += STEP) {
    const part = sound.subarray(i, i + STEP);
    levels.push(Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length));
  }
  const loudest = Math.max(...levels);
  if (!(loudest > 0.0005)) throw new Error('A recording came back silent.');
  const heard = (level) => level > loudest * 0.012;
  const from = Math.max(0, levels.findIndex(heard) - 2) * STEP;
  const to = Math.min(sound.length, (levels.findLastIndex(heard) + 4) * STEP);

  const speaking = levels.filter((level) => level > loudest * 0.1);
  const gain = LOUDNESS / Math.sqrt(speaking.reduce((sum, x) => sum + x * x, 0) / speaking.length);
  const out = new Float32Array(to - from + Math.round(pause * RATE));
  const fade = STEP / 2;
  for (let i = from; i < to; i++) {
    const edge = Math.min(1, (i - from) / fade, (to - i) / fade); // no clicks at the cuts
    out[i - from] = sound[i] * gain * edge;
  }
  return soundOnly(
    ffmpeg(
      ['-f', 'f32le', '-ac', '1', '-ar', String(RATE), '-i', 'pipe:0', '-af', 'alimiter=limit=0.89:level=0', '-c:a', 'libmp3lame', '-b:a', '64k', '-reservoir', '0', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', 'pipe:1'],
      Buffer.from(out.buffer),
    ),
  );
}
