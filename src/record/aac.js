/**
 * The sound of a recording in AAC. Chrome on Linux records it in Opus, which
 * WhatsApp, iPhones and many programs refuse in an MP4. Only the sound is made
 * anew (about a second for every minute), by the Converter's worker; the
 * picture stays as it was recorded, as slices of the same file.
 */
import { forgetSounds, makeSound } from "../converter/sound.js";
import { readMp4, writeMp4 } from "./mp4.js";

const codecOf = (track) => String.fromCharCode(...track.stsd.slice(20, 24));

/** The film `seen` with the sound of `heard` in place of its own. */
export async function withSound(seen, heard) {
  const [film, other] = await Promise.all([readMp4(seen), readMp4(heard)]);
  const sound = other?.tracks.find((t) => t.kind === "soun");
  if (!film || !sound) throw new Error("the sound could not be read");
  const samples = sound.samples.map((s) => ({ ...s, offset: s.offset + seen.size }));
  const tracks = film.tracks.map((t) => (t.kind === "soun" ? { ...t, timescale: sound.timescale, media: sound.media, stsd: sound.stsd, samples } : t));
  return writeMp4({ ...film, tracks, isMixed: true }, new Blob([seen, heard]));
}

/**
 * { blob, clean }: the film with its sound in AAC, or as it was where there is nothing to do or it cannot be done.
 * `clean` is called once the blob has been kept: until then a part of it lies on the disk.
 */
export async function withAac(blob, { signal, onPart } = {}) {
  const asIs = { blob, clean: () => {} };
  const sound = (await readMp4(blob))?.tracks.find((t) => t.kind === "soun");
  if (!sound || codecOf(sound) === "mp4a") return asIs;
  try {
    await forgetSounds(); // what an earlier one that was broken off left
    const made = await makeSound({ blob }, { soundFormat: "m4a" }, { signal, onProgress: (n) => onPart?.(n / 100) });
    const clean = async () => (await navigator.storage.getDirectory()).removeEntry(made.blob.name).catch(() => {});
    return { blob: (await withSound(blob, made.blob)).blob, clean };
  } catch (err) {
    if (!signal?.aborted) console.warn("SwiftSelect: the recording keeps its sound in Opus:", err?.message || err);
    return asIs;
  }
}
