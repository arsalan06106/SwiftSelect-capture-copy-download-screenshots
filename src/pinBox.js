/**
 * The arithmetic of a pin's box, without a page. A box is { x, y, width,
 * height } in CSS pixels; a picture and the room are { width, height }.
 */

export const SMALLEST = 96;
const EDGE = 16;
/** Taller than this many times its width, and a picture is scrolled instead of shrunk. */
const LONG = 2.5;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Where a new pin goes: in the top right, as large as it was if there is room, each a step off the last. */
export function placePin(picture, room, count = 0) {
  const ratio = picture.height / picture.width;
  const most = { width: Math.max(SMALLEST, room.width * 0.45), height: Math.max(SMALLEST, room.height * 0.6) };
  let width = Math.min(picture.width, most.width);
  if (ratio <= LONG) width = Math.min(width, most.height / ratio);
  width = Math.round(Math.max(SMALLEST, width));
  const height = Math.round(clamp(width * ratio, Math.min(24, picture.height), most.height));
  const step = (count % 6) * 28;
  return keepInside({ x: room.width - width - EDGE - step, y: EDGE + step, width, height }, room);
}

/** Pulled by its corner to { width, height }: the picture keeps its shape, a long one may be cut lower or higher. */
export function sizePin(box, picture, to, room) {
  const ratio = picture.height / picture.width;
  const most = Math.max(SMALLEST, room.width - EDGE);
  if (ratio > LONG) {
    const width = Math.round(clamp(to.width, SMALLEST, most));
    return { ...box, width, height: Math.round(clamp(to.height, SMALLEST, Math.min(width * ratio, Math.max(SMALLEST, room.height - EDGE)))) };
  }
  const width = Math.round(clamp(Math.max(to.width, to.height / ratio), SMALLEST, Math.min(most, Math.max(SMALLEST, (room.height - EDGE) / ratio))));
  return { ...box, width, height: Math.max(1, Math.round(width * ratio)) };
}

/** Never lost: at least a hand's width of it stays in the window. */
export function keepInside(box, room) {
  const hold = (size) => Math.min(size, 60);
  return {
    ...box,
    x: clamp(box.x, hold(box.width) - box.width, room.width - hold(box.width)),
    y: clamp(box.y, 0, Math.max(0, room.height - hold(box.height))),
  };
}
