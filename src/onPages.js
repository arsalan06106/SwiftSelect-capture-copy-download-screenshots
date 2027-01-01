/**
 * What SwiftSelect does on pages by itself, whether or not anything is
 * captured: the list for the toolbar's panel (panelPages.js) and the side
 * panel's settings (sideSettings.js), and how each is read and written.
 */
/** Its setting, sign, name, what it does. */
export const ON_PAGES = [
  ["videoSpeed", "speed", "Video speed and save", "On the video itself"],
  ["imageKey", "download", "Save button on images", "Saved in full size"],
  ["voiceSave", "mic", "Save voice messages", "Messenger and others"],
  ["clipShelf", "clipboard", "Clipboard at the edge", "What you copied"],
  ["hideLive", "hide", "Hide private details", "Names, emails, cards"],
];

// The clipboard is two settings: wanted, and not closed by hand.
const shelf = (s) => s.clipShelf && !s.clipClosed;
export const pagesRead = { clipShelf: shelf };
export const pagesWrite = { clipShelf: (s) => (shelf(s) ? { clipShelf: false, clipAll: false, clipAsked: true } : { clipShelf: true, clipClosed: false }) };
