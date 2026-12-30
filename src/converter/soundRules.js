/**
 * The sound of a video or a sound file, as the Converter makes it: which files
 * have one, into what, and how good. No DOM: soundRules.test.js.
 */
export const SOUNDS = Object.freeze({
  mp3: { ext: "mp3", mime: "audio/mpeg", rated: true },
  m4a: { ext: "m4a", mime: "audio/mp4", rated: false },
  wav: { ext: "wav", mime: "audio/wav", rated: false },
});
export const RATES = Object.freeze([128, 192, 320]);

const NAMES = /\.(mp4|m4v|mov|webm|mkv|ts|mp3|m4a|m4b|aac|wav|ogg|oga|opus|flac|weba)$/i;
/** A video, or a sound by itself. */
export const isSoundFile = (file) => !!file && (/^(video|audio)\//.test(file.type || "") || NAMES.test(file.name || ""));

export const normalizeSound = ({ soundFormat, soundRate } = {}) => ({
  soundFormat: SOUNDS[soundFormat] ? soundFormat : "mp3",
  soundRate: RATES.includes(Number(soundRate)) ? Number(soundRate) : 192,
});

/** What of the settings makes another file: the quality only where there is one. */
export function soundKey(prefs) {
  const { soundFormat, soundRate } = normalizeSound(prefs);
  return SOUNDS[soundFormat].rated ? `${soundFormat}|${soundRate}` : soundFormat;
}

/** Every player takes these; what lies elsewhere goes to the one it is a part of. */
export const rateFor = (hz) => ([32000, 44100, 48000].includes(hz) ? hz : hz % 11025 === 0 ? 44100 : 48000);

const KBPS = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], // MPEG 1
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], // MPEG 2
];
/** The MP3 frames that are whole in these bytes, and what is left over. */
export function framesIn(bytes) {
  const frames = [];
  let at = 0;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) {
      at++;
      continue;
    }
    const version = (bytes[at + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
    const first = version === 3;
    const kbps = KBPS[first ? 0 : 1][bytes[at + 2] >> 4];
    const hz = [44100, 48000, 32000][(bytes[at + 2] >> 2) & 3] / (first ? 1 : version === 2 ? 2 : 4);
    if (!kbps || !hz) {
      at++;
      continue;
    }
    const size = Math.floor(((first ? 144 : 72) * kbps * 1000) / hz) + ((bytes[at + 2] >> 1) & 1);
    if (at + size > bytes.length) break;
    frames.push(bytes.slice(at, at + size));
    at += size;
  }
  return { frames, rest: bytes.slice(at) };
}

/** 75 → "1:15" */
export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
}
