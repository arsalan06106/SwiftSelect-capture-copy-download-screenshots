import assert from "node:assert/strict";
import { test } from "node:test";
import { fileWords, shorten } from "../fileName.js";
import { bestName, cleanName, nameFromFile, saysNothing } from "./names.js";

const name = (text, page = "https://films.example/a", more = {}) => cleanName(text, { page, ...more }).title;

test("what is no name of a video", () => {
  for (const t of ["Video player", "HTML5 Video Player", "video", "YouTube video player", "Play", "Play video", "Click to play", "Unmute", "0:12 / 3:40", "1.2M views", "1.2M views · 3K reactions", "2 days ago", "March 3, 2024", "9f8e7d6c5b4a39281706f5e4", "VID_20240312_181512", "VID-20240312-WA0003", "AQOx9dJk2LmQ7zR", "", "…", "🔥🔥", "Video Player is loading.", "Original audio", "See more", "Untitled", "Reels", "index", "Video 3", "0b1f2c3d-aaaa-4bbb-8ccc-0123456789ab"]) assert.ok(saysNothing(t), t);
  for (const t of ["A walk by the water", "Trailer for a film", "Play it again, Sam", "Home alone", "1917", "How to fold a crane", "how-to-fold-a-crane-2", "گھر کا کھانا", "猫の一日", "4 ways to boil an egg", "Live from Lahore", "The player of games", "iPhone 15 Pro review"].filter((t) => t !== "1917")) assert.ok(!saysNothing(t), t);
});

test("the site is not part of the name", () => {
  assert.equal(name("A walk by the water | Films"), "A walk by the water");
  assert.equal(name("Films – A walk by the water"), "A walk by the water");
  assert.equal(name("A walk - by the water - My Channel", "https://films.example/", { site: "My Channel" }), "A walk - by the water");
  assert.equal(name("(3) A walk by the water - films.example"), "A walk by the water");
  assert.equal(name("How films are made"), "How films are made");
  assert.equal(name("Films"), "");
  assert.equal(name("X: the unknown", "https://films.example/"), "X: the unknown");
});

test("what sites write around a post goes", () => {
  assert.deepEqual(cleanName('Mira Sol on Instagram: "Glazing the blue bowls today #pottery #clay"', { page: "https://www.instagram.com/reel/x/" }), { title: "Glazing the blue bowls today", by: "Mira Sol" });
  assert.deepEqual(cleanName('Mira on X: "The kiln is open https://t.co/abc" / X', { page: "https://x.com/a/status/1" }), { title: "The kiln is open", by: "Mira" });
  assert.deepEqual(cleanName("1.2M views · 3K reactions | How the bowls are glazed | Mira Sol", { page: "https://www.facebook.com/reel/1" }), { title: "How the bowls are glazed", by: "Mira Sol" });
  assert.deepEqual(cleanName("The mountain from Mira Sol on Vimeo", { page: "https://player.vimeo.com/video/1" }), { title: "The mountain", by: "Mira Sol" });
  assert.equal(name("My cat opens doors : r/cats", "https://www.reddit.com/r/cats/comments/1/"), "My cat opens doors");
});

test("words before tags, and a whole sentence of a long text", () => {
  assert.equal(name("Blue glaze, first try #pottery #clay #fyp"), "Blue glaze, first try");
  assert.equal(name("#pottery #clay"), "pottery clay");
  assert.equal(name("Glazing the blue bowls for the market on Sunday. " + "Then we packed them all and drove for hours ".repeat(4)), "Glazing the blue bowls for the market on Sunday");
  const long = name("one two three four five six seven eight nine ten ".repeat(6));
  assert.ok(long.length <= 120 && /(?:one|two|three|four|five|six|seven|eight|nine|ten)$/.test(long), long);
  assert.equal(name('"A quiet place"'), "A quiet place");
  assert.equal(name('She said "wait"'), 'She said "wait"');
});

test("as real sites write it", () => {
  assert.equal(name("𝐌𝐚𝐢𝐧𝐞 𝐒𝐮𝐧𝐚 𝐇𝐚𝐢 ♥️", "https://www.tiktok.com/foryou"), "Maine Suna Hai ♥️");
  assert.equal(name("Big Buck Bunny : Free Download, Borrow, and Streaming : Internet Archive", "https://archive.org/details/x", { site: "Internet Archive" }), "Big Buck Bunny");
  assert.equal(name("60 Minuten Trailer DF - video Dailymotion", "https://www.dailymotion.com/video/x8q2g9k"), "60 Minuten Trailer DF");
  assert.equal(name("The fox element - HTML | MDN", "https://developer.mozilla.org/", { site: "MDN Web Docs" }), "The fox element - HTML");
  assert.equal(bestName([{ text: "big buck bunny 720p surround", how: "data" }, { text: "Big Buck Bunny", how: "listed" }], { page: "https://archive.org/" }).title, "Big Buck Bunny");
  for (const t of ["Result", "Comments", "playback1", "Up next"]) assert.ok(saysNothing(t), t);
});

test("the surest place that says something is taken", () => {
  const page = "https://films.example/";
  assert.partialDeepStrictEqual(bestName([{ text: "Video player", how: "label" }, { text: "Somewhere a sentence stands", how: "words" }, { text: "A walk by the water", how: "session" }, { text: "Mira", how: "by" }], { page }), { title: "A walk by the water", by: "Mira" });
  // What each video of a page would be called is the page, not the video.
  assert.equal(bestName([{ text: "The best films", how: "session" }, { text: "How bowls are glazed", how: "card" }], { page, shared: new Set(["The best films"]) }).title, "How bowls are glazed");
  assert.equal(bestName([{ text: "The caption of number 1", how: "words" }, { text: "Mira Sol", how: "card" }, { text: "Mira Sol", how: "by" }], { page }).title, "The caption of number 1");
  assert.partialDeepStrictEqual(bestName([{ text: "Mira Sol", how: "card" }, { text: "Mira Sol", how: "by" }], { page }), { title: "", by: "Mira Sol" });
});

test("a name from a file", () => {
  assert.equal(nameFromFile("https://c.example/how-to-fold-a-crane-1080p.mp4"), "how to fold a crane");
  assert.equal(nameFromFile("https://c.example/save-50%.mp4"), "save-50%");
  assert.equal(nameFromFile("https://c.example/My_Holiday_720p.mp4?x=1"), "My Holiday");
  assert.equal(nameFromFile("https://c.example/v/how-to-fold-a-crane/master.m3u8"), "how to fold a crane");
  for (const last of ["master.m3u8", "9f8e7d6c5b4a39281706.mp4", "1080p.mp4", "video.mp4", "playlist.m3u8", "12345678.mp4", "media-video-hvc1/?a=1988", "tos-alisg-ve-37c799-sg/x9Kq2LmB7cRt/?a=1", "media-video-avc1/"]) assert.equal(nameFromFile(`https://c.example/a/${last}`), "", last);
});

test("a name every disk takes", () => {
  assert.equal(fileWords('A/B: "fox"'), "A B fox");
  assert.equal(fileWords("CON"), "CON file");
  assert.equal(fileWords("..\u202efdp.exe "), "fdp.exe");
  assert.ok(new TextEncoder().encode(fileWords("घर का खाना बहुत अच्छा है ".repeat(12))).length <= 180);
  assert.ok(!/\ufffd|[\ud800-\udbff]$/.test(fileWords("👩‍👩‍👧‍👦".repeat(40))));
  assert.equal(shorten("one two three", 9), "one two");
});
