/**
 * The largest pictures of the page in front, in the side panel's Capture tab:
 * a look at what Media holds, and the way there. Only what the page has loaded
 * already is asked for; finding all of them, in full size, is Media's job.
 *
 *   drawPictures(part, tab)   `part`: its section, hidden while there are none
 */
const MOST = 6;

/** Runs on the page. */
function picturesOf() {
  const found = new Map();
  for (const img of document.images) {
    const { width, height, bottom } = img.getBoundingClientRect();
    const url = img.currentSrc;
    if (!/^(?:https?:|data:image)/.test(url) || url.length > 200000 || width < 90 || height < 70 || img.naturalWidth < 120) continue;
    if (width / height > 4 || height / width > 3 || !img.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const near = bottom > 0 && bottom < innerHeight * 2 ? 2 : 1;
    if (!found.has(url)) found.set(url, width * height * near);
  }
  return [...found].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([url]) => url);
}

let turn = 0;
let shown = "";
export async function drawPictures(part, tab) {
  const mine = ++turn;
  const row = part.querySelector(".side-pictures");
  const got = tab ? await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: picturesOf }).catch(() => null) : null;
  if (mine !== turn) return;
  const urls = got?.[0]?.result || [];
  if (urls.join() === shown) return;
  shown = urls.join();
  // A site may refuse its pictures to others: only those that came are put in.
  const came = [];
  await Promise.all(urls.map(async (url, i) => {
    const img = Object.assign(new Image(), { src: url, alt: "", draggable: false });
    if (await img.decode().then(() => true, () => false)) came[i] = img;
  }));
  if (mine !== turn) return void (shown = "");
  const good = came.filter(Boolean).slice(0, MOST);
  part.hidden = good.length < 2;
  row.replaceChildren(...good.map((img) => {
    const b = Object.assign(document.createElement("button"), { type: "button", className: "side-picture", ariaLabel: "Show the images of this page" });
    Object.assign(b.dataset, { go: "media:image", soft: "" });
    b.append(img);
    return b;
  }));
}
