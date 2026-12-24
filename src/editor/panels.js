/**
 * The wings and drawers, kept in step with the document. What is in them:
 * layersPanel.js, designPanel.js and adjustPanel.js.
 */
import { bead } from "../icons/index.js";
import { slidePill, wireRangeFill } from "../shared.js";
import { reducedMotion, SPRING } from "../jelly.js";
import { studio } from "./state.js";
import { syncFiltersPane } from "./adjustPanel.js";
import { updateHistoryUI } from "./content.js";
import { syncFramePane } from "./designPanel.js";
import { syncLayersPane } from "./layersPanel.js";
import { applyZoom } from "./stage.js";

export { syncLayersPane };

export function closePopovers(except = "") {
  if (except !== "style") studio.setStrokePopoverOpen(false);
  if (except !== "dl") studio.setDownloadPopoverOpen(false);
  if (except !== "add") studio.setAddPopoverOpen(false);
  if (except !== "hide") studio.hide?.toggle(false);
}

/** An open drawer takes its room from the stage, so it never lies on the picture. */
function makeRoom(side) {
  if ((studio.root.dataset.side || "") === side) return;
  const el = studio.stageFrameEl;
  const move = () => {
    studio.root.dataset.side = side;
    applyZoom();
  };
  if (!el || el.hidden || studio.zoom != null || reducedMotion() || studio.root.classList.contains("qs-preparing")) return move();
  const a = el.getBoundingClientRect();
  move();
  const b = el.getBoundingClientRect();
  if (!a.width || !b.width || (Math.abs(a.left - b.left) < 1 && Math.abs(a.width - b.width) < 1)) return;
  const x = a.left + a.width / 2 - b.left - b.width / 2;
  const y = a.top + a.height / 2 - b.top - b.height / 2;
  el.animate([{ translate: `${x}px ${y}px`, scale: a.width / b.width }, { translate: "0 0", scale: 1 }], { duration: 560, easing: SPRING });
}

const PANES = { frame: ["palette", "Design"], filters: ["sliders", "Adjust"] };

export function syncWingsAndDrawers() {
  if (!studio.root) return;
  const layerCount = studio.doc.layers.length;
  const badge = studio.leftWingEl?.querySelector(".qs-wing-badge");
  if (badge) {
    badge.hidden = layerCount === 0;
    badge.textContent = layerCount > 99 ? "99+" : String(layerCount);
  }
  const layersButton = studio.leftWingEl?.querySelector('[data-wing-left="layers"]');
  if (layersButton) {
    const active = studio.leftDrawer === "layers";
    layersButton.classList.toggle("active", active);
    layersButton.setAttribute("aria-expanded", String(active));
  }

  studio.rightWingEl?.querySelectorAll("[data-wing-right]").forEach((btn) => {
    const active = btn.dataset.wingRight === studio.rightDrawer;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-expanded", String(active));
  });

  if (studio.leftDrawerEl) {
    const open = studio.leftDrawer === "layers";
    studio.leftDrawerEl.classList.toggle("is-open", open);
    studio.leftDrawerEl.setAttribute("aria-hidden", String(!open));
  }
  if (studio.rightDrawerEl) {
    const open = !!studio.rightDrawer;
    studio.rightDrawerEl.classList.toggle("is-open", open);
    studio.rightDrawerEl.setAttribute("aria-hidden", String(!open));
    if (open) {
      const [sign, title] = PANES[studio.rightDrawer];
      studio.rightDrawerEl.querySelector(".sp-title").textContent = title;
      studio.rightDrawerEl.querySelector(".sp-top-sign").innerHTML = bead(sign);
    }
    studio.rightDrawerEl.querySelectorAll("[data-pane]").forEach((pane) => {
      pane.hidden = pane.dataset.pane !== studio.rightDrawer;
    });
  }
  makeRoom(studio.leftDrawer ? "left" : studio.rightDrawer ? "right" : "");
}

/** What the open drawer shows. A closed one is brought up to date as it opens. */
function syncOpenPane() {
  if (studio.leftDrawer) syncLayersPane();
  if (studio.rightDrawer === "frame") syncFramePane();
  if (studio.rightDrawer === "filters") syncFiltersPane();
  // Panels set slider values directly; repaint every groove to match, and
  // glide each segmented control's key to its current option.
  if (!studio.root) return;
  wireRangeFill(studio.root);
  studio.root.querySelectorAll(".qs-seg").forEach((g) => slidePill(g, g.querySelector(":scope > button.is-active")));
}

export function toggleLeftDrawer(name) {
  closePopovers();
  studio.leftDrawer = studio.leftDrawer === name ? null : name;
  if (studio.leftDrawer) studio.rightDrawer = null;
  syncOpenPane();
  syncWingsAndDrawers();
}

export function toggleRightDrawer(name) {
  closePopovers();
  studio.rightDrawer = studio.rightDrawer === name ? null : name;
  if (studio.rightDrawer) studio.leftDrawer = null;
  syncOpenPane();
  syncWingsAndDrawers();
}

export function syncAllPanels() {
  syncWingsAndDrawers();
  syncOpenPane();
  updateHistoryUI();
}
