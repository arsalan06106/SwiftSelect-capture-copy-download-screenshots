/**
 * One line of glass in the toolbar's panel that says how things are set, and
 * opens into what sets them: a drop for each that is on, in words what they
 * are, and Change. One line is open at a time, and all are folded again the
 * next time the panel opens.
 *
 *   foldLine(id, signs, inside)   its markup; signs: [[key, sign], …]
 *   mountFolds(root) → say(id, { on: [key, …], name, also })
 */
import { bead, icon } from "./icons/index.js";
import { glide, resize, slideIn } from "./jelly.js";

export const foldLine = (id, signs, inside) => `<section class="qs-fold" data-fold="${id}">
  <button type="button" class="qs-fold-line" aria-expanded="false" aria-controls="qs-fold-${id}"><span class="qs-fold-on">${signs.map(([key, sign]) => `<i data-on="${key}">${bead(sign)}</i>`).join("")}</span><b></b><span class="qs-fold-also"></span><em>Change</em>${icon("chevron")}</button>
  <div class="qs-fold-in" id="qs-fold-${id}" hidden>${inside}</div>
</section>`;

export function mountFolds(root) {
  const folds = [...root.querySelectorAll(".qs-fold")];
  const set = (fold, on) => {
    fold.lastElementChild.hidden = !on;
    fold.firstElementChild.setAttribute("aria-expanded", String(on));
    fold.querySelector("em").textContent = on ? "Less" : "Change";
  };
  function open(fold, on, { still = false } = {}) {
    const before = root.offsetHeight;
    for (const each of folds) set(each, each === fold && on);
    if (still) return;
    // Folded it had no width: what is chosen in it finds its place now.
    if (on) for (const group of fold.querySelectorAll('[role="radiogroup"]')) glide(group, group.querySelector('[aria-checked="true"]'), { still: true });
    resize(root, { height: before }, { height: root.offsetHeight }, { clip: true });
    if (on) slideIn([fold.lastElementChild], 0, -14, { fade: true });
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    const fold = b?.closest(".qs-fold");
    if (!fold) return;
    if (b.matches(".qs-fold-line")) open(fold, fold.lastElementChild.hidden);
    else if (b.dataset.open && fold.lastElementChild.hidden) open(fold, true, { still: true }); // the way back from its options leads here
  });
  return function say(id, { on, name, also }) {
    const fold = folds.find((f) => f.dataset.fold === id);
    for (const sign of fold.querySelectorAll("[data-on]")) sign.classList.toggle("is-on", on.includes(sign.dataset.on));
    fold.querySelector("b").textContent = name;
    fold.querySelector(".qs-fold-also").textContent = also;
  };
}
