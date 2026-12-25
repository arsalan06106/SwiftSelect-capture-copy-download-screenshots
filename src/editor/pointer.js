/**
 * What the pointer does on the canvas: draw, choose, move, pull.
 */
import {
  addLayer,
  applyHandleDrag,
  clamp,
  computeCanvasLayout,
  deepClone,
  findLayer,
  hitTestHandle,
  hitTestLayers,
  moveLayerBy,
  nextLayerId,
  partAt,
} from "./model.js";
import { placeLens } from "./marks.js";
import { seenBox, snapBox, snapLines, snapPoint } from "./snap.js";
import { studio } from "./state.js";
import { cursor } from "../cursors.js";
import { getToolCursor, hasWorkspaceContent } from "./base.js";
import { commit, updateHistoryUI } from "./content.js";
import { applyCrop, hitTestCrop, syncCropBar } from "./crop.js";
import { edgeNear, fitTextLine, fitWidth, sampleHighlighterBlend } from "./highlight.js";
import { closePopovers, syncLayersPane } from "./panels.js";
import { currentScale, renderCanvas } from "./stage.js";
import { adoptSelectedStyle, selectTool } from "./style.js";
import { spawnInlineTextInput } from "./typing.js";

function constrainPoint(x1, y1, x2, y2, kind) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (kind === "line") {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.max(10, Math.round(Math.hypot(dx, dy) / 10) * 10);
    return { x: Math.round(x1 + Math.cos(angle) * len), y: Math.round(y1 + Math.sin(angle) * len) };
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: x1 + (dx < 0 ? -side : side), y: y1 + (dy < 0 ? -side : side) };
}

// ─── Lining up ───────────────────────────────────────────────────────────

/** Ctrl held: the mark goes exactly where the pointer is. */
const isFreehand = (e) => e.ctrlKey || e.metaKey;
const snapReach = () => 6 / Math.max(0.2, currentScale());
const linesFor = (id) => snapLines(studio.doc, studio.lastLayout || computeCanvasLayout(studio.doc), id);

/**
 * May this mark catch on others while it is drawn or pulled? Not a blur:
 * being pulled a few pixels inwards could leave a letter in sight.
 */
const catches = (type) => ["rect", "ellipse", "spotlight", "image"].includes(type);

/** Both ends of a measuring line: level or upright when nearly so, on the picture's edges. */
function measureEnds(a, b, e) {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (isFreehand(e)) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  const axis = dy <= dx * 0.2 || (e.shiftKey && dx >= dy) ? "x" : dx <= dy * 0.2 || e.shiftKey ? "y" : "";
  if (!axis) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  const reach = snapReach();
  if (axis === "x") return { x1: edgeNear(a.x, a.y, "x", reach), y1: a.y, x2: edgeNear(b.x, a.y, "x", reach), y2: a.y };
  return { x1: a.x, y1: edgeNear(a.x, a.y, "y", reach), x2: a.x, y2: edgeNear(a.x, b.y, "y", reach) };
}

export function cancelPendingHighlight() {
  if (!studio.hlPending) return false;
  studio.hlPending = false;
  studio.draftLayer = null;
  renderCanvas();
  return true;
}

// ─── Canvas Pointer Handlers ─────────────────────────────────────────────

function clientToCanvas(e) {
  const rect = studio.canvasEl.getBoundingClientRect();
  return {
    x: Math.round((e.clientX - rect.left) * (studio.canvasEl.width / Math.max(1, rect.width))),
    y: Math.round((e.clientY - rect.top) * (studio.canvasEl.height / Math.max(1, rect.height))),
  };
}

function startMove(layer, pt) {
  studio.canvasEl.style.cursor = cursor("grabbing");
  studio.pointerState = {
    kind: "move",
    layerId: layer.id,
    part: partAt(layer, pt.x, pt.y),
    start: pt,
    box: seenBox(layer),
    done: { x: 0, y: 0 },
    lines: linesFor(layer.id),
    moved: false,
  };
}

export function onCanvasPointerDown(e) {
  if (e.button !== 0 || !hasWorkspaceContent()) return;
  if (studio.hide?.isOpen) {
    // The list stays while its marks are chosen on the picture.
    const at = clientToCanvas(e);
    if (studio.hide.click(at.x, at.y, 4 / Math.max(0.2, currentScale()))) return;
  }
  closePopovers();
  if (studio.textInputOverlay) {
    studio.textInputOverlay.blur();
    return;
  }

  const pt = clientToCanvas(e);
  const inv = 1 / Math.max(0.2, currentScale());

  // Second click of click-to-click highlighter
  if (studio.hlPending && studio.draftLayer) {
    const pts = studio.draftLayer.points;
    const end = pts[pts.length - 1];
    if (Math.hypot(end.x - pts[0].x, end.y - pts[0].y) < 4) {
      cancelPendingHighlight();
    } else {
      const finished = { ...studio.draftLayer };
      delete finished._raw;
      delete finished._free;
      delete finished._userLw;
      delete finished._cy;
      delete finished._sy;
      studio.draftLayer = null;
      studio.hlPending = false;
      addLayer(studio.doc, finished);
      studio.doc.selectedLayerId = null;
      // Every new shape is its own undo step (no coalescing key).
      commit();
    }
    return;
  }

  // Crop mode
  if (studio.currentTool === "crop" && studio.cropRect) {
    const action = hitTestCrop(pt.x, pt.y);
    if (action) {
      studio.pointerState = { kind: "crop", mode: action, start: pt, orig: { ...studio.cropRect } };
    } else {
      studio.cropRect = { x: pt.x, y: pt.y, width: 0, height: 0 };
      studio.pointerState = { kind: "crop", mode: "crop-new", start: pt, orig: { ...studio.cropRect } };
    }
    studio.canvasEl.setPointerCapture(e.pointerId);
    return;
  }

  // Handles on selected layer
  const selected = studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
  const isFree = studio.currentTool === "pen" || studio.currentTool === "highlighter";
  if (selected && !selected.locked && !isFree) {
    const h = hitTestHandle(selected, pt.x, pt.y, 14 * inv);
    if (h) {
      studio.pointerState = {
        kind: "resize",
        layerId: selected.id,
        handleId: h.id,
        start: pt,
        orig: deepClone(selected),
        lines: linesFor(selected.id),
        moved: false,
      };
      studio.canvasEl.setPointerCapture(e.pointerId);
      return;
    }
  }

  const hit = hitTestLayers(studio.doc, pt.x, pt.y, 12 * inv);

  if (studio.currentTool === "select") {
    studio.doc.selectedLayerId = hit ? hit.id : null;
    if (hit) adoptSelectedStyle(hit);
    renderCanvas();
    updateHistoryUI();
    syncLayersPane();
    if (hit && !hit.locked) {
      startMove(hit, pt);
      studio.canvasEl.setPointerCapture(e.pointerId);
    }
    return;
  }

  // If drawing tool armed and user grabs the currently selected non-freehand layer, allow moving it directly
  if (hit && hit.id === studio.doc.selectedLayerId && !isFree && !hit.locked) {
    startMove(hit, pt);
    studio.canvasEl.setPointerCapture(e.pointerId);
    return;
  }

  studio.doc.selectedLayerId = null;

  // Click-place tools
  if (studio.currentTool === "counter") {
    const baseDim = studio.lastLayout?.baseDim || 1000;
    const radius = Math.max(15, Math.round((11 + studio.currentLineWidth) * Math.max(1, baseDim / 1100)));
    addLayer(studio.doc, {
      type: "counter",
      x: pt.x,
      y: pt.y,
      radius,
      lineWidth: studio.currentLineWidth,
      color: studio.currentColor,
      number: studio.doc.stepCounter,
      opacity: studio.currentOpacity,
    });
    commit("counter");
    return;
  }

  if (studio.currentTool === "text" || studio.currentTool === "callout") {
    spawnInlineTextInput(pt.x, pt.y);
    return;
  }

  // Drag-draw tools
  if (studio.currentTool === "pen") {
    studio.draftLayer = {
      id: nextLayerId("pen"),
      type: "pen",
      visible: true,
      locked: false,
      color: studio.currentColor,
      lineWidth: studio.currentLineWidth,
      opacity: studio.currentOpacity,
      blendMode: "source-over",
      pressure: studio.currentDash === "solid",
      dash: studio.currentDash,
      points: [{ x: pt.x, y: pt.y, p: 1 }],
    };
  } else if (studio.currentTool === "highlighter") {
    const blend = sampleHighlighterBlend(pt.x, pt.y);
    const fit = e.altKey ? null : fitTextLine(pt.x, pt.y);
    const cy = fit ? fit.cy : pt.y;
    studio.draftLayer = {
      id: nextLayerId("highlighter"),
      type: "highlighter",
      visible: true,
      locked: false,
      color: studio.currentColor,
      lineWidth: fit ? fitWidth(fit.h) : studio.currentLineWidth,
      opacity: studio.currentOpacity,
      blendMode: blend,
      points: [{ x: pt.x, y: cy }],
      _raw: [{ x: pt.x, y: pt.y }],
      _free: !!e.altKey,
      _userLw: studio.currentLineWidth,
      _cy: cy,
      _sy: pt.y,
    };
  } else if (studio.currentTool === "measure") {
    studio.draftLayer = {
      id: nextLayerId("measure"),
      type: "measure",
      visible: true,
      locked: false,
      color: studio.currentColor,
      lineWidth: studio.currentLineWidth,
      opacity: studio.currentOpacity,
      k: Math.max(1, (studio.lastLayout?.baseDim || 1000) / 1100),
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    };
  } else if (studio.currentTool === "arrow") {
    studio.draftLayer = {
      id: nextLayerId("arrow"),
      type: "arrow",
      visible: true,
      locked: false,
      color: studio.currentColor,
      lineWidth: studio.currentLineWidth,
      opacity: studio.currentOpacity,
      dash: studio.currentDash,
      head: studio.currentHead,
      x1: pt.x,
      y1: pt.y,
      x2: pt.x,
      y2: pt.y,
    };
  } else {
    studio.draftLayer = {
      id: nextLayerId(studio.currentTool),
      // What to magnify is drawn as a frame; the lens appears on letting go.
      type: studio.currentTool === "magnify" ? (studio.fillEnabled ? "ellipse" : "rect") : studio.currentTool,
      visible: true,
      locked: false,
      color: studio.currentTool === "spotlight" ? "#ffffff" : studio.currentColor,
      lineWidth: studio.currentLineWidth,
      opacity: studio.currentTool === "blur" ? 1 : studio.currentOpacity,
      fill: studio.currentTool !== "magnify" && studio.fillEnabled,
      dash: studio.currentTool === "magnify" ? "solid" : studio.currentDash,
      x: pt.x,
      y: pt.y,
      width: 0,
      height: 0,
    };
  }
  studio.pointerState = { kind: "draw", start: pt, startTime: Date.now(), tool: studio.currentTool, lines: linesFor("") };
  if (catches(studio.draftLayer.type) && studio.currentTool !== "magnify" && !isFreehand(e)) {
    // The first corner catches too, before anything is drawn from it.
    const to = snapPoint(pt, studio.pointerState.lines, snapReach());
    studio.pointerState.start = { x: to.x, y: to.y };
  }
  studio.canvasEl.setPointerCapture(e.pointerId);
  renderCanvas();
}

export function onCanvasPointerMove(e) {
  if (!studio.root || !hasWorkspaceContent() || !studio.canvasEl) return;
  const pt = clientToCanvas(e);
  const inv = 1 / Math.max(0.2, currentScale());

  if (!studio.pointerState) {
    // Click-to-click highlight preview
    if (studio.hlPending && studio.draftLayer) {
      const start = studio.draftLayer.points[0];
      const tol = Math.max(12, studio.draftLayer.lineWidth * 0.8);
      let end;
      if (e.shiftKey) end = constrainPoint(start.x, start.y, pt.x, pt.y, "line");
      else if (!e.altKey && Math.abs(pt.y - studio.draftLayer._sy) <= tol) end = { x: pt.x, y: start.y };
      else end = { x: pt.x, y: pt.y };
      studio.draftLayer.points = [start, end];
      renderCanvas();
      return;
    }

    if (studio.hide?.isOpen) {
      studio.canvasEl.style.cursor = studio.hide.over(pt.x, pt.y) ? "pointer" : cursor("arrow");
      return;
    }

    if (e.target !== studio.canvasEl) {
      if (studio.hoverLayerId) {
        studio.hoverLayerId = null;
        renderCanvas();
      }
      return;
    }

    if (studio.currentTool === "crop") {
      const act = hitTestCrop(pt.x, pt.y);
      const map = {
        "crop-tl": "nwse-resize",
        "crop-br": "nwse-resize",
        "crop-tr": "nesw-resize",
        "crop-bl": "nesw-resize",
        "crop-t": "ns-resize",
        "crop-b": "ns-resize",
        "crop-l": "ew-resize",
        "crop-r": "ew-resize",
        "crop-move": "move",
      };
      studio.canvasEl.style.cursor = map[act] ? cursor(map[act]) : getToolCursor("crop");
      return;
    }

    if (studio.currentTool === "select") {
      const sel = studio.doc.selectedLayerId ? findLayer(studio.doc, studio.doc.selectedLayerId) : null;
      const h = sel && !sel.locked ? hitTestHandle(sel, pt.x, pt.y, 14 * inv) : null;
      if (h) {
        studio.canvasEl.style.cursor = cursor(h.cursor);
        if (studio.hoverLayerId) {
          studio.hoverLayerId = null;
          renderCanvas();
        }
      } else {
        const hit = hitTestLayers(studio.doc, pt.x, pt.y, 12 * inv);
        studio.canvasEl.style.cursor = cursor(hit ? "move" : "arrow");
        const nextHover = hit && hit.id !== studio.doc.selectedLayerId ? hit.id : null;
        if (nextHover !== studio.hoverLayerId) {
          studio.hoverLayerId = nextHover;
          renderCanvas();
        }
      }
    } else {
      studio.canvasEl.style.cursor = getToolCursor(studio.currentTool);
    }
    return;
  }

  // Active crop drag
  if (studio.pointerState.kind === "crop" && studio.cropRect) {
    const cw = studio.canvasEl.width;
    const ch = studio.canvasEl.height;
    const dx = pt.x - studio.pointerState.start.x;
    const dy = pt.y - studio.pointerState.start.y;
    const o = studio.pointerState.orig;
    const minSize = 20;

    if (studio.pointerState.mode === "crop-move") {
      studio.cropRect = {
        x: clamp(o.x + dx, 0, cw - o.width),
        y: clamp(o.y + dy, 0, ch - o.height),
        width: o.width,
        height: o.height,
      };
    } else if (studio.pointerState.mode === "crop-new") {
      let x = clamp(Math.min(studio.pointerState.start.x, pt.x), 0, cw);
      let y = clamp(Math.min(studio.pointerState.start.y, pt.y), 0, ch);
      let w = Math.max(minSize, Math.min(cw - x, Math.abs(pt.x - studio.pointerState.start.x)));
      let h = Math.max(minSize, Math.min(ch - y, Math.abs(pt.y - studio.pointerState.start.y)));
      if (studio.cropAspectRatio) {
        h = Math.max(minSize, Math.round(w / studio.cropAspectRatio));
        if (y + h > ch) {
          h = ch - y;
          w = Math.round(h * studio.cropAspectRatio);
        }
      }
      studio.cropRect = { x, y, width: w, height: h };
    } else {
      let l = o.x;
      let t = o.y;
      let r = o.x + o.width;
      let b = o.y + o.height;
      const m = studio.pointerState.mode;
      const sides = m.slice("crop-".length); // "crop" has an r of its own
      if (sides.includes("l")) l = clamp(o.x + dx, 0, r - minSize);
      if (sides.includes("r")) r = clamp(o.x + o.width + dx, l + minSize, cw);
      if (sides.includes("t")) t = clamp(o.y + dy, 0, b - minSize);
      if (sides.includes("b")) b = clamp(o.y + o.height + dy, t + minSize, ch);
      if (m === "crop-t" || m === "crop-b" || m === "crop-l" || m === "crop-r") {
        studio.cropAspectKey = "free";
        studio.cropAspectRatio = null;
      } else if (studio.cropAspectRatio) {
        const nw = r - l;
        const nh = Math.max(minSize, Math.round(nw / studio.cropAspectRatio));
        if (sides.includes("t")) t = clamp(b - nh, 0, b - minSize);
        else b = clamp(t + nh, t + minSize, ch);
      }
      studio.cropRect = { x: l, y: t, width: r - l, height: b - t };
    }
    syncCropBar();
    renderCanvas();
    return;
  }

  // Active layer move
  if (studio.pointerState.kind === "move") {
    const layer = findLayer(studio.doc, studio.pointerState.layerId);
    if (!layer) return;
    const st = studio.pointerState;
    const to = { x: pt.x - st.start.x, y: pt.y - st.start.y };
    studio.guides = null;
    if (st.part !== "from" && !isFreehand(e) && Math.hypot(to.x, to.y) > 3 * inv) {
      const s = snapBox({ ...st.box, x: st.box.x + to.x, y: st.box.y + to.y }, st.lines, snapReach());
      to.x += s.dx;
      to.y += s.dy;
      studio.guides = s.guides;
    }
    if (to.x !== st.done.x || to.y !== st.done.y) {
      moveLayerBy(layer, to.x - st.done.x, to.y - st.done.y, st.part);
      st.done = to;
      st.moved = true;
    }
    renderCanvas();
    return;
  }

  // Active layer handle resize
  if (studio.pointerState.kind === "resize") {
    const layer = findLayer(studio.doc, studio.pointerState.layerId);
    if (!layer) return;
    const { start, orig, handleId, lines } = studio.pointerState;
    let to = pt;
    studio.guides = null;
    if (layer.type === "measure") {
      const far = handleId === "start" ? { x: layer.x2, y: layer.y2 } : { x: layer.x1, y: layer.y1 };
      const ends = measureEnds(far, pt, e);
      to = { x: ends.x2, y: ends.y2 };
    } else if (catches(layer.type) && !isFreehand(e) && !(layer.type === "image" && !handleId.includes("m"))) {
      to = snapPoint(pt, lines, snapReach(), { x: /[lr]/.test(handleId), y: /[tb]/.test(handleId.replace("m", "")) });
      studio.guides = to.guides;
    }
    applyHandleDrag(layer, orig, handleId, to.x, to.y, to.x - start.x, to.y - start.y, e.shiftKey && layer.type !== "measure");
    studio.pointerState.moved = true;
    renderCanvas();
    return;
  }

  // Active drawing
  if (studio.pointerState.kind === "draw" && studio.draftLayer) {
    if (studio.draftLayer.type === "pen") {
      const pts = studio.draftLayer.points;
      const last = pts[pts.length - 1];
      const dist = Math.hypot(pt.x - last.x, pt.y - last.y);
      if (dist >= 2.2) {
        // Gentle velocity-based pressure simulation (0.55 .. 1.15)
        const p = clamp(1.12 - dist / 42, 0.52, 1.15);
        pts.push({ x: pt.x, y: pt.y, p });
      }
    } else if (studio.draftLayer.type === "highlighter") {
      studio.draftLayer._raw.push({ x: pt.x, y: pt.y });
      const start = studio.draftLayer.points[0];
      const tol = Math.max(12, studio.draftLayer.lineWidth * 0.85);
      if (!e.altKey && !studio.draftLayer._free && Math.abs(pt.y - studio.draftLayer._sy) <= tol) {
        studio.draftLayer.points = [start, { x: pt.x, y: studio.draftLayer._cy }];
      } else {
        studio.draftLayer._free = true;
        studio.draftLayer.lineWidth = studio.draftLayer._userLw;
        const pts = studio.draftLayer._raw;
        const last = studio.draftLayer.points[studio.draftLayer.points.length - 1];
        if (Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.5) {
          studio.draftLayer.points = pts.map((p) => ({ x: p.x, y: p.y }));
        }
      }
    } else if (studio.draftLayer.type === "measure") {
      Object.assign(studio.draftLayer, measureEnds(studio.pointerState.start, pt, e));
    } else if (studio.draftLayer.type === "arrow") {
      if (e.shiftKey) {
        const snapped = constrainPoint(studio.draftLayer.x1, studio.draftLayer.y1, pt.x, pt.y, "line");
        studio.draftLayer.x2 = snapped.x;
        studio.draftLayer.y2 = snapped.y;
      } else {
        studio.draftLayer.x2 = pt.x;
        studio.draftLayer.y2 = pt.y;
      }
    } else {
      const { start, lines, tool } = studio.pointerState;
      let to = pt;
      studio.guides = null;
      if (tool !== "magnify" && catches(studio.draftLayer.type) && !e.shiftKey && !isFreehand(e)) {
        to = snapPoint(pt, lines, snapReach());
        studio.guides = to.guides;
      }
      let w = to.x - start.x;
      let h = to.y - start.y;
      if (e.shiftKey) {
        const s = Math.max(Math.abs(w), Math.abs(h));
        w = Math.sign(w || 1) * s;
        h = Math.sign(h || 1) * s;
      }
      studio.draftLayer.x = w < 0 ? studio.pointerState.start.x + w : studio.pointerState.start.x;
      studio.draftLayer.y = h < 0 ? studio.pointerState.start.y + h : studio.pointerState.start.y;
      studio.draftLayer.width = Math.abs(w);
      studio.draftLayer.height = Math.abs(h);
    }
    renderCanvas();
  }
}

export function onCanvasPointerUp(e) {
  if (!studio.pointerState) return;
  try {
    studio.canvasEl?.releasePointerCapture(e.pointerId);
  } catch {}
  const st = studio.pointerState;
  studio.pointerState = null;
  studio.guides = null;

  if (st.kind === "move" || st.kind === "resize") {
    if (st.moved) commit(st.kind);
    else renderCanvas();
    return;
  }

  if (st.kind === "draw" && studio.draftLayer) {
    const finished = studio.draftLayer;
    // Click-to-click highlight mode: quick click (< 240ms and < 6px drag) drops anchor
    if (finished.type === "highlighter" && !e.altKey) {
      const start = finished._raw[0];
      const end = finished._raw[finished._raw.length - 1];
      const moved = Math.hypot(end.x - start.x, end.y - start.y);
      if (moved < 6 && Date.now() - st.startTime < 260) {
        studio.hlPending = true;
        finished.points = [{ x: start.x, y: finished._cy }, { x: start.x, y: finished._cy }];
        renderCanvas();
        return;
      }
    }

    studio.draftLayer = null;
    delete finished._raw;
    delete finished._free;
    delete finished._userLw;
    delete finished._cy;
    delete finished._sy;

    const valid =
      finished.type === "pen" || finished.type === "highlighter"
        ? finished.points.length >= 2
        : finished.type === "arrow" || finished.type === "measure"
          ? Math.hypot(finished.x2 - finished.x1, finished.y2 - finished.y1) >= 8
          : Math.abs(finished.width) >= 6 && Math.abs(finished.height) >= 6;

    if (valid && st.tool === "magnify") {
      const from = { x: finished.x, y: finished.y, width: finished.width, height: finished.height };
      const { totalWidth, totalHeight } = computeCanvasLayout(studio.doc);
      Object.assign(finished, { type: "magnify", fill: studio.fillEnabled, from, ...placeLens(from, totalWidth, totalHeight) });
    }
    if (valid) {
      addLayer(studio.doc, finished);
      if (finished.type === "pen" || finished.type === "highlighter") {
        studio.doc.selectedLayerId = null;
      }
      // Every new shape is its own undo step: a coalescing key would merge
      // two shapes drawn within 600 ms into one.
      commit();
      // The lens lands by itself: moving it is what comes next.
      if (st.tool === "magnify") selectTool("select");
    } else {
      renderCanvas();
    }
  }
}

export function onCanvasDoubleClick(e) {
  if (!hasWorkspaceContent() || !studio.canvasEl) return;
  const pt = clientToCanvas(e);
  if (studio.currentTool === "crop" && studio.cropRect && hitTestCrop(pt.x, pt.y) === "crop-move") {
    applyCrop();
    return;
  }
  const inv = 1 / Math.max(0.2, currentScale());
  const hit = hitTestLayers(studio.doc, pt.x, pt.y, 12 * inv);
  if (hit && (hit.type === "text" || hit.type === "callout") && !hit.locked) {
    studio.doc.selectedLayerId = hit.id;
    selectTool("select");
    spawnInlineTextInput(pt.x, pt.y, hit);
  }
}
