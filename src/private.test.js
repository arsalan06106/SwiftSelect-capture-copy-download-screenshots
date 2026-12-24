import test from "node:test";
import assert from "node:assert/strict";
import { privateIn, findPrivate, coverBoxes, withoutPrivate, plainAddress, commonColour } from "./private.js";

const finds = (s) => privateIn(s).map((f) => [f.kind, f.text]);
const only = (s, kind, text = s) => assert.deepEqual(finds(s), [[kind, text]], s);
const none = (s) => assert.deepEqual(finds(s), [], s);

test("email addresses", () => {
  only("robin@mail.example", "email");
  only("Write to <robin.o'neil+news@mail.co.example>.", "email", "robin.o'neil+news@mail.co.example");
  only("jörg@bücher.example", "email");
  none("@swiftselect on every network");
  none("5 @ 3.50");
});

test("phone numbers, as people write them", () => {
  for (const s of ["+92 300 1234567", "+923001234567", "+1 (415) 555-0123", "(415) 555-0123", "415-555-0123", "415.555.0123", "020 7946 0958", "03001234567", "0300-1234567", "+49 30 901820", "00 44 20 7946 0958", "+1\u00a0415\u2011555\u20110123", "+۹۲ ۳۰۰ ۱۲۳۴۵۶۷"]) only(s, "phone");
  only("Phone: 5550123", "phone", "5550123");
  only("Tel. 415 555 0123, or write", "phone", "415 555 0123");
});

test("numbers that are not phone numbers", () => {
  for (const s of ["2026-12-23", "23.12.2026", "2026-12-23 14:30:05", "1 234 567 890", "1.234.567.890", "12,345,678", "$1 234 567.00", "2023-2024", "1920 × 1080", "ISBN 12", "Order 1234567890", "v3.14.159", "99.95%", "12:30:45"]) none(s);
});

test("card numbers only when the check digit holds", () => {
  only("4111 1111 1111 1111", "card");
  only("5500-0000-0000-0004", "card");
  only("378282246310005", "card");
  only("4111 1111 1111 1111 12/27", "card", "4111 1111 1111 1111");
  assert.ok(!finds("4111 1111 1111 1112").some(([kind]) => kind === "card"));
});

test("account numbers", () => {
  only("GB82 WEST 1234 5698 7654 32", "account");
  only("IBAN DE89370400440532013000 at", "account", "DE89370400440532013000");
  only("078-05-1120", "account");
  none("GB82 WEST 1234 5698 7654 33".slice(0, 14));
});

test("IP addresses, not versions or times", () => {
  only("192.168.1.24", "ip");
  only("Signed in from 203.0.113.7:8080", "ip", "203.0.113.7");
  only("2001:db8::8a2e:370:7334", "ip");
  only("2001:0db8:85a3:0000:0000:8a2e:0370:7334", "ip");
  for (const s of ["version 1.2.3.4", "127.0.0.1", "1.2.3", "10:20:30", "999.1.1.1", "std::vector"]) none(s);
});

test("keys, tokens and passwords", () => {
  only("sk-proj-Ab12Cd34Ef56Gh78Ij90", "key");
  only("ghp_16C7e42F292c6912E7710c838347Ae178B4a", "key");
  only("AKIAIOSFODNN7EXAMPLE", "key");
  only("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY", "key");
  only("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.dozjgNryP4J3jVmNHl0w5N", "key");
  only("550e8400-e29b-41d4-a716-446655440000", "key");
  only("9f86d081884c7d659a2feaa0c55ad015a3bf4f1b", "key");
  only("Password: hunter2", "key", "hunter2");
  only("Your verification code is 492817.", "key", "492817.");
  only("https://a.example/reset?t=k3Jd8F7gHs82Jd7fH3ks9Q", "key", "k3Jd8F7gHs82Jd7fH3ks9Q");
});

test("long names and paths are not keys", () => {
  for (const s of ["how-to-build-a-chrome-extension-in-2026", "MicrosoftOffice365BusinessPremium", "IMG_20261223_143005_edited.jpg", "https://docs.example/2026/12/getting-started-with-swiftselect", "internationalization-localization", "Password: required", "aaaaaaaaaaaaaaaaaaaaaaaa"]) none(s);
});

const word = (text, x, y, block, more = {}) => ({ text, x, y, width: text.length * 8, height: 18, block, ...more });

test("a find names its words, also over a line break", () => {
  const words = [word("Call", 0, 0, 1), word("+92", 40, 0, 1), word("300", 72, 0, 1), word("1234567", 0, 24, 1), word("now", 64, 24, 1)];
  assert.deepEqual(findPrivate(words), [{ kind: "phone", text: "+92 300 1234567", words: [1, 2, 3] }]);
});

test("details are not put together from two cells", () => {
  assert.deepEqual(findPrivate([word("415 555", 0, 0, 1), word("0123", 200, 0, 2)]), []);
});

test("a key or address broken in the middle is found whole", () => {
  const key = [word("Key:", 0, 0, 1), word("sk-proj-Ab12Cd34Ef56Gh78", 40, 0, 1), word("Ij90Kl12", 0, 24, 1), word("Keep", 72, 24, 1)];
  assert.deepEqual(findPrivate(key).map((f) => f.words), [[1, 2]]);
  const email = [word("robin.vale@very-long", 0, 0, 1), word("-name.example", 0, 24, 1)];
  assert.deepEqual(findPrivate(email).map((f) => [f.kind, f.words]), [["email", [0, 1]]]);
  const plain = [word("robin@mail.example", 0, 0, 1), word("answers", 0, 24, 1)];
  assert.deepEqual(findPrivate(plain).map((f) => f.words), [[0]]);
});

test("an address in pieces of other colours is one address", () => {
  const words = [word("robin", 0, 0, 1), word("@", 40, 0, 1), word("mail.example", 48, 0, 1)];
  assert.deepEqual(findPrivate(words).map((f) => f.words), [[0, 1, 2]]);
});

test("covers are one box per line, larger than the words, inside the picture", () => {
  const words = [word("+92", 40, 0, 1), word("300", 72, 0, 1), word("1234567", 0, 24, 1)];
  const boxes = coverBoxes(words, [0, 1, 2], 100, 60);
  assert.equal(boxes.length, 2);
  assert.ok(boxes[0].x < 40 && boxes[0].x + boxes[0].width > 96 && boxes[0].y === 0);
  assert.ok(boxes[1].x === 0 && boxes[1].y < 24 && boxes[1].y + boxes[1].height > 42);
});

test("titles and addresses lose what was hidden", () => {
  const email = new Set(["email"]);
  assert.equal(withoutPrivate("Inbox (3) - robin@mail.example - Mail", email), "Inbox (3) - … - Mail");
  assert.equal(withoutPrivate("Call 415-555-0123", email), "Call 415-555-0123");
  assert.equal(plainAddress("https://a.example/u?email=robin%40mail.example&p=2", email), "https://a.example/u");
  assert.equal(plainAddress("https://a.example/robin@mail.example/feed", email), "https://a.example/");
  assert.equal(plainAddress("https://a.example/u?p=2", email), "https://a.example/u?p=2");
});

test("the common colour is the background, not the letters", () => {
  const px = [...Array(30).fill([250, 250, 252, 255]), ...Array(8).fill([20, 20, 30, 255])].flat();
  assert.equal(commonColour(px), "#fafafc");
});
