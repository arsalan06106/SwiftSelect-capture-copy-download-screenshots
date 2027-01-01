import assert from "node:assert/strict";
import { test } from "node:test";
import { pieceOf } from "./watch.js";
import { readStream } from "./streams.js";
import { askedOf, toldIn } from "./sites.js";
import { barredVideo, fedTo, keepVideos, nameOfPage, goodWay, isDead, joinTwins, isOfLength, playedIn, roundSize, jobOf, pressedOf, fewWays, isBarred, kindOf, sortVideos, videoKey, videoPath, waysOf } from "./rules.js";

const player = (more) => ({ src: "", width: 1280, height: 720, seconds: 60, poster: "p.jpg", title: "", shown: 600, inView: true, versions: [], ...more });
const frame = (more) => ({ frame: 0, page: "https://site.example/a", players: [], named: [], seen: [], ...more });

test("what kind of thing an address is", () => {
  assert.equal(kindOf("https://a.example/x.m3u8?t=1"), "hls");
  assert.equal(kindOf("https://a.example/play", "application/vnd.apple.mpegurl"), "hls");
  assert.equal(kindOf("https://a.example/x.ism/manifest.mpd"), "dash");
  assert.equal(kindOf("https://a.example/get?id=4", "video/mp4"), "file");
  assert.equal(kindOf("https://a.example/seg1.ts", "video/mp2t"), "");
  assert.equal(isBarred("https://www.youtube.com/watch?v=1"), true);
  assert.equal(isBarred("https://notyoutube.com/"), false);
});

test("a player that does not say what it plays gets the list that passed by; one video, once", () => {
  const all = sortVideos([frame({ players: [player({ src: "blob:x" })], seen: [{ url: "https://c.example/m/master.m3u8", type: "" }, { url: "https://c.example/m/720/index.m3u8", type: "" }], named: [{ url: "https://c.example/m/master.m3u8", how: "code" }] })], { title: "A walk" });
  assert.equal(all.length, 1);
  assert.equal(all[0].title, "A walk");
  assert.equal(all[0].poster, "p.jpg");
  assert.equal(all[0].sources.length, 2);
});

test("versions of one file are one video, and its own data comes first", () => {
  assert.equal(videoKey("https://c.example/fox_1080p.mp4?s=1"), videoKey("https://c.example/fox_480p.mp4?s=2"));
  const [v, ...rest] = sortVideos([frame({ players: [player({ src: "https://c.example/fox_480p.mp4", height: 480, width: 854, versions: [{ url: "https://c.example/fox_1080p.mp4", height: 1080, width: 1920 }] })], named: [{ url: "https://c.example/fox_720p.mp4", how: "link" }] })]);
  assert.equal(rest.length, 0);
  assert.deepEqual(waysOf(v).map((w) => w.height), [1080, 480]);
  assert.equal(videoPath({ title: 'A/B: "fox"', page: "" }, waysOf(v)[0]), "Videos/A B fox 1080p.mp4");
  assert.equal(videoPath({ title: "", page: "https://www.site.example/" }, waysOf(v)[0], { sound: true }), "Videos/Video from site.example.m4a");
});

test("nothing from YouTube, whoever shows it", () => {
  assert.deepEqual(sortVideos([frame({ page: "https://www.youtube.com/embed/1", players: [player({ src: "blob:1", versions: [{ url: "https://a.example/v.mp4" }] })] })]), []);
});

test("a stream's qualities, a few of many", () => {
  const v = sortVideos([frame({ seen: [{ url: "https://c.example/x.m3u8", type: "" }] })])[0];
  const ways = waysOf(v, () => ({ seconds: 80, ways: [2160, 1440, 1080, 720, 480, 360, 240].map((height) => ({ height, width: (height * 16) / 9, rate: height * 1000 })) }));
  assert.deepEqual(fewWays(ways).map((w) => w.height), [2160, 1080, 720, 480]);
  assert.equal(ways[0].bytes, 21600000);
});

test("the one that was pressed: by its length, where several play from memory", () => {
  const list = (url, seconds) => ({ id: url, title: "", shown: 0, seconds, sources: [{ kind: "hls", url }], ways: [{ height: 720, kind: "hls", url }] });
  const two = [list("a", 30), list("b", 95)];
  const settle = (all) => all;
  assert.equal(pressedOf(two, { seconds: 94.6 }, settle).id, "b");
  assert.equal(pressedOf(two, { seconds: 50 }, settle), null, "never a wrong one");
  assert.equal(pressedOf(two, { seconds: 50, protected: true }, settle).locked, true);
  assert.equal(goodWay([{ height: 2160, width: 3840 }, { height: 1920, width: 1080 }, { height: 720, width: 1280 }]).height, 1920);
});

test("one that only its page can read: found, and named by the time", () => {
  const [v] = sortVideos([frame({ frame: 3, players: [player({ src: "blob:https://chat.example/1", inPage: true, bytes: 900 })] })], { title: "(4) Chat" });
  const [way] = waysOf(v, () => ({ bytes: 900 }));
  assert.equal(way.inPage, true);
  const job = jobOf(v, way, { tab: { id: 7, favIconUrl: "https://chat.example/i.png" }, now: new Date(2026, 11, 29, 15, 4, 5) });
  assert.equal(job.name, "Videos/Chat 2026-12-29 15.04.05 720p.mp4");
  assert.deepEqual([job.inPage, job.icon], [{ tabId: 7, frame: 3 }, "https://chat.example/i.png"]);
});

test("a film of Facebook from the pieces that passed by: its own, whole, with its sound", () => {
  const piece = (id, tag, bitrate, name, seconds = 129) => pieceOf(`https://video.x.fbcdn.net/o1/${name}.mp4?efg=${btoa(JSON.stringify({ vencode_tag: tag, video_id: id, duration_s: seconds, bitrate }))}&oh=1&bytestart=0&byteend=99`);
  const all = [piece(1, "dash_av1", 200, "low"), piece(1, "dash_av1", 900, "high"), piece(1, "dash_ln_heaac_audio", 60, "sound"), piece(2, "dash_av1", 5000, "other", 24)];
  assert.ok(all.every((p) => !/bytestart|byteend/.test(p.url)));
  const said = readStream(playedIn({ film: "1", seconds: 129.3 }, all).text, "https://www.facebook.com/");
  assert.match(said.ways[0].whole.see, /high\.mp4/);
  assert.match(said.ways[0].whole.hear, /sound\.mp4/);
  assert.ok(playedIn({ film: "", seconds: 24.4 }, all), "by its length");
  assert.equal(playedIn({ film: "", seconds: 60 }, all), null);
  assert.equal(playedIn({ film: "", seconds: 129 }, [...all, piece(3, "dash", 1, "twin")]), null, "two are that long: no guess");
  assert.equal(pieceOf("https://video.x.fbcdn.net/a.mp4"), null);
});

test("sizes in round numbers, dead addresses, and lists of another length", () => {
  assert.deepEqual([0, 420, 650400, 10.3e6, 999.6e6, 1.44e9].map(roundSize), ["", "1 KB", "650 KB", "10 MB", "1 GB", "1.4 GB"]);
  assert.ok(isDead("https://web.facebook.com/dash_mpd_debug.mpd?v=1&dummy=.mpd") && !isDead("https://a.example/x.mpd"));
  assert.ok(isOfLength('<MPD mediaPresentationDuration="PT2M9.3S">', 129) && !isOfLength('<MPD mediaPresentationDuration="PT24S">', 129));
});

test("a video of YouTube is shown by its name and picture, with no way to save it", () => {
  const one = barredVideo({ url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ&t=4", title: "(3) A film - YouTube" });
  assert.deepEqual([one.title, one.poster, one.ways, one.sources], ["A film", "https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg", [], []]);
  assert.equal(barredVideo({ url: "https://www.youtube.com/" }), null);
  assert.equal(barredVideo({ url: "https://example.com/watch?v=aqz-KE-bpKQ" }), null);
});

test("a feed takes its videos away, the list keeps them: the one looked at last is first, each once, with all that was found of it", () => {
  const kept = new Map();
  const film = (id, more) => ({ id: `film:${id}`, title: "Video on Facebook", said: false, poster: "", seconds: 10, width: 640, height: 360, shown: 500, inView: true, sources: [{ kind: "file", url: `https://v.fbcdn.net/${id}_360p.mp4?oh=1`, height: 360 }], ...more });
  keepVideos(kept, [film(1), film(2, { inView: false })], 1000);
  assert.deepEqual(keepVideos(kept, [film(2)], 2000).map((v) => v.id), ["film:2", "film:1"]);
  // Known better later on: its caption, its picture, all its sizes; what was known is not lost again.
  keepVideos(kept, [film(1, { title: "A walk", said: true, poster: "data:1", sources: [{ kind: "dash", text: "<MPD>1", url: "" }] })], 3000);
  const [one, two] = keepVideos(kept, [film(1)], 4000);
  assert.deepEqual([one.title, one.poster, one.sources.length, two.id, two.inView], ["A walk", "data:1", 2, "film:2", false]);
  // The same file, signed anew and without its number, is not another video.
  assert.equal(keepVideos(kept, [film(2, { id: "https://v.fbcdn.net/2_360p.mp4?oh=9", sources: [{ kind: "file", url: "https://v.fbcdn.net/2_360p.mp4?oh=9", height: 360 }] })], 5000).length, 2);
  assert.equal(keepVideos(kept, [], 6000).length, 2);
});

test("a page's title without what is not of the video", () => {
  assert.equal(nameOfPage("(1) Facebook", "https://www.facebook.com/reel/1"), "Video on Facebook");
  assert.equal(nameOfPage("(12) A walk by the water", "https://www.facebook.com/"), "A walk by the water");
  assert.equal(nameOfPage("Facebook, explained", "https://news.example/"), "Facebook, explained");
});

test("what a site names beside a video is another one's: by its shape, by its length", () => {
  const known = (s) => ({ a: { seconds: 30, ways: [{ height: 1280, width: 720, rate: 9 }, { height: 640, width: 360, rate: 2 }] }, b: { seconds: 30, ways: [{ height: 720, width: 960, rate: 5 }] }, c: { seconds: 111, ways: [{ height: 960, width: 540, rate: 5 }] } })[s.text];
  const sources = ["a", "b", "c"].map((text) => ({ kind: "dash", url: "", text, height: 0, width: 0, rate: 0, bytes: 0 }));
  assert.deepEqual(waysOf({ width: 360, height: 640, seconds: 30, sources }, known).map((w) => w.height), [1280, 640]);
  // Nothing fits: better all of them than none.
  assert.equal(waysOf({ width: 400, height: 400, seconds: 5, sources }, known).length, 3);
});

test("a video that another one's data named as well keeps its own words", () => {
  const list = (text) => ({ kind: "dash", url: "", text });
  const kept = new Map();
  const one = (id, title, width, height, seconds, sources) => ({ id, title, said: true, poster: "", width, height, seconds, shown: 500, inView: true, sources });
  keepVideos(kept, [one("film:1", "The first", 360, 640, 30, [list("a"), list("b")])], 1000);
  const all = keepVideos(kept, [one("b", "The second", 960, 720, 111, [list("b")])], 2000);
  assert.deepEqual(all.map((v) => v.title).sort(), ["The first", "The second"]);
});

test("the page's title is that of one video, not of each", () => {
  const player = (src, shown) => ({ src, shown, inView: true, seconds: 20, width: 640, height: 360, title: "" });
  const all = sortVideos([{ frame: 0, page: "https://films.example/a", players: [player("https://films.example/v/aaaa1111bbbb2222cccc.mp4", 800), player("https://films.example/v/dddd1111eeee2222ffff.mp4", 300)] }], { title: "A walk by the sea" });
  assert.deepEqual(all.map((v) => v.title), ["A walk by the sea", "Video on films.example"]);
});

test("one film that was found twice is one card, with every size of both", () => {
  const way = (height, bytes) => ({ height, width: Math.round((height * 4) / 3), bytes, kind: "file", url: `https://v.example/${height}.mp4` });
  const film = (id, more) => ({ id, title: "Doomsday director cut", seconds: 39.4, width: 960, height: 720, poster: "", ways: [way(720, 3.2e6)], ...more });
  const [one, ...others] = joinTwins([film("https://v.example/a.mp4", { seconds: 0 }), film("film:1", { ways: [way(720, 3.21e6), way(540, 7e5)], poster: "p", sure: true })]);
  assert.equal(others.length, 0);
  assert.deepEqual([one.id, one.also, one.ways.map((w) => w.height), one.seconds, one.poster], ["film:1", ["https://v.example/a.mp4"], [720, 540], 39.4, "p"]);
  // The place of the first is kept, and what only the other one has is taken over.
  const joined = joinTwins([film("film:1", { ways: [way(720, 3.2e6), way(540, 7e5)] }), film("x", { title: "Another", seconds: 80 }), film("film:2", { ways: [way(720, 3.2e6), way(360, 3e5)] })]);
  assert.deepEqual(joined.map((v) => [v.id, v.ways.length]), [["film:1", 3], ["x", 1]]);
  // Two clips of one post have its words, and may be as long as each other.
  assert.equal(joinTwins([film("film:1"), film("film:2", { ways: [way(720, 4.1e6)] })]).length, 2);
  assert.equal(joinTwins([film("film:1"), film("film:2", { ways: [way(360, 3e5)] })]).length, 2);
  // Without a name of its own only the same length and the same file tell it.
  const bare = (id, more) => film(id, { title: "Video on Facebook", ...more });
  assert.equal(joinTwins([bare("film:1"), bare("film:2", { ways: [way(720, 3.205e6)] })]).length, 1);
  assert.equal(joinTwins([bare("film:1"), bare("film:2", { ways: [way(720, 3.6e6)] })]).length, 2);
  // Another length, another shape, or a live one: two.
  assert.equal(joinTwins([film("a"), film("b", { seconds: 52 })]).length, 2);
  assert.equal(joinTwins([film("a"), film("b", { width: 720, height: 1280 })]).length, 2);
  assert.equal(joinTwins([film("a"), film("b", { live: true })]).length, 2);
  assert.equal(joinTwins([film("a", { seconds: 0, ways: [] }), film("b", { seconds: 0, ways: [] })]).length, 2);
});

test("a film of pictures and sound apart, each in several places", () => {
  const its = readStream('<MPD mediaPresentationDuration="PT91S"><Period><AdaptationSet contentType="video"><Representation id="a" bandwidth="400000" width="852" height="480" codecs="avc1"><BaseURL>https://one.example/v.m4s?a=1&amp;b=2</BaseURL><BaseURL>https://two.example/v.m4s</BaseURL></Representation></AdaptationSet><AdaptationSet contentType="audio"><Representation id="s" bandwidth="60000"><BaseURL>https://one.example/s.m4s</BaseURL></Representation></AdaptationSet></Period></MPD>', "https://x.example/");
  assert.deepEqual(its.others, { "https://one.example/v.m4s?a=1&b=2": ["https://two.example/v.m4s"] });
  assert.equal(its.ways[0].whole.hear, "https://one.example/s.m4s");
});

test("one file handed over in parts is its player's, if nobody else can claim it", () => {
  const fed = (url, type, bytes = 9e6) => ({ url, type, bytes, fed: true });
  const p = player({ src: "blob:x" });
  assert.equal(fedTo(p, [fed("https://c.example/a", "video/mp4")]).kind, "file");
  assert.match(fedTo(p, [fed("https://c.example/a", "video/mp4"), fed("https://c.example/b", "audio/mp4")]).text, /contentType="audio"/);
  assert.equal(fedTo(p, [fed("https://c.example/a", "video/mp4"), fed("https://c.example/b", "video/mp4")]), null);
});

test("the quality taken without asking opens everywhere, HEVC only for who wants it", () => {
  const ways = [{ height: 720, width: 1280, hard: true }, { height: 576, width: 1024 }];
  assert.equal(goodWay(ways).height, 576);
  assert.equal(goodWay([ways[0]]).height, 720);
});

test("a name with a lone percent sign does not stop the others from being found", () => {
  const all = sortVideos([frame({ named: [{ url: "https://c.example/save-50%.mp4", how: "code" }, { url: "https://c.example/fox%20runs.mp4", how: "code" }] })]);
  assert.deepEqual(all.map((v) => v.title).sort(), ["fox runs", "save-50%"]);
});

test("Dailymotion is asked for its list", () => {
  assert.equal(askedOf("https://www.dailymotion.com/video/x5kesuj_a-title"), "https://www.dailymotion.com/player/metadata/video/x5kesuj");
  assert.equal(askedOf("https://dailymotion.com.example/video/x5kesuj"), "");
  assert.deepEqual(toldIn({ qualities: { auto: [{ url: "https://a.example/x.m3u8" }, { url: "javascript:1" }] } }), [{ url: "https://a.example/x.m3u8", kind: "hls", height: 0 }]);
});

test("what a page with a stream fetches itself is part of that stream, and no video of its own", () => {
  const named = [{ url: "https://c.example/range/1.mp4", how: "fetched" }];
  const list = player({ src: "blob:x", versions: [{ url: "https://c.example/a.m3u8", kind: "hls" }] });
  assert.equal(sortVideos([frame({ players: [list], named })]).length, 1);
  assert.equal(sortVideos([frame({ named })]).length, 1);
});

test("a GIF its site plays as a film is not among the videos", () => {
  const gif = "https://video.twimg.com/tweet_video/GfAbc.mp4";
  const film = "https://video.twimg.com/amplify_video/1/vid/avc1/1280x720/a.mp4";
  const all = sortVideos([frame({ page: "https://x.com/a", players: [player({ src: gif }), player({ src: film })], named: [{ url: gif }], seen: [{ url: gif, type: "video/mp4" }] })]);
  assert.deepEqual(all.map((v) => v.sources[0].url), [film]);
});
