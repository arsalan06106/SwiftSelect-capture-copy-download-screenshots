/** Something on the clipboard, wanted on the page, in the Studio or in the text window. */
import { captureOf, readPicture } from "./read.js";
import { sendMessage } from "../shared.js";
import { pinPicture } from "../pin.js";
import { openAnnotationEditor, readKept } from "../capture/annotate.js";
import { showText } from "../capture/textView.js";

export async function useClip({ id, into, name, scale, text }) {
  if (into === "text") {
    sendMessage({ type: "clips-used", id });
    showText({ text, title: "From the clipboard" });
    return { success: true };
  }
  const file = await readPicture(id, name);
  sendMessage({ type: "clips-used", id });
  if (into === "annotate") return openAnnotationEditor(file, { title: name, scale, ...(captureOf(id) && (await readKept(captureOf(id)))) });
  return { success: await pinPicture(file, { scale, name, shelve: false }) };
}
