/**
 * The websites a toolbar is pinned to. Each has an entry of its own in this
 * browser's storage, so two tabs never write over each other:
 *
 *   "pin:example.com": { place, panel, tab }
 *     place   where the bar was put, as a fraction of the window, or null
 *     panel   was its panel open
 *     tab     the panel's tab
 *
 * Chrome itself puts our script on the pages of these sites (syncPins, in the
 * service worker), and the script looks here whether it is to come: so the
 * toolbar is there again after a reload, on the next page and after a restart.
 */
const PIN = "pin:";
const ID = "swiftselect-pins";

/** The name a page's site goes by. A file on this computer has no host. */
export const siteOf = (place) => (place.protocol === "file:" ? "file" : place.host || "");
export const pinKey = (site) => PIN + site;

/** The addresses Chrome is told about. */
export const patternOf = (site) => (site === "file" ? "file:///*" : `*://${site.replace(/:\d+$/, "")}/*`);

let turn = Promise.resolve();
/** Service worker: the pinned sites, as Chrome has to know them. */
export function syncPins() {
  turn = turn.catch(() => {}).then(async () => {
    const all = await chrome.storage.local.get(null);
    const matches = [...new Set(Object.keys(all).filter((k) => k.startsWith(PIN)).map((k) => patternOf(k.slice(PIN.length))))];
    const [there] = await chrome.scripting.getRegisteredContentScripts({ ids: [ID] }).catch(() => []);
    if (there && [...there.matches].sort().join() === [...matches].sort().join()) return;
    if (there) await chrome.scripting.unregisterContentScripts({ ids: [ID] });
    if (matches.length) await chrome.scripting.registerContentScripts([{ id: ID, matches, js: ["contentScript.js"], runAt: "document_idle", persistAcrossSessions: true }]);
  });
  return turn;
}

/** Did a pin come or go? */
export const changesPins = (changes) => Object.entries(changes).some(([k, c]) => k.startsWith(PIN) && !c.oldValue !== !c.newValue);
