import assert from "node:assert/strict";
import test from "node:test";
import { boxOf, canTake, CARD, covered, DAYS, DROP, EAR, freeSpot, GAP, isAccount, isSecret, kindOfFile, kindOfText, looksLikePassword, MOST, nearSide, outdated, placeName, pull, quietSide, restPlace, shapeOfPicture } from "./rules.js";

const room = { width: 1200, height: 800 };

test("secrets are not remembered, ordinary words are", () => {
  for (const s of ["password: hunter2", "4111 1111 1111 1111", "sk-proj-abcdef1234567890abcdef", "DE89 3704 0044 0532 0130 00"]) assert.ok(isSecret(s), s);
  assert.ok(isSecret("Seven valleys, one slow train north. ".repeat(400) + "password: hunter2"), "at the end of a long text too");
  for (const s of ["Seven valleys, one slow train north", "hello@example.com", "Call +44 20 7946 0958", "const a = 1;"]) assert.ok(!isSecret(s), s);
});

test("texts are shown as what they are", () => {
  assert.equal(kindOfText("https://example.com/a?b=1"), "link");
  assert.equal(kindOfText("see https://example.com"), "words");
  assert.equal(kindOfText("#5b6cf0"), "colour");
  assert.equal(kindOfText("rgb(91 108 240 / 0.5)"), "colour");
  assert.equal(kindOfText("function a() {\n  return 1;\n}"), "code");
  assert.equal(kindOfText("One line.\nAnother line."), "words");
});

test("the oldest go first, those kept on purpose stay", () => {
  const now = 1e12;
  const clips = Array.from({ length: MOST + 3 }, (_, i) => ({ id: i, at: now - i, bytes: 10, kept: i === MOST + 2 }));
  assert.deepEqual(outdated(clips, now), [MOST, MOST + 1]);
  assert.deepEqual(outdated([{ id: 1, at: now - (DAYS + 1) * 864e5 }, { id: 2, at: now - (DAYS + 1) * 864e5, kept: true }], now), [1]);
  assert.deepEqual(outdated([{ id: 1, at: now, bytes: 1e12 }], now), [], "one large one is still kept");
  assert.deepEqual(outdated(clips, now, { most: 2 }).length, MOST, "as many as the settings say");
  assert.deepEqual(outdated([{ id: 1, at: now - 400 * 864e5 }], now, { days: 0 }), [], "for good");
});

test("its glass stays in the window in every state", () => {
  for (const side of ["left", "right", ""]) {
    for (const state of ["ear", "drop", "open"]) {
      for (const y of [0, 0.5, 1]) {
        for (const r of [room, { width: 320, height: 300 }]) {
          const b = boxOf(state, { side, x: 0.99, y }, r);
          assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= r.width && b.y + b.height <= r.height, `${side} ${state} ${y}`);
        }
      }
    }
  }
  assert.equal(boxOf("ear", { side: "right", y: 0.5 }, room).x, room.width - EAR.width);
});

test("put down near a side, or flicked at it, it tucks in", () => {
  const still = { x: 0, y: 0 };
  assert.equal(restPlace({ x: 30, y: 400 }, still, room).side, "left");
  assert.equal(restPlace({ x: room.width - DROP, y: 400 }, still, room).side, "right");
  assert.equal(restPlace({ x: 600, y: 400 }, still, room).side, "");
  assert.equal(restPlace({ x: 600, y: 400 }, { x: 4, y: 0 }, room).side, "right");
});

test("keys and passwords are half covered, card numbers are not kept at all", () => {
  const key = "vendor_test_9hT4kQm2WxYb7ZpLc3VnRd";
  assert.equal(covered(key), `vendor_test${"•".repeat(10)}`);
  assert.equal(covered("xK9$mQ2vLp7!"), `xK9$${"•".repeat(10)}`);
  assert.equal(covered("Password: hunter2, for the lake"), `Password: hu${"•".repeat(10)}, for the lake`);
  for (const t of ["Seven valleys, one slow train", "npm install seven-valleys", "https://a.example/B1?c=2"]) assert.equal(covered(t), t);
  assert.ok(isAccount("4111 1111 1111 1111") && !isAccount(key) && !isAccount("password: hunter2"));
});

test("what looks like a password is told from commands, addresses and names", () => {
  for (const t of ["xK9$mQ2vLp7!", "Tr0ub4dor&3", "aB3_dE6-gH9.jK2x"]) assert.ok(looksLikePassword(t), t);
  for (const t of ["npm install seven-valleys", "https://a.example/B1?c=2", "robin@mail.example", "github.com/Some-one/Repo2", "Ab1!", "SwiftSelect", "#5b6cf0", "4.0.0-beta.2"]) assert.ok(!looksLikePassword(t), t);
});

test("the card is as tall as what is in it, and its head stays where it is", () => {
  const room = { width: 1200, height: 800 };
  const small = boxOf("open", { side: "right", y: 0.5 }, room, { tall: 210 });
  assert.deepEqual([small.width, small.height, small.x], [CARD.width, 210, 1200 - GAP - CARD.width]);
  assert.equal(boxOf("open", { side: "right", y: 0.5 }, room, { tall: 9000 }).height, CARD.height);
  assert.equal(boxOf("open", { side: "right", y: 0.5 }, room, { tall: 300, top: small.y }).y, small.y);
  const low = boxOf("open", { side: "right", y: 0.5 }, room, { tall: 480, top: 600 });
  assert.equal(low.y + low.height, 800 - GAP, "it moves up rather than out of the window");
  assert.ok(boxOf("bye", { side: "left" }, room).height < 70);
});

test("it is put to its own side, or to the nearer one", () => {
  assert.equal(nearSide({ side: "left", x: 0.9 }), "left");
  assert.equal(nearSide({ side: "", x: 0.2 }), "left");
  assert.equal(nearSide({ side: "", x: 0.7 }), "right");
});

test("a picture gets the room its shape needs", () => {
  assert.equal(shapeOfPicture({ width: 1600, height: 500, scale: 1 }), "wide");
  assert.equal(shapeOfPicture({ width: 600, height: 1800, scale: 1 }), "tile");
  assert.equal(shapeOfPicture({ width: 64, height: 64 }), "tile");
  assert.equal(shapeOfPicture({ width: 300, height: 200, scale: 2 }), "tile");
});

test("nobody put it anywhere: it lies at the left, or where the pointer is less", () => {
  assert.equal(quietSide(), "left");
  assert.equal(quietSide({ left: 300, right: 10 }), "left", "too little seen yet");
  assert.equal(quietSide({ left: 500, right: 400 }), "left", "not clear enough");
  assert.equal(quietSide({ left: 900, right: 300 }), "right");
  assert.equal(quietSide({ left: 500, right: 500, side: "right" }), "right", "it does not go to and fro");
  assert.equal(quietSide({ left: 300, right: 900, side: "right" }), "left");
});

test("where it came from fits on the entry and can be read", () => {
  assert.equal(placeName("example.com"), "example.com");
  assert.equal(placeName("aboceojignbeaclebdpjjgkocmdldoec", "aboceojignbeaclebdpjjgkocmdldoec"), "SwiftSelect");
  assert.equal(placeName("aboceojignbeaclebdpjjgkocmdldoec", "x"), "An extension");
  assert.equal(placeName("very-long-tenant-name.eu-west-1.console.aws.amazon.com"), "…console.aws.amazon.com");
  assert.ok(placeName(`${"a".repeat(60)}.com`).length <= 28);
  assert.equal(placeName(""), "");
});

test("only pictures and texts are taken", () => {
  assert.equal(kindOfFile({ type: "image/png", name: "a.png" }), "picture");
  assert.equal(kindOfFile({ type: "text/markdown", name: "a.md" }), "text");
  assert.equal(kindOfFile({ type: "", name: "notes.md" }), "text");
  assert.equal(kindOfFile({ type: "application/zip", name: "a.zip" }), "");
  assert.equal(kindOfFile({ type: "video/mp4", name: "a.mp4" }), "");
  assert.ok(canTake({ types: ["text/plain"] }));
  assert.ok(canTake({ types: ["Files"], items: [{ kind: "file", type: "image/webp" }] }));
  assert.ok(!canTake({ types: ["Files"], items: [{ kind: "file", type: "application/zip" }] }));
  assert.ok(!canTake({ types: ["application/x-own"] }));
});

test("a drag draws the glass by its way and its nearness", () => {
  const to = { x: 100, y: 0 };
  const coming = pull({ far: 100, speed: { x: 1, y: 0 }, to });
  const passing = pull({ far: 100, speed: { x: 0, y: 1 }, to });
  const leaving = pull({ far: 100, speed: { x: -1, y: 0 }, to });
  const still = pull({ far: 100, to });
  assert.ok(coming > still && still > passing && passing > leaving, `${coming} ${still} ${passing} ${leaving}`);
  assert.equal(leaving, 0);
  assert.equal(pull({ far: 400, speed: { x: 1, y: 0 }, to }), 0);
  assert.equal(pull({ far: 0 }), 1);
});

test("it keeps clear of what lies at the side already", () => {
  assert.equal(freeSpot(300, [], 50), 300);
  assert.equal(freeSpot(300, [[280, 340]], 50), 247);
  assert.equal(freeSpot(330, [[280, 340]], 50), 373);
  assert.equal(freeSpot(300, [[250, 340], [130, 249]], 50, { to: 380 }), 97);
  assert.equal(freeSpot(300, [[0, 800]], 50, { to: 800 }), 300);
});
