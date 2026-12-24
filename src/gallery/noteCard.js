/**
 * A small card at the corner of the Gallery, for the two things SwiftSelect
 * has to say by itself, each of them once in its life:
 *
 *   tour     to somebody who has had it since before version 4
 *   review   after a while of real use
 *
 * Once it has been on screen it does not come back, whatever was pressed.
 */
import { bead, icon } from "../pageKit.js";
import { jellyIn, jellyOut } from "../jelly.js";
import { LINKS } from "../links.js";

const DAY = 24 * 60 * 60 * 1000;

/**
 * What to say now, or "".
 *   since      when it was installed, or its first capture, whichever is earlier
 *   captures   how many there are
 *   tourSeen   the practice page has been open
 *   said       { tour, review }: when each was said
 */
export function whichNote({ now, since, captures, tourSeen = false, said = {} }) {
  if (!tourSeen && !said.tour && captures > 0) return "tour";
  if (said.review || captures < 12 || now - since < 5 * DAY) return "";
  return now - (said.tour || 0) > 2 * DAY ? "review" : "";
}

const CARDS = {
  tour: {
    face: bead("tour"),
    title: "There is a lot new in SwiftSelect 4",
    text: "A clipboard on your pages, video, clean copied text, areas you can adjust. Try it in a minute.",
    keys: `<button type="button" class="btn btn-primary" data-note="tour">Take the tour</button>`,
  },
  review: {
    face: `<img class="note-face" src="icons/developer.webp" width="44" height="44" alt="" />`,
    title: "Hello, I build SwiftSelect",
    text: "If it is useful to you, a short review on the Chrome Web Store helps other people find it. I only ask this once.",
    keys: `<button type="button" class="btn btn-primary note-stars" data-note="review"><span aria-hidden="true">${icon("star").repeat(5)}</span>Write a review</button>
      <button type="button" class="btn" data-note="feedback">Send feedback</button>`,
  },
};

/** `on` says what its keys do: { tour, feedback }. */
export async function showNote(captures, on) {
  const { since = Infinity, tourSeen, said = {} } = await chrome.storage.local.get(["since", "tourSeen", "said"]);
  const first = captures.reduce((least, r) => Math.min(least, r.createdAt), Infinity);
  const now = Date.now();
  const which = whichNote({ now, since: Math.min(since, first), captures: captures.length, tourSeen, said });
  if (!which || document.querySelector(".note-card")) return "";
  await chrome.storage.local.set({ said: { ...said, [which]: now } });
  const { face, title, text, keys } = CARDS[which];
  const card = document.createElement("aside");
  card.className = "note-card modal";
  card.setAttribute("aria-label", title);
  card.innerHTML = `${face}<div><b>${title}</b><p>${text}</p><div class="note-keys">${keys}</div></div>
    <button type="button" class="note-close" aria-label="Close">${icon("close")}</button>`;
  const away = () => jellyOut(card, { to: "0.7 0.5", shift: "20px 20px" }).then(() => card.remove());
  card.addEventListener("click", (e) => {
    const key = e.target.closest("button");
    if (!key) return;
    if (key.dataset.note === "review") chrome.tabs.create({ url: LINKS.reviews });
    else on[key.dataset.note]?.();
    away();
  });
  document.body.append(card);
  jellyIn(card, { from: "0.6 0.4", shift: "30px 40px" });
  return which;
}
