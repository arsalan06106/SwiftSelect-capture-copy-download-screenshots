import test from "node:test";
import assert from "node:assert/strict";
import { bestOf, codeOf, coloursOf, imagePath, isGraphic, largerOf, passes, sameKey, shapeOf, sizeOf, titleOf, typeOf, worthOf } from "./imageRules.js";

test("the kind of a picture is read from its address, or better from what it is", () => {
  assert.equal(typeOf({ url: "https://a.com/x.JPEG?w=3" }), "jpg");
  assert.equal(typeOf({ url: "https://a.com/media/abc?format=webp&name=small" }), "webp");
  assert.equal(typeOf({ url: "data:image/svg+xml;charset=utf-8,x" }), "svg");
  assert.equal(typeOf({ url: "https://a.com/x.jpg", mime: "image/avif" }), "avif");
  assert.equal(typeOf({ url: "https://a.com/photo" }), "");
});

test("size and shape", () => {
  assert.deepEqual([sizeOf({ width: 64, height: 64 }), sizeOf({ width: 600, height: 300 }), sizeOf({ width: 300, height: 1600 }), sizeOf({})], ["small", "medium", "large", ""]);
  assert.deepEqual([shapeOf({ width: 100, height: 104 }), shapeOf({ width: 160, height: 90 }), shapeOf({ width: 90, height: 160 })], ["square", "wide", "tall"]);
  assert.ok(!passes({ url: "https://a.com/x.jpg", width: 0, height: 0 }, { size: "large" }), "not known yet");
  assert.ok(passes({ url: "https://a.com/red-fox.jpg", alt: "In snow" }, {}, "snow fox"));
  assert.ok(!passes({ url: "https://a.com/x.jpg" }, { types: ["png"] }));
  assert.ok(passes({ url: "https://a.com/x" }, { types: ["other"] }));
});

test("one picture in several sizes is one, different pictures stay two", () => {
  const same = (a, b) => assert.equal(sameKey(a), sameKey(b));
  same("https://a.com/fox-300x200.jpg", "https://a.com/fox.jpg");
  same("https://a.com/fox.jpg?w=300&q=60", "https://a.com/fox.jpg?w=1200");
  same("https://res.a.com/up/w_300,c_fill/fox.jpg", "https://res.a.com/up/w_1600,c_fill/fox.jpg");
  same("https://i.a.com/236x/ab/fox.jpg", "https://i.a.com/736x/ab/fox.jpg");
  same("https://w.org/thumb/a/ab/Fox.jpg/330px-Fox.jpg", "https://w.org/a/ab/Fox.jpg");
  assert.notEqual(sameKey("https://a.com/p?id=1"), sameKey("https://a.com/p?id=2"));
  assert.notEqual(sameKey("https://a.com/fox-1.jpg"), sameKey("https://a.com/fox-2.jpg"));
});

test("the best: each once, the largest, and no icons, logos or strips", () => {
  const at = (name, width, height, more) => ({ url: `https://a.com/${name}`, kind: "img", width, height, ...more });
  const list = [at("logo.png", 300, 120), at("fox-300x200.jpg", 300, 200), at("fox.jpg", 1800, 1200), at("dot.png", 16, 16), at("strip.jpg", 1600, 100), at("bear.jpg", 0, 0), at("small/owl.jpg", 400, 300), at("big/owl-full-view.jpg", 0, 0, { kind: "link", thumb: "https://a.com/small/owl.jpg" })];
  assert.deepEqual(bestOf(list).map((i) => i.url.split("/").pop()), ["fox.jpg", "bear.jpg", "owl-full-view.jpg"]);
  assert.ok(isGraphic(at("mark.svg", 900, 900)) && !isGraphic(at("iconic-view.jpg", 900, 600)));
});

test("what is part of the page's dress is weighed out, by where and how it stands", () => {
  const at = (more) => ({ url: "https://a.com/9.jpg", kind: "img", width: 300, height: 300, shown: 150, place: "body", times: 1, ...more });
  assert.ok(worthOf(at({})) > 0, "a small picture in the matter of a page");
  assert.ok(worthOf(at({ width: 140, height: 180, shown: 180, alt: "A light in the attic" })) > 0, "one of a shop");
  assert.ok(worthOf(at({ place: "frame", shown: 40 })) <= 0, "a face in the bar at the top");
  assert.ok(worthOf(at({ times: 12 })) <= 0, "the same twelve times");
  assert.ok(worthOf(at({ place: "frame", width: 1800, height: 900, shown: 1200 })) > 0, "a large one, wherever it stands");
  assert.ok(worthOf(at({ url: "https://a.com/pixel.jpg", width: 0, height: 0 })) <= 0);
  const small = at({ url: "https://a.com/fox-300x300.jpg" });
  const told = { url: "https://a.com/fox.jpg", kind: "told", width: 2000, height: 2000 };
  const other = { url: "https://a.com/other-page.jpg", kind: "told", width: 2000, height: 2000 };
  assert.deepEqual(bestOf([small, told, other]), [told], "the larger one its data names, and nothing that is not here");
});

test("names: its own, by number, or the person's word; never out of the folder", () => {
  const fox = { url: "https://cdn.a.com/x/red%20fox.jpg?s=1", kind: "img" };
  assert.equal(imagePath(fox, { page: "https://www.a.com/p" }), "Images/a.com/red fox.jpg");
  assert.equal(imagePath(fox, { page: "https://www.a.com/p", bySite: false, names: "number", at: 7, folder: "My/Shots", ext: "png" }), "My/Shots/007 red fox.png");
  assert.equal(imagePath(fox, { page: "https://a.com", names: "own", word: "Trip: <1>", at: 12, bySite: false }), "Images/Trip 1 012.jpg");
  assert.equal(imagePath({ url: "https://a.com/..%2F..%2Fpasswd", kind: "img" }, { page: "https://a.com", folder: "../x" }), "x/a.com/passwd.jpg");
  assert.equal(titleOf({ url: "https://a.com/9f8e7d6c5b4a39281706f5e4.jpg", alt: "A red fox" }), "A red fox");
  assert.equal(titleOf({ url: "data:image/png;base64,AA", alt: "" }), "Image");
});

test("as code, and in colours", () => {
  const it = { url: "https://a.com/f(1).jpg", alt: 'A "fox"', width: 3, height: 2 };
  assert.equal(codeOf(it, "html"), '<img src="https://a.com/f(1).jpg" alt="A &quot;fox&quot;" width="3" height="2">');
  assert.equal(codeOf({ url: "https://a.com/f.jpg", alt: "Fox" }, "markdown"), "![Fox](https://a.com/f.jpg)");
  const red = [255, 0, 0, 255];
  const near = [250, 6, 4, 255];
  const blue = [0, 0, 255, 255];
  assert.deepEqual(coloursOf(new Uint8ClampedArray([red, red, red, near, blue, [0, 255, 0, 0]].flat())), ["#ff0000", "#0000ff"]);
});

test("one picture is known by its name, however its address is signed", () => {
  const cut = "https://scontent-lhr6-1.xx.fbcdn.net/v/t39/550012345_1945406129963075_7972917374333365418_n.jpg?stp=c0.126.1666.1666a_dst-jpg&ctp=s160x160&oh=00_AQa&oe=1";
  const whole = "https://scontent.flyp6-2.fna.fbcdn.net/v/t39/550012345_1945406129963075_7972917374333365418_n.jpg?stp=dst-jpg&oh=00_AQY&oe=2";
  assert.equal(sameKey(cut), sameKey(whole));
  assert.equal(sameKey("https://i.a.uk/news/1536/x/e39d0c80-0364-11f2-857b-116d6e269712.jpg.webp"), sameKey("https://i.a.uk/news/800/x/e39d0c80-0364-11f2-857b-116d6e269712.jpg.webp"));
  assert.notEqual(sameKey(cut), sameKey(whole.replace("550012345", "550012346")));
  const small = { url: cut, kind: "img", width: 160, height: 160, shown: 107, place: "body", times: 1, alt: "" };
  assert.deepEqual(bestOf([small, { url: whole, kind: "told", width: 1666, height: 2048 }]).map((i) => i.width), [1666], "though the small one alone is not worth having");
});

test("the address of a larger one, and none where it cannot be left out", () => {
  const first = (url) => largerOf(url)[0];
  assert.equal(first("https://scontent.xx.fbcdn.net/v/a_n.jpg?stp=x&ctp=s160x160&oh=1"), "https://scontent.xx.fbcdn.net/v/a_n.jpg?stp=x&oh=1");
  assert.equal(first("https://pbs.twimg.com/media/Abc?format=jpg&name=small"), "https://pbs.twimg.com/media/Abc?format=jpg&name=orig");
  assert.equal(first("https://i.pinimg.com/236x/ab/cd/x.jpg"), "https://i.pinimg.com/originals/ab/cd/x.jpg");
  assert.equal(first("https://lh3.googleusercontent.com/abc=w300-h200-no"), "https://lh3.googleusercontent.com/abc=s0");
  assert.equal(first("https://i.ytimg.com/vi/ID/hqdefault.jpg?sqp=1"), "https://i.ytimg.com/vi/ID/maxresdefault.jpg");
  assert.equal(first("https://m.media-amazon.com/images/I/71x._AC_SX300_.jpg"), "https://m.media-amazon.com/images/I/71x.jpg");
  assert.equal(first("https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fb/Fox.png/500px-Fox.png?utm_source=x"), "https://upload.wikimedia.org/wikipedia/commons/f/fb/Fox.png");
  assert.equal(first("https://a.com/_next/image?url=%2Fp%2Ffox.jpg&w=640&q=75"), "https://a.com/p/fox.jpg");
  assert.equal(first("https://res.cloudinary.com/x/image/upload/w_300,c_fill/v1/fox.jpg"), "https://res.cloudinary.com/x/image/upload/v1/fox.jpg");
  assert.equal(first("https://a.com/up/fox-300x200.jpg"), "https://a.com/up/fox.jpg");
  assert.equal(first("https://images.a.com/fox?w=300&q=60&id=4"), "https://images.a.com/fox?id=4");
  assert.deepEqual(largerOf("https://a.com/fox.jpg?w=300&sig=abc"), [], "signed");
  assert.deepEqual(largerOf("https://a.com/fox.jpg"), []);
});

test("sheets of emojis and wallpaper are no pictures, one that scrolled by is", () => {
  const met = (name, width, height, more) => ({ url: `https://web.a.com/${name}`, kind: "met", width, height, shown: 0, place: "body", times: 1, ...more });
  const sheets = Array.from({ length: 30 }, (_, i) => met(`rsrc/x${i}q.webp`, 200, 200));
  const large = Array.from({ length: 9 }, (_, i) => met(`s/${i}k.webp`, 640, 640));
  const photo = met("p/holiday.jpg", 1280, 960);
  const wall = met("w/pattern-of-things.png", 1200, 900, { kind: "back", shown: 900, ground: true });
  assert.deepEqual(bestOf([...sheets, ...large, met("emoji/v2/7.webp", 800, 800), photo, wall]), [photo]);
  const shop = Array.from({ length: 20 }, (_, i) => ({ url: `https://a.com/${i}.jpg`, kind: "img", width: 200, height: 200, shown: 190, place: "body", times: 1 }));
  assert.equal(bestOf(shop).length, 20, "of one size, but seen as pictures");
});

test("X: the original in the kind it was uploaded in, then in others, then the largest it makes", () => {
  const all = largerOf("https://pbs.twimg.com/media/Abc?format=webp&name=small");
  assert.deepEqual(all.map((u) => u.split("?")[1]), ["format=jpg&name=orig", "format=png&name=orig", "format=webp&name=orig", "format=jpg&name=4096x4096", "format=webp&name=large"]);
  assert.equal(largerOf("https://pbs.twimg.com/media/Abc.png:large")[0], "https://pbs.twimg.com/media/Abc?format=png&name=orig");
  assert.equal(largerOf("https://pbs.twimg.com/media/Abc.jpg")[0], "https://pbs.twimg.com/media/Abc?format=jpg&name=orig");
  assert.equal(largerOf("https://pbs.twimg.com/card_img/123/Abc?format=jpg&name=800x419")[0], "https://pbs.twimg.com/card_img/123/Abc?format=jpg&name=orig");
  assert.equal(largerOf("https://pbs.twimg.com/profile_images/1/a_400x400.jpg")[0], "https://pbs.twimg.com/profile_images/1/a.jpg");
  assert.equal(largerOf("https://pbs.twimg.com/profile_banners/1/2/600x200")[0], "https://pbs.twimg.com/profile_banners/1/2/1500x500");
  assert.equal(sameKey("https://pbs.twimg.com/media/Abc.jpg:large"), sameKey("https://pbs.twimg.com/media/Abc?format=webp&name=small"));
});
