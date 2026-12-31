/**
 * Where SwiftSelect can send somebody: only when they press for it, in a tab
 * of their own. Nothing is ever sent from here. The one thing that is loaded is
 * the tour's film, from YouTube, once somebody presses Play (welcome.js).
 */
const STORE = "https://chromewebstore.google.com/detail/swiftselect-capture-copy/aboceojignbeaclebdpjjgkocmdldoec";
const PROJECT = "https://github.com/arsalan06106/SwiftSelect-capture-copy-download-screenshots";

/** The film's name on YouTube. */
export const FILM = "rQh0-9mAVfc";

export const LINKS = Object.freeze({
  reviews: `${STORE}/reviews`,
  guide: `${PROJECT}/blob/main/docs/USER_GUIDE.md`,
  privacy: `${PROJECT}/blob/main/PRIVACY.md`,
  project: PROJECT,
  open: `${PROJECT}#install-the-open-version`, // what it is, and how it is put into Chrome
  film: `https://youtu.be/${FILM}`,
});

/** Where a letter goes: the maker's own address, public with their yes. */
export const MAIL = "arsalan06106@gmail.com";

/** Addresses that are too long are refused, and some pages say nothing about it. */
const LONGEST = 5500;

/** A new issue on GitHub, with what was written so far, if anything. `kind` is "problem" or "idea". */
export function issueLink({ kind, text, about = "" }) {
  const words = text.trim();
  const first = words.split("\n")[0].trim();
  const title = first.length > 80 ? `${first.slice(0, 79).trimEnd()}…` : first;
  let body = words;
  const rest = about ? `\n\n---\n${about}` : "";
  const link = () => `${PROJECT}/issues/new?${new URLSearchParams({ ...(title && { title }), body: body + rest, labels: kind === "idea" ? "enhancement" : "bug" })}`;
  while (link().length > LONGEST) body = `${body.slice(0, Math.floor(body.length * 0.9)).trimEnd()}…`;
  return link();
}

/** A letter in the person's own mail program, filled in. */
export function mailLink({ kind, text, about = "" }) {
  const words = text.trim();
  const subject = `SwiftSelect: ${kind === "idea" ? "an idea" : "a problem"}`;
  const body = `${words.length > 1600 ? `${words.slice(0, 1600).trimEnd()}…` : words}${about ? `\n\n${about}` : ""}`;
  return `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
