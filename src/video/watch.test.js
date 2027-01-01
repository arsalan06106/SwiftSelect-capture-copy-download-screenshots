import assert from "node:assert/strict";
import { test } from "node:test";
import { notedOf } from "./watch.js";

const headers = (all) => Object.entries(all).map(([name, value]) => ({ name, value }));
const efg = btoa(JSON.stringify({ vencode_tag: "dash_vp9-basic-gen2_540p", video_id: 1008200365417398, duration_s: 106, bitrate: 576548 }));
const PIECE = `https://scontent.fna.fbcdn.net/o1/v/t2/f2/m366/AQ.mp4?efg=${encodeURIComponent(efg)}&oh=1&bytestart=800&byteend=9000`;

test("a piece of Facebook's is kept, though it comes as a small file of its own", () => {
  const one = notedOf({ url: PIECE, type: "xmlhttprequest", statusCode: 200, documentId: "d", responseHeaders: headers({ "Content-Type": "video/mp4", "Content-Length": "8200" }) });
  assert.equal(one.piece.film, "1008200365417398");
  assert.equal(one.piece.seconds, 106);
  assert.doesNotMatch(one.url, /bytestart/);
  assert.equal(one.fed, undefined);
});

test("of other sites only a large file that comes in parts is, and no small piece", () => {
  const ask = (statusCode, more, url = "https://cdn.example/a.mp4") => notedOf({ url, type: "xmlhttprequest", statusCode, responseHeaders: headers({ "content-type": "video/mp4", ...more }) });
  assert.equal(ask(206, { "content-range": "bytes 0-99/9000000" }).fed, true);
  assert.equal(ask(206, { "content-range": "bytes 0-99/9000" }), null);
  assert.equal(ask(200, { "content-length": "9000000" }), null);
  assert.equal(notedOf({ url: "https://a.example/list.m3u8", type: "xmlhttprequest", statusCode: 200, responseHeaders: headers({ "content-type": "application/vnd.apple.mpegurl" }) }).type, "application/vnd.apple.mpegurl");
});
