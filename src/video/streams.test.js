import assert from "node:assert/strict";
import { test } from "node:test";
import { listFor, MADE, piecesIn, readStream, secondsOf } from "./streams.js";

const URL_ = "https://cdn.example/v/1/master.m3u8?t=9";

test("an HLS list: each size once, best first, with its own sound", () => {
  const s = readStream(`#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Deutsch, Ton",URI="de.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="English",DEFAULT=YES,URI="en.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",AUDIO="a"
360.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,AVERAGE-BANDWIDTH=4000000,RESOLUTION=1920x1080,FRAME-RATE=50.0,AUDIO="a"
/hd/1080.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1920x1080,AUDIO="a"
low.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=64000,CODECS="mp4a.40.2"
sound.m3u8`, URL_);
  assert.deepEqual(s.ways.map((w) => [w.height, w.rate, w.url, w.sound]), [
    [1080, 4000000, "https://cdn.example/hd/1080.m3u8", "https://cdn.example/v/1/en.m3u8"],
    [360, 800000, "https://cdn.example/v/1/360.m3u8", "https://cdn.example/v/1/en.m3u8"],
  ]);
  assert.match(listFor(s.ways[0]), /URI="https:\/\/cdn\.example\/v\/1\/en\.m3u8"[\s\S]*1080\.m3u8/);
  assert.doesNotMatch(listFor(s.ways[0], true), /1080/);
});

test("of one size, the kind that every player opens", () => {
  const s = readStream(`#EXTM3U
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"
h264.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="av01.0.05M.08,mp4a.40.2"
av1.m3u8`, URL_);
  assert.deepEqual(s.ways.map((w) => w.url), ["https://cdn.example/v/1/h264.m3u8"]);
});

test("live, protected, and a plain key are told apart", () => {
  const list = (more, end = "#EXT-X-ENDLIST") => readStream(`#EXTM3U\n${more}\n#EXTINF:4.5,\na.ts\n#EXTINF:5.5,\nb.ts\n${end}`, URL_);
  assert.equal(list("").seconds, 10);
  assert.equal(list("").live, false);
  assert.equal(list("", "").live, true);
  assert.equal(list('#EXT-X-KEY:METHOD=AES-128,URI="k"').locked, false);
  assert.equal(list('#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://x",KEYFORMAT="com.apple.streamingkeydelivery"').locked, true);
  assert.equal(list('#EXT-X-KEY:METHOD=SAMPLE-AES-CTR,URI="data:,x",KEYFORMAT="urn:uuid:edef8ba9"').locked, true);
  assert.deepEqual(piecesIn("#EXTM3U\n#EXTINF:4,\na.ts\n#EXTINF:4,\n/b.ts", URL_), ["https://cdn.example/v/1/a.ts", "https://cdn.example/b.ts"]);
});

const mpd = (inside, more = "") => `<?xml version="1.0"?><!-- x --><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT0H0M10.0S"${more}><Period>${inside}</Period></MPD>`;

test("a DASH list by numbers, by times and as whole files", () => {
  const s = readStream(mpd(`
    <AdaptationSet mimeType="video/mp4"><SegmentTemplate timescale="1000" duration="4000" startNumber="1" initialization="$RepresentationID$/i.mp4" media="$RepresentationID$/$Number%03d$.m4s?a=1&amp;b=2"/>
      <Representation id="v1" bandwidth="900000" width="640" height="360" codecs="avc1.4d401e"/><Representation id="v2" bandwidth="3000000" width="1280" height="720" frameRate="30000/1001"/></AdaptationSet>
    <AdaptationSet contentType="audio" mimeType="audio/mp4"><Representation id="a" bandwidth="128000"><SegmentTemplate timescale="10" media="a-$Time$.m4s" initialization="a.mp4"><SegmentTimeline><S t="0" d="40" r="1"/><S d="20"/></SegmentTimeline></SegmentTemplate></Representation></AdaptationSet>`), "https://cdn.example/d/x.mpd");
  assert.deepEqual(s.ways.map((w) => w.height), [720, 360]);
  assert.equal(s.ways[0].fps.toFixed(2), "29.97");
  const video = s.files[s.ways[0].url];
  assert.match(video, /EXT-X-MAP:URI="https:\/\/cdn\.example\/d\/v2\/i\.mp4"/);
  assert.deepEqual(piecesIn(video, MADE), [1, 2, 3].map((n) => `https://cdn.example/d/v2/00${n}.m4s?a=1&b=2`));
  assert.match(video, /EXTINF:2\.00000/);
  assert.deepEqual(piecesIn(s.files[s.ways[0].sound], MADE), [0, 40, 80].map((n) => `https://cdn.example/d/a-${n}.m4s`));

  const whole = readStream(mpd(`<AdaptationSet><Representation id="1" mimeType="video/mp4" height="1080" bandwidth="5"><BaseURL>https://f.example/v.mp4?x=1&amp;y=2</BaseURL><SegmentBase indexRange="800-900"/></Representation></AdaptationSet>`), "https://cdn.example/x.mpd");
  assert.deepEqual(piecesIn(whole.files[whole.ways[0].url], MADE), ["https://f.example/v.mp4?x=1&y=2"]);
});

test("a protected DASH list is known, and a time is read", () => {
  assert.equal(readStream(mpd(`<AdaptationSet mimeType="video/mp4"><ContentProtection schemeIdUri="urn:uuid:edef8ba9"/><Representation id="1" height="720" bandwidth="5"><BaseURL>v.mp4</BaseURL></Representation></AdaptationSet>`), URL_).locked, true);
  assert.equal(secondsOf("PT1H2M3.5S"), 3723.5);
  assert.equal(readStream("<html></html>", URL_), null);
});
