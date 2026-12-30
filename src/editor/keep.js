/**
 * Marks that can still be changed after a picture was saved.
 *
 * The Gallery keeps, beside the finished picture, the document and the
 * pictures under the marks. One rule comes first: what was hidden must not
 * be kept underneath. So every mark that hides something is drawn into the
 * picture, for good, before that picture is kept; and so is what lies
 * between the two. The rest (arrows, boxes, text, …) stays loose.
 */
import { RAW_FRAME, computeCanvasLayout, createDocument, deepClone, getLayerBounds, hiddenBy, nextLayerId } from "./model.js";
import { lengthOf, pixelsAt } from "./marks.js";

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
/** What can carry something private of its own when it lies under a cover. */
const CARRIES = new Set(["image", "text", "callout", "pen", "magnify"]);

/** How much of its own box a stroke fills: a ring little, a scribble most. */
function inkShare({ points = [], lineWidth = 7 }) {
  const w = lineWidth || 7;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const area = (Math.max(...xs) - Math.min(...xs) + w) * (Math.max(...ys) - Math.min(...ys) + w);
  return (lengthOf(points) * w) / area;
}

/**
 * Could this mark be there to hide something? Known words are not enough to
 * tell: a scribble over a face or a picture laid over another hides too.
 * When in doubt, yes.
 */
function hides(doc, texts, layer, pictures) {
  if (layer.type === "blur" || hiddenBy(doc, texts, layer)) return true;
  if (layer.type === "pen") return inkShare(layer) > 0.25;
  if (layer.type !== "image") return false;
  const below = doc.layers.slice(0, doc.layers.indexOf(layer)).filter((l) => CARRIES.has(l.type)).map(getLayerBounds);
  return [...pictures, ...below].some((b) => overlap(b, getLayerBounds(layer)));
}

/**
 * What has to be drawn into the picture: { layers, all }. `all` says that
 * the pictures below must become one, with these layers in it.
 */
export function toFlatten(doc, texts) {
  const pictures = computeCanvasLayout(doc).slots;
  const hiding = new Set(doc.layers.filter((l) => l.visible && hides(doc, texts, l, pictures)));
  const under = doc.layers.filter((l, i) => {
    if (hiding.has(l) || !CARRIES.has(l.type)) return false;
    const box = getLayerBounds(l);
    return doc.layers.slice(i + 1).some((cover) => hiding.has(cover) && [box, l.from].some((b) => b && overlap(b, getLayerBounds(cover))));
  });
  const layers = doc.layers.filter((l) => hiding.has(l) || under.includes(l));
  const cut = doc.baseImages.some((i) => i.covers?.length || (i.crop && (i.crop.x || i.crop.y || i.crop.width < i.width || i.crop.height < i.height)));
  return { layers, all: layers.length > 0 || cut };
}

/** Is there anything here that a finished picture alone would lose? */
export const worthKeeping = (doc) => doc.layers.length > 0 || doc.baseImages.length > 1 || (doc.frame.padding || 0) > 0 || (doc.frame.windowStyle || "none") !== "none";

/**
 * The document and its pictures as the Gallery keeps them, or null.
 *   blobs    assetId → the picture's own file
 *   draw     (doc) → Blob: the document drawn without a selection
 */
export async function makeMarks({ doc: open, texts, blobs, draw }) {
  if (!worthKeeping(open)) return null;
  const doc = deepClone(open);
  doc.id = nextLayerId("marks");
  doc.selectedLayerId = null;
  const pictures = {};
  const own = (assetId, blob) => {
    pictures[assetId] = blob;
    return blob;
  };

  const { layers, all } = toFlatten(doc, texts);
  if (all) {
    const { contentRect: c } = computeCanvasLayout(doc);
    const { ratio, scale } = pixelsAt(doc, computeCanvasLayout(doc), c.x + c.width / 2, c.y + c.height / 2);
    const move = (l) => ({ ...l, x: l.x - c.x, y: l.y - c.y, ...(l.points && { points: l.points.map((p) => ({ ...p, x: p.x - c.x, y: p.y - c.y })) }), ...(l.from && { from: { ...l.from, x: l.from.x - c.x, y: l.from.y - c.y } }) });
    const { stitchLayout, stitchGap, stitchDivider } = doc.frame;
    const flat = { ...doc, frame: { ...RAW_FRAME, stitchLayout, stitchGap, stitchDivider }, filters: undefined, layers: layers.map(move) };
    const assetId = nextLayerId("asset");
    own(assetId, await draw(flat));
    doc.layers = doc.layers.filter((l) => !layers.includes(l));
    doc.baseImages = [{ assetId, name: doc.baseImages[0]?.name || doc.title, width: c.width, height: c.height, scale: scale ? scale / ratio : 0 }];
    doc.blankSize = null;
    doc.transform = undefined;
  } else {
    for (const image of doc.baseImages) own(image.assetId, blobs.get(image.assetId));
  }
  for (const layer of doc.layers) {
    if (layer.type !== "image") continue;
    if (!layer.covers?.length) {
      own(layer.assetId, blobs.get(layer.assetId));
      continue;
    }
    const { width, height } = await sizeOf(blobs.get(layer.assetId));
    const one = { ...createDocument({ rawFrame: true }), baseImages: [{ assetId: layer.assetId, name: layer.name, width, height, covers: layer.covers }] };
    layer.assetId = nextLayerId("asset");
    delete layer.covers;
    own(layer.assetId, await draw(one));
  }
  if (Object.values(pictures).some((b) => !(b instanceof Blob))) return null;
  return { doc: JSON.parse(JSON.stringify(doc)), pictures };
}

async function sizeOf(blob) {
  const image = await createImageBitmap(blob);
  const { width, height } = image;
  image.close();
  return { width, height };
}

/**
 * The words of a saved picture, given back to the pictures of its document:
 * assetId → { width, height, words }. Turned pictures go without.
 */
export function wordsForPictures(doc, text) {
  const out = new Map();
  const { rotation, flipH, flipV } = doc.transform || {};
  const layout = computeCanvasLayout(doc);
  if (!text?.words?.length || rotation || flipH || flipV || text.width !== layout.totalWidth) return out;
  for (const slot of layout.slots) {
    if (slot.cover) continue;
    const { width, height } = doc.baseImages[slot.index];
    const k = width / slot.width;
    const words = text.words
      .filter((w) => w.x >= slot.x - 1 && w.y >= slot.y - 1 && w.x + w.width <= slot.x + slot.width + 1 && w.y + w.height <= slot.y + slot.height + 1)
      .map((w) => ({ ...w, x: (w.x - slot.x) * k, y: (w.y - slot.y) * k, width: w.width * k, height: w.height * k }));
    if (words.length) out.set(slot.assetId, { width, height, words });
  }
  return out;
}

// ─── Reading them back ───────────────────────────────────────────────

const num = (v, fallback = 0) => (Number.isFinite(v) && Math.abs(v) < 1e6 ? v : fallback);
const str = (v, most = 300) => (typeof v === "string" ? v.slice(0, most) : "");
const colour = (v, fallback = "#FF3333") => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : fallback);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const box = (b) => ({ x: num(b?.x), y: num(b?.y), width: Math.max(1, num(b?.width, 1)), height: Math.max(1, num(b?.height, 1)) });
const KINDS = {
  image: "box", rect: "box", ellipse: "box", blur: "box", spotlight: "box", magnify: "box",
  arrow: "line", measure: "line", pen: "points", highlighter: "points", counter: "spot", text: "spot", callout: "spot",
};

/** A flat object as far as its values are plain and of the kind known here. */
const plain = (from, like) => {
  const out = { ...like };
  for (const key of Object.keys(like)) {
    const v = from?.[key];
    if (typeof v === typeof like[key] && (typeof v !== "number" || Number.isFinite(v))) out[key] = typeof v === "string" ? v.slice(0, 300) : v;
  }
  return out;
};

/**
 * A kept document, checked: it may come from a backup that anyone could
 * have edited. Every layer gets a new id; what is not known is left out.
 * `has(assetId)` says whether a picture is there. Null when nothing is left.
 */
export function readMarks(kept, has) {
  const fresh = createDocument({ rawFrame: true, title: str(kept?.title) || "Capture", url: str(kept?.url, 2000) });
  const doc = { ...fresh, stepCounter: Math.max(1, Math.round(num(kept?.stepCounter, 1))) };
  doc.frame = plain(kept?.frame, { ...fresh.frame, lookId: "" });
  doc.frame.customColor = colour(doc.frame.customColor, "#3b82f6");
  doc.frame.customColor2 = colour(doc.frame.customColor2, "#8b5cf6");
  doc.filters = plain(kept?.filters, fresh.filters);
  doc.transform = plain(kept?.transform, fresh.transform);
  if (kept?.blankSize) doc.blankSize = { width: Math.max(1, num(kept.blankSize.width, 1440)), height: Math.max(1, num(kept.blankSize.height, 900)) };
  doc.baseImages = (Array.isArray(kept?.baseImages) ? kept.baseImages : [])
    .filter((i) => has(i?.assetId))
    .map((i) => ({ assetId: i.assetId, name: str(i.name), width: Math.max(1, num(i.width, 1)), height: Math.max(1, num(i.height, 1)), scale: Math.max(0, num(i.scale)), ...(i.filters && { filters: plain(i.filters, fresh.filters) }) }));
  if (!doc.baseImages.length && !doc.blankSize) return null;

  for (const l of Array.isArray(kept.layers) ? kept.layers : []) {
    const kind = Object.hasOwn(KINDS, l?.type) && KINDS[l.type];
    if (!kind || (l.type === "image" && !has(l.assetId))) continue;
    const layer = {
      id: nextLayerId(l.type),
      type: l.type,
      name: str(l.name, 120),
      visible: l.visible !== false,
      locked: !!l.locked,
      opacity: Math.max(0.05, Math.min(1, num(l.opacity, 1))),
      blendMode: oneOf(l.blendMode, ["source-over", "multiply", "screen"], "source-over"),
      rotation: num(l.rotation),
      color: colour(l.color),
      lineWidth: Math.max(1, Math.min(200, num(l.lineWidth, 7))),
      fill: !!l.fill,
      dash: oneOf(l.dash, ["solid", "dashed", "dotted"], "solid"),
      ...(l.fromTemplate && { fromTemplate: true }),
    };
    if (kind === "box") Object.assign(layer, box(l));
    if (kind === "line") for (const k of ["x1", "y1", "x2", "y2"]) layer[k] = num(l[k]);
    if (kind === "spot") Object.assign(layer, { x: num(l.x), y: num(l.y) });
    if (kind === "points") {
      layer.points = (Array.isArray(l.points) ? l.points : []).slice(0, 20000).map((p) => ({ x: num(p?.x), y: num(p?.y), p: num(p?.p, 1) }));
      layer.pressure = !!l.pressure;
      if (layer.points.length < 2) continue;
    }
    if (l.type === "arrow") Object.assign(layer, { head: oneOf(l.head, ["end", "both", "none"], "end"), bend: Math.max(-1, Math.min(1, num(l.bend))) });
    if (l.type === "measure") layer.k = Math.max(0.5, num(l.k, 1));
    if (l.type === "magnify") layer.from = box(l.from);
    if (l.type === "counter") Object.assign(layer, { number: Math.round(num(l.number, 1)), radius: Math.max(4, num(l.radius, 18)) });
    if (l.type === "image") Object.assign(layer, { assetId: l.assetId, radius: num(l.radius), shadow: num(l.shadow), filters: plain(l.filters, fresh.filters) });
    if (l.type === "image" && l.frame && l.own) {
      const { width, height } = box(l.own);
      layer.own = { width, height };
      layer.frame = plain(l.frame, { ...fresh.frame, windowTitle: "", lookId: "" });
      layer.frame.customColor = colour(layer.frame.customColor, "#3b82f6");
      layer.frame.customColor2 = colour(layer.frame.customColor2, "#8b5cf6");
      layer.transform = plain(l.transform, fresh.transform);
    }
    if (l.lift) layer.lift = Math.max(0, Math.min(100, num(l.lift)));
    if (l.type === "text" || l.type === "callout") {
      Object.assign(layer, { text: str(l.text, 5000), fontSize: Math.max(6, num(l.fontSize, 28)), font: oneOf(l.font, ["sans", "serif", "mono", "hand"], "sans"), bold: l.bold !== false, italic: !!l.italic, align: oneOf(l.align, ["left", "center"], "left") });
    }
    if (l.type === "rect" && Number.isFinite(l.radius)) layer.radius = l.radius;
    doc.layers.push(layer);
  }
  return doc;
}
