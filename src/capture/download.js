/**
 * Saving captures as files from a page, and the last capture taken there.
 */
import { getSmartFilename, blobToDataUrl } from "./utils.js";
import { sanitizeDownloadFilename, extFromBlob, triggerAnchorDownload } from "../downloadFile.js";
import { sendMessage } from "../shared.js";

let last = null; // { blob, ext, type }

export function setLastBlob(blob, ext = "jpg", type = "screenshot") {
  last = blob ? { blob, ext: ext || "jpg", type: type || "screenshot" } : null;
}

export function getLastBlob() {
  return last?.blob || null;
}

/** Save a blob as a file. Resolves to whether the download started. */
export async function downloadBlob(blob, filename) {
  if (!blob) return false;
  const name = sanitizeDownloadFilename(filename, extFromBlob(blob, "png"));

  // On a normal page a plain <a download> starts at once and costs nothing.
  // Pages opened from disk cannot do that, so the worker saves for them.
  if (location.protocol !== "file:") {
    const url = URL.createObjectURL(blob);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (triggerAnchorDownload(url, name)) return true;
  }
  try {
    const resp = await sendMessage({ type: "download-file", url: await blobToDataUrl(blob), filename: name });
    return !!resp.success;
  } catch {
    return false;
  }
}

export async function saveLastBlob() {
  if (!last) return false;
  return downloadBlob(last.blob, getSmartFilename(last.type, last.ext));
}

/** The status message's Download key: save, then turn it into "Saved". */
export async function saveFromStatus(detail = "") {
  if (!last) return;
  const { blob } = last;
  const ok = await saveLastBlob();
  window.SwiftSelect.ui.setStatus(ok ? "Image Saved" : "Download blocked", 3500, ok ? "saved" : "error", false, {
    downloaded: ok,
    detail,
    sourceBlob: blob,
  });
}
