/**
 * A ZIP of Blobs, written and read without holding the files in memory: the
 * archive is a Blob that points at the pictures where they already are, and
 * reading hands back slices of the file. Pictures are compressed already,
 * so they are stored as they are. Zip64 is used once it is needed.
 */
import { crc32 } from "../converter/rules.js";

const BIG = 0xffffffff;
const MANY = 0xffff;
const enc = new TextEncoder();

/** Little-endian numbers in a row: bytes([size, value], …). */
function bytes(...fields) {
  const out = new DataView(new ArrayBuffer(fields.reduce((n, [size]) => n + size, 0)));
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) out.setUint16(at, value, true);
    else if (size === 4) out.setUint32(at, value, true);
    else out.setBigUint64(at, BigInt(value), true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

/**
 * entries: [{ name, blob, date }]. `onStep(done, of)` is called per entry.
 * `limits` are where Zip64 begins; only the tests lower them.
 */
export async function writeZip(entries, onStep = () => {}, { big = BIG, many = MANY } = {}) {
  const files = [];
  const central = [];
  let offset = 0;
  let listed = 0;
  for (const [i, { name, blob, date = new Date() }] of entries.entries()) {
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const label = enc.encode(name);
    const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
    const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    // Version, names in UTF-8, stored, when, what and how long.
    const about = [[2, 45], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc], [4, blob.size], [4, blob.size], [2, label.length]];
    files.push(bytes([4, 0x04034b50], ...about, [2, 0]), label, blob);
    const far = offset >= big;
    const extra = far ? bytes([2, 1], [2, 8], [8, offset]) : new Uint8Array();
    const row = bytes([4, 0x02014b50], [2, 45], ...about, [2, extra.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, far ? BIG : offset]);
    central.push(row, label, extra);
    listed += row.length + label.length + extra.length;
    offset += 30 + label.length + blob.size;
    onStep(i + 1, entries.length);
  }
  const n = entries.length;
  const wide = n >= many || offset >= big || listed >= big;
  const end = [];
  if (wide) {
    end.push(bytes([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, n], [8, n], [8, listed], [8, offset]));
    end.push(bytes([4, 0x07064b50], [4, 0], [8, offset + listed], [4, 1]));
  }
  end.push(bytes([4, 0x06054b50], [2, 0], [2, 0], [2, wide ? MANY : n], [2, wide ? MANY : n], [4, wide ? BIG : listed], [4, wide ? BIG : offset], [2, 0]));
  return new Blob([...files, ...central, ...end], { type: "application/zip" });
}

const view = async (blob, from, to) => new DataView(await blob.slice(from, to).arrayBuffer());

/**
 * Read an archive: a Map of name → () => Promise<Blob>. Also reads ones that
 * were unpacked and zipped again by another program, compressed or not.
 */
export async function readZip(file) {
  const tail = Math.min(file.size, 65557);
  const end = await view(file, file.size - tail);
  let at = tail - 22;
  while (at >= 0 && end.getUint32(at, true) !== 0x06054b50) at--;
  if (at < 0) throw new Error("not a ZIP file");
  let count = end.getUint16(at + 10, true);
  let size = end.getUint32(at + 12, true);
  let start = end.getUint32(at + 16, true);
  if (at >= 20 && end.getUint32(at - 20, true) === 0x07064b50) {
    const where = Number(end.getBigUint64(at - 12, true));
    const wide = await view(file, where, where + 56);
    if (wide.byteLength < 56 || wide.getUint32(0, true) !== 0x06064b50) throw new Error("the ZIP file is damaged");
    count = Number(wide.getBigUint64(32, true));
    size = Number(wide.getBigUint64(40, true));
    start = Number(wide.getBigUint64(48, true));
  }
  const list = await view(file, start, start + size);
  const dec = new TextDecoder();
  const files = new Map();
  let p = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > list.byteLength || list.getUint32(p, true) !== 0x02014b50) throw new Error("the ZIP file is damaged");
    const method = list.getUint16(p + 10, true);
    const crc = list.getUint32(p + 16, true);
    let packed = list.getUint32(p + 20, true);
    let full = list.getUint32(p + 24, true);
    const nameLength = list.getUint16(p + 28, true);
    const extraLength = list.getUint16(p + 30, true);
    let offset = list.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(list.buffer, p + 46, nameLength));
    // Numbers that did not fit stand in the Zip64 field, in this order.
    for (let e = p + 46 + nameLength, stop = e + extraLength; e + 4 <= stop; e += 4 + list.getUint16(e + 2, true)) {
      if (list.getUint16(e, true) !== 1) continue;
      let q = e + 4;
      const next = () => Number(list.getBigUint64((q += 8) - 8, true));
      if (full === BIG) full = next();
      if (packed === BIG) packed = next();
      if (offset === BIG) offset = next();
    }
    p += 46 + nameLength + extraLength + list.getUint16(p + 32, true);
    if (name.endsWith("/")) continue;
    files.set(name, async () => {
      const head = await view(file, offset, offset + 30);
      if (head.byteLength < 30 || head.getUint32(0, true) !== 0x04034b50) throw new Error(`${name} is damaged`);
      const from = offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
      let blob = file.slice(from, from + packed);
      if (method === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
      else if (method !== 0) throw new Error(`${name} is packed in a way SwiftSelect cannot read`);
      if (blob.size !== full || crc32(new Uint8Array(await blob.arrayBuffer())) !== crc) throw new Error(`${name} is damaged`);
      return blob;
    });
  }
  return files;
}
