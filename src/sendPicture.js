/**
 * A picture on its way from a page to the service worker, as message `type`
 * with `meta`. Runtime messages are JSON, so it travels as a data URL, split
 * when it is large enough to threaten the message size limit.
 */
import { sendMessage } from "./shared.js";

const CHUNK_CHARS = 8 * 1024 * 1024;

export const blobToDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export async function sendPicture(type, blob, meta) {
  const dataUrl = await blobToDataUrl(blob);
  const key = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const total = Math.ceil(dataUrl.length / CHUNK_CHARS);
  let resp = null;
  for (let index = 0; index < total; index++) {
    const chunk = dataUrl.slice(index * CHUNK_CHARS, (index + 1) * CHUNK_CHARS);
    resp = await sendMessage({ type, key, index, total, chunk, ...(index === total - 1 && { meta }) });
    if (!resp.success) return resp;
  }
  return resp;
}
