/**
 * Takes the sound out of a video, or makes another file of a sound, away from
 * the page (built into soundEngine.js, run by sound.js as a worker). What is
 * in the right form already is laid over as it is, without a loss.
 *
 *   { id, does: "look", file }                 → { seconds, width, height, picture }
 *   { id, does: "make", file, format, kbps, name } → { file }, with { part } on the way
 */
import { Mp3Encoder } from "@breezystack/lamejs";
import { ALL_FORMATS, BlobSource, canEncodeAudio, CanvasSink, Conversion, CustomAudioEncoder, EncodedPacket, Input, Logging, LogLevel, Mp3OutputFormat, Mp4OutputFormat, Output, registerEncoder, StreamTarget, WavOutputFormat } from "mediabunny";
import { aacReady, keepsGaps } from "../video/aac.js";
import { framesIn, rateFor, SOUNDS } from "./soundRules.js";

Logging.level = LogLevel.Errors;

/** Chrome has no encoder for MP3; LAME, in JavaScript, is one. */
class Lame extends CustomAudioEncoder {
  static supports = (codec, { numberOfChannels: n, sampleRate }) => codec === "mp3" && n <= 2 && rateFor(sampleRate) === sampleRate;
  init() {
    const { numberOfChannels, sampleRate, bitrate } = this.config;
    this.lame = new Mp3Encoder(numberOfChannels, sampleRate, Math.round(bitrate / 1000));
    this.rest = new Uint8Array();
    this.at = 0;
  }
  give(bytes) {
    const all = new Uint8Array(this.rest.length + bytes.length);
    all.set(this.rest);
    all.set(bytes, this.rest.length);
    const { frames, rest } = framesIn(all);
    this.rest = rest;
    const { numberOfChannels, sampleRate } = this.config;
    const long = 1152 / sampleRate;
    for (const frame of frames) this.onPacket(new EncodedPacket(frame, "key", this.at++ * long, long), { decoderConfig: { codec: "mp3", numberOfChannels, sampleRate } });
  }
  encode(sample) {
    const sides = Array.from({ length: sample.numberOfChannels }, (_, planeIndex) => {
      const side = new Int16Array(sample.numberOfFrames);
      sample.copyTo(side, { format: "s16-planar", planeIndex });
      return side;
    });
    this.give(this.lame.encodeBuffer(...sides));
  }
  flush() {
    this.give(this.lame.flush());
    this.init();
  }
  close() {
    this.lame = null;
  }
}
registerEncoder(Lame);

const open = (file) => new Input({ source: new BlobSource(file), formats: ALL_FORMATS });

async function look({ file }) {
  const input = open(file);
  try {
    const sound = await input.getPrimaryAudioTrack().catch(() => Promise.reject(new Error("This file could not be read")));
    if (!sound) throw new Error("It has no sound");
    const said = { seconds: await input.computeDuration() };
    const film = await input.getPrimaryVideoTrack();
    if (film) {
      Object.assign(said, { width: await film.getDisplayWidth(), height: await film.getDisplayHeight() });
      if (await film.canDecode()) said.picture = await new CanvasSink(film, { width: 204 }).getCanvas(Math.min(2, said.seconds / 4)).then((at) => at?.canvas.convertToBlob({ type: "image/webp", quality: 0.8 }), () => null);
    }
    return said;
  } finally {
    input.dispose();
  }
}

async function make({ id, file, format, kbps, name }) {
  const input = open(file);
  // On disk and not in memory: a WAV of an hour is 600 MB.
  const kept = await (await navigator.storage.getDirectory()).getFileHandle(name, { create: true });
  const output = new Output({
    format: format === "mp3" ? new Mp3OutputFormat() : format === "wav" ? new WavOutputFormat() : new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(await kept.createWritable(), { chunked: true }),
  });
  try {
    const sound = await input.getPrimaryAudioTrack();
    const [codec, sampleRate, sides] = [await sound.getCodec(), rateFor(await sound.getSampleRate()), Math.min(2, await sound.getNumberOfChannels())];
    const again = { sampleRate, numberOfChannels: sides };
    const how = {
      mp3: { codec: "mp3", ...again, bitrate: kbps * 1000, forceTranscode: codec !== "mp3" },
      wav: { codec: "pcm-s16", ...again },
      m4a: codec === "aac" ? { codec: "aac" } : { codec: "aac", ...again, bitrate: 192000 },
    }[format];
    if (format === "m4a") await aacReady();
    if (format === "m4a" && codec !== "aac" && !(await canEncodeAudio("aac", again))) throw new Error("This computer cannot make M4A of it. Choose MP3");
    if (how.sampleRate && codec !== how.codec) how.process = await keepsGaps(sound);
    const work = await Conversion.init({ input, output, tracks: "primary", video: { discard: true }, audio: how, showWarnings: false });
    if (!work.isValid) throw new Error("Its sound is in a form Chrome cannot read");
    work.onProgress = (part) => postMessage({ id, part });
    await work.execute();
    return { file: new File([await kept.getFile()], name, { type: SOUNDS[format].mime }) };
  } finally {
    input.dispose();
  }
}

addEventListener("message", async ({ data }) => {
  try {
    postMessage({ id: data.id, said: await { look, make }[data.does](data) });
  } catch (err) {
    postMessage({ id: data.id, error: err?.message || "Could not convert" });
  }
});
