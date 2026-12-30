/**
 * Where the toolbar is pinned: to a tab, for as long as that tab stays on the
 * same website. Reloaded or on the site's next page it is there again; once
 * the tab goes to another site the pin is forgotten, also when one comes back.
 * Held in Chrome's memory (storage.session), gone when Chrome is closed:
 *
 *   "pin:12": { site, place, panel, tab, used }
 *     site    the website, without www
 *     place   where the bar was put, as a fraction of the window, or null
 *     panel   was its panel open
 *     tab     the panel's tab
 *     used    the key pressed last, which has its name beside it
 *
 * Runs in the service worker. Chrome puts our script on the pages of the sites
 * that have a pin (syncPins); the script asks here whether it is for its tab.
 */
const PIN = "pin:";
const ID = "swiftselect-pins";
const quiet = () => {};

/** The name a page's site goes by. A file on this computer has no host. */
export const siteOf = (place) => (place?.protocol === "file:" ? "file" : /^https?:$/.test(place?.protocol) ? place.host.replace(/^www\./, "") : "");
export const pinKey = (tabId) => PIN + tabId;

/** The addresses Chrome is told about. */
export const patternsOf = (site) => (site === "file" ? ["file:///*"] : [`*://${site.replace(/:\d+$/, "")}/*`, ...(/^(?:[\d.]+|\[.*\]|[^.]+)(?::\d+)?$/.test(site) ? [] : [`*://www.${site.replace(/:\d+$/, "")}/*`])]);

let turn = Promise.resolve();
const inTurn = (does) => (turn = turn.catch(quiet).then(does));

/** The pinned sites, as Chrome has to know them. */
export const syncPins = () => inTurn(async () => {
  const all = await chrome.storage.session.get(null);
  const matches = [...new Set(Object.entries(all).filter(([k]) => k.startsWith(PIN)).flatMap(([, pin]) => patternsOf(pin.site)))];
  const [there] = await chrome.scripting.getRegisteredContentScripts({ ids: [ID] }).catch(() => []);
  if (there && [...there.matches].sort().join() === [...matches].sort().join()) return;
  if (there) await chrome.scripting.unregisterContentScripts({ ids: [ID] });
  if (matches.length) await chrome.scripting.registerContentScripts([{ id: ID, matches, js: ["contentScript.js"], runAt: "document_idle", persistAcrossSessions: false }]);
});

/** Did a pin come or go? */
export const changesPins = (changes) => Object.entries(changes).some(([k, c]) => k.startsWith(PIN) && !c.oldValue !== !c.newValue);

/** The tab shows this now: is it another site than the one its pin is for, that is over. */
export const forgetPin = (tabId, url) => inTurn(async () => {
  const key = pinKey(tabId);
  const pin = (await chrome.storage.session.get(key))[key];
  if (pin && url !== undefined && pin.site !== siteOf(URL.parse(url))) await chrome.storage.session.remove(key);
});

export const PIN_HANDLERS = {
  /** `pin`: how it lies there now; without one it is let go. */
  "pin-keep": (m, { tab, url }) => inTurn(async () => {
    const site = siteOf(URL.parse(url));
    // A word from a page that has been left meanwhile is about nothing any more.
    if (!tab || (tab.url && siteOf(URL.parse(tab.url)) !== site)) return { success: false };
    if (m.pin && site) await chrome.storage.session.set({ [pinKey(tab.id)]: { ...m.pin, site } });
    else await chrome.storage.session.remove(pinKey(tab.id));
    return { success: true };
  }),
  "pin-here": (_, { tab, url }) => inTurn(async () => {
    const pin = tab && (await chrome.storage.session.get(pinKey(tab.id)))[pinKey(tab.id)];
    return { success: true, pin: pin?.site === siteOf(URL.parse(url)) ? pin : null };
  }),
};

/** Up to 4.6.0 a site was pinned for good, on this computer: that is taken away. */
export async function dropOldPins() {
  const old = Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith(PIN));
  if (old.length) await chrome.storage.local.remove(old);
}
