/**
 * The Style key of the bar and what it opens.
 */
import { ink } from "../icons/index.js";
import { glide } from "../jelly.js";
import { rangeFill } from "../shared.js";
import { clamp, TEXT_FONTS, TOOL_PALETTE } from "./model.js";
import { luminance } from "./renderer.js";
import { studio } from "./state.js";
import { COLOR_NAMES, STROKE_WIDTHS, TOOL_NAMES } from "./catalog.js";
import { getToolCursor, keyHint, placePopoverNear, syncDetachedTheme } from "./base.js";
import { commit } from "./content.js";
import { closePopovers } from "./panels.js";
import { getActiveStyleTarget, rememberStyle, styleScope, toggleFill } from "./style.js";

/** The Style key and what it opens: colour, line, fill, size and type. */
export function buildStylePopover(toolbar) {
  // Style Chip + Detached Style Popover
  const styleChip = document.createElement("button");
  styleChip.type = "button";
  styleChip.className = "qs-guide-btn circle qs-style-chip qs-stroke-tune-btn";
  styleChip.innerHTML =
    '<span class="qs-style-swatch"><i></i></span><span class="qs-style-lines" aria-hidden="true"><i></i><i></i><i></i></span>' + ink("chevron", "qs-style-caret") + '';
  studio.tip.attach(styleChip, "Style", "Color, thickness, line, fill, opacity and type", keyHint("[ ]"), 200, studio.root);
  toolbar.appendChild(styleChip);

  const strokePop = document.createElement("div");
  strokePop.className = "qs-stroke-popover";
  strokePop.setAttribute("aria-hidden", "true");
  ["pointerdown", "pointermove", "pointerup", "mousedown", "click"].forEach((ev) =>
    strokePop.addEventListener(ev, (e) => e.stopPropagation()),
  );
  const swatchesHtml = TOOL_PALETTE.map(
    (c) => `<button type="button" class="qs-pop-swatch ss-gem" data-color="${c}" style="--gem:${c}" aria-label="${COLOR_NAMES[c] || c}" data-say="${COLOR_NAMES[c] || c}"></button>`,
  ).join("");
  strokePop.innerHTML = `
    <div class="qs-pop-head">
      <span class="qs-pop-title">Style</span>
      <span class="qs-pop-tool"></span>
    </div>
    <div class="qs-pop-preview">
      <svg viewBox="0 0 220 56" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
        <defs><pattern id="qs-pop-mosaic" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#9aa3b5"/><rect width="6" height="6" fill="#c9cfdb"/><rect x="6" y="6" width="6" height="6" fill="#7d879b"/></pattern></defs>
        <g class="qs-pop-preview-art"></g>
      </svg>
    </div>
    <div class="qs-pop-sec" data-sec="color">
      <div class="qs-pop-swatches">
        ${swatchesHtml}
        <label class="qs-pop-swatch ss-gem qs-pop-custom" data-say="Custom color" aria-label="Custom color"><input type="color" value="${studio.currentColor}"></label>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="fill">
      <div class="qs-pop-seg" role="radiogroup">
        <button type="button" role="radio" data-fill="0"><span class="qs-pop-seg-ic is-outline"></span><b>Outline</b></button>
        <button type="button" role="radio" data-fill="1"><span class="qs-pop-seg-ic is-filled"></span><b>Filled</b></button>
      </div>
      <p class="qs-pop-warn" hidden>A mosaic can sometimes be undone. Use Solid for anything secret.</p>
    </div>
    <div class="qs-pop-sec" data-sec="line">
      <div class="qs-pop-opts" data-opt="dash" style="--n:3">
        <button type="button" data-v="solid" data-say="Solid"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button>
        <button type="button" data-v="dashed" data-say="Dashed"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="6 5"/></svg></button>
        <button type="button" data-v="dotted" data-say="Dotted"><svg viewBox="0 0 28 8" width="28" height="8"><line x1="3" y1="4" x2="25" y2="4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="0.1 5"/></svg></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="arrow">
      <div class="qs-pop-opts" data-opt="head" style="--n:3">
        <button type="button" data-v="end" data-say="Arrow at the end"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h21M19 2l5 4-5 4"/></svg></button>
        <button type="button" data-v="both" data-say="Arrows at both ends"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h20M19 2l5 4-5 4M9 2L4 6l5 4"/></svg></button>
        <button type="button" data-v="none" data-say="Plain line"><svg viewBox="0 0 28 12" width="28" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 6h22"/></svg></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="text">
      <div class="qs-pop-opts qs-pop-fonts" data-opt="font" style="--n:4">
        <button type="button" data-v="sans" data-say="Sans" style="font-family:${TEXT_FONTS.sans}">Aa</button>
        <button type="button" data-v="serif" data-say="Serif" style="font-family:${TEXT_FONTS.serif}">Aa</button>
        <button type="button" data-v="mono" data-say="Mono" style="font-family:${TEXT_FONTS.mono}">Aa</button>
        <button type="button" data-v="hand" data-say="Handwriting" style="font-family:${TEXT_FONTS.hand}">Aa</button>
      </div>
      <div class="qs-pop-toggles">
        <button type="button" data-toggle="bold" data-say="Bold"><b>B</b></button>
        <button type="button" data-toggle="italic" data-say="Italic"><i>I</i></button>
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="size">
      <div class="qs-pop-label"><span class="qs-pop-size-label">Thickness</span><span class="qs-pop-chip qs-popover-width-val"></span></div>
      <div class="qs-pop-presets"></div>
      <div class="qs-pop-slider">
        <input type="range" class="ss-range qs-popover-slider-width" step="1" aria-label="Thickness">
      </div>
    </div>
    <div class="qs-pop-sec" data-sec="opacity">
      <div class="qs-pop-label"><span>Opacity</span><span class="qs-pop-chip qs-popover-opacity-val"></span></div>
      <div class="qs-pop-slider">
        <div class="qs-pop-track qs-pop-track-opacity"><i></i></div>
        <input type="range" class="ss-range qs-popover-slider-opacity" min="10" max="100" step="5" aria-label="Opacity">
      </div>
    </div>`;
  studio.root.appendChild(strokePop);
  studio.strokePopoverEl = strokePop;
  studio.tip.within(strokePop, studio.root);

  const $p = (sel) => strokePop.querySelector(sel);
  const widthValEl = $p(".qs-popover-width-val");
  const widthSlider = $p(".qs-popover-slider-width");
  const previewArt = $p(".qs-pop-preview-art");
  const opacityTrack = $p(".qs-pop-track-opacity");
  const opacityValEl = $p(".qs-popover-opacity-val");
  const opacitySlider = $p(".qs-popover-slider-opacity");
  const presetsEl = $p(".qs-pop-presets");
  const customInput = $p(".qs-pop-custom input");
  const swatchEl = styleChip.querySelector(".qs-style-swatch");
  let presetsFor = "";

  function previewMarkup(tool, col, w) {
    const op = studio.currentOpacity;
    const esc = (v) => String(v).replace(/"/g, "&quot;");
    const sw = Math.max(1.5, Math.min(tool === "highlighter" ? 20 : 14, tool === "highlighter" ? w * 0.6 : w * 0.85));
    const dash = (width, kind) =>
      kind === "dashed" ? `stroke-dasharray="${width * 2.6} ${width * 1.9}"` : kind === "dotted" ? `stroke-dasharray="0.01 ${width * 2}"` : "";
    const squiggle = "M20 38 C 52 8, 88 8, 112 28 S 172 50, 200 18";

    if (tool === "pen" || tool === "select") {
      return `<path d="${squiggle}" fill="none" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" ${dash(sw, studio.currentDash)}/>`;
    }
    if (tool === "highlighter") {
      return `<path d="${squiggle}" fill="none" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="butt" stroke-linejoin="round"/>`;
    }
    if (tool === "arrow") {
      const lw = Math.max(1.5, Math.min(10, w * 0.75));
      const hl = Math.max(11, lw * 3.8);
      const head = (tx, dir) => {
        const a = Math.PI / 6.8;
        const pt = (len, ang) => `${tx - dir * len * Math.cos(ang)},${28 - len * Math.sin(ang)}`;
        return `<polygon points="${tx},28 ${pt(hl, a)} ${tx - dir * hl * 0.68},28 ${pt(hl, -a)}" fill="${esc(col)}" fill-opacity="${op}"/>`;
      };
      const x1 = studio.currentHead === "both" ? 22 + hl * 0.42 : 22;
      const x2 = studio.currentHead === "none" ? 198 : 198 - hl * 0.42;
      return (
        `<line x1="${x1}" y1="28" x2="${x2}" y2="28" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${lw}" stroke-linecap="round" ${dash(lw, studio.currentDash)}/>` +
        (studio.currentHead !== "none" ? head(198, 1) : "") +
        (studio.currentHead === "both" ? head(22, -1) : "")
      );
    }
    if (tool === "rect" || tool === "ellipse") {
      const lw = Math.max(1.5, Math.min(8, w * 0.6));
      const fill = studio.fillEnabled ? `fill="${esc(col)}" fill-opacity="${0.22 * op}"` : 'fill="none"';
      const shape =
        tool === "ellipse"
          ? '<ellipse cx="110" cy="28" rx="68" ry="18"'
          : `<rect x="42" y="10" width="136" height="36" rx="${Math.min(14, lw * 1.25 + 2)}"`;
      return `${shape} ${fill} stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${lw}" stroke-linecap="round" ${dash(lw, studio.currentDash)}/>`;
    }
    if (tool === "spotlight") {
      return '<rect x="16" y="6" width="188" height="44" rx="8" fill="rgba(8,10,18,0.52)"/><rect x="64" y="12" width="92" height="32" rx="6" fill="rgba(255,255,255,0.22)" stroke="#ffffff" stroke-width="2"/>';
    }
    if (tool === "blur") {
      return studio.fillEnabled
        ? '<rect x="42" y="10" width="136" height="36" rx="6" fill="#0b0b0f"/>'
        : '<rect x="42" y="10" width="136" height="36" rx="6" fill="url(#qs-pop-mosaic)"/>';
    }
    if (tool === "magnify") {
      const [small, large] = studio.fillEnabled
        ? ['<circle cx="48" cy="34" r="10"', '<circle cx="142" cy="28" r="24"']
        : ['<rect x="36" y="26" width="26" height="16" rx="2"', '<rect x="104" y="5" width="76" height="46" rx="5"'];
      const ink = `stroke="${esc(col)}" stroke-opacity="${op}"`;
      return `<path d="${studio.fillEnabled ? "M45 24 135 5M50 44 140 52" : "M36 26 104 5M36 42 104 51"}" ${ink} stroke-width="1.2"/>${small} fill="none" ${ink} stroke-width="1.5"/>${large} fill="${esc(col)}" fill-opacity="0.14" ${ink} stroke-width="${Math.max(1.5, Math.min(7, w * 0.4))}"/>`;
    }
    if (tool === "measure") {
      const lw = Math.max(1.2, Math.min(6, w * 0.32));
      return `<path d="M22 28H198M22 18V38M198 18V38" fill="none" stroke="${esc(col)}" stroke-opacity="${op}" stroke-width="${lw}"/><rect x="77" y="16" width="66" height="24" rx="12" fill="${esc(col)}" fill-opacity="${op}"/><text x="110" y="29" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="600" font-size="13" fill="${luminance(col) > 0.6 ? "#111318" : "#fff"}">320 px</text>`;
    }
    if (tool === "counter") {
      return `<circle cx="110" cy="28" r="16" fill="${esc(col)}" fill-opacity="${op}" stroke="#fff" stroke-width="2.5"/><text x="110" y="29" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="16" fill="${luminance(col) > 0.6 ? "#18181b" : "#fff"}">1</text>`;
    }
    if (tool === "text" || tool === "callout") {
      const family = esc(TEXT_FONTS[studio.textFont] || TEXT_FONTS.sans);
      const weight = studio.textBold ? 700 : 500;
      const style = studio.textItalic ? "italic" : "normal";
      const pill = studio.fillEnabled || tool === "callout";
      const txt = (fill) =>
        `<text x="110" y="29" text-anchor="middle" dominant-baseline="middle" font-family="${family}" font-weight="${weight}" font-style="${style}" font-size="21" fill="${fill}" fill-opacity="${op}">Your text</text>`;
      return pill
        ? `<rect x="40" y="11" width="140" height="34" rx="${tool === "callout" ? 10 : 17}" fill="${esc(col)}" fill-opacity="${op}"/>` +
            txt(luminance(col) > 0.6 ? "#111318" : "#ffffff")
        : txt(esc(col));
    }
    return "";
  }

  studio.syncStylePopover = () => {
    const sel = getActiveStyleTarget();
    const scope = styleScope(studio.currentTool, sel);
    const kind = scope.tool === "highlighter" ? "marker" : "ink";
    const r = STROKE_WIDTHS[kind];
    const w = studio.currentLineWidth;
    const col = studio.currentColor;
    const isCustom = !TOOL_PALETTE.some((c) => c.toLowerCase() === col.toLowerCase());

    styleChip.style.setProperty("--sw", col);
    styleChip.style.setProperty("--ring", `${Math.max(2, Math.min(7, 1.5 + w / 3))}px`);
    styleChip.classList.toggle("is-filled", scope.fill && studio.fillEnabled && scope.tool !== "select");
    styleChip.classList.toggle("is-disabled", studio.currentTool === "crop");
    styleChip.classList.toggle("is-open", strokePop.classList.contains("is-open"));
    if (swatchEl) swatchEl.style.opacity = String(Math.max(0.35, studio.currentOpacity));

    strokePop.style.setProperty("--sw", col);
    $p(".qs-pop-tool").textContent = sel
      ? `Selected ${TOOL_NAMES[scope.tool] || "layer"}`
      : TOOL_NAMES[studio.currentTool] || "";
    strokePop.querySelectorAll(".qs-pop-sec").forEach((sec) => {
      sec.hidden = !scope[sec.dataset.sec];
    });
    strokePop.querySelectorAll(".qs-pop-swatch[data-color]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.color.toLowerCase() === col.toLowerCase()));
    });
    const custom = $p(".qs-pop-custom");
    custom.setAttribute("aria-pressed", String(isCustom));
    custom.style.setProperty("--sw", isCustom ? col : "transparent");
    if (customInput && /^#[0-9a-f]{6}$/i.test(col)) customInput.value = col.toLowerCase();

    const [offLabel, onLabel] = scope.fillLabels;
    const segBtns = strokePop.querySelectorAll(".qs-pop-seg button");
    segBtns[0].querySelector("b").textContent = offLabel;
    segBtns[1].querySelector("b").textContent = onLabel;
    segBtns[0].setAttribute("aria-checked", String(!studio.fillEnabled));
    segBtns[1].setAttribute("aria-checked", String(studio.fillEnabled));
    glide($p(".qs-pop-seg"), segBtns[Number(!!studio.fillEnabled)]);
    $p(".qs-pop-warn").hidden = scope.tool !== "blur" || studio.fillEnabled;

    const optValues = { dash: studio.currentDash, head: studio.currentHead, font: studio.textFont };
    strokePop.querySelectorAll(".qs-pop-opts").forEach((group) => {
      const btns = [...group.querySelectorAll("button")];
      const idx = Math.max(0, btns.findIndex((b) => b.dataset.v === optValues[group.dataset.opt]));
      btns.forEach((b, i) => b.setAttribute("aria-pressed", String(i === idx)));
      glide(group, btns[idx]);
    });
    strokePop.querySelector('[data-toggle="bold"]').setAttribute("aria-pressed", String(studio.textBold));
    strokePop.querySelector('[data-toggle="italic"]').setAttribute("aria-pressed", String(studio.textItalic));

    $p(".qs-pop-size-label").textContent = scope.sizeLabel;
    if (presetsFor !== kind) {
      presetsFor = kind;
      presetsEl.innerHTML = r.presets
        .map((v, i) => `<button type="button" data-w="${v}" aria-label="${v}px"><i style="--d:${[4, 7, 10, 14][i]}px"></i></button>`)
        .join("");
      widthSlider.min = String(r.min);
      widthSlider.max = String(r.max);
    }
    presetsEl.querySelectorAll("button").forEach((b) => {
      b.setAttribute("aria-pressed", String(Number(b.dataset.w) === Math.round(w)));
    });
    glide(presetsEl, presetsEl.querySelector('[aria-pressed="true"]'));
    widthValEl.textContent = scope.tool === "text" || scope.tool === "callout" ? `${Math.round(14 + w * 3.5)} px` : `${Math.round(w)} px`;
    widthSlider.value = String(w);
    rangeFill(widthSlider);

    const op = Math.round(studio.currentOpacity * 100);
    opacityTrack.style.setProperty("--swatch", col);
    opacityTrack.style.setProperty("--pct", `${((op - 10) / 90) * 100}%`);
    opacityValEl.textContent = `${op}%`;
    opacitySlider.value = String(op);

    previewArt.innerHTML = previewMarkup(scope.tool, col, w);
  };

  function editSelectedLayer(key, mutate) {
    const sel = getActiveStyleTarget();
    if (!sel || sel.locked) return false;
    mutate(sel);
    commit(key);
    return true;
  }

  function applyLineWidth(w) {
    const r = STROKE_WIDTHS[studio.activeKind];
    studio.currentLineWidth = clamp(w, r.min, r.max);
    editSelectedLayer("style-width", (l) => {
      l.lineWidth = studio.currentLineWidth;
      if (l.type === "text" || l.type === "callout") l.fontSize = Math.round(14 + studio.currentLineWidth * 3.5);
      if (l.type === "counter") l.radius = Math.max(15, Math.round(11 + studio.currentLineWidth));
    });
    studio.syncStylePopover();
    rememberStyle();
    if (studio.canvasEl && !studio.pointerState) studio.canvasEl.style.cursor = getToolCursor(studio.currentTool);
  }

  function applyOpacity(op) {
    studio.currentOpacity = clamp(op, 0.1, 1);
    editSelectedLayer("style-opacity", (l) => {
      l.opacity = studio.currentOpacity;
    });
    studio.syncStylePopover();
    rememberStyle();
  }

  function applyColor(col) {
    studio.currentColor = col;
    editSelectedLayer("style-color", (l) => {
      l.color = col;
    });
    studio.syncStylePopover();
    rememberStyle();
  }

  strokePop.addEventListener("click", (e) => {
    const sw = e.target.closest(".qs-pop-swatch[data-color]");
    if (sw) return applyColor(sw.dataset.color);
    const pre = e.target.closest(".qs-pop-presets button");
    if (pre) return applyLineWidth(Number(pre.dataset.w));
    const seg = e.target.closest(".qs-pop-seg button");
    if (seg && String(Number(studio.fillEnabled)) !== seg.dataset.fill) return toggleFill();
    const opt = e.target.closest(".qs-pop-opts button");
    if (opt) {
      const key = opt.parentElement.dataset.opt;
      const v = opt.dataset.v;
      if (key === "dash") {
        studio.currentDash = v;
        editSelectedLayer("style-dash", (l) => {
          if (["pen", "arrow", "rect", "ellipse"].includes(l.type)) {
            l.dash = v;
            if (l.type === "pen") l.pressure = v === "solid";
          }
        });
      } else if (key === "head") {
        studio.currentHead = v;
        editSelectedLayer("style-head", (l) => {
          if (l.type === "arrow") l.head = v;
        });
      } else if (key === "font") {
        studio.textFont = v;
        editSelectedLayer("style-font", (l) => {
          if (l.type === "text" || l.type === "callout") l.font = v;
        });
      }
      rememberStyle();
      studio.syncStylePopover();
      return;
    }
    const tog = e.target.closest(".qs-pop-toggles button");
    if (tog) {
      const prop = tog.dataset.toggle;
      if (prop === "bold") studio.textBold = !studio.textBold;
      else studio.textItalic = !studio.textItalic;
      const val = prop === "bold" ? studio.textBold : studio.textItalic;
      editSelectedLayer(`style-${prop}`, (l) => {
        if (l.type === "text" || l.type === "callout") l[prop] = val;
      });
      studio.syncStylePopover();
      rememberStyle();
    }
  });
  customInput.addEventListener("input", (e) => applyColor(e.target.value));
  widthSlider.addEventListener("input", (e) => applyLineWidth(parseFloat(e.target.value)));
  opacitySlider.addEventListener("input", (e) => applyOpacity(parseInt(e.target.value, 10) / 100));

  studio.setStrokePopoverOpen = (open) => {
    if (open) {
      closePopovers("style");
      studio.tip.hide();
      syncDetachedTheme(strokePop);
      studio.syncStylePopover();
      placePopoverNear(strokePop, styleChip);
      strokePop.classList.add("is-open");
      strokePop.setAttribute("aria-hidden", "false");
    } else {
      strokePop.classList.remove("is-open");
      strokePop.setAttribute("aria-hidden", "true");
    }
    styleChip.classList.toggle("is-open", open);
  };

  styleChip.addEventListener("click", (e) => {
    e.stopPropagation();
    studio.tip.hide();
    if (studio.currentTool === "crop") return;
    studio.setStrokePopoverOpen(!strokePop.classList.contains("is-open"));
  });
}
