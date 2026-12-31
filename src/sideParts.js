/**
 * What the tabs of the side panel have in common: the one bar at their top,
 * the days things came on, and two columns to lay them in.
 */
import { bead, mountPill } from "./pageKit.js";
import { roomForNames } from "./roomForNames.js";

const DAY = 864e5;
export const make = (tag, cls = "", html = "") => Object.assign(document.createElement(tag), { className: cls, innerHTML: html });

/**
 * One line: the kinds as beads, the chosen one with its name and a word more
 * (how many), and round keys. With `find` the first of these is a search, which
 * runs out over the kinds; "/" opens it, Escape shuts it.
 *
 *   mountBar(root, { label, kinds: [[id, name, sign]], find, keys: [[does, label, sign]] }, { pick(id), typed() })
 *     → { el, input, choose(id), note(id, text), find(open) }
 */
export function mountBar(root, { label, kinds, find = "", keys = [] }, { pick, typed = () => {} }) {
  const el = make("div", "sg-bar");
  const round = ([does, name, sign, says = ""]) => `<button type="button" class="sg-round" data-do="${does}" aria-label="${name}" data-tip="${name}"${says && ` data-tip-desc="${says}"`}>${bead(sign)}</button>`;
  el.innerHTML = `
    <div class="sg-kinds" role="radiogroup" aria-label="${label}">${kinds.map(([id, name, sign, says = ""]) => `<button type="button" role="radio" data-kind-of="${id}" aria-label="${name}" data-tip="${name}"${typeof says === "string" && says ? ` data-tip-desc="${says}"` : ""}>${bead(sign)}<b>${name}</b><small></small></button>`).join("")}</div>
    ${find ? `<div class="sg-find"><input type="search" aria-label="${find}" placeholder="${find}" autocomplete="off" spellcheck="false" tabindex="-1"></div>` : ""}
    ${[...(find ? [["find", "Search", "search", find]] : []), ...keys].map(round).join("")}`;
  el.style.setProperty("--rounds", keys.length + (find ? 1 : 0));
  root.prepend(el);
  const row = el.firstElementChild;
  const pill = mountPill(row, '[aria-checked="true"]');
  const input = el.querySelector("input");
  const seek = el.querySelector('[data-do="find"]');
  const all = [...row.querySelectorAll("[data-kind-of]")];

  const fit = roomForNames(row, pill);

  const choose = (id, how) => {
    for (const b of all) {
      const on = b.dataset.kindOf === id;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
      b.dataset.tip = on ? "" : b.getAttribute("aria-label"); // its name stands there
    }
    fit();
    pill(how);
  };
  /** What was looked for goes with the field. */
  const open = (on) => {
    el.classList.toggle("is-finding", on);
    seek.setAttribute("aria-expanded", String(on));
    seek.dataset.tip = on ? "Close the search" : "Search";
    seek.setAttribute("aria-label", seek.dataset.tip);
    on ? seek.removeAttribute("data-tip-desc") : (seek.dataset.tipDesc = find);
    seek.innerHTML = bead(on ? "close" : "search");
    row.inert = on;
    input.tabIndex = on ? 0 : -1;
    if (on) return input.focus();
    if (!input.value) return;
    input.value = "";
    typed();
  };
  row.addEventListener("click", (e) => {
    const id = e.target.closest("[data-kind-of]")?.dataset.kindOf;
    if (id) pick(id);
  });
  row.addEventListener("keydown", (e) => {
    const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!way) return;
    e.preventDefault();
    const to = all[(all.indexOf(document.activeElement) + way + all.length) % all.length];
    to.focus();
    pick(to.dataset.kindOf);
  });
  if (find) {
    seek.setAttribute("aria-expanded", "false");
    seek.addEventListener("click", () => open(!el.classList.contains("is-finding")));
    input.addEventListener("input", typed);
    document.addEventListener("keydown", (e) => {
      if (!el.checkVisibility()) return;
      if (e.key === "/" && !e.target.matches("input, textarea")) {
        e.preventDefault();
        open(true);
      } else if (e.key === "Escape" && el.classList.contains("is-finding")) {
        open(false);
        seek.focus();
      }
    });
  }
  const note = (id, text) => {
    const at = row.querySelector(`[data-kind-of="${id}"] > small`);
    if (at.textContent === text) return;
    at.textContent = text;
    at.classList.toggle("is-count", /^\d/.test(text));
    fit();
  };
  return { el, input, choose, find: open, note };
}

export function dayOf(at) {
  const today = new Date().setHours(0, 0, 0, 0);
  if (at >= today) return "Today";
  if (at >= today - DAY) return "Yesterday";
  if (at >= today - 7 * DAY) return "This week";
  return new Date(at).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/**
 * Columns, each card where there is most room, under the day it came on.
 * `card(item)` → [element, how tall for its width]; without `at` there are no days.
 */
export function layOut(items, card, { at = null, wide = 2 } = {}) {
  const out = [];
  let day = null;
  let columns = [];
  for (const it of items) {
    const its = at ? dayOf(at(it)) : "";
    if (its !== day) {
      day = its;
      const part = make("section", "sg-day");
      columns = Array.from({ length: wide }, () => Object.assign(make("div", "sg-column"), { high: 0 }));
      if (day) part.append(Object.assign(make("h2"), { textContent: day }));
      part.append(make("div", "sg-columns"));
      part.lastElementChild.append(...columns);
      out.push(part);
    }
    const to = columns.reduce((a, b) => (b.high < a.high ? b : a));
    const [el, tall] = card(it);
    to.append(el);
    to.high += tall;
  }
  return out;
}
export const columnsIn = (el) => Math.max(2, Math.floor(el.clientWidth / 230) || 2);
