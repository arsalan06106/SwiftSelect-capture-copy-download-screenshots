/** From a capture to the clipboard's shelf. Never throws, never waits long. */
import { sendMessage } from "../shared.js";
import { sendPicture } from "../sendPicture.js";
import { getOutputSettings } from "../capture/utils.js";

/**
 * Something SwiftSelect copied goes on the shelf when the person has it out;
 * something pinned always does, and brings the shelf to the page (`shown`),
 * even a closed one if it was put there by hand (`asked`).
 */
const wanted = async (shown) => canShelve() && (shown || (await getOutputSettings()).clipShelf);

/** Nothing from an incognito window is kept. */
export const canShelve = () => !chrome.extension?.inIncognitoContext;

/** Resolves to its id there, or 0. `replaces` is the entry this one is a better version of. */
export async function shelveText(text, { html = "", shown = false, replaces = 0 } = {}) {
  if (!(await wanted(shown))) return 0;
  return (await sendMessage({ type: "clips-add-text", text, html, shown, replaces }))?.id || 0;
}

export async function shelvePicture(blob, { width = 0, height = 0, scale = 0, name = "", shown = false, asked = false, replaces = 0 } = {}) {
  if (!(await wanted(shown))) return 0;
  try {
    return (await sendPicture("clips-add-picture", blob, { width, height, scale, name, shown, asked, replaces }))?.id || 0;
  } catch (err) {
    console.debug("SwiftSelect: not on the shelf", err);
    return 0;
  }
}
