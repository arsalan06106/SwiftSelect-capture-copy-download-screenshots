/** A sound as WAV, 16 bit: every program opens it. */
export async function toWav(blob) {
  const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer());
  return writeWav(Array.from({ length: sound.numberOfChannels }, (_, i) => sound.getChannelData(i)), sound.sampleRate);
}

/** channels: Float32Arrays of one length. */
export function writeWav(channels, rate) {
  const n = channels[0].length;
  const wide = channels.length * 2;
  const view = new DataView(new ArrayBuffer(44 + n * wide));
  const say = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  say(0, "RIFF");
  view.setUint32(4, 36 + n * wide, true);
  say(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * wide, true);
  view.setUint16(32, wide, true);
  view.setUint16(34, 16, true);
  say(36, "data");
  view.setUint32(40, n * wide, true);
  for (let i = 0, at = 44; i < n; i++) for (const c of channels) view.setInt16(at, Math.max(-1, Math.min(1, c[i])) * 32767, true), (at += 2);
  return new Blob([view.buffer], { type: "audio/wav" });
}
