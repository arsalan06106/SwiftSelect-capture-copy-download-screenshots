/**
 * The text of a page with its form: what it is about (the article, the
 * thread, the documentation), or all of it. Menus, ads, cookie bars and share
 * buttons are left out of the first, and of both what nobody can see.
 *
 *   articleOf()   { blocks, title }  the main text
 *   pageOf()      { blocks, title }  everything
 *   A conversation is read whole, also what is scrolled away (chat.js).
 *   copyArticle(), copyPage(), copyWindow()   …taken, with a word about it
 */
import { readRich } from "../rich/read.js";
import { toHtml, toText } from "../rich/write.js";
import { getOutputSettingsSync, reportIssue, writeTextToClipboard } from "./utils.js";
import { readWindow } from "./pageText.js";
import { countWords, toPlainText } from "../words.js";
import { shelveText } from "../clips/send.js";
import { bead } from "../icons/index.js";
import { findChat, readChat, scrollerOf } from "./chat.js";
import { keepText, showText } from "./textView.js";

const ui = () => window.SwiftSelect.ui;

const AROUND = "nav, aside, footer, form, dialog, menu, [role=navigation], [role=banner], [role=contentinfo], [role=complementary], [role=search], [role=dialog], [role=alertdialog], [role=menu], [role=toolbar], [role=tablist], [aria-hidden=true]";
// What such things call themselves. Whole words only: "header-anchor" is no header.
const NOISE = /(?:^|[\s_-])(?:ads?|advert\w*|sponsor\w*|promo\w*|banner|breadcrumbs?|cookies?|consent|gdpr|share|sharing|social|follow-us|newsletter|subscri(?:be|ption)|signup|sign-up|related|recommend\w*|read-next|more-stories|popular|trending|comments?|disqus|sidebar|side-bar|toc|table-of-contents|pagination|pager|skip-link|screen-reader-text|sr-only|visually-hidden|print-only|tooltip|popup|modal|paywall|metered|outbrain|taboola)(?=$|[\s_-])/i;
const TEXTY = "p, pre, blockquote, li, td, dd, figcaption";

const nameOf = (el) => `${typeof el.className === "string" ? el.className : ""} ${el.id || ""}`;
const lengthOf = (el) => (el.textContent || "").replace(/\s+/g, " ").trim().length;
/** How much of its text is links: a menu is nearly all of it. */
function linked(el) {
  const all = lengthOf(el);
  if (!all) return 1;
  let inLinks = 0;
  for (const a of el.querySelectorAll("a")) inLinks += lengthOf(a) * (a.getAttribute("href")?.startsWith("#") ? 0.3 : 1);
  return inLinks / all;
}
const isOwn = (el) => el.classList?.contains("qs-shadow-host") || el.id === "swiftselect-annotate-root";

/** Icons that are words of a font, which draws them as signs: "more_vert". */
const SIGNS = /(?:^|\s)(?:material-(?:icons|symbols)\S*|google-symbols|mat-icon|gds-icon\S*)(?=\s|$)/i;
function isSign(el) {
  if (el.tagName === "MAT-ICON" || (typeof el.className === "string" && SIGNS.test(el.className))) return true;
  return !el.childElementCount && /^[a-z][a-z0-9_]{2,40}$/.test(el.textContent.trim()) && /symbols|icons?\b/i.test(getComputedStyle(el).fontFamily);
}
/** Said to a screen reader alone: a pixel of its own, or cut away. */
function isForEars(el) {
  if (!(el.offsetWidth <= 1 && el.offsetHeight <= 1) || !el.offsetParent) return false;
  const { overflow, position, clip } = getComputedStyle(el);
  return position === "absolute" && (overflow !== "visible" || clip !== "auto");
}

function isUnseen(el) {
  if (!el.checkVisibility) return false;
  if (isSign(el) || isForEars(el)) return true;
  // It has no box of its own, so it says "not seen"; what is in it is.
  if (getComputedStyle(el).display === "contents") return false;
  // Folded away until it is asked for, but it belongs to the text.
  if (el.closest("details:not([open])")) return false;
  return !el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !el.matches("br, wbr");
}

/** The element that holds what the page is about. */
export function mainElement(doc = document) {
  // Where a page says so itself, it is mostly right.
  const said = [...doc.querySelectorAll("article, [role=article], [itemprop=articleBody], main, [role=main], .markdown-body, .post-content, .entry-content, .article-body")].filter((el) => !isUnseen(el) && !el.closest(AROUND));
  const articles = said.filter((el) => el.matches("article, [role=article]"));
  const scores = new Map();
  const give = (el, n) => el && el !== doc.documentElement && scores.set(el, (scores.get(el) || 0) + n);
  for (const el of doc.querySelectorAll(TEXTY)) {
    const text = (el.textContent || "").trim();
    if (text.length < 25 || el.closest(AROUND) || el.querySelector("p, li")) continue;
    // A sentence has commas and an end; a label has neither.
    const worth = (1 + Math.min(6, text.split(/[,،，;.。]/).length - 1) + Math.min(4, text.length / 90)) * (1 - Math.min(0.95, linked(el)));
    let up = el.parentElement;
    for (const share of [1, 0.6, 0.3, 0.15]) {
      give(up, worth * share);
      up = up?.parentElement;
    }
  }
  let best = null;
  let most = 0;
  for (const [el, score] of scores) {
    const own = score * (1 - Math.min(0.9, linked(el))) * (NOISE.test(nameOf(el)) ? 0.25 : 1);
    if (own > most) [best, most] = [el, own];
  }
  // Its neighbours often go on with the same text, one box each.
  // In an app that scrolls in a box, whatever is built the same beside it belongs to it.
  const inBox = best && scrollerOf(best);
  for (let at = best, i = 0; inBox && at !== inBox && i < 8; at = at.parentElement, i++) {
    const kind = (el) => `${el.tagName} ${el.classList[0] || ""}`;
    const same = [...at.parentElement.children].filter((el) => el !== at && kind(el) === kind(at) && lengthOf(el) > 20 && !el.matches(AROUND));
    if (same.length && linked(at.parentElement) < 0.45) best = at.parentElement;
  }
  while (best?.parentElement && best.parentElement !== doc.body) {
    const next = best.parentElement;
    if (lengthOf(next) < lengthOf(best) * 1.12 || (scores.get(next) || 0) < most * 0.82) break;
    if (linked(next) > 0.45) break;
    best = next;
  }
  const longest = (list) => list.sort((a, b) => lengthOf(b) - lengthOf(a))[0];
  // One article among several is not the page; a single one is.
  const one = articles.filter((el) => !articles.some((other) => other !== el && other.contains(el)));
  const body = longest(said.filter((el) => el.matches("[itemprop=articleBody], .markdown-body, .post-content, .entry-content, .article-body")));
  if (body && lengthOf(body) > 400 && lengthOf(body) > (best ? lengthOf(best) : 0) * 0.5) return body;
  if (one.length === 1 && lengthOf(one[0]) > 250) return one[0];
  const main = longest(said.filter((el) => el.matches("main, [role=main]")));
  if (one.length > 1 && main) return main;
  if (best && main?.contains(best) && lengthOf(best) > lengthOf(main) * 0.35) return best;
  if (main && lengthOf(main) > 200) return main;
  return best && lengthOf(best) > 140 ? best : doc.body;
}

/** The page's headline, without the site's name behind it. */
export function titleOf(root = document.body) {
  const h1 = [...(root.querySelectorAll?.("h1") || [])].concat([...document.querySelectorAll("h1")]).find((h) => h.textContent.trim() && !isUnseen(h) && !h.closest("nav, aside, footer"));
  const own = h1?.textContent.replace(/\s+/g, " ").trim();
  if (own && own.length > 3) return own.slice(0, 200);
  const said = document.querySelector('meta[property="og:title"]')?.content || document.title;
  return said.replace(/\s+/g, " ").trim().slice(0, 200);
}

const wordsIn = (blocks) => toText(blocks).match(/\S+/g)?.length || 0;

function read(root, skip) {
  return readRich(root, { base: document.baseURI, skip: (el) => isOwn(el) || isUnseen(el) || skip(el) });
}

export function articleOf() {
  const root = mainElement();
  const whole = lengthOf(root) || 1;
  const leave = (el) => {
    if (el.matches(AROUND) && !el.matches("[aria-hidden=true] *")) return lengthOf(el) < whole * 0.5;
    if (el.matches("header") && linked(el) > 0.5) return true;
    if (/^(?:DIV|SECTION|UL|OL|P|SPAN|TABLE)$/.test(el.tagName) && NOISE.test(nameOf(el))) return lengthOf(el) < whole * 0.35;
    // A block of links in the middle of a text: "Read also".
    return /^(?:DIV|SECTION|UL)$/.test(el.tagName) && lengthOf(el) < whole * 0.25 && el.querySelectorAll("a").length > 3 && linked(el) > 0.82 && !el.closest("li, td");
  };
  const blocks = read(root, leave);
  const title = titleOf(root);
  // The headline often stands above the box the text is in.
  if (title && !blocks.some((b) => b.t === "h" && b.n === 1)) blocks.unshift({ t: "h", n: 1, c: [title] });
  return { blocks, title };
}

const ASIDE = /(?:^|[\s_-])(?:thoughts?|thinking|reasoning-toggle|code-block-decoration|response-footer|message-actions|suggest(?:ed|ions?)|sr-only|visually-hidden)(?=$|[\s_-])/i;
const oneTurn = (el) => read(el, (x) => x.matches("[role=toolbar], [role=menu], model-thoughts, source-footnote, sources-carousel-inline, sources-list") || ASIDE.test(nameOf(x)));

/** With a talk on it: all of it, and for the whole page what is around it as well. */
async function talkOf(chat, { around = false } = {}) {
  let stop = false;
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stop = true;
  };
  addEventListener("keydown", onKey, true);
  const said = setTimeout(() => {
    ui().setStatus("Reading the whole chat", 60000, "info", false, { icon: "article", detail: "Esc takes what is there" });
  }, 500);
  try {
    const blocks = await readChat(chat, oneTurn, { stopped: () => stop });
    const title = document.title.replace(/\s+/g, " ").replace(/\s[-–|]\s(?:Google Gemini|Gemini|ChatGPT|Claude|Copilot|Grok|Perplexity).*$/i, "").trim().slice(0, 200) || chat.name || "Chat";
    const all = [{ t: "h", n: 1, c: [title] }, ...blocks];
    if (around) {
      const turns = new Set(chat.turns().map((turn) => turn.el));
      const rest = read(document.body, (el) => turns.has(el));
      if (rest.length) all.push({ t: "hr" }, ...rest);
    }
    return { blocks: blocks.length ? all : [], title };
  } finally {
    clearTimeout(said);
    removeEventListener("keydown", onKey, true);
  }
}

export const pageOf = () => ({ blocks: read(document.body, () => false), title: titleOf() });

// ─── Taken ───────────────────────────────────────────────────────────

const LONGEST = 1500000; // characters of HTML: a very long page is kept without its form

async function take(have, { what, none, around = false }) {
  const chat = findChat();
  const ready = chat ? null : have();
  window.SwiftSelect.events.cleanup();
  ui().cleanup(true);
  // Nothing of a talk could be read: then as any other page.
  let got = ready || (await talkOf(chat, { around }));
  if (!got.blocks.length) got = have();
  else if (chat) what = around ? what : "Whole Chat Copied";
  const { blocks, title } = got;
  const text = toText(blocks);
  if (!text.trim()) return void ui().setStatus(none, 5000, "info", false, { icon: "article", detail: "Its words may be part of an image" });
  const made = toHtml(blocks);
  const html = made.length < LONGEST ? made : "";
  const copied = await writeTextToClipboard(text, html);
  const kept = getOutputSettingsSync().saveToGallery ? keepText(text, { html, title, byItself: true }) : 0;
  if (copied) shelveText(text, { html });
  const show = (saving) => async () => showText({ text, html, title, id: await kept, saving });
  const n = wordsIn(blocks);
  ui().setStatus(copied ? what : "The clipboard refused the text", 7000, copied ? "success" : "error", false, {
    icon: "article",
    detail: `${n.toLocaleString()} word${n === 1 ? "" : "s"}${title ? ` · ${title.length > 24 ? `${title.slice(0, 23).trimEnd()}…` : title}` : ""}`,
    keys: [
      { label: "View & edit", icon: bead("words"), wide: true, onClick: show(false) },
      { label: "Save as PDF, Markdown, text", icon: bead("download"), onClick: show(true) },
    ],
  });
}
const safely = (does) => async () => {
  try {
    await does();
  } catch (err) {
    console.warn("SwiftSelect: the text could not be read", err);
    reportIssue("Reading the text failed", err);
    ui().setStatus("The text could not be read", 4000, "error", false, { detail: "Details are in the Gallery" });
  }
};

export const copyArticle = safely(() => take(articleOf, { what: "Main Text Copied", none: "No text on this page" }));
export const copyPage = safely(() => take(pageOf, { around: true, what: "Whole Page Copied", none: "No text on this page" }));
export const copyWindow = safely(async () => {
  const words = ui().getFrozenWords?.() || readWindow();
  const text = toPlainText(words);
  window.SwiftSelect.events.cleanup();
  ui().cleanup(true);
  if (!text.trim()) return ui().setStatus("No text in view", 5000, "info", false, { icon: "words", detail: "Words inside an image cannot be copied" });
  const copied = await writeTextToClipboard(text);
  const kept = getOutputSettingsSync().saveToGallery ? keepText(text, { byItself: true }) : 0;
  if (copied) shelveText(text);
  ui().setStatus(copied ? `Copied ${countWords(words)}` : "The clipboard refused the text", 5000, copied ? "success" : "error", false, {
    detail: "What is in view",
    keys: [{ label: "View & edit", icon: bead("words"), wide: true, onClick: async () => showText({ words, id: await kept }) }],
  });
});
