/**
 * Hides private details on a page while it is used: in a call, on a stream,
 * in a recording. Words are painted over with the browser's own highlights,
 * so nothing of the page is changed and only the detail itself is covered,
 * not the box around it. Fields, logos and boxes pointed at by hand are blurred.
 *
 * What is new on a page is looked at before it is painted: the observer runs
 * right after the change. Only when very much arrives at once, some of it is
 * left for the next moments.
 *
 *   mountHide()   → { update(settings), pick(), stop(), count() }
 */
import { getSettings, setSettings } from "../settings.js";
import { finderFor, isLabel, learnFrom, pictureName } from "./hideWords.js";
import { startPicking } from "./pick.js";

const NAME = "ss-hidden";
const MARK = "data-ss-hidden";
const TURN = 9; // ms at once
const LONGEST = 6000; // letters of one block
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "OPTION", "TITLE", "CANVAS", "VIDEO"]);
const INLINE = new Set(["A", "ABBR", "B", "BDI", "BDO", "BIG", "CITE", "CODE", "DFN", "EM", "FONT", "I", "KBD", "MARK", "Q", "S", "SAMP", "SMALL", "SPAN", "STRONG", "SUB", "SUP", "TIME", "U", "VAR", "WBR", "TSPAN"]);
const PICTURES = 'img, svg, [role="img"], [style*="background-image"]';
const WORTH_LEARNING = /good (?:morning|afternoon|evening)|welcome|signed in|logged in|(?:shop|seller|store|merchant) (?:code|id)/i;
const LOGIN = /e-?mail|user|login|account|phone/i;
const SHOP = /seller|shop|store|merchant|admin|dashboard/i;

const LOOKS = {
  blur: (px) => `color: transparent; -webkit-text-fill-color: transparent; fill: transparent; text-shadow: 0 0 ${px}px rgb(118 122 142 / 0.95), 0 0 ${Math.round(px * 1.6)}px rgb(118 122 142 / 0.6); background-color: rgb(128 132 152 / 0.2); text-decoration: none;`,
  solid: () => `color: #2b2e3f; -webkit-text-fill-color: #2b2e3f; fill: #2b2e3f; text-shadow: none; background-color: #2b2e3f; text-decoration: none;`,
};

export function mountHide() {
  let settings = null;
  let finder = null;
  let on = false;
  let painted = null; // Highlight
  let styles = new Map(); // root → <style>
  let ofBlock = new WeakMap(); // block → its ranges
  let later = 0;
  let logosDue = 0;
  const roots = new Set(); // subtrees to look through
  const blocks = new Set(); // blocks to read
  const learned = new Map();
  const nearLogos = new Set();

  const site = () => location.hostname.replace(/^www\./, "");
  const isOurs = (el) => !!el?.closest?.("[data-qs-role]");

  // ── Looks ──
  function css() {
    const boxes = (settings.hideBoxes[site()] || []).filter((sel) => {
      try {
        return !!document.createDocumentFragment().querySelector(sel) || true;
      } catch {
        return false;
      }
    });
    const box = settings.hideLook === "solid" ? "filter: blur(18px) grayscale(1) !important;" : `filter: blur(${settings.hideBlur}px) !important;`;
    return `::highlight(${NAME}) { ${LOOKS[settings.hideLook](settings.hideBlur)} }\n[${MARK}] { ${box} }\n${boxes.map((sel) => `${sel} { ${box} }`).join("\n")}`;
  }
  function dress(root) {
    let style = styles.get(root);
    if (!style) {
      style = document.createElement("style");
      style.dataset.ssHide = "";
      styles.set(root, style);
    }
    const text = css();
    if (style.textContent !== text) style.textContent = text;
    const home = root === document ? document.head || document.documentElement : root;
    if (home && style.parentNode !== home) home.append(style);
  }

  // ── Reading ──
  /** The box a text belongs to: what stands in one line there is read as one. */
  function blockOf(node) {
    let el = node.parentNode;
    while (el?.nodeType === 1 && INLINE.has(el.tagName) && el.parentNode?.nodeType === 1) el = el.parentNode;
    return el;
  }
  function textsOf(block) {
    const all = [];
    const go = (el) => {
      for (let n = el.firstChild; n; n = n.nextSibling) {
        if (n.nodeType === 3) all.push(n);
        else if (n.nodeType === 1 && INLINE.has(n.tagName) && !n.hasAttribute("data-qs-role")) go(n);
        else if (n.nodeType === 1) all.push(null); // something between them
      }
    };
    go(block);
    return all;
  }
  const rangeOf = (from, a, to, b) => new StaticRange({ startContainer: from, startOffset: a, endContainer: to, endOffset: b });

  function read(block) {
    for (const r of ofBlock.get(block) || []) painted.delete(r);
    ofBlock.delete(block);
    if (!block.isConnected || (block.nodeType === 1 && (SKIP.has(block.tagName) || isOurs(block)))) return;
    let text = "";
    const from = [];
    for (const node of textsOf(block)) {
      if (!node) text += "\n";
      else if (text.length < LONGEST) {
        from.push([text.length, node]);
        text += node.data;
      }
    }
    if (!text.trim()) return;
    const ranges = [];
    const at = (i, end) => {
      let k = from.length - 1;
      while (k > 0 && from[k][0] > (end ? i - 1 : i)) k--;
      return [from[k][1], Math.min(from[k][1].length, i - from[k][0])];
    };
    const found = finder.find(text);
    for (const f of found) ranges.push(rangeOf(...at(f.from, false), ...at(f.to, true)));
    if (settings.hideKinds.includes("codes") && text.length < 60 && isLabel(text)) {
      const value = block.nextElementSibling || block.parentElement?.nextElementSibling;
      const words = value?.textContent.trim() || "";
      if (words.length > 3 && words.length < 48 && /\d/.test(words)) {
        const walk = document.createTreeWalker(value, NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.data.trim()) ranges.push(rangeOf(n, 0, n, n.length));
      }
    }
    if (ranges.length) {
      ofBlock.set(block, ranges);
      for (const r of ranges) painted.add(r);
      if (block.nodeType === 1 && settings.hideKinds.includes("logos") && found.some((f) => f.what === "word")) nearLogos.add(block);
    }
    if (settings.hideLearn && text.length < 1500 && WORTH_LEARNING.test(text)) learnFrom(text).forEach(keep);
  }

  /** Everything new in there: texts, fields, pictures, shadow roots. */
  function gather(root) {
    if (root.nodeType === 3) {
      const block = blockOf(root);
      if (block) blocks.add(block);
      return;
    }
    if (root.nodeType === 1 && (SKIP.has(root.tagName) || isOurs(root))) return;
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, (n) =>
      n.nodeType === 1 && (SKIP.has(n.tagName) || n.hasAttribute("data-qs-role")) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    );
    let last = null;
    for (let n = walk.currentNode; n; n = walk.nextNode()) {
      if (n.nodeType === 3) {
        if (n.length < 2 || n.parentNode === last) continue;
        last = n.parentNode;
        const block = blockOf(n);
        if (block) blocks.add(block);
      } else if (n.nodeType === 1) meet(n);
    }
  }
  function meet(el) {
    if (el.tagName === "INPUT") field(el);
    else if (el.tagName === "IMG") logo(el);
    if (!el.shadowRoot && !el.tagName.includes("-")) return;
    let inside = el.shadowRoot;
    try {
      inside ||= chrome.dom?.openOrClosedShadowRoot(el);
    } catch {}
    if (!inside || styles.has(inside)) return;
    dress(inside);
    watch(inside);
    roots.add(inside);
  }

  // ── Fields, logos ──
  function field(el) {
    const login = settings.hideKinds.includes("logins") && (/^(?:email|password)$/.test(el.type) || (/^(?:text|tel|)$/.test(el.type) && (/username|email|^tel/.test(el.autocomplete) || LOGIN.test(`${el.name} ${el.id} ${el.placeholder}`))));
    const wanted = !/^(?:checkbox|radio|button|submit|range|color|file|hidden)$/.test(el.type) && !!el.value && (login || finder.some(el.value));
    mark(el, wanted);
  }
  function mark(el, wanted, by = "") {
    if (el.getAttribute(MARK) === "hand" && by !== "hand") return;
    if (wanted) el.setAttribute(MARK, by);
    else if (el.hasAttribute(MARK)) el.removeAttribute(MARK);
  }
  const isLogo = (el) => settings.hideLearned.some((l) => l.what === "logo" && l.word === pictureName(el.currentSrc || el.src));
  const logo = (el) => settings.hideKinds.includes("logos") && settings.hideLearn && isLogo(el) && mark(el, true);
  /** The small picture beside a hidden name is most often its logo. */
  function logosNear() {
    logosDue = 0;
    for (const block of nearLogos) {
      for (let p = block, i = 0; p?.nodeType === 1 && i < 4; p = p.parentElement, i++) {
        const box = p.getBoundingClientRect();
        if (box.height > 96 || box.width > 460) break;
        const pictures = [...p.querySelectorAll(PICTURES)].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width >= 14 && r.height >= 14 && r.width <= 160;
        });
        if (!pictures.length) continue;
        // More than two in a row are the page's own signs.
        if (pictures.length <= 2) for (const e of pictures) mark(e, true);
        break;
      }
    }
    nearLogos.clear();
  }

  // ── Learning ──
  let saving = 0;
  function keep(one) {
    const key = `${one.what}:${one.word.toLowerCase()}`;
    if (learned.has(key) || settings.hideLearned.some((l) => `${l.what}:${l.word.toLowerCase()}` === key)) return;
    learned.set(key, one);
    clearTimeout(saving);
    saving = setTimeout(async () => {
      const { hideLearned } = await getSettings();
      const known = new Set(hideLearned.map((l) => `${l.what}:${l.word.toLowerCase()}`));
      const fresh = [...learned].filter(([k]) => !known.has(k)).map(([, one]) => one);
      if (fresh.length && on) setSettings({ hideLearned: [...hideLearned, ...fresh].slice(-80) });
    }, 400);
  }
  /** The key at the top right of a shop's own pages holds its name and logo. */
  function learnCorner() {
    if (!on || !settings.hideLearn || window !== top || !SHOP.test(location.hostname + location.pathname)) return;
    for (const e of document.querySelectorAll("img")) {
      const r = e.getBoundingClientRect();
      if (r.top > 72 || r.left < innerWidth * 0.75 || r.width < 20 || r.width > 64 || !pictureName(e.currentSrc)) continue;
      for (let p = e.parentElement, i = 0; p && i < 3; p = p.parentElement, i++) {
        const name = p.innerText?.trim() || "";
        if (p.getBoundingClientRect().width > 400) break;
        if (name.length > 2 && name.length < 60 && !name.includes("\n")) {
          learnFrom(`Welcome ${name}`).forEach(keep);
          keep({ what: "logo", word: pictureName(e.currentSrc) });
          break;
        }
      }
    }
  }

  // ── Going through it ──
  function work() {
    later = 0;
    if (!on) return;
    if (!styles.get(document)?.isConnected) dress(document);
    const until = performance.now() + TURN;
    while ((roots.size || blocks.size) && performance.now() < until) {
      const [root] = roots;
      if (root) {
        roots.delete(root);
        gather(root);
      }
      for (const block of blocks) {
        blocks.delete(block);
        read(block);
        if (performance.now() > until) break;
      }
    }
    if (roots.size || blocks.size) later = setTimeout(work);
    else if (painted.size > 400) for (const r of painted) if (!r.startContainer.isConnected) painted.delete(r);
    if (nearLogos.size && !logosDue) logosDue = requestAnimationFrame(logosNear);
  }

  const observer = new MutationObserver((records) => {
    for (const { type, target, addedNodes } of records) {
      if (type === "characterData") roots.add(target);
      else if (type === "attributes") target.tagName === "IMG" && logo(target);
      else {
        for (const n of addedNodes) if (n.nodeType === 1 || n.nodeType === 3) roots.add(n);
        // Something went out of a line: the rest of it is read again.
        if (!addedNodes.length && target.nodeType === 1 && ofBlock.has(target)) blocks.add(target);
      }
    }
    if (roots.size || blocks.size) work();
  });
  const watch = (root) => observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", "srcset"] });

  const typed = (e) => {
    const el = e.composedPath()[0];
    if (on && el?.tagName === "INPUT") field(el);
  };
  /** Alt and a click hide any box until the page is loaded again, or show it. */
  const byHand = (e) => {
    if (!on || !e.altKey || !e.isTrusted || e.button) return;
    const el = e.composedPath()[0];
    if (el?.nodeType !== 1 || isOurs(el)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const was = el.closest(`[${MARK}]`);
    if (was) was.removeAttribute(MARK);
    else mark(el, true, "hand");
  };

  function clear() {
    clearTimeout(later);
    cancelAnimationFrame(logosDue);
    later = logosDue = 0;
    roots.clear();
    blocks.clear();
    nearLogos.clear();
    ofBlock = new WeakMap();
    painted?.clear();
    for (const root of styles.keys()) for (const el of root.querySelectorAll(`[${MARK}]`)) if (el.getAttribute(MARK) !== "hand") el.removeAttribute(MARK);
  }
  function begin() {
    painted = new Highlight();
    painted.priority = 1000;
    CSS.highlights.set(NAME, painted);
    dress(document);
    watch(document);
    addEventListener("input", typed, true);
    addEventListener("change", typed, true);
    addEventListener("click", byHand, true);
    setTimeout(learnCorner, 2500);
    setTimeout(learnCorner, 8000);
  }
  function stop() {
    if (!on) return;
    clear();
    on = false;
    observer.disconnect();
    CSS.highlights.delete(NAME);
    for (const [root, style] of styles) {
      style.remove();
      for (const el of root.querySelectorAll(`[${MARK}]`)) el.removeAttribute(MARK);
    }
    styles = new Map();
    removeEventListener("input", typed, true);
    removeEventListener("change", typed, true);
    removeEventListener("click", byHand, true);
  }

  function update(now) {
    const before = settings;
    settings = now;
    const wanted = now.hideLive && !now.hideOff.includes(site());
    if (!wanted) return stop();
    const same = on && before && ["hideKinds", "hideWords", "hideLearn", "hideLearned"].every((k) => JSON.stringify(before[k]) === JSON.stringify(now[k]));
    finder = finderFor(now);
    if (!on) {
      on = true;
      begin();
    } else if (!same) clear();
    for (const root of styles.keys()) dress(root);
    if (same) return;
    for (const root of styles.keys()) roots.add(root === document ? document.documentElement || document : root);
    work();
  }

  return {
    update,
    stop,
    count: () => (on ? painted.size + document.querySelectorAll(`[${MARK}]`).length : 0),
    pick: () => startPicking({ site: site(), isOurs }),
  };
}
