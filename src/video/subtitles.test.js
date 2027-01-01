import assert from "node:assert/strict";
import { test } from "node:test";
import { readStream } from "./streams.js";
import { getSubtitles, subtitlePath, toSrt } from "./subtitles.js";

test("subtitles in the form every player opens", () => {
  assert.equal(toSrt("WEBVTT\n\nNOTE made by hand\n\nintro\n00:01.000 --> 00:02.500 align:start\n<v Mira>Hello &amp; <i>welcome</i>\nto the kiln\n\n01:00:03.000 --> 01:00:04.000\n<c.yellow>Bye</c>\n"), "1\n00:00:01,000 --> 00:00:02,500\nHello & <i>welcome</i>\nto the kiln\n\n2\n01:00:03,000 --> 01:00:04,000\nBye\n");
  assert.equal(toSrt("WEBVTT\n\n"), "");
  assert.equal(toSrt("<html>no</html>"), "");
});

test("subtitles in pieces are one file, and a gap is not hidden", async () => {
  const files = { "https://c.example/s/en.m3u8": "#EXTM3U\n#EXTINF:6,\n1.vtt\n#EXTINF:6,\n2.vtt\n#EXT-X-ENDLIST", "https://c.example/s/1.vtt": "WEBVTT\n\n00:05.000 --> 00:07.000\nOver the edge\n", "https://c.example/s/2.vtt": "WEBVTT\n\n00:05.000 --> 00:07.000\nOver the edge\n\n00:08.000 --> 00:09.000\nEnd\n" };
  const ask = async (url) => (files[url] ? { url, text: async () => files[url] } : null);
  assert.equal((await getSubtitles({ url: "https://c.example/s/en.m3u8" }, ask)).match(/-->/g).length, 2);
  delete files["https://c.example/s/2.vtt"];
  assert.equal(await getSubtitles({ url: "https://c.example/s/en.m3u8" }, ask), "");
});

test("a list names its subtitles; they lie beside the video under its name", () => {
  const its = readStream('#EXTM3U\n#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="s",NAME="English",LANGUAGE="en",URI="s/en.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720,SUBTITLES="s"\n720.m3u8\n', "https://c.example/a/master.m3u8");
  assert.deepEqual(its.texts, [{ url: "https://c.example/a/s/en.m3u8", name: "English", lang: "en" }]);
  assert.equal(subtitlePath({ title: "A walk", page: "" }, { kind: "hls", height: 720, width: 1280 }, its.texts[0]), "Videos/A walk 720p.en.srt");
});
