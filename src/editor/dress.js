/**
 * A picture layer with a design of its own.
 *
 * The Design and Adjust drawers know a document: a frame (backdrop, window,
 * space, corners, shadow, line, size), a turn and filters. A picture layer
 * that is dressed carries the same three, and is drawn as a small document of
 * its own (layerDoc) into its box on the canvas. So every look works on one
 * layer exactly as it does on the whole canvas.
 *
 *   layer.own        { width, height } the picture's real pixels
 *   layer.frame      as doc.frame; absent on a layer nobody dressed
 *   layer.transform  as doc.transform
 *   layer.filters    as doc.filters
 *
 * The layer's box is then the box of the dressed card. When the design
 * changes, the box changes round the picture, which stays where it is and as
 * large as it is.
 */
import { clamp, computeCanvasLayout, DEFAULT_TRANSFORM, getLayerBounds, placeImage, RAW_FRAME } from "./model.js";

/** The card's corners are a share of the picture, a bare layer's are pixels of the canvas. */
const shareOf = (layer, own) => Math.max(200, Math.min(own.width, own.height)) * (Math.abs(layer.width) / own.width || 1);

/** What the drawers show for it before anything was chosen: the picture as it lies there. */
export function frameOfLayer(layer, own = layer.own) {
  if (layer.frame) return layer.frame;
  const radius = own ? clamp(((layer.radius || 0) / shareOf(layer, own)) * 100, 0, 14) : 0;
  return { ...RAW_FRAME, windowTitle: "", radius: Math.round(radius * 2) / 2, shadow: layer.shadow || 0 };
}

export function layerDoc(layer, own = layer.own) {
  return {
    title: layer.name,
    url: "",
    baseImages: [{ assetId: layer.assetId, width: own.width, height: own.height, covers: layer.covers }],
    blankSize: null,
    frame: frameOfLayer(layer, own),
    filters: layer.filters,
    transform: layer.transform || DEFAULT_TRANSFORM,
    layers: [],
  };
}

/** Nothing round the picture: its corners and its shadow are the layer's. */
export const isBare = ({ frame }) => !frame || ((frame.customMode || "preset") === "preset" && frame.bgId === "transparent" && !frame.padding && (frame.aspectRatio || "auto") === "auto");

/** The middle of the picture, seen from the middle of its box, on the canvas. */
function pictureOffset(layer, layout, kx, ky) {
  const c = layout.contentRect;
  const x = (c.x + c.width / 2 - layout.totalWidth / 2) * kx;
  const y = (c.y + c.height / 2 - layout.totalHeight / 2) * ky;
  const a = ((Number(layer.rotation) || 0) * Math.PI) / 180;
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
}

/** Where the picture itself lies: how it is placed, and its middle on the canvas. */
export function pictureInLayer(layer, natural) {
  const b = getLayerBounds(layer);
  const middle = [b.x + b.width / 2, b.y + b.height / 2];
  const turn = Number(layer.rotation) || 0;
  if (!layer.frame || !layer.own) return { place: { ...placeImage(natural.width, natural.height, null, b.width, b.height), rot: turn }, cx: middle[0], cy: middle[1] };
  const layout = computeCanvasLayout(layerDoc(layer));
  const [kx, ky] = [b.width / layout.totalWidth, b.height / layout.totalHeight];
  const [slot] = layout.slots;
  const place = placeImage(natural.width, natural.height, null, slot.width * kx, slot.height * ky, layer.transform);
  const [dx, dy] = pictureOffset(layer, layout, kx, ky);
  return { place: { ...place, rot: place.rot + turn }, cx: middle[0] + dx, cy: middle[1] + dy };
}

/** Change the design of one layer. `own` is its picture's size; `change(layer)` does it. */
export function redress(layer, own, change) {
  const box = getLayerBounds(layer);
  const before = computeCanvasLayout(layer.frame ? layerDoc(layer) : { ...layerDoc(layer, own), frame: RAW_FRAME });
  const [kx, ky] = [box.width / before.totalWidth, box.height / before.totalHeight];
  const [ax, ay] = pictureOffset(layer, before, kx, ky);
  layer.own = { width: own.width, height: own.height };
  layer.frame = { ...frameOfLayer(layer, own) };
  layer.transform = { ...DEFAULT_TRANSFORM, ...layer.transform };
  change(layer);
  const after = computeCanvasLayout(layerDoc(layer));
  const [bx, by] = pictureOffset(layer, after, kx, ky);
  layer.width = Math.max(12, after.totalWidth * kx);
  layer.height = Math.max(12, after.totalHeight * ky);
  layer.x = box.x + box.width / 2 + ax - bx - layer.width / 2;
  layer.y = box.y + box.height / 2 + ay - by - layer.height / 2;
}

/** The corners and shadow of the layer, which on a bare one are its frame's. */
export const edgesOf = (layer) =>
  layer.frame && isBare(layer) ? { radius: Math.round((layer.frame.radius / 100) * shareOf(layer, layer.own)), shadow: layer.frame.shadow } : { radius: layer.radius || 0, shadow: layer.shadow || 0 };

export function setEdge(layer, key, value) {
  if (!layer.frame || !isBare(layer)) layer[key] = value;
  else layer.frame[key] = key === "radius" ? clamp((value / shareOf(layer, layer.own)) * 100, 0, 14) : value;
}
