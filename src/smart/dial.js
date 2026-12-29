/**
 * The speed as a dial: an arc with a drop of glass on it, dragged along or
 * sent to one of the usual speeds. Normal speed is at the top; twice as fast is
 * as far from it as half as fast, as on the sign of the feature. For the
 * keyboard and for screen readers it is a slider.
 *
 *   mountDial(root, { to(speed), step(-1 | 1) }) → { show(speed, says) }
 */
import { bead, speedTurn } from "../icons/index.js";
import { wobble } from "../jelly.js";
import { SPEED_MOST } from "./settings.js";

const USUAL = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
const [W, H, X, Y, ARC, NAMES] = [320, 236, 160, 150, 104, 134]; // in the units of the drawing
const at = (turn, r) => [X + r * Math.sin((turn * Math.PI) / 180), Y - r * Math.cos((turn * Math.PI) / 180)];
const [[ax, ay], [bx, by]] = [at(-120, ARC), at(120, ARC)].map((p) => p.map((v) => v.toFixed(1)));
const PATH = `d="M${ax} ${ay}A${ARC} ${ARC} 0 1 1 ${bx} ${by}" pathLength="240"`;
const place = ([x, y]) => `left:${((x / W) * 100).toFixed(2)}%;top:${((y / H) * 100).toFixed(2)}%`;

export function mountDial(root, { to, step }) {
  root.className = "sd";
  root.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="sd-track" ${PATH}/><path class="sd-track-edge" ${PATH}/><path class="sd-run" ${PATH}/></svg>
    <i class="sd-arm" style="${place([X, Y])}"><i></i></i>
    <input type="range" class="ss-range sd-slider" min="0.1" max="${SPEED_MOST}" step="0.05" aria-label="Speed">
    <output class="sd-now"></output><span class="sd-says"></span>
    ${USUAL.map((v) => `<button type="button" class="sd-usual" data-usual="${v}" style="${place(at(speedTurn(v), NAMES))}" aria-label="${v} times">${String(v).replace(/^0/, "")}</button>`).join("")}
    <button type="button" class="sg-round sd-less" aria-label="Slower">${bead("minus")}</button><button type="button" class="sg-round sd-more" aria-label="Faster">${bead("plus")}</button>`;
  const slider = root.querySelector("input");
  const now = root.querySelector("output");
  let held = false;

  function show(speed, says = "") {
    if (held && says) return; // under the finger it is what the finger says
    const text = String(Number(speed.toFixed(2)));
    if (now.textContent && now.textContent !== text && !held) wobble(now, { x: 0.05 });
    now.textContent = text;
    root.style.setProperty("--sd-turn", speedTurn(speed).toFixed(2));
    slider.value = speed;
    slider.setAttribute("aria-valuetext", `${text} times`);
    for (const b of root.querySelectorAll("[data-usual]")) b.setAttribute("aria-pressed", String(Math.abs(b.dataset.usual - speed) < 0.005));
    if (says) root.querySelector(".sd-says").textContent = says;
  }
  function drag(e) {
    const box = root.getBoundingClientRect();
    const turn = (Math.atan2(e.clientX - box.left - (X / W) * box.width, (Y / H) * box.height - (e.clientY - box.top)) * 180) / Math.PI;
    // Under the arc's two ends it stays at the nearer one.
    const raw = 2 ** (Math.max(-120, Math.min(120, turn)) / 60);
    // It holds on to the usual ones a little.
    const speed = USUAL.find((v) => Math.abs(speedTurn(v) - speedTurn(raw)) < 3) || Math.round(raw * 20) / 20;
    show(speed);
    to(speed);
  }
  root.addEventListener("pointerdown", (e) => {
    if (e.button || e.target.closest("button")) return;
    const box = root.getBoundingClientRect();
    const far = Math.hypot(e.clientX - box.left - (X / W) * box.width, e.clientY - box.top - (Y / H) * box.height) / (box.width / W);
    if (far < ARC - 30 || far > ARC + 22) return;
    e.preventDefault();
    held = true;
    root.setPointerCapture(e.pointerId);
    root.classList.add("is-held");
    slider.focus({ preventScroll: true, focusVisible: false });
    drag(e);
  });
  root.addEventListener("pointermove", (e) => held && drag(e));
  for (const end of ["pointerup", "pointercancel"]) {
    root.addEventListener(end, () => {
      held = false;
      root.classList.remove("is-held");
    });
  }
  slider.addEventListener("input", () => {
    show(Number(slider.value));
    to(Number(slider.value));
  });
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.usual) {
      show(Number(b.dataset.usual));
      to(Number(b.dataset.usual));
    } else step(b.classList.contains("sd-less") ? -1 : 1);
  });
  return { show };
}
