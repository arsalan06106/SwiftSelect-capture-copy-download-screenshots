/**
 * The status message: one glass pill near the foot of the window that shows
 * a long capture's progress and then turns into its result.
 */
import { applyElementTheme, currentUserTheme } from "./theme.js";
import { getSmartFilename } from "./capture/utils.js";
import { openAnnotationEditor, warmStudio } from "./capture/annotate.js";
import { saveFromStatus, downloadBlob } from "./capture/download.js";
import { imageToPdf } from "./pdf.js";
import { liquidEnter, liquidLeave, liquidReset, reducedMotion } from "./motion.js";
import { toastTile, toastKind, playTile, runRing, TOAST_TONES } from "./toastKit.js";
import { makeShadowOverlay } from "./overlay.js";
import { attachTooltip, hideCustomTooltip, dropTooltip } from "./tooltip.js";
import { ICONS } from "./icons.js";
import { studioOpen } from "./run.js";

export let statusHost = null;
export let statusEl = null;
let hideStatusTimer = 0;
let currentStatus = null;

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
 * no unroll the variables are unset and the shift is zero.
 */
function pinStatusHost(host) {
  Object.assign(host.style, {
    inset: "auto",
    left: "0px",
    top: "0px",
    width: "100vw",
    height: "100vh",
    transform: "translate3d(calc(-1 * var(--ss-shift-x, 0px)), calc(-1 * var(--ss-shift-y, 0px)), 0)",
  });
  host.style.setProperty("transition", "none", "important");
}

function ensureStatusEl() {
  if (statusHost?.isConnected && statusEl) return;
  const { host, el } = makeShadowOverlay("qs-status", { show: false });
  statusHost = host;
  statusEl = el;
  pinStatusHost(host);
}

/**
 * One surface, new contents: the pill springs from its old width to the
 * new one, the icon tile turns into the new one, and anything new on the
 * right (buttons) pops in one after another.
 */
function morphStatus(fromWidth, fromProgress) {
  if (!statusEl || reducedMotion()) return;
  const toWidth = statusEl.getBoundingClientRect().width;
  statusEl.getAnimations().forEach((a) => {
    if (a.id === "qs-morph") a.cancel();
  });
  if (Math.abs(toWidth - fromWidth) > 1) {
    const w = statusEl.animate(
      [{ width: `${fromWidth}px` }, { width: `${toWidth}px` }],
      { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    w.id = "qs-morph";
  }
  // The new outcome's tile springs in and draws its glyph (src/motion.js),
  // the same as when a message first arrives.
  statusEl.querySelectorAll(".qs-save-btn").forEach((b, i) => {
    b.animate(
      [
        { transform: "scale(0.9)", opacity: 0 },
        { transform: "scale(1)", opacity: 1 },
      ],
      { duration: 280, delay: (fromProgress ? 120 : 60) + i * 50, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" },
    );
  });
}

// ─── Full-page capture progress, shown in the status pill itself ─────

export function showProgressStatus({ title = "Capturing page", total = 0 } = {}) {
  ensureStatusEl();
  // Already showing progress (the Lazy pace's "Loading the page"): carry
  // on in the same pill instead of popping a new one.
  const already = currentStatus === "progress" && statusEl.classList.contains("qs-progressing");
  clearTimeout(hideStatusTimer);
  statusTimeout = 0;
  statusEl.className = "qs-status ss-toast qs-progressing";
  statusEl.style.setProperty("--tone-a", "#8fb2ff");
  statusEl.style.setProperty("--tone-b", "#6b57ef");
  statusEl.dataset.kind = "progress";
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
  small.textContent = total > 1 ? `Part 1 of ${total} · Esc to stop` : "Esc to stop";
  const pct = document.createElement("span");
  pct.className = "qs-status-pct";
  pct.textContent = "0%";
  // The line lives in the text column, under the words, so it lines up
  // with them and never runs into the subtitle.
  const line = document.createElement("span");
  line.className = "qs-pline";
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
  if (!already) liquidEnter(statusEl, { tile: iconEl });
  currentStatus = "progress";
}

export function updateProgressStatus(done, total) {
  if (currentStatus !== "progress" || !statusEl) return;
  const pctVal = total > 0 ? Math.max(0, Math.min(100, Math.round((done / total) * 100))) : 0;
  statusEl.style.setProperty("--pp", `${pctVal}%`);
  const pct = statusEl.querySelector(".qs-status-pct");
  if (pct) countTo(pct, pctVal);
  const small = statusEl.querySelector(".qs-status-text small");
  if (small && total > 1) small.textContent = `Part ${Math.min(done + 1, total)} of ${total} · Esc to stop`;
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
  if (b) b.textContent = "Putting it together";
  if (small) small.textContent = "Almost done";
  if (pct) {
    cancelAnimationFrame(pct._countRaf || 0);
    pct.textContent = "";
  }
}

/** How long each outcome stays, in ms; anything else as long as asked. */
const STAY = { success: 5000, saved: 3500, error: 3500 };

/**
 * Say what happened. A new message condenses out of the glass; one that
 * replaces another keeps the surface and morphs into its new shape.
 *   options.sourceBlob  the capture it is about: adds Download and Annotate
 *   options.downloaded  it is a file already, so no Download
 *   options.detail      a quiet second line
 *   options.offerPdf    adds Save as PDF
 */
export function setStatus(msg, timeout = 1500, type = "info", noAnim = false, options = {}) {
  if (!msg?.trim()) return;

  ensureStatusEl();

  clearTimeout(hideStatusTimer);

  const isUpdating = !!(
    currentStatus &&
    statusEl &&
    statusHost &&
    statusHost.style.display !== "none" &&
    !statusEl.classList.contains("qs-hiding")
  );

  const fromWidth = isUpdating ? statusEl.getBoundingClientRect().width : 0;
  const wasProgress = statusEl.classList.contains("qs-progressing");

  statusEl.className = "qs-status ss-toast";
  statusEl.classList.remove("qs-hiding");
  if (noAnim) statusEl.classList.add("no-anim");

  while (statusEl.firstChild) statusEl.removeChild(statusEl.firstChild);
  // The extension's one toast tile (src/toastKit.js): a glyph that draws
  // itself and acts out the outcome, and the ring that shows the time left.
  const colorMatch = /#[0-9a-f]{6}\b/i.exec(msg);
  const kind = toastKind(msg, type === "info" && /timer|second/i.test(msg) ? "" : type);
  statusEl.dataset.kind = kind;
  const [toneA, toneB] = TOAST_TONES[kind] || TOAST_TONES.success;
  statusEl.style.setProperty("--tone-a", toneA);
  statusEl.style.setProperty("--tone-b", toneB);
  const iconEl = toastTile(kind, { swatch: kind === "color" && colorMatch ? colorMatch[0] : "" });
  statusEl.appendChild(iconEl);
  const textSpan = document.createElement("span");
  textSpan.className = "qs-status-text";
  const title = document.createElement("b");
  title.textContent = msg;
  textSpan.appendChild(title);
  if (options.detail) {
    const detail = document.createElement("small");
    detail.textContent = options.detail;
    textSpan.appendChild(detail);
  }
  statusEl.appendChild(textSpan);

  // Offer Download only when the capture is not a file already.
  const isCapture = !!options.sourceBlob;
  if (type === "success" || type === "saved") {
    statusEl.classList.add(type === "success" ? "qs-success" : "qs-saved");
    if (isCapture && !options.downloaded) {
      statusEl.appendChild(statusKey("Download", ICONS.download, () => saveFromStatus(options.detail)));
    }
    if (isCapture && !studioOpen()) {
      const key = statusKey("Annotate", ICONS.annotateSmall, () => openAnnotationEditor(options.sourceBlob));
      key.classList.add("qs-status-annotate-btn");
      Object.assign(key.firstElementChild.style, { width: "18px", height: "18px" });
      key.addEventListener("pointerenter", warmStudio, { once: true });
      statusEl.appendChild(key);
    }
  } else if (type === "error") {
    statusEl.classList.add("qs-error");
  }
  timeout = STAY[type] || timeout;

  // Full-page captures can also leave as a paged PDF.
  if (options.offerPdf && isCapture) {
    statusEl.appendChild(makePdfButton(options.sourceBlob, options.pdfType || "fullpage"));
    timeout = Math.max(timeout, 6000);
  }

  applyElementTheme(statusEl, currentUserTheme);
  statusHost.style.display = "";
  statusEl.style.display = "flex";
  announce(msg, options.detail, statusEl.querySelector("button") && "Actions available");
  currentStatus = type;
  statusTimeout = timeout;
  wireStatusHoverPause();
  // A fresh message condenses out of the glass (src/motion.js); an update
  // keeps the surface and morphs it below.
  if (noAnim) liquidReset(statusEl);
  else if (!isUpdating) liquidEnter(statusEl);
  playTile(iconEl, { delay: isUpdating ? 40 : 90 });

  // An update keeps the pill and changes what is in it: stale motion is
  // dropped, the new text rises in, and the pill morphs to its new shape.
  if (isUpdating) {
    statusEl.getAnimations().forEach((anim) => {
      if (!anim.animationName) anim.cancel();
    });
    statusEl.querySelector(".qs-status-text")?.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 320, delay: 60, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
    );
    if (fromWidth) morphStatus(fromWidth, wasProgress);
  }

  armStatusHide(timeout);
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

/** A round key on the message: an icon, a name, and its tooltip. */
function statusKey(label, svg, onClick, hint = "") {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "qs-save-btn";
  // Our own tooltip, not a native title: that one appears late and lingers
  // over whatever opens next.
  btn.setAttribute("aria-label", label);
  btn.innerHTML = svg;
  attachTooltip(btn, label, hint, "", 450);
  btn.onclick = () => {
    hideCustomTooltip();
    onClick();
  };
  return btn;
}

function makePdfButton(sourceBlob, pdfType) {
  const btn = statusKey(
    "Save as PDF",
    `${ICONS.pdf}<span class="pdf-state pdf-busy">${ICONS.busy}</span><span class="pdf-state pdf-done">${ICONS.done}</span><span class="pdf-state pdf-failed">${ICONS.failed}</span>`,
    () => {},
    "Paged A4, breaks between lines",
  );
  btn.classList.add("qs-status-pdf-btn");
  btn.onclick = async () => {
    if (btn.classList.contains("is-busy") || btn.classList.contains("is-done")) return;
    hideCustomTooltip();
    statusBusy = true;
    clearTimeout(hideStatusTimer);
    btn.classList.add("is-busy");
    btn.setAttribute("aria-label", "Making PDF");
    try {
      const pdf = await imageToPdf(sourceBlob, { title: document.title || "Screenshot" });
      const ok = await downloadBlob(pdf, getSmartFilename(pdfType, "pdf"));
      btn.classList.remove("is-busy");
      if (ok === false) throw new Error("Download blocked");
      btn.classList.add("is-done");
      btn.setAttribute("aria-label", "PDF saved");
    } catch (e) {
      console.warn("SwiftSelect: PDF export failed:", e?.message || e);
      btn.classList.remove("is-busy");
      btn.classList.add("is-failed");
      btn.setAttribute("aria-label", "PDF failed, try again");
      setTimeout(() => {
        btn.classList.remove("is-failed");
        btn.setAttribute("aria-label", "Save as PDF");
      }, 2200);
    } finally {
      statusBusy = false;
      if (!statusHovered) armStatusHide(2400);
    }
  };
  return btn;
}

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
    hideStatusTimer = setTimeout(() => {
      if (!statusEl) return;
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
    }, timeout);
  }
}
