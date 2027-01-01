/**
 * The settings of the smart features: hiding private details as a page is
 * used, the speed of videos, voice messages, GIFs. Part of the one model in
 * src/settings.js, kept here because they belong together.
 */

/** What can be hidden by itself, and the kinds of src/private.js behind it. */
export const HIDE = Object.freeze({
  emails: { name: "Emails", sign: "mail", kinds: ["email"] },
  phones: { name: "Phones", sign: "phone", kinds: ["phone"] },
  cards: { name: "Cards and accounts", short: "Cards", sign: "wallet", kinds: ["card", "account"] },
  codes: { name: "Codes and keys", short: "Codes", sign: "key", kinds: ["key", "code", "ip"] },
  handles: { name: "@names", sign: "at", kinds: ["handle"] },
  logins: { name: "Login fields", short: "Logins", sign: "lock", kinds: [] },
  logos: { name: "Logos beside names", short: "Logos", sign: "gallery", kinds: [] },
});

/** What a key does to a video, and which key it is at first. */
export const SPEED_KEYS = Object.freeze({
  slower: { name: "Slower", key: "s" },
  faster: { name: "Faster", key: "d" },
  reset: { name: "Normal speed, and back", short: "Normal", key: "r" },
  prefer: { name: "Your own speed, and back", short: "Your own", key: "g" },
  rewind: { name: "Back", key: "z" },
  forward: { name: "Forward", key: "x" },
  mark: { name: "Mark this moment", short: "Mark", key: "m" },
  jump: { name: "Jump to the mark", short: "To the mark", key: "j" },
  moment: { name: "Clip a moment", short: "Clip", key: "e" },
  badge: { name: "Show or hide the badge", short: "Badge", key: "v" },
});
export const SPEED_LEAST = 0.07;
export const SPEED_MOST = 16;
export const HIDE_BLUR = Object.freeze({ least: 6, most: 24 });

/** Pages of their own controls, or of live calls: left alone at first. */
const RULES = Object.freeze([
  { site: "imgur.com", off: true, speed: 0 },
  { site: "teams.microsoft.com", off: true, speed: 0 },
  { site: "meet.google.com", off: true, speed: 0 },
]);

export const SMART = Object.freeze({
  hideLive: false, // private details are hidden on every page as it is used
  hideKinds: Object.freeze(Object.keys(HIDE)),
  hideWords: Object.freeze([]), // the person's own: names, places, anything
  hideLearn: true, // names and codes a page greets somebody with are learned
  hideLearned: Object.freeze([]), // [{ what: "name" | "code" | "logo", word }]
  hideLook: "blur", // blur | solid
  hideBlur: 12, // how strong the blur is, in px (HIDE_BLUR)
  hideOff: Object.freeze([]), // sites where nothing is hidden
  hideBoxes: Object.freeze({}), // { host: [selector] } pointed at by hand
  videoSpeed: false, // keys and a badge for the speed of videos
  speedKeys: Object.freeze(Object.fromEntries(Object.entries(SPEED_KEYS).map(([id, { key }]) => [id, key]))),
  speedStep: 0.1,
  speedSkip: 10, // seconds
  speedArrows: true, // ← and → jump, where the player does not do it itself
  speedPreferred: 1.8,
  speedRemember: true, // the last speed is that of the next video
  speedLast: 1,
  speedAudio: true, // sound without a picture as well
  speedBadge: true, // the badge shows; off, until its key is pressed
  speedAlone: false, // the page does not get these keys
  speedOpacity: 0.55,
  speedSize: 14,
  speedRules: RULES, // [{ site, off, speed }]; site: part of the address, or /regular expression/
  imageKey: false, // a key on the picture under the pointer that saves it: only for who wants it
  voiceSave: true, // a key on voice messages, on the sites that have them
  gifCount: false, // how many GIFs a page has, on SwiftSelect's icon
  gifAuto: false, // each is saved as it comes
  voiceWav: false, // voice messages as WAV instead of as they are sent
  gifFolder: "GIFs", // in Downloads
  imageFolder: "Images", // in Downloads
  imageBySite: true, // and in it a folder for each site, for several saved at once
  imageNames: "site", // site: as the site calls them | number | own: imageWord and a number
  imageWord: "",
  imageType: "same", // same | png | jpg | webp
});

const number = (v, least, most, or) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.min(most, Math.max(least, Number(v))) : or);
const words = (list, most, longest) => (Array.isArray(list) ? [...new Set(list.map((w) => String(w).replace(/\s+/g, " ").trim().slice(0, longest)).filter(Boolean))].slice(0, most) : []);

/** A folder in Downloads, never above it. */
const folder = (v, or) => String(v ?? or).replace(/[<>:"|?*\\\x00-\x1f]/g, "").split("/").map((p) => p.replace(/^\.+/, "").trim()).filter(Boolean).join("/").slice(0, 80);

/** A key with what is held: "s", "shift+s", "ctrl+arrowup"; "" is none. */
const keyOf = (v, or) => (typeof v === "string" && /^(?:(?:(?:ctrl|alt|shift|meta)\+)*(?:[a-z0-9]+|[^\sa-z0-9]|wheelup|wheeldown))?$/i.test(v) ? v.toLowerCase() : or);

/** One that came with an update does not take a key the person has given to another. */
const keysOf = (raw = {}) => Object.fromEntries(Object.entries(SMART.speedKeys).map(([id, key]) => [id, keyOf(raw?.[id], Object.entries(raw || {}).some(([other, its]) => other !== id && its === key && SMART.speedKeys[other] !== key) ? "" : key)]));

export function normalizeSmart(raw = {}) {
  const on = (key) => (typeof raw[key] === "boolean" ? raw[key] : SMART[key]);
  return {
    hideLive: on("hideLive"),
    hideKinds: Array.isArray(raw.hideKinds) ? Object.keys(HIDE).filter((id) => raw.hideKinds.includes(id)) : [...SMART.hideKinds],
    hideWords: words(raw.hideWords, 200, 120),
    hideLearn: on("hideLearn"),
    hideLearned: (Array.isArray(raw.hideLearned) ? raw.hideLearned : []).filter((l) => ["name", "code", "logo"].includes(l?.what) && l.word).slice(0, 80).map(({ what, word }) => ({ what, word: String(word).slice(0, 160) })),
    hideLook: raw.hideLook === "solid" ? "solid" : "blur",
    hideBlur: number(raw.hideBlur, HIDE_BLUR.least, HIDE_BLUR.most, SMART.hideBlur),
    hideOff: words(raw.hideOff, 200, 120),
    hideBoxes: Object.fromEntries(Object.entries(raw.hideBoxes && typeof raw.hideBoxes === "object" ? raw.hideBoxes : {}).map(([host, list]) => [host, words(list, 40, 400)]).filter(([, list]) => list.length).slice(0, 100)),
    videoSpeed: on("videoSpeed"),
    speedKeys: keysOf(raw.speedKeys),
    speedStep: number(raw.speedStep, 0.01, 2, SMART.speedStep),
    speedSkip: number(raw.speedSkip, 1, 600, SMART.speedSkip),
    speedArrows: on("speedArrows"),
    imageKey: on("imageKey"),
    speedPreferred: number(raw.speedPreferred, SPEED_LEAST, SPEED_MOST, SMART.speedPreferred),
    speedRemember: on("speedRemember"),
    speedLast: number(raw.speedLast, SPEED_LEAST, SPEED_MOST, 1),
    speedAudio: on("speedAudio"),
    speedBadge: on("speedBadge"),
    speedAlone: on("speedAlone"),
    speedOpacity: number(raw.speedOpacity, 0.1, 1, SMART.speedOpacity),
    speedSize: number(raw.speedSize, 10, 28, SMART.speedSize),
    speedRules: (Array.isArray(raw.speedRules) ? raw.speedRules : RULES).filter((r) => r?.site).slice(0, 100).map((r) => ({ site: String(r.site).trim().slice(0, 200), off: r.off === true, speed: number(r.speed, 0, SPEED_MOST, 0) })),
    voiceSave: on("voiceSave"),
    voiceWav: on("voiceWav"),
    gifCount: on("gifCount"),
    gifAuto: on("gifAuto"),
    gifFolder: folder(raw.gifFolder, SMART.gifFolder) || SMART.gifFolder,
    imageFolder: folder(raw.imageFolder, SMART.imageFolder), // empty: Downloads itself
    imageBySite: on("imageBySite"),
    imageNames: ["site", "number", "own"].includes(raw.imageNames) ? raw.imageNames : SMART.imageNames,
    imageWord: String(raw.imageWord ?? "").replace(/[<>:"/|?*\\\x00-\x1f]/g, "").trim().slice(0, 60),
    imageType: ["same", "png", "jpg", "webp"].includes(raw.imageType) ? raw.imageType : SMART.imageType,
  };
}

/** The rule for an address: the last that fits, or null. */
export function ruleFor(rules, url) {
  return rules.findLast(({ site }) => {
    const m = /^\/(.+)\/([a-z]*)$/.exec(site);
    if (!m) return url.toLowerCase().includes(site.toLowerCase());
    try {
      return new RegExp(m[1], m[2].replace(/[gy]/g, "")).test(url);
    } catch {
      return false;
    }
  }) || null;
}
