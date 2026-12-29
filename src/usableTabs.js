/**
 * Which open pages SwiftSelect can work on. The address alone does not tell:
 * a page that never loaded (no network) or one the organisation keeps closed
 * has an ordinary address. So each is asked, with the smallest script there is.
 *
 *   closedBecause(tab)   "" when it can be used, or why not:
 *                        "own" "store" "browser" "file" "unloaded" "policy" "other"
 *   whyClosed(err)       the same from an error Chrome gave
 *   usableTabs({ not })  the others that can, last used first
 */
import { isRestrictedUrl } from "./shared.js";

const PATIENCE = 700; // ms; a page that is busy for longer may still be fine
const MOST = 16;

export function whyClosed(err) {
  const said = String(err?.message || err || "");
  if (/error page|chrome-error|chromewebdata/i.test(said)) return "unloaded";
  if (/policy|ExtensionsSettings|enterprise|administrator/i.test(said)) return "policy";
  if (/webstore|gallery cannot be scripted/i.test(said)) return "store";
  if (/cannot access|chrome:\/\//i.test(said)) return "browser";
  return "other";
}

async function ask(tab, patience = PATIENCE) {
  let timer = 0;
  const late = new Promise((done) => (timer = setTimeout(done, patience, "")));
  const asked = chrome.scripting
    .executeScript({ target: { tabId: tab.id }, func: () => 1, injectImmediately: true })
    .then(() => "", whyClosed);
  const why = await Promise.race([asked, late]);
  clearTimeout(timer);
  return why;
}

export async function closedBecause(tab, patience) {
  const url = tab?.url || "";
  if (isRestrictedUrl(url)) return /^chrome-extension:/.test(url) ? (url.startsWith(chrome.runtime.getURL("")) ? "own" : "browser") : /webstore/.test(url) ? "store" : "browser";
  if (url.startsWith("chrome-extension:")) return ""; // our own practice page
  if (url.startsWith("file:") && !(await chrome.extension.isAllowedFileSchemeAccess())) return "file";
  if (tab.discarded || tab.frozen) return ""; // it wakes when it is chosen
  return ask(tab, patience);
}

export async function usableTabs({ not = 0, windowId = 0, incognito = false, most = MOST, patience } = {}) {
  const all = (await chrome.tabs.query({})).filter((t) => t.id !== not && !!t.incognito === incognito && !isRestrictedUrl(t.url || ""));
  // Of this window first; in it, the one used last.
  const ours = (t) => t.url.startsWith("chrome-extension:"); // the practice page comes last
  all.sort((a, b) => ours(a) - ours(b) || (b.windowId === windowId) - (a.windowId === windowId) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
  const some = all.slice(0, most);
  const why = await Promise.all(some.map((t) => closedBecause(t, patience).catch(() => "other")));
  return some.filter((_, i) => !why[i]);
}
