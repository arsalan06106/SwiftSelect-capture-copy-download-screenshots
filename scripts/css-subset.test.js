import test from "node:test";
import assert from "node:assert/strict";
import { pickRules } from "./css-subset.js";

test("pickRules keeps what the sources can use, in order", () => {
  const css = ".bar{a:1}.gone{a:2}.bar .gone,.bar:hover{a:3}@media (x){.gone{a:4}.bar{a:5}}@media (y){.gone{a:6}}";
  assert.equal(pickRules(css, 'el.className = "bar"'), ".bar{a:1}.bar:hover{a:3}@media (x){.bar{a:5}}");
});

test("classes inside :is(), :not() and :where() never decide it", () => {
  const css = ":is(.gone,.bar):not(.other){a:1}";
  assert.equal(pickRules(css, "nothing"), css);
});

test("built class names, strings with braces and keyframes are understood", () => {
  const css = '.tile-red{animation:pop 1s}.q{content:"}{"}@keyframes pop{to{a:1}}@keyframes unused{to{a:1}}';
  assert.equal(pickRules(css, "`tile-${kind}` q"), '.tile-red{animation:pop 1s}.q{content:"}{"}@keyframes pop{to{a:1}}');
});
