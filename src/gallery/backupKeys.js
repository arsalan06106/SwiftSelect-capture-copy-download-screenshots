/** Save and restore a backup, with what a person sees of it. */
import { toast, formatNumber } from "../pageKit.js";
import { makeBackup, restoreBackup, stamp } from "./backup.js";

/** Save a file and wait until all of it is on the disk. */
async function saveFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  try {
    // The worker holds on to the name; Chrome likes to forget it for blobs.
    await chrome.runtime.sendMessage({ type: "register-download-name", url, filename }).catch(() => {});
    const id = await chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false });
    for (;;) {
      const [item] = await chrome.downloads.search({ id });
      if (item?.state === "complete") return;
      if (!item || item.state === "interrupted") throw new Error(`download ${item?.error || "lost"}`);
      await new Promise((r) => setTimeout(r, 200));
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}

const many = (n) => `${formatNumber(n)} capture${n === 1 ? "" : "s"}`;

export async function runBackup(onStep) {
  try {
    const { blob, count } = await makeBackup(onStep);
    if (!count) {
      toast("The Gallery is empty, there is nothing to save", { type: "info" });
      return false;
    }
    await saveFile(blob, `SwiftSelect backup ${stamp(Date.now())}.zip`);
    await chrome.storage.local.set({ lastBackup: { at: Date.now(), count } });
    toast(`Backup of ${many(count)} saved`, { icon: "zip", detail: { format: "zip", bytes: blob.size } });
    return true;
  } catch (err) {
    console.error("SwiftSelect: backup failed", err);
    toast("The backup could not be saved", { error: true });
    return false;
  }
}

export async function runRestore(file, onStep) {
  try {
    const { added, already, damaged } = await restoreBackup(file, onStep);
    const rest = [already && `${formatNumber(already)} were here already`, damaged && `${formatNumber(damaged)} could not be read`].filter(Boolean).join(", ");
    toast(added ? `${many(added)} restored` : "Nothing new in this backup", { icon: added ? "restore" : "info", detail: rest, error: !added && !!damaged, duration: 5000 });
  } catch (err) {
    console.warn("SwiftSelect: restore failed", err);
    toast(err.message, { error: true });
  }
}
