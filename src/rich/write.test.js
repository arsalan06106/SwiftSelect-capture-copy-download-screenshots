import assert from "node:assert/strict";
import test from "node:test";
import { hasForm, toHtml, toMarkdown, toText } from "./write.js";

const page = [
  { t: "h", n: 2, c: ["Slow ", { t: "i", c: ["trains"] }] },
  { t: "p", c: ["Seven ", { t: "b", c: ["valleys "] }, "and ", { t: "a", href: "https://a.b/c(d)", c: ["one"] }, { t: "br" }, "1. not a list"] },
  { t: "ul", items: [[{ t: "p", c: ["Bread"] }], [{ t: "p", c: ["Tea"] }, { t: "ol", from: 3, items: [[{ t: "p", c: ["Black"] }]] }]] },
  { t: "pre", text: "a < b\n```", lang: "js" },
  { t: "table", head: true, rows: [[["Day"], ["Km"]], [["Mon|Tue"], [{ t: "code", c: ["12"] }]]] },
  { t: "quote", b: [{ t: "p", c: ["Go north."] }] },
];

test("Markdown keeps the form and means itself", () => {
  assert.equal(
    toMarkdown(page),
    [
      "## Slow *trains*",
      "Seven **valleys** and [one](https://a.b/c%28d%29)  \n1\\. not a list",
      "- Bread\n- Tea\n  3. Black",
      "````js\na < b\n```\n````",
      "| Day | Km |\n| --- | --- |\n| Mon\\|Tue | `12` |",
      "> Go north.",
    ].join("\n\n"),
  );
  assert.equal(toMarkdown([{ t: "p", c: ["2 * 3 * 4 and snake_case_name"] }]), "2 \\* 3 \\* 4 and snake\\_case\\_name");
});

test("plain text reads well without signs", () => {
  assert.equal(toText(page), "Slow trains\n\nSeven valleys and one\n1. not a list\n\n• Bread\n• Tea\n  3. Black\n\na < b\n```\n\nDay\tKm\nMon|Tue\t12\n\n  Go north.");
});

test("HTML is tidy and safe", () => {
  assert.equal(toHtml([{ t: "p", c: ["<script>", { t: "b", c: ["a & b"] }] }]), "<p>&lt;script&gt;<strong>a &amp; b</strong></p>");
  assert.equal(toHtml(page.slice(2, 3)), '<ul><li>Bread</li><li>Tea<ol start="3"><li>Black</li></ol></li></ul>');
});

test("words alone have no form", () => {
  assert.equal(hasForm([{ t: "p", c: ["One", { t: "br" }, "two"] }, { t: "p", c: ["three"] }]), false);
  assert.equal(hasForm(page), true);
});
