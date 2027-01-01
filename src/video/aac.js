/**
 * Sound in AAC. Chrome can make it on some computers and not on others (on
 * Linux never), and WhatsApp, iPhones and many programs take no other sound in
 * an MP4. Where it cannot, FFmpeg's encoder does it (aacEncoder.js, a worker).
 */
import { canEncodeAudio } from "mediabunny";
import { registerAacEncoder } from "@mediabunny/aac-encoder";

globalThis[Symbol.for("@mediabunny/aac-encoder:workerUrl")] = new URL("aacEncoder.js", import.meta.url).href;

let ready = null;
export const aacReady = () => (ready ||= canEncodeAudio("aac").then((can) => void (can || registerAacEncoder())));
