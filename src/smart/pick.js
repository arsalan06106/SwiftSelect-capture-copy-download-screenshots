/**
 * Pointing at a box that is to be hidden on this site, now and every time.
 * The box under the pointer is outlined; a press hides it, one on something
 * hidden shows it again. Esc, or a press on the pill, ends it.
 */
import { getSettings, setSettings } from "../settings.js";
import { raise } from "../top.js";
import LOOK from "./smart.css";


const steady = (id) => id && id.length < 40 && !/\d{3,}|[:.]/.test(id);

/** A way back to this box when the page is opened again. */
export function selectorOf(el) {
  const steps = [];
  for (let at = el; at && at !== document.documentElement; at = at.parentElement) {
    if (steady(at.id) && document.querySelectorAll(`#${CSS.escape(at.id)}`).length === 1) {
      steps.unshift(`#${CSS.escape(at.id)}`);
      break;
    }
    const tag = CSS.escape(at.tagName.toLowerCase());
    if (at === document.body) {
      steps.unshift("body");
      break;
    }
    const same = [...(at.parentElement?.children || [])].filter((c) => c.tagName === at.tagName);
    steps.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(at) + 1})` : tag);
  }
  return steps.join(" > ");
}

let stopNow = null;
export function startPicking({ site, isOurs }) {
  if (stopNow) return stopNow();
  const host = document.createElement("div");
  host.dataset.qsRole = "qs-hide-pick";
  Object.assign(host.style, { position: "fixed", inset: "0 auto auto 0", zIndex: "2147483647", pointerEvents: "none" });
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style><div class="box" hidden></div><button class="pill" style="pointer-events:auto"><span>Press what should be hidden here</span><i>Esc</i></button>`;
  const box = root.querySelector(".box");
  raise(host);
  let over = null;

  const move = (e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    over = el && !isOurs(el) && el !== document.documentElement && el !== document.body ? el : null;
    box.hidden = !over;
    if (!over) return;
    const r = over.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.x - 3}px`, top: `${r.y - 3}px`, width: `${r.width + 6}px`, height: `${r.height + 6}px` });
  };
  const stay = (e) => {
    if (isOurs(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  const press = async (e) => {
    if (isOurs(e.target)) return;
    stay(e);
    if (!over) return;
    const { hideBoxes, hideLive, hideOff } = await getSettings();
    const list = hideBoxes[site] || [];
    const was = list.filter((sel) => over.closest(sel));
    const next = was.length ? list.filter((sel) => !was.includes(sel)) : [...list, selectorOf(over)];
    setSettings({ hideBoxes: { ...hideBoxes, [site]: next }, ...(!hideLive && { hideLive: true }), ...(hideOff.includes(site) && { hideOff: hideOff.filter((s) => s !== site) }) });
  };
  const key = (e) => {
    if (e.key !== "Escape") return;
    stay(e);
    stopNow();
  };
  const all = [["pointermove", move], ["pointerdown", stay], ["mousedown", stay], ["mouseup", stay], ["pointerup", stay], ["click", press], ["keydown", key]];
  for (const [type, does] of all) addEventListener(type, does, true);
  stopNow = () => {
    for (const [type, does] of all) removeEventListener(type, does, true);
    host.remove();
    stopNow = null;
  };
  root.querySelector(".pill").addEventListener("click", stopNow);
}
