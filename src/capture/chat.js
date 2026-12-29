/**
 * A conversation on the page (Gemini, ChatGPT, Claude and whatever is built
 * like them): who said what, from the first word to the last. Such a page
 * scrolls inside a box of its own, has only the latest of a long talk, and
 * some take out again what is far away. So it is scrolled through once, every
 * turn is read while it is there, and then it stands where it stood.
 *
 *   findChat()              → { turns(), scroller, name } or null
 *   readChat(chat, read)    → blocks; read(el) gives those of one turn
 */
import { toText } from "../rich/write.js";

/** What a person says and what is answered, where a site names it. */
const KNOWN = [
  { name: "Gemini", you: "user-query", it: "model-response", inYou: ".query-text", inIt: "message-content, .markdown" },
  { name: "ChatGPT", you: '[data-message-author-role="user"]', it: '[data-message-author-role="assistant"]' },
  { name: "Claude", you: '[data-testid="user-message"]', it: ".font-claude-response, .font-claude-message" },
  { name: "Copilot", you: '[data-content="user-message"]', it: '[data-content="ai-message"]' },
  { name: "Grok", you: '[data-testid="user-message-bubble"]', it: ".response-content-markdown" },
  { name: "DeepSeek", you: ".fbb737a4", it: ".ds-markdown" },
  { name: "Perplexity", you: '[class*="group/query"], h1[class*="query"]', it: '[id^="markdown-content"]' },
  { name: "Answer", you: '[data-role="user"], [data-author="user"], .user-message, .message.user', it: '[data-role="assistant"], [data-author="assistant"], .assistant-message, .bot-message, .message.assistant' },
];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const outermost = (list) => list.filter((el) => !list.some((other) => other !== el && other.contains(el)));
const lengthOf = (el) => (el.textContent || "").trim().length;

/** The nearest box round it that scrolls by itself, or null: the page does. */
export function scrollerOf(el) {
  for (let at = el?.parentElement; at && at !== document.body && at !== document.documentElement; at = at.parentElement) {
    if (at.scrollHeight > at.clientHeight + 60 && at.clientHeight > 160 && /auto|scroll|overlay/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/**
 * Where nobody is named: boxes of one kind after another in a box that
 * scrolls. Not in a page that scrolls itself: that is an article.
 */
function likeTurns() {
  let best = null;
  for (const log of document.querySelectorAll('[role="log"], main, [role="main"]')) {
    const inside = [log, ...log.querySelectorAll("div, section, ol, ul")].filter((el) => el.childElementCount > 1).slice(0, 1500);
    for (const el of inside) {
      const all = [...el.children].filter((c) => lengthOf(c) > 1);
      if (all.length < 2 || lengthOf(el) < 200) continue;
      const kinds = Map.groupBy ? Map.groupBy(all, (c) => `${c.tagName} ${c.classList[0] || ""}`) : new Map([["", all]]);
      if (kinds.size > 3 || !(log.matches('[role="log"]') || scrollerOf(el) || el.scrollHeight > el.clientHeight + 60)) continue;
      const worth = lengthOf(el);
      if (!best || worth > best.worth * 1.02) best = { el, worth, all };
    }
    if (best && log.matches('[role="log"]')) return best.el;
  }
  return null;
}

export function findChat() {
  for (const { name, you, it, inYou, inIt } of KNOWN) {
    const [asked, said] = [document.querySelector(you), document.querySelector(it)];
    if (!asked || !said) continue;
    const turns = () => outermost([...document.querySelectorAll(`${you}, ${it}`)]).map((el) => {
      const mine = el.matches(you);
      const parts = outermost([...el.querySelectorAll((mine ? inYou : inIt) || ":not(*)")]);
      return { el, mine, parts: parts.length ? parts : [el] };
    });
    return { name: name === "Answer" ? "Answer" : name, turns, scroller: scrollerOf(said) || (scrollerOf(asked) ?? null) };
  }
  const box = document.querySelector('[role="log"]') && likeTurns();
  if (!box) return null;
  return { name: "", turns: () => [...box.children].filter((c) => lengthOf(c) > 0).map((el) => ({ el, mine: null, parts: [el] })), scroller: scrollerOf(box.lastElementChild) };
}

/** One of the page's own names for a turn, the same when it comes back. */
const nameOf = (el) => {
  for (let at = el, i = 0; at && i < 4; at = at.parentElement, i++) {
    const own = at.dataset?.messageId || at.dataset?.testid?.match(/\d/)?.input || at.dataset?.index || at.id;
    if (own) return `${own}/${el.tagName}`;
  }
  return "";
};

/**
 * All of its turns. `tell(n)` says how many there are so far, `stopped()` ends
 * it with what there is.
 */
export async function readChat(chat, read, { tell = () => {}, stopped = () => false } = {}) {
  const box = chat.scroller || document.scrollingElement;
  const fromEnd = box.scrollHeight - box.scrollTop;
  const how = box.style.scrollBehavior;
  box.style.scrollBehavior = "auto";
  const until = Date.now() + 45000;
  const over = () => stopped() || Date.now() > until;
  const got = []; // in their order: { key, mine, blocks, size }
  let held = new Map();
  let after = null; // on the way down: the last one read; on the way up what is new stands first

  /** What is there now goes in at its place, beside those known already. */
  const take = () => {
    let at = -1;
    const fresh = [];
    const seen = new Map();
    for (const { el, mine, parts } of chat.turns()) {
      const blocks = parts.flatMap(read);
      const text = toText(blocks).trim();
      if (!text) continue;
      let key = nameOf(el) || `${mine}:${text.slice(0, 400)}`;
      const twice = seen.get(key) || 0;
      seen.set(key, twice + 1);
      if (twice) key += `#${twice}`;
      const one = { key, mine, blocks, size: text.length };
      const known = held.get(key);
      if (known) {
        // Read again in full where it was still being filled.
        if (one.size > known.size) Object.assign(known, one);
        const where = got.indexOf(known);
        if (fresh.length) got.splice(at < 0 ? where : at + 1, 0, ...fresh.splice(0));
        at = got.indexOf(known);
      } else {
        fresh.push(one);
        held.set(key, one);
      }
    }
    const last = fresh.at(-1) || got[at];
    if (fresh.length) got.splice(at < 0 ? got.indexOf(after) + 1 : at + 1, 0, ...fresh);
    tell(got.length);
    return last;
  };

  try {
    take();
    // Up: what came before is fetched when the beginning is reached.
    for (let still = 0; still < 3 && !over(); ) {
      const [high, many] = [box.scrollHeight, chat.turns().length];
      box.scrollTop = 0;
      box.dispatchEvent(new Event("scroll"));
      let more = false;
      for (let i = 0; i < (still ? 6 : 9) && !more && !over(); i++) {
        await wait(110);
        more = box.scrollHeight > high + 4 || chat.turns().length > many;
      }
      if (more) take();
      still = more ? 0 : still + 1;
      // Some wait to be scrolled to, not to be there.
      if (!more && box.scrollHeight > box.clientHeight + 60) {
        box.scrollTop = 40;
        await wait(40);
      }
      if (box.scrollHeight <= box.clientHeight + 4) break;
    }
    // Down again, page by page, where only what is in view is really there.
    box.scrollTop = 0;
    await wait(60);
    after = take() || null;
    const there = chat.turns();
    const high = there.reduce((sum, { el }) => sum + (lengthOf(el) > 1 ? el.getBoundingClientRect().height : 0), 0);
    if (high < box.scrollHeight * 0.72) {
      while (box.scrollTop + box.clientHeight < box.scrollHeight - 4 && !over()) {
        const was = box.scrollTop;
        box.scrollTop += Math.max(200, box.clientHeight * 0.75);
        await wait(70);
        after = take() || after;
        if (box.scrollTop === was) break;
      }
    }
  } finally {
    box.scrollTop = box.scrollHeight - fromEnd;
    box.style.scrollBehavior = how;
    held = null;
  }
  return got.flatMap(({ mine, blocks }) => [...(mine === null ? [] : [{ t: "h", n: 2, c: [mine ? "You" : chat.name] }]), ...blocks]);
}
