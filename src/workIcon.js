/**
 * The extension's icon while a long capture runs on a tab: the icon itself,
 * a ring round it that fills as the parts come in, and a dot that breathes,
 * so there is something moving in Chrome's bar for as long as there is
 * something going on.
 */
const FRAME = 130; // ms: about eight frames a second is enough for a dot
const SILENCE = 12000; // the page says it is still at it more often than this
const PATHS = { 16: "icons/app16.png", 32: "icons/app32.png", 48: "icons/app48.png" };
const SIZES = [16, 32];

const quiet = () => {};
const working = new Map(); // tab id → { share, shown, heard, began }
let timer = 0;
let art = null;

const loadArt = () => (art ||= fetch(chrome.runtime.getURL("icons/app128.png")).then((r) => r.blob()).then(createImageBitmap));

function draw(icon, size, { shown, share }, breath) {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext("2d");
  const u = size / 32;
  // The icon steps back a little to make room for the ring.
  ctx.drawImage(icon, 5 * u, 5 * u, 22 * u, 22 * u);
  const ring = (from, to, colour) => {
    ctx.beginPath();
    ctx.arc(16 * u, 16 * u, 14.2 * u, from, to);
    ctx.lineWidth = 3.2 * u;
    ctx.lineCap = "round";
    ctx.strokeStyle = colour;
    ctx.stroke();
  };
  const top = -Math.PI / 2;
  ring(0, Math.PI * 2, "rgb(123 92 245 / 0.28)");
  // Before the number of parts is known, a short piece goes round.
  if (share === null) ring(top + shown, top + shown + 1.5, "#7b5cf5");
  else if (shown > 0.01) ring(top, top + Math.PI * 2 * shown, "#7b5cf5");
  // The dot: a white rim keeps it clear of the icon on any theme.
  const r = (4.4 + 2.2 * breath) * u;
  const at = 25 * u;
  ctx.beginPath();
  ctx.arc(at, at, r + 1.6 * u, 0, Math.PI * 2);
  ctx.fillStyle = "#fff";
  ctx.fill();
  ctx.beginPath();
  ctx.arc(at, at, r, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${Math.round(225 + 30 * breath)} ${Math.round(50 + 45 * breath)} ${Math.round(80 + 25 * breath)})`;
  ctx.fill();
  return ctx.getImageData(0, 0, size, size);
}

async function frame() {
  const icon = await loadArt();
  const now = Date.now();
  for (const [tabId, w] of working) {
    if (now - w.heard > SILENCE) {
      endWork(tabId);
      continue;
    }
    if (w.share === null) w.shown = ((now - w.began) / 1100) * Math.PI * 2;
    else w.shown += (w.share - w.shown) * 0.3; // it flows on to the new share
    const breath = 0.5 + 0.5 * Math.sin(((now - w.began) / 900) * Math.PI * 2);
    const imageData = Object.fromEntries(SIZES.map((size) => [size, draw(icon, size, w, breath)]));
    chrome.action.setIcon({ tabId, imageData }).catch(() => working.delete(tabId)); // the tab is gone
  }
  if (!working.size) {
    clearInterval(timer);
    timer = 0;
  }
}

/** `share` is how far along it is, 0 to 1; null when that is not known. */
export function showWork(tabId, share = null) {
  const now = Date.now();
  const w = working.get(tabId) || { shown: 0, began: now };
  if (w.share === null && share !== null) w.shown = 0;
  working.set(tabId, { ...w, share, heard: now });
  if (!timer) timer = setInterval(() => frame().catch(quiet), FRAME);
}

export function endWork(tabId) {
  if (!working.delete(tabId)) return;
  chrome.action.setIcon({ tabId, path: PATHS }).catch(quiet);
}
