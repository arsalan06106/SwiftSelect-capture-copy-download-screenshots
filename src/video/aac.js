/**
 * Sound in AAC. Chrome can make it on some computers and not on others (on
 * Linux never), and WhatsApp, iPhones and many programs take no other sound in
 * an MP4. Where it cannot, FFmpeg's encoder does it (aacEncoder.js, a worker).
 */
import { canEncodeAudio, EncodedPacketSink } from "mediabunny";
import { registerAacEncoder } from "@mediabunny/aac-encoder";
import { gapsIn } from "./gaps.js";

globalThis[Symbol.for("@mediabunny/aac-encoder:workerUrl")] = new URL("aacEncoder.js", import.meta.url).href;

let ready = null;
export const aacReady = () => (ready ||= canEncodeAudio("aac").then((can) => void (can || registerAacEncoder())));

/**
 * Chrome's decoder counts on from the first bit of sound and does not notice where some is missing, as after the
 * computer slept: all that follows would come too early. Gives a step for the conversion that puts each bit back to
 * its own time (the library fills what is between with silence), or nothing where there is no gap.
 */
export async function keepsGaps(track) {
  const times = [];
  for await (const { timestamp } of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) times.push(timestamp);
  const gaps = gapsIn(times);
  if (!gaps.length) return undefined;
  let [heard, missing] = [null, 0];
  return (sample) => {
    heard ??= sample.timestamp;
    while (gaps.length && heard >= gaps[0].at) missing += gaps.shift().long;
    sample.setTimestamp(heard + missing);
    heard += sample.duration;
    return sample;
  };
}
