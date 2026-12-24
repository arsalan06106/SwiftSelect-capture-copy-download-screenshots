/**
 * Typing text and callouts on the canvas.
 */
import { addLayer, clamp, removeLayer, TEXT_FONTS } from "./model.js";
import { luminance } from "./renderer.js";
import { studio } from "./state.js";
import { commit } from "./content.js";
import { currentScale } from "./stage.js";
import { selectTool } from "./style.js";

function getScreenCoords(canvasX, canvasY) {
  const rect = studio.canvasEl.getBoundingClientRect();
  return {
    x: Math.round(rect.left + canvasX * (rect.width / Math.max(1, studio.canvasEl.width))),
    y: Math.round(rect.top + canvasY * (rect.height / Math.max(1, studio.canvasEl.height))),
  };
}

export function spawnInlineTextInput(canvasX, canvasY, existingLayer = null) {
  // Still typing: a press beside it is the end of that, and no new one.
  const open = studio.textInputOverlay;
  if (open) {
    const said = open.value.trim();
    open.finish(true);
    if (said && !existingLayer) return;
  }
  const targetX = existingLayer ? existingLayer.x : canvasX;
  const targetY = existingLayer ? existingLayer.y : canvasY;
  const pos = getScreenCoords(targetX, targetY);
  const scale = currentScale();
  const baseFontSize = existingLayer
    ? existingLayer.fontSize || 28
    : Math.round(14 + studio.currentLineWidth * 3.5);
  const fontSpec = existingLayer || { font: studio.textFont, bold: studio.textBold, italic: studio.textItalic };
  const color = existingLayer ? existingLayer.color : studio.currentColor;
  const isCallout = existingLayer ? existingLayer.type === "callout" : studio.currentTool === "callout";
  const screenFontSize = Math.max(14, Math.round(baseFontSize * scale));

  const inkIsLight = luminance(color) > 0.55;
  const glassFill = inkIsLight ? "rgba(22, 23, 31, 0.82)" : "rgba(252, 252, 255, 0.86)";
  const inkOnGlass = inkIsLight ? "#fff" : "#141522";
  const glassEdge = inkIsLight
    ? "inset 0 1px 0 rgba(255,255,255,0.22), inset 0 0 0 1px rgba(255,255,255,0.14), 0 0 0 1px rgba(0,0,0,0.35), 0 14px 30px -12px rgba(0,0,0,0.6)"
    : "inset 0 1px 0 rgba(255,255,255,0.9), inset 0 0 0 1px rgba(20,24,50,0.1), 0 0 0 1px rgba(20,24,50,0.06), 0 14px 30px -12px rgba(20,24,50,0.4)";

  const input = document.createElement("textarea");
  input.rows = 1;
  input.placeholder = isCallout ? "Type callout..." : "Type text...";
  if (existingLayer) input.value = existingLayer.text || "";
  input.style.cssText = `
    position: fixed;
    left: ${clamp(pos.x - 6, 12, window.innerWidth - 180)}px;
    top: ${clamp(pos.y - 4, 12, window.innerHeight - 60)}px;
    z-index: 2147483652;
    font-family: ${TEXT_FONTS[fontSpec.font] || TEXT_FONTS.sans};
    font-size: ${screenFontSize}px;
    font-weight: ${fontSpec.bold === false ? 500 : 700};
    font-style: ${fontSpec.italic ? "italic" : "normal"};
    line-height: 1.25;
    color: ${color};
    caret-color: ${inkOnGlass};
    background: ${glassFill};
    backdrop-filter: blur(18px) saturate(170%);
    -webkit-backdrop-filter: blur(18px) saturate(170%);
    border: none;
    border-radius: 12px;
    padding: 4px 11px;
    outline: none;
    box-shadow: ${glassEdge};
    min-width: 150px;
    max-width: min(440px, 90vw);
    resize: none;
    overflow: hidden;
  `;
  studio.root.appendChild(input);
  studio.textInputOverlay = input;

  const autoSize = () => {
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight}px`;
  };
  autoSize();
  input.addEventListener("input", autoSize);

  let settled = false;
  const finish = (save) => {
    if (settled) return;
    settled = true;
    const val = input.value.trim();
    input.remove();
    if (studio.textInputOverlay === input) studio.textInputOverlay = null;
    if (!save || !studio.doc) return;
    if (!val) {
      if (existingLayer) {
        removeLayer(studio.doc, existingLayer.id);
        commit("text-delete");
      }
      return;
    }
    if (existingLayer) {
      existingLayer.text = val;
      existingLayer.name = val.split("\n")[0].slice(0, 26) || existingLayer.name;
      commit("text-edit");
    } else {
      addLayer(studio.doc, {
        type: isCallout ? "callout" : "text",
        name: val.split("\n")[0].slice(0, 26),
        x: targetX,
        y: targetY,
        text: val,
        color: studio.currentColor,
        fontSize: baseFontSize,
        opacity: studio.currentOpacity,
        fill: isCallout ? true : studio.fillEnabled,
        font: studio.textFont,
        bold: studio.textBold,
        italic: studio.textItalic,
        align: "left",
      });
      selectTool("select");
      commit();
    }
  };

  input.finish = finish;
  input.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      finish(true);
    } else if (e.key === "Escape") {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("pointerdown", (e) => e.stopPropagation());

  setTimeout(() => {
    input.focus();
    if (existingLayer) input.select();
  }, 20);
}
