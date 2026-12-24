/**
 * Hide private details: the Studio's button beside Blur.
 *
 * It looks through the words that came with a capture, shows what it found
 * as marks on the picture and rows in a list, and covers the ones that are
 * kept. A cover is a box of plain colour that belongs to the picture itself
 * (`covers`, in the picture's own pixels), so it stays on its words through
 * cropping, turning, stitching and new frames. What is covered also leaves
 * the text, the links, the title and the address that are saved with it.
 */
import { icon, white } from "../icons/index.js";
import { clamp, picturesWithText, placeBox } from "./model.js";
import { KINDS, commonColour, coverBoxes, findPrivate, plainAddress, withoutPrivate } from "../private.js";

export const HIDE_ICON = icon("shield");

const CHECK = white("check");

const inside = (w, box) => {
  const x = w.x + w.width / 2;
  const y = w.y + w.height / 2;
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
};

/** The colour around a box of the picture. */
function colourAround(image, box, W, H) {
  const rim = 3;
  const x = Math.max(0, box.x - rim);
  const y = Math.max(0, box.y - rim);
  const width = Math.min(W, box.x + box.width + rim) - x;
  const height = Math.min(H, box.y + box.height + rim) - y;
  const c = new OffscreenCanvas(Math.max(1, width), Math.max(1, height));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, x, y, width, height, 0, 0, width, height);
  const sides = [
    [0, 0, width, rim],
    [0, height - rim, width, rim],
    [0, 0, rim, height],
    [width - rim, 0, rim, height],
  ].filter(([, , w, h]) => w > 0 && h > 0);
  return commonColour(sides.flatMap((s) => [...ctx.getImageData(...s).data]));
}

/**
 * host  what this needs from the Studio:
 *   root, doc(), texts, assets, pictures()  the state
 *   commit(), render(), notify()            after a change
 *   place(el), byHand(), onToggle(open)     the bar around it
 */
export function createHideTool(host) {
  let finds = [];
  let open = false;

  const pop = document.createElement("div");
  pop.className = "qs-stroke-popover qs-hide-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Hide private details");
  pop.setAttribute("aria-hidden", "true");
  for (const type of ["pointerdown", "pointermove", "pointerup", "mousedown", "click"]) pop.addEventListener(type, (e) => e.stopPropagation());
  // Apart from the glass, which placePopover adds beside it.
  const body = document.createElement("div");
  body.className = "qs-hide-body";
  pop.appendChild(body);
  host.root.appendChild(pop);

  /** Everything found in what the canvas shows, with its covers worked out. */
  function look() {
    const doc = host.doc();
    const out = [];
    for (const { holder, text, place, cx, cy } of picturesWithText(doc, host.texts)) {
      const shown = { x: place.sx, y: place.sy, width: place.sw, height: place.sh };
      const image = host.assets.get(holder.assetId);
      for (const f of findPrivate(text.words)) {
        if (!f.words.some((i) => inside(text.words[i], shown))) continue;
        const boxes = coverBoxes(text.words, f.words, text.width, text.height);
        const covered = f.words.every((i) => (holder.covers || []).some((c) => inside(text.words[i], c)));
        const covers = boxes.map((b) => ({ ...b, kind: f.kind, color: colourAround(image, b, text.width, text.height) }));
        out.push({
          holder,
          kind: f.kind,
          text: f.text,
          covers,
          // Everything is on at first; later, what was decided before.
          on: doc.checkedPrivate ? covered : true,
          boxes: covers.map((c) => placeBox(c, place, cx, cy)),
          color: covers[0].color,
        });
      }
    }
    return out;
  }

  const wanted = () => finds.filter((f) => f.on).length;
  const hasCovers = () => host.pictures().some((p) => p.covers?.length);

  /** One row per detail, however often it appears. */
  function rows() {
    const byText = new Map();
    for (const f of finds) {
      const key = `${f.kind}:${f.text.toLowerCase()}`;
      if (!byText.has(key)) byText.set(key, []);
      byText.get(key).push(f);
    }
    return [...byText.values()];
  }

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const button = (label, primary, onClick) => {
    const b = el("button", `sp-key${primary ? " ss-tinted" : ""}`);
    b.type = "button";
    if (primary) {
      b.dataset.hue = "green";
      b.innerHTML = white("shield");
    }
    b.append(el("span", "", label));
    b.addEventListener("click", onClick);
    return b;
  };

  const byHand = () => button("Cover by hand", !finds.length, () => {
    toggle(false);
    host.byHand();
  });

  function draw() {
    const pictures = host.pictures();
    const blind = pictures.filter((p) => !host.texts.has(p.assetId)).length;
    const partial = pictures.some((p) => host.texts.get(p.assetId)?.partial);
    const list = pop.querySelector(".qs-hide-list");
    const scrolled = list?.scrollTop || 0;
    const focused = pop.contains(document.activeElement) ? document.activeElement.dataset?.row : null;

    const head = el("div", "qs-pop-head");
    head.append(el("span", "qs-pop-title", "Hide private details"));
    body.replaceChildren(head);

    const say = (title, text) => {
      const box = el("div", "qs-hide-say");
      box.append(el("b", "", title), el("p", "", text));
      body.append(box);
    };

    const foot = el("div", "qs-hide-foot");
    if (!pictures.length || blind === pictures.length) {
      say(
        pictures.length > 1 ? "These pictures have no text" : "This picture has no text",
        "Details are found in the text a page gives along with a capture. Imported pictures and captures without kept text do not have it.",
      );
      foot.append(byHand());
    } else if (!finds.length) {
      say("Nothing found", "No emails, phone numbers, cards, accounts, IP addresses or keys in the text of this picture.");
      foot.append(byHand());
    } else {
      const all = el("button", "sp-key qs-hide-all", wanted() === finds.length ? "None" : "All");
      all.type = "button";
      all.addEventListener("click", () => {
        const on = wanted() !== finds.length;
        for (const f of finds) f.on = on;
        changed();
      });
      head.append(all);

      const box = el("div", "qs-hide-list");
      rows().forEach((same, i) => {
        const on = same.filter((f) => f.on).length;
        const row = el("button", "qs-hide-row");
        row.type = "button";
        row.dataset.row = String(i);
        row.setAttribute("role", "switch");
        row.setAttribute("aria-checked", String(on > 0));
        const tick = el("i", "qs-hide-tick");
        tick.innerHTML = CHECK;
        const words = el("span", "qs-hide-words");
        const many = same.length < 2 ? "" : on === same.length || !on ? ` × ${same.length}` : `, ${on} of ${same.length}`;
        words.append(el("b", "", same[0].text), el("small", "", KINDS[same[0].kind] + many));
        row.append(tick, words);
        row.addEventListener("click", () => {
          for (const f of same) f.on = !on;
          changed();
        });
        box.append(row);
      });
      body.append(box);
      box.scrollTop = scrolled;
      if (focused) box.querySelector(`[data-row="${focused}"]`)?.focus({ preventScroll: true });

      const n = wanted();
      const go = button(n ? `Cover ${n}` : hasCovers() ? "Uncover all" : "Cover", true, apply);
      go.disabled = !n && !hasCovers();
      foot.append(go);
    }

    const notes = [];
    if (finds.length || blind < pictures.length) notes.push("Names, addresses and words inside images are not found. Check the picture yourself.");
    if (partial) notes.push("This page was too long to read to the end.");
    if (blind && blind < pictures.length) notes.push(`${blind === 1 ? "One picture has" : `${blind} pictures have`} no text and could not be checked.`);
    if (notes.length) body.append(el("p", "qs-hide-note", notes.join(" ")));
    body.append(foot);
  }

  function changed() {
    draw();
    host.render();
  }

  function apply() {
    const doc = host.doc();
    const kinds = new Set();
    let n = 0;
    for (const p of host.pictures()) p.covers = [];
    for (const f of finds) {
      if (!f.on) continue;
      n++;
      kinds.add(f.kind);
      f.holder.covers.push(...f.covers);
    }
    doc.checkedPrivate = true;
    doc.title = withoutPrivate(doc.title, kinds);
    doc.url = plainAddress(doc.url, kinds);
    if (doc.frame.windowTitle) doc.frame.windowTitle = withoutPrivate(doc.frame.windowTitle, kinds);
    toggle(false);
    host.commit();
    if (n) host.notify(`Covered ${n} detail${n === 1 ? "" : "s"}`, "shield", "Its text and links are gone too");
    else host.notify("Nothing is covered now", "info");
  }

  function toggle(next = !open) {
    if (next === open) return;
    open = next;
    finds = open ? look() : [];
    if (open) {
      draw();
      host.place(pop);
    }
    pop.classList.toggle("is-open", open);
    pop.setAttribute("aria-hidden", String(!open));
    host.onToggle(open);
    host.render();
  }

  return {
    el: pop,
    toggle,
    get isOpen() {
      return open;
    },
    /** What the canvas shows while the list is open. */
    get finds() {
      return open ? finds : null;
    },
    /** A click on the canvas: a mark under it changes sides. */
    click(x, y, reach = 4) {
      const hit = finds.find((f) => f.boxes.some((b) => x >= b.x - reach && x <= b.x + b.width + reach && y >= b.y - reach && y <= b.y + b.height + reach));
      if (!hit) return false;
      hit.on = !hit.on;
      const row = rows().findIndex((same) => same.includes(hit));
      changed();
      pop.querySelector(`[data-row="${clamp(row, 0, 1e6)}"]`)?.scrollIntoView({ block: "nearest" });
      return true;
    },
    over(x, y) {
      return finds.some((f) => f.boxes.some((b) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height));
    },
  };
}
