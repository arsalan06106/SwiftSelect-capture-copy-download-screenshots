/** A clip's picture, brought to the page in slices. */
import { sendMessage } from "../shared.js";

export function bytesOf(base64) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

/** A capture of the Gallery, listed here beside the clips, has an id like "g12". */
export const captureOf = (id) => Number(/^g(\d+)$/.exec(id)?.[1]) || 0;

export async function readPicture(id, name = "") {
  const capture = captureOf(id);
  const parts = [];
  let mime = "image/png";
  for (let index = 0, total = 1; index < total; index++) {
    const got = await sendMessage(capture ? { type: "gallery-peek-chunk", id: capture, index } : { type: "clips-chunk", id, index });
    if (!got?.success) throw new Error(got?.error || "This picture is gone");
    ({ total, mime } = got);
    parts.push(bytesOf(got.data));
  }
  const ext = mime.split("/")[1].replace("jpeg", "jpg");
  return new File(parts, `${(name || "picture").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "picture"}.${ext}`, { type: mime });
}
