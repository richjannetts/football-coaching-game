// Just enough MP3 knowledge to make clips that join up. An MP3 is a row of
// small sound frames, often with a label at the front saying how long the
// file is. When the game joins clips, a leftover label would make the phone
// stop early, so we keep only the sound frames.
const RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
const KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

function frameAt(b, i) {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1] >> 3) & 3; // 3 is MPEG1, 2 is MPEG2, 0 is MPEG2.5
  const layer = (b[i + 1] >> 1) & 3; // 1 is Layer III
  const rate = RATES[version]?.[(b[i + 2] >> 2) & 3];
  const kbps = (version === 3 ? KBPS_V1 : KBPS_V2)[b[i + 2] >> 4];
  if (layer !== 1 || !rate || !kbps) return null;
  const samples = version === 3 ? 1152 : 576;
  const size = Math.floor(((samples / 8) * kbps * 1000) / rate) + ((b[i + 2] >> 1) & 1);
  return { size, seconds: samples / rate };
}

// Every MP3 starts with a short silence that the format itself adds. A clip
// made to join on with no gap has that first frame dropped, and stops at the
// frame where its sound stops. These are the numbers of sound samples.
export const FRAME = 1152;
export const LEAD_IN = 1105;

// Returns { bytes, seconds } with only the sound frames kept. frames: [from,
// to] keeps only those frames.
export function soundOnly(input, keep = null) {
  const b = Buffer.from(input);
  let i = 0;
  if (b.toString('latin1', 0, 3) === 'ID3') {
    i = 10 + ((b[6] & 127) << 21) + ((b[7] & 127) << 14) + ((b[8] & 127) << 7) + (b[9] & 127);
  }
  const frames = [];
  let seconds = 0;
  while (i < b.length) {
    const f = frameAt(b, i);
    if (!f) {
      i++;
      continue;
    }
    if (i + f.size > b.length) break; // cut off part way
    const frame = b.subarray(i, i + f.size);
    const label = frames.length === 0 && /Xing|Info|VBRI/.test(frame.toString('latin1', 0, 60));
    if (!label) {
      frames.push(frame);
      seconds += f.seconds;
    }
    i += f.size;
  }
  if (!frames.length) throw new Error('That is not an MP3 file.');
  if (keep) {
    const kept = frames.slice(...keep);
    return { bytes: Buffer.concat(kept), seconds: (seconds / frames.length) * kept.length };
  }
  return { bytes: Buffer.concat(frames), seconds };
}
