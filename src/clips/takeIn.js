/**
 * What was dropped or pasted onto the clipboard goes on it: pictures and
 * texts, whatever they came as. Resolves to { ok, why }.
 */
import { kindOfFile, LARGEST_TEXT_FILE } from "./rules.js";
import { sendPicture } from "../sendPicture.js";
import { sendMessage } from "../shared.js";
import { tidyHtml } from "../rich/form.js";

const said = (got) => (got?.success ? { ok: true } : { ok: false, why: got?.private ? "Looks like a password" : "Could not take it" });
const none = { ok: false, why: "Only pictures and text" };

/** `what` is what readDrop() read (catch.js). */
export async function takeIn({ files, text, html, address, picture }) {
  const kinds = files.map((f) => [kindOfFile(f), f]).filter(([kind]) => kind);
  let last = none;
  // The first one comes last, and so lies on top.
  for (const [kind, file] of kinds.reverse()) {
    if (kind === "picture") last = said(await sendPicture("clips-add-picture", file, { name: file.name.replace(/\.\w+$/, "").replace(/^image$/, ""), copied: true }).catch(() => null));
    else if (file.size > LARGEST_TEXT_FILE) last = { ok: false, why: "It is too long" };
    else last = said(await sendMessage({ type: "clips-add-text", text: await file.text() }));
  }
  if (files.length) return last;
  if (picture) {
    // Only the page itself can read what it made up (blob:).
    const made = picture.url.startsWith("blob:") ? await fetch(picture.url).then((r) => r.blob(), () => null) : null;
    const got = made ? await sendPicture("clips-add-picture", made, { name: picture.name, copied: true }) : await sendMessage({ type: "clips-from", url: URL.parse(picture.url, document.baseURI)?.href || address, name: picture.name });
    if (got?.success || !address) return said(got);
  }
  const words = text.trim() ? text : address;
  if (!words.trim()) return none;
  return said(await sendMessage({ type: "clips-add-text", text: words, html: tidyHtml(html, document.baseURI) }));
}
