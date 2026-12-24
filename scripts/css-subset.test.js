import test from "node:test";
import assert from "node:assert/strict";
import { pickRules } from "./css-subset.js";

test("pickRules keeps what the sources can use, in order", () => {
  const css = ".bar{a:1}.gone{a:2}.bar .gone,.bar:hover{a:3}@media (x){.gone{a:4}.bar{a:5}}@media (y){.gone{a:6}}";
  assert.equal(pickRules(css, 'el.className = "bar"'), ".bar{a:1}.bar:hover{a:3}@media (x){.bar{a:5}}");
});

test("a list loses what can never be there, but not its weight", () => {
  assert.equal(pickRules(":is(.gone,.bar):not(.other){a:1}", "bar"), ":is(.bar):not(.other){a:1}");
  assert.equal(pickRules(":is(.gone,.off){a:1}.bar{a:2}", "bar"), ".bar{a:2}");
  assert.equal(pickRules(":where(.gone,.bar .gone,.bar){a:1}", "bar"), ":where(.bar){a:1}");
  const heavy = ":is(.gone .gone,#x,.bar){a:1}";
  assert.equal(pickRules(heavy, "bar"), ":is(#x,.bar){a:1}");
  assert.equal(pickRules(":is(.gone.gone,.bar){a:1}", "bar"), ":is(.gone.gone,.bar){a:1}");
});

test("tokens nothing reads go, with those only they read", () => {
  const css = '.bar{--a:1;--b:var(--a);--c:"x;}";color:var(--d,var(--e))}:root{--d:1;--e:2;--dur-2:3;--f:4}@media (x){:root{--a:5}}';
  assert.equal(pickRules(css, 'bar `--dur-${n}` "--f"'), ".bar{color:var(--d,var(--e))}:root{--d:1;--e:2;--dur-2:3;--f:4}");
});

test("what a style query asks for stays, and so do names said to stay", () => {
  const css = ".bar{--hot:1;--cold:1}@container style(--hot: 1){.bar .i-lid{a:1}.bar .x-lid{a:2}}";
  assert.equal(pickRules(css, "bar `i-${part}`", { always: /^i-/ }), ".bar{--hot:1}@container style(--hot: 1){.bar .i-lid{a:1}}");
});

test("built class names, strings with braces and keyframes are understood", () => {
  const css = '.tile-red{animation:pop 1s}.q{content:"}{"}@keyframes pop{to{a:1}}@keyframes unused{to{a:1}}';
  assert.equal(pickRules(css, "`tile-${kind}` q"), '.tile-red{animation:pop 1s}.q{content:"}{"}@keyframes pop{to{a:1}}');
});
