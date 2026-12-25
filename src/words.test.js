import test from "node:test";
import assert from "node:assert/strict";
import { toLines, toPlainText, mainWords, cutWords, packText, unpackText, findWords, foldText, countWords, placeOf } from "./words.js";

const word = (text, x, y, block, more = {}) => ({ text, x, y, width: text.length * 8, height: 18, block, ...more });

test("neighbours on one row of one block make a line", () => {
  const lines = toLines([word("Hello", 0, 0, 1), word("there", 48, 0, 1), word("again", 0, 24, 1), word("Next", 0, 60, 2)]);
  assert.deepEqual(lines.map((l) => l.words.map((w) => w.text).join(" ")), ["Hello there", "again", "Next"]);
  assert.deepEqual([lines[0].x, lines[0].width, lines[0].height], [0, 88, 18]);
});

test("words of another size on the same line stay on it", () => {
  const small = { text: "small", x: 100, y: 6, width: 30, height: 11, block: 1 };
  assert.equal(toLines([word("Big", 0, 0, 1), small]).length, 1);
});

test("a line runs the way its first strong letter does", () => {
  const [urdu] = toLines([word("یہ", 100, 0, 1), word("SwiftSelect", 20, 0, 1), word("ہے", 0, 0, 1)]);
  assert.equal(urdu.rtl, true);
  assert.equal(toLines([word("SwiftSelect", 0, 0, 1), word("ہے", 100, 0, 1)])[0].rtl, false);
  assert.equal(toLines([word("12.50", 0, 0, 1)])[0].rtl, false);
});

test("text comes out as it was laid out", () => {
  const words = [
    word("Title", 0, 0, 1),
    word("First", 0, 50, 2),
    word("paragraph", 50, 50, 2),
    word("goes", 0, 74, 2),
    word("on", 40, 74, 2),
    word("Close", 0, 94, 3),
  ];
  assert.equal(toPlainText(words, { lines: true }), "Title\n\nFirst paragraph\ngoes on\nClose");
  assert.equal(toPlainText(words), "Title\n\nFirst paragraph goes on\nClose");
  words[3].br = 1; // the page asked for this one
  assert.equal(toPlainText(words), "Title\n\nFirst paragraph\ngoes on\nClose");
});

test("a line without spaces goes on without one", () => {
  assert.equal(toPlainText([word("今日は良い", 0, 0, 1), word("天気です", 0, 24, 1)]), "今日は良い天気です");
});

test("a word and its comma, styled apart, stay together", () => {
  const words = [word("See", 0, 0, 1), word("SwiftSelect", 28, 0, 1), word(",", 116, 0, 1), word("too", 128, 0, 1)];
  assert.equal(toPlainText(words), "See SwiftSelect, too");
});

test("cells of a table row are kept apart by a tab, neighbours by a space", () => {
  const words = [word("Team", 0, 0, 1), word("$14,960", 200, 0, 2), word("Solo", 0, 30, 3), word("$7,320", 200, 30, 4), word("USD", 252, 30, 5)];
  assert.equal(toPlainText(words), "Team\t$14,960\nSolo\t$7,320 USD");
});

test("two columns are read one after the other", () => {
  const words = [word("left", 0, 0, 1), word("side", 0, 24, 1), word("end", 0, 48, 1), word("right", 300, 0, 2), word("side", 300, 24, 2)];
  assert.equal(toPlainText(words), "left side end\n\nright side");
});

test("what a page is about is not its menu", () => {
  const link = { href: "https://a.example/" };
  const body = "This is what the page is about and nothing else".split(" ").map((t, i) => word(t, i * 60, 200, 9));
  const around = [word("Home", 0, 0, 1, { aside: true }), word("Sign", 60, 0, 2, { aside: true })];
  const menu = ["Red", "Green", "Blue", "White"].map((t, i) => word(t, 0, 40 + i * 24, 3 + i, link));
  assert.deepEqual(mainWords([...around, ...menu, ...body]), body);
  // Three links are a list like any other; and a page that is all menu is kept whole.
  assert.equal(mainWords([...around, ...menu.slice(1), ...body]).length, body.length + 3);
  assert.equal(mainWords([...around, ...menu]).length, 6);
  assert.deepEqual(mainWords(body), body);
});

test("cutting keeps what is inside and moves it to the new corner", () => {
  const words = [word("in", 110, 110, 1), word("out", 10, 10, 1), word("beside", 205, 110, 1)];
  const cut = cutWords(words, { x: 100, y: 100, width: 100, height: 50 }, 2);
  assert.deepEqual(cut.map((w) => [w.text, w.x, w.y, w.width, w.height]), [["in", 20, 20, 32, 36]]);
});

test("a word half outside loses the letters that are outside", () => {
  const [cut] = cutWords([word("secret-token", 60, 10, 1)], { x: 0, y: 0, width: 100, height: 40 });
  assert.deepEqual([cut.text, cut.x, cut.width], ["secre", 60, 40]);
  const [rtl] = cutWords([{ text: "جملہ", x: 80, y: 0, width: 40, height: 18, block: 1 }], { x: 100, y: 0, width: 100, height: 40 });
  assert.equal(rtl.text, "جم");
  assert.equal(cutWords([word("far", 300, 0, 1)], { x: 0, y: 0, width: 100, height: 40 }).length, 0);
});

test("packing and unpacking lose nothing but fractions", () => {
  const words = [word("Pay", 10.4, 5, 7, { href: "https://a.example/pay" }), word("“now”", 40, 5, 7, { href: "https://a.example/pay" }), word("ok", 0, 40, 9, { br: 1, aside: true })];
  const back = unpackText(packText({ width: 800, height: 600, words }));
  assert.deepEqual([back.width, back.height], [800, 600]);
  assert.deepEqual(back.words[0], { text: "Pay", x: 10, y: 5, width: 24, height: 18, block: 0, href: "https://a.example/pay" });
  assert.deepEqual(back.words.map((w) => w.block), [0, 0, 1]);
  assert.equal(back.words[2].href, undefined);
  assert.deepEqual([back.words[2].br, back.words[2].aside, back.words[0].br], [1, true, undefined]);
});

test("damaged or foreign data is not text", () => {
  for (const bad of ["", "{}", "null", '{"v":2}', undefined, '{"v":1,"width":0,"height":0,"words":[]}']) assert.equal(unpackText(bad), null);
});

test("a search ignores case and accents and finds parts of words", () => {
  const words = [word("Café", 0, 0, 1), word("décafé", 50, 0, 1), word("tea", 100, 0, 1)];
  assert.deepEqual(findWords(words, "CAFE").map((w) => w.text), ["Café", "décafé"]);
  assert.deepEqual(findWords(words, "  "), []);
  assert.equal(foldText("ﬁne"), "fine");
  assert.equal(countWords([1]), "1 word");
});

test("a link goes to the place the words stand on their page", () => {
  const row = (text, y, block) => text.split(" ").reduce((all, w) => [...all, word(w, (all.at(-1)?.x ?? -8) + (all.at(-1)?.width ?? 0) + 8, y, block)], []);
  const words = [...row("Menu", 0, 1), ...row("A well-known line, & more of it than is needed here", 40, 2)];
  assert.equal(placeOf("https://a.example/x", words), `https://a.example/x#:~:text=${encodeURIComponent("A well-known line, & more of it than").replace(/-/g, "%2D")}`);
  assert.ok(placeOf("https://a.example/x#part", words).startsWith("https://a.example/x#part:~:text=A%20well"));
  assert.equal(placeOf("https://a.example/x", row("Menu", 0, 1)), "https://a.example/x");
  assert.equal(placeOf("file:///a.html", words), "file:///a.html");
});

test("blank lines and the indents of code are kept", () => {
  const words = [word("if", 0, 0, 1), word("(x)", 24, 0, 1), word("go;", 16, 24, 1, { br: 1, space: "  " }), word("end", 0, 72, 1, { br: 2 }), word("wrapped", 0, 96, 1)];
  assert.equal(toPlainText(words), "if (x)\n  go;\n\nend wrapped");
  const back = unpackText(packText({ width: 500, height: 200, words })).words;
  assert.equal(toPlainText(back), toPlainText(words));
});

test("rows of a table far apart are not given empty rows between", () => {
  const cells = [word("Rent", 0, 0, 1), word("1,200", 200, 0, 2), word("Power", 0, 60, 3), word("84", 200, 60, 4)];
  assert.equal(toPlainText(cells), "Rent\t1,200\n\nPower\t84");
  const rows = cells.map((w) => ({ ...w, table: 1 }));
  assert.equal(toPlainText(rows), "Rent\t1,200\nPower\t84");
  assert.equal(toPlainText(unpackText(packText({ width: 500, height: 200, words: rows })).words), "Rent\t1,200\nPower\t84");
});
