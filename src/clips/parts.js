/** Small things the clipboard's glass is put together from. */
import { bytesOf } from "./read.js";
import { ink } from "../icons/index.js";
import { sendMessage } from "../shared.js";

export const make = (tag, cls = "", html = "") => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (html) el.innerHTML = html;
  return el;
};

export const button = (cls, label, html) => {
  const b = make("button", cls, html);
  b.type = "button";
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
};

/** Everything ever captured, one press from what was copied last. */
export function galleryKey(left = () => {}) {
  const key = button("clip-round clip-gallery", "Open the Gallery", ink("gallery"));
  key.addEventListener("click", async () => {
    await sendMessage({ type: "open-gallery" });
    left();
  });
  return key;
}

/** How long ago, in as few letters as it takes. */
export function ago(at, now = Date.now()) {
  const min = Math.round((now - at) / 60000);
  if (min < 1) return "Now";
  if (min < 60) return `${min} min`;
  if (min < 60 * 24) return `${Math.round(min / 60)} h`;
  const days = Math.round(min / 1440);
  return days === 1 ? "Yesterday" : `${days} days`;
}

/** A small picture, painted: a page's rules cannot block it as an address. */
export async function paint(canvas, dataUrl) {
  const [, mime, data] = /^data:([^;]+);base64,(.*)$/.exec(dataUrl || "") || [];
  if (!data) return;
  const image = await createImageBitmap(new Blob([bytesOf(data)], { type: mime })).catch(() => null);
  if (!image) return;
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d").drawImage(image, 0, 0);
  image.close();
}
