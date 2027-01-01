/**
 * The status message: one glass pill near the foot of the window that shows
 * a long capture's progress and then turns into its result.
 */
import { canShelve } from "./clips/send.js";
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { getSmartFilename, writeTextToClipboard } from "./capture/utils.js";
import { openAnnotationEditor, warmStudio } from "./capture/annotate.js";
import { saveFromStatus, downloadBlob } from "./capture/download.js";
import { extFromBlob } from "./downloadFile.js";
import { imageToPdf } from "./pdf.js";
import { liquidEnter, liquidLeave, liquidReset, turnInto, reducedMotion } from "./motion.js";
import { JELLY } from "./jelly.js";
import { toastTile, toastSign, playTile, runRing } from "./toastKit.js";
import { secondLine } from "./labels.js";
import { makeShadowOverlay } from "./overlay.js";
import { raise } from "./top.js";
import { attachTooltip, hideCustomTooltip, dropTooltip } from "./tooltip.js";
import { pinPicture } from "./pin.js";
import { bead, ink } from "./icons/index.js";
import { studioOpen } from "./run.js";
import { toPlainText, countWords } from "./words.js";
import { showText } from "./capture/textView.js";
import { showPicture, splash } from "./pictureTile.js";

export let statusHost = null;
export let statusEl = null;
let hideStatusTimer = 0;
let currentStatus = null;
let said = 0;
/** How many messages there have been: a new one means something is over. */
export const timesSaid = () => said;

/** Out of the picture at once, before a snapshot is taken. */
export function hideStatusNow() {
  if (!statusHost || statusHost.style.display === "none") return;
  clearTimeout(hideStatusTimer);
  liquidReset(statusEl);
  statusEl.style.display = "none";
  statusEl.classList.remove("qs-hiding");
  statusHost.style.display = "none";
  currentStatus = null;
}

export function removeStatus() {
  clearTimeout(hideStatusTimer);
  statusHost?.remove();
  statusHost = null;
  statusEl = null;
  currentStatus = null;
}

/**
 * The status pill's host is pinned with the same counter-shift the full-page
 * unroll uses, so the pill stays put on screen while <html> is moved. With
 * no unroll the variables are unset and the shift is zero. In the top layer
 * nothing moves it in the first place.
 */
function pinStatusHost(host) {
  Object.assign(host.style, {
    inset: "auto",
    left: "0px",
    top: "0px",
    width: "100vw",
    height: "100vh",
    transform: host.matches(":popover-open") ? "none" : "translate3d(calc(-1 * var(--ss-shift-x, 0px)), calc(-1 * var(--ss-shift-y, 0px)), 0)",
  });
  host.style.setProperty("transition", "none", "important");
}

function ensureStatusEl() {
  if (statusHost?.isConnected && statusEl) {
    raise(statusHost, { plain: false }); // the page may have opened something since
    return;
  }
  const { host, el } = makeShadowOverlay("qs-status", { show: false });
  statusHost = host;
  statusEl = el;
  pinStatusHost(host);
}

const isShowing = () => !!(currentStatus && statusEl && statusHost?.style.display !== "none" && !statusEl.classList.contains("qs-hiding"));

/** New words where the old ones were, without a jump. */
function say(el, words) {
  if (!el || el.textContent === words) return;
  el.textContent = words;
  if (!reducedMotion()) el.animate({ opacity: [0, 1], translate: ["0 9px", "0 0"], scale: ["0.96 0.7", "1 1"] }, { duration: 520, easing: JELLY });
}

// ─── Full-page capture progress, shown in the status pill itself ─────

export function showProgressStatus({ title = "Capturing page", total = 0, words = total > 1 ? `Part 1 of ${total} · Esc to stop` : "Esc to stop" } = {}) {
  ensureStatusEl();
  // Already showing progress (the Lazy pace's "Loading the page"): carry
  // on in the same pill instead of popping a new one.
  clearTimeout(hideStatusTimer);
  if (currentStatus === "progress" && statusEl.classList.contains("qs-progressing")) {
    statusHost.style.display = "";
    statusEl.style.display = "flex";
    say(statusEl.querySelector(".qs-status-text b"), title);
    say(statusEl.querySelector(".qs-status-text small"), words);
    return;
  }
  statusTimeout = 0;
  statusEl.className = "qs-status ss-toast qs-progressing";
  statusEl.dataset.hue = "violet";
  while (statusEl.firstChild) statusEl.removeChild(statusEl.firstChild);

  const iconEl = document.createElement("div");
  iconEl.className = "qs-status-icon";
  // The tile says what is happening: a little page whose lines scroll by
  // while it is being captured, then a turning arc while the parts are
  // stitched. How far along it is lives in the liquid line below.
  iconEl.innerHTML =
    '<svg class="qs-pring" viewBox="0 0 40 40" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<defs><clipPath id="qs-pring-page"><rect x="13" y="10" width="14" height="20" rx="2.5"/></clipPath></defs>' +
    '<rect class="qs-pring-page" x="13" y="10" width="14" height="20" rx="2.5"/>' +
    '<g clip-path="url(#qs-pring-page)"><g class="qs-pring-lines">' +
    '<path d="M16 14h8M16 18h6M16 22h8M16 26h5M16 30h8M16 34h6M16 38h8M16 42h5"/></g></g>' +
    '</svg>' +
    // The arc spins on its own layer: an element-level transform runs on the
    // compositor, so it keeps turning while the page is busy stitching.
    '<svg class="qs-pring-spin" viewBox="0 0 40 40" fill="none" stroke-linecap="round" aria-hidden="true">' +
    '<circle class="qs-pring-arc" cx="20" cy="20" r="16" pathLength="100"/></svg>';
  const text = document.createElement("span");
  text.className = "qs-status-text";
  const b = document.createElement("b");
  b.textContent = title;
  const small = document.createElement("small");
  small.textContent = words;
  const pct = document.createElement("span");
  pct.className = "qs-status-pct";
  pct.textContent = "0%";
  // The line lives in the text column, under the words, so it lines up
  // with them and never runs into the subtitle.
  const line = document.createElement("span");
  line.className = "qs-pline ss-meter";
  line.innerHTML = "<i></i>";
  text.append(b, small, line);
  statusEl.style.setProperty("--pp", "0%");
  // While the page is captured, soft tints drift through the glass
  // itself, like dye in water (design/toast.css). Transforms only, so it
  // keeps moving while the page is busy stitching.
  const glow = document.createElement("span");
  glow.className = "qs-pglow";
  glow.setAttribute("aria-hidden", "true");
  glow.innerHTML = '<span class="qs-pglow-tint"><i></i><i></i><i></i><i></i></span>';
  statusEl.append(glow, iconEl, text, pct);

  applyElementTheme(statusEl, currentUserTheme);
  statusHost.style.display = "";
  statusEl.style.display = "flex";
  liquidEnter(statusEl, { tile: iconEl });
  currentStatus = "progress";
}

export function updateProgressStatus(done, total) {
  if (currentStatus !== "progress" || !statusEl) return;
  const pctVal = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  statusEl.style.setProperty("--pp", `${pctVal}%`);
  const pct = statusEl.querySelector(".qs-status-pct");
  if (pct) countTo(pct, pctVal);
  const small = statusEl.querySelector(".qs-status-text small");
  if (small && total > 1 && /Esc to stop/.test(small.textContent)) small.textContent = `Part ${Math.min(done + 1, total)} of ${total} · Esc to stop`;
  if (done >= total) stitchingProgressStatus();
}

/**
 * The percentage counts up to its new value instead of jumping: every
 * number in between shows, on the same decelerating curve the liquid line
 * flows on, so the figure and the line arrive together.
 */
function countTo(el, target) {
  const from = Number(el.dataset.v ?? 0) || 0;
  el.dataset.v = String(target);
  cancelAnimationFrame(el._countRaf || 0);
  if (reducedMotion() || target <= from) {
    el.textContent = `${target}%`;
    return;
  }
  const t0 = performance.now();
  const span = Math.min(900, 260 + (target - from) * 18);
  const step = (now) => {
    const k = Math.min(1, (now - t0) / span);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = `${Math.round(from + (target - from) * eased)}%`;
    if (k < 1) el._countRaf = requestAnimationFrame(step);
  };
  el._countRaf = requestAnimationFrame(step);
}

export function stitchingProgressStatus() {
  if (currentStatus !== "progress" || !statusEl || statusEl.classList.contains("is-stitching")) return;
  statusEl.classList.add("is-stitching");
  const b = statusEl.querySelector(".qs-status-text b");
  const small = statusEl.querySelector(".qs-status-text small");
  const pct = statusEl.querySelector(".qs-status-pct");
  statusEl.style.setProperty("--pp", "100%");
  say(b, "Putting it together");
  say(small, "Almost done");
  if (pct) {
    cancelAnimationFrame(pct._countRaf || 0);
    pct.textContent = "";
  }
}

/** How long each outcome stays, in ms; anything else as long as asked. */
const STAY = { success: 5000, saved: 3500, error: 3500 };

/**
 * Say what happened. A new message condenses out of the glass; one that
 * comes while another is up turns that one into it (turnInto, src/motion.js).
 *   options.sourceBlob  the capture it is about: adds Download and Annotate
 *   options.downloaded  it is a file already, so no Download
 *   options.detail      a quiet second line: words, or what is known of a file
 *   options.offerPdf    adds Save as PDF
 *   options.text        the words in it, { width, height, words }: adds Copy text
 *   options.icon        what it is about, when that says more than how it went
 *   options.keys        more keys: [{ label, icon, onClick, wide }]; a wide one
 *                       has its label written on it
 */
export function setStatus(msg, timeout = 1500, type = "info", noAnim = false, options = {}) {
  if (!msg?.trim()) return;
  said++;

  ensureStatusEl();
  clearTimeout(hideStatusTimer);
  const turning = isShowing() && !noAnim;
  const colour = /#[0-9a-f]{6}\b/i.exec(msg)?.[0];
  const sign = toastSign(type, options.icon);
  const tile = toastTile(sign, { swatch: colour });
  const change = () => {
    statusEl.className = "qs-status ss-toast";
    if (noAnim) statusEl.classList.add("no-anim");
    if (type === "success") statusEl.classList.add("qs-success");
    if (type === "saved") statusEl.classList.add("qs-saved");
    if (type === "error") statusEl.classList.add("qs-error");
    statusEl.dataset.hue = sign.hue;
    statusEl.replaceChildren(tile, makeWords(msg, options.detail), ...keysFor(type, options));
    applyElementTheme(statusEl, currentUserTheme);
    statusHost.style.display = "";
    statusEl.style.display = "flex";
  };
  if (turning) turnInto(statusEl, change);
  else {
    change();
    if (noAnim) liquidReset(statusEl);
    else liquidEnter(statusEl);
  }
  playTile(tile, turning ? { delay: 60, turning } : {});
  // To show it, it has to be unpacked once more: not a very long page.
  if (options.sourceBlob && type !== "error" && !(options.pixels > 50e6)) wearPicture(tile, options);
  announce(msg, ...lineWords(), statusEl.querySelector("button:not(.is-was)") && "Actions available");

  currentStatus = type;
  statusTimeout = options.keys ? timeout : STAY[type] || timeout;
  if (options.offerPdf && options.sourceBlob) statusTimeout = Math.max(statusTimeout, 6000);
  wireStatusHoverPause();
  armStatusHide(statusTimeout);
}

/**
 * One of its keys has done its work: the message says so, and the keys stay
 * for whatever else is wanted.
 */
function restate(msg, detail, type, swap = () => {}, icon = "") {
  if (!isShowing()) return;
  const sign = toastSign(type, icon);
  const tile = toastTile(sign);
  turnInto(statusEl, () => {
    statusEl.dataset.hue = sign.hue;
    statusEl.querySelector(":scope > .ss-toast-tile").replaceWith(tile);
    statusEl.querySelector(":scope > .qs-status-text").replaceWith(makeWords(msg, detail));
    swap();
  });
  playTile(tile, { delay: 60, turning: true });
}

/** The second line as it is read out: a label at a time. */
const lineWords = () => {
  const line = statusEl.querySelector(".qs-status-text small");
  return line ? (line.children.length ? [...line.children].map((l) => l.textContent) : [line.textContent]) : [];
};

function makeWords(msg, detail) {
  const text = document.createElement("span");
  text.className = "qs-status-text";
  const title = document.createElement("b");
  title.textContent = msg;
  text.append(title);
  if (detail) text.append(secondLine(detail));
  return text;
}

/** The tile shows the capture it is about, which can be dragged away. */
function wearPicture(tile, { sourceBlob, scale, text, pdfType = "visible" }) {
  const annotate = studioOpen() ? null : () => openAnnotationEditor(sourceBlob, { text, scale });
  const turned = showPicture(tile, sourceBlob, {
    name: getSmartFilename(pdfType, extFromBlob(sourceBlob, "png")),
    onPress: () => {
      hideCustomTooltip();
      annotate?.();
    },
    onDrag(going, landed) {
      hideCustomTooltip();
      statusBusy = going;
      clearTimeout(hideStatusTimer);
      if (going) return pauseLifeLine();
      // The pointer is where the picture went, whatever was heard of it.
      statusHovered = false;
      if (landed) dismissStatus();
      else armStatusHide(2400);
    },
  });
  turned.then(() => tile.isConnected && tile.draggable && attachTooltip(tile, "Drag it anywhere", `Into a page, a chat or a folder.${annotate ? " Click to annotate." : ""}`, "", 350));
}

/** This one is worth a smile: it says so in its second line. */
export function celebrate(words) {
  const small = isShowing() && statusEl.querySelector(".qs-status-text small");
  if (!small || !statusEl.querySelector(".ss-toast-tile")) return;
  small.className = "";
  say(small, words);
  splash(statusEl.querySelector(".ss-toast-tile"));
}

/** What can be done with the capture the message is about. */
function keysFor(type, { sourceBlob, downloaded, detail, scale, text, keys = [], offerPdf, pdfType = "fullpage" }) {
  const all = [];
  const good = type === "success" || type === "saved";
  if (sourceBlob && good && !downloaded) all.push(statusKey("Download", bead("download"), () => saveFromStatus(detail), "As a file too, into your Downloads"));
  if (sourceBlob && good && !studioOpen()) {
    const key = statusKey("Annotate", bead("annotate"), () => openAnnotationEditor(sourceBlob, { text, scale }), "Arrows, steps, blur and text on it");
    key.addEventListener("pointerenter", warmStudio, { once: true });
    all.push(key);
  }
  if (sourceBlob && type !== "error" && !studioOpen()) {
    const pin = () => {
      pinPicture(sourceBlob, { scale });
      setStatus("Pinned to the Page", 2600, "info", false, { icon: "pin", detail: canShelve() ? "Drag it to an edge to tuck it away" : "It goes when you leave the page" });
    };
    all.push(statusKey("Pin to page", bead("pin"), pin, "It floats here while you work"));
  }
  for (const { label, icon, onClick, wide, hint } of keys) all.push(wide ? wideKey(label, icon, onClick) : statusKey(label, icon, onClick, hint));
  if (sourceBlob && text) all.push(makeTextButton(text, pdfType));
  // Full-page captures can also leave as a paged PDF.
  if (sourceBlob && offerPdf) all.push(makePdfButton(sourceBlob, pdfType, text));
  return all;
}

let statusTimeout = 0;
let statusHovered = false;
let statusBusy = false;

/** Say it to a screen reader too: it cannot see a pill appear. */
function announce(...parts) {
  const text = parts.filter(Boolean).join(". ");
  if (document.ariaNotify) document.ariaNotify(text);
  else statusEl.setAttribute("role", "status");
}

/** A pointer or the keyboard focus on the message holds it open. */
function wireStatusHoverPause() {
  if (!statusEl || statusEl.dataset.hoverWired) return;
  statusEl.dataset.hoverWired = "1";
  const hold = () => {
    statusHovered = true;
    clearTimeout(hideStatusTimer);
    pauseLifeLine();
  };
  const release = () => {
    if (statusEl?.matches(":hover, :focus-within")) return;
    statusHovered = false;
    if (statusTimeout > 0 && !statusBusy) armStatusHide(1800);
  };
  statusEl.addEventListener("pointerenter", hold);
  statusEl.addEventListener("pointerleave", release);
  statusEl.addEventListener("focusin", hold);
  statusEl.addEventListener("focusout", () => setTimeout(release));
}

/** A round key on the message: an icon, a name, and its tooltip (none when `hint` is null). */
function statusKey(label, svg, onClick, hint = "") {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "qs-save-btn";
  // Our own tooltip, not a native title: that one appears late and lingers
  // over whatever opens next.
  btn.setAttribute("aria-label", label);
  btn.innerHTML = svg;
  if (hint !== null) attachTooltip(btn, label, hint, "", 700);
  btn.onclick = () => {
    hideCustomTooltip();
    onClick();
  };
  return btn;
}

/** A key with its name on it, for what most people will want next. */
function wideKey(label, svg, onClick) {
  const key = statusKey(label, svg, onClick, null);
  key.classList.add("is-text");
  key.append(label);
  return key;
}

/**
 * A key that does something with the capture and shows how it went in place:
 * it turns, then ticks or crosses. `work` throws when it fails, and may
 * return what to say when it is done; `next` is the key that then takes its
 * place, with a word about it.
 */
function workKey({ label, icon, hint = "", busy = label, done, failed, work, next }) {
  const btn = statusKey(
    label,
    `${icon}<span class="work-state work-busy">${ink("busy")}</span><span class="work-state work-done">${bead("check", "", "green")}</span><span class="work-state work-failed">${bead("close", "", "red")}</span>`,
    () => {},
    hint,
  );
  btn.classList.add("qs-status-work-btn");
  btn.onclick = async () => {
    if (btn.classList.contains("is-busy") || btn.classList.contains("is-done")) return;
    hideCustomTooltip();
    statusBusy = true;
    clearTimeout(hideStatusTimer);
    btn.classList.add("is-busy");
    btn.setAttribute("aria-label", busy);
    try {
      const said = (await work()) || done;
      btn.classList.remove("is-busy");
      btn.classList.add("is-done");
      btn.setAttribute("aria-label", said);
      announce(said, next && `${next.key.textContent} available`);
      restate(said, next?.detail, "success", () => next && btn.replaceWith(next.key));
    } catch (e) {
      console.warn(`SwiftSelect: ${label} failed:`, e?.message || e);
      btn.classList.remove("is-busy");
      btn.classList.add("is-failed");
      btn.setAttribute("aria-label", failed);
      restate(failed, "", "error");
      setTimeout(() => {
        btn.classList.remove("is-failed");
        btn.setAttribute("aria-label", label);
      }, 2200);
    } finally {
      statusBusy = false;
      if (!statusHovered) armStatusHide(next && btn.classList.contains("is-done") ? 6000 : 2400);
    }
  };
  return btn;
}

const makePdfButton = (sourceBlob, pdfType, text) =>
  workKey({
    label: "Save as PDF",
    icon: bead("pdf"),
    hint: "Paged A4, breaks between lines",
    busy: "Making PDF",
    done: "PDF saved",
    failed: "PDF failed",
    async work() {
      const pdf = await imageToPdf(sourceBlob, { title: document.title || "Screenshot", text });
      if ((await downloadBlob(pdf, getSmartFilename(pdfType, "pdf"))) === false) throw new Error("Download blocked");
    },
  });

const makeTextButton = (text, type) =>
  workKey({
    label: "Copy text",
    icon: bead("words"),
    hint: countWords(text.words),
    failed: "The clipboard refused the text",
    async work() {
      if (!(await writeTextToClipboard(toPlainText(text.words)))) throw new Error("Clipboard refused");
      return `Copied ${countWords(text.words)}`;
    },
    next: {
      detail: "Pick out or change what you need",
      key: wideKey("View & edit", bead("words"), () => {
        dismissStatus();
        // A whole page is mostly menus; an area was chosen for what is in it.
        showText({ words: text.words, main: type !== "region" });
      }),
    },
  });

/**
 * The time a message has left, as a liquid line along the pill's foot (the
 * full-page progress line's sibling): it drains toward the end, pauses
 * while the pointer rests on the pill and picks up from where it was.
 */
let statusRing = null;
let statusRingTile = null;
function runLifeLine(timeout) {
  if (!statusEl || statusEl.classList.contains("qs-progressing")) return;
  const tile = statusEl.querySelector(":scope > .ss-toast-tile");
  if (!tile) return;
  // Only a message that offers something to do shows its time draining:
  // a copy that still has to be saved, a full page ready for the Studio or
  // as a PDF. A message that only reports what happened has no ring.
  const waitsOnUser = !!statusEl.querySelector(":scope > .qs-save-btn");
  if (!waitsOnUser) {
    statusRing?.stop();
    statusRing = null;
    statusRingTile = null;
    tile.querySelector(".ss-toast-ring")?.remove();
    return;
  }
  if (statusRing && statusRingTile === tile && tile.isConnected) {
    statusRing.resume(timeout);
    return;
  }
  statusRing?.stop();
  statusRingTile = tile;
  statusRing = runRing(tile, timeout);
}
function pauseLifeLine() {
  statusRing?.pause();
}

function armStatusHide(timeout) {
  clearTimeout(hideStatusTimer);
  if (timeout > 0) runLifeLine(timeout);
  if (timeout > 0) {
    hideStatusTimer = setTimeout(dismissStatus, timeout);
  }
}

/** The message has been read, or acted on. */
export function dismissStatus() {
  if (!statusEl) return;
  clearTimeout(hideStatusTimer);
  statusTimeout = 0; // the pointer leaving it must not bring its time back
  dropTooltip(statusEl.getRootNode());
  statusEl.classList.add("qs-hiding");
  const leaving = statusEl;
  // The lens closes into a drop and evaporates. A new message arriving
  // meanwhile clears qs-hiding and takes the surface over.
  liquidLeave(leaving, { tile: leaving.querySelector(".ss-toast-tile, .qs-status-icon") }).then(() => {
    if (leaving !== statusEl || !leaving.classList.contains("qs-hiding")) return;
    leaving.style.display = "none";
    if (statusHost) statusHost.style.display = "none";
    leaving.classList.remove("qs-hiding");
    liquidReset(leaving);
    currentStatus = null;
  });
}
