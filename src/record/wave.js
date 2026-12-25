/**
 * How loud a recording is, all along: for the line under its pictures, and to
 * find where nobody speaks.
 *
 * An hour of sound does not fit in memory, so it is cut into minutes the way
 * any recording is cut (mp4.js), and each is read by itself.
 */
import { readMp4, writeMp4 } from "./mp4.js";

/** Levels a second. */
export const RATE = 50;
const HEARD = 8000; // samples a second: plenty to know how loud it is
const PIECE = 60; // seconds

/** Calls `onMore(levels, from)` with the levels of each minute. False when there is no sound. */
export async function waveOf(blob, { onMore, stopped = () => false }) {
  const film = await readMp4(blob);
  if (!film?.tracks.some((t) => t.kind === "soun")) return false;
  const reader = new OfflineAudioContext(1, 1, HEARD);
  for (let from = 0; from < film.duration && !stopped(); from += PIECE) {
    const to = Math.min(film.duration, from + PIECE);
    if (to - from < 0.05) break;
    let heard;
    try {
      heard = await reader.decodeAudioData(await writeMp4(film, blob, { from, to, without: "vide" }).blob.arrayBuffer());
    } catch {
      continue; // a minute without a bit of sound in it
    }
    const levels = new Float32Array(Math.round((to - from) * RATE));
    const step = HEARD / RATE;
    for (let c = 0; c < heard.numberOfChannels; c++) {
      const data = heard.getChannelData(c);
      for (let i = 0; i < levels.length; i++) {
        let most = 0;
        for (let s = Math.floor(i * step); s < Math.min(data.length, (i + 1) * step); s++) most = Math.max(most, Math.abs(data[s]));
        levels[i] = Math.max(levels[i], most);
      }
    }
    if (!stopped()) onMore(levels, from);
  }
  return true;
}
