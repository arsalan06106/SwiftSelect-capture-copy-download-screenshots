/**
 * Small helpers shared by every context: the service worker, the extension
 * pages, the content script (bundled) and the editor (bundled).
 *
 * Nothing here touches the DOM or chrome.* when the module loads, so it is
 * safe to import anywhere. Each helper used to exist as two or three
 * slightly different copies; this is the one copy.
 */

/**
 * chrome.runtime.sendMessage as a promise that never rejects. A missing
 * response resolves to `fallback`: pages treat "no answer" as fine, capture
 * code treats it as a failure, so each caller says which it means.
 */
export function sendMessage(message, fallback = { success: false, error: "No response" }) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(message, (resp) => {
        if (chrome.runtime.lastError) {
          resolve({ success: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(resp || fallback);
      });
    } catch (err) {
      resolve({ success: false, error: err?.message });
    }
  });
}

/** canvas.toBlob as a promise. `quality` only applies to lossy formats. */
export function canvasToBlob(canvas, mime = "image/png", quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Canvas encoding failed"))),
      mime,
      mime === "image/png" ? undefined : quality,
    );
  });
}

/** Re-encode any image Blob as PNG (the clipboard only takes PNG). */
export async function toPng(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return canvasToBlob(canvas, "image/png");
}

/** 512 B · 4.2 KB · 38 KB · 1.4 MB · 120 MB · 1.25 GB */
export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 100 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Pages Chrome never lets an extension script or capture. */
export function isRestrictedUrl(url) {
  if (!url) return true;
  return (
    /^(chrome|edge|about|chrome-extension|view-source|devtools):/i.test(url) ||
    url.startsWith("https://chrome.google.com/webstore") ||
    url.startsWith("https://chromewebstore.google.com")
  );
}

/** "Alt+Shift+S" -> <kbd>Alt</kbd><kbd>Shift</kbd><kbd>S</kbd> (HTML string). */
export function keysToHtml(shortcut) {
  return String(shortcut || "")
    .split("+")
    .map((k) => `<kbd class="kbd">${k.trim().replace(/[<>&]/g, "")}</kbd>`)
    .join("");
}

/**
 * Scroll positions that tile `totalSize` with viewports of `viewportSize`,
 * overlapping by `overlap` px so seams never show. The last tile is pinned
 * to the end. offscreen.js (a classic script) keeps a copy of this.
 */
export function computeGridPoints(totalSize, viewportSize, overlap = 2) {
  if (totalSize <= viewportSize + 5) return [0];
  const points = [];
  const step = Math.max(1, viewportSize - overlap);
  const maxPos = Math.max(0, Math.round(totalSize - viewportSize));
  for (let current = 0; current < maxPos; current += step) points.push(current);
  if (points.length === 0 || points[points.length - 1] < maxPos) points.push(maxPos);
  return points;
}
