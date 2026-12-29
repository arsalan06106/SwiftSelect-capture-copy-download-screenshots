/**
 * A bar of signs says their names as well where all of them fit: `is-named` on
 * it, `is-tight` where only these do. Looked at again whenever its width changes; `then` runs after a change.
 * Returns what looks again after its words have changed.
 */
export function roomForNames(row, then = () => {}) {
  let width = 0;
  const fit = (anew = false) => {
    if (!row.clientWidth || (row.clientWidth === width && anew !== true)) return;
    width = row.clientWidth;
    // With all it says, then without the word beside the chosen one, then signs alone.
    row.classList.add("is-named");
    row.classList.remove("is-tight");
    const over = () => {
      const last = [...row.children].findLast((b) => b.matches("button") && b.offsetWidth);
      if (!last) return false;
      const edge = row.getBoundingClientRect().right - parseFloat(getComputedStyle(row).paddingRight) + 1;
      // Its words can reach out of a button that could not grow.
      return [last, ...last.children].some((one) => one.offsetWidth && one.getBoundingClientRect().right > edge);
    };
    if (over()) row.classList.add("is-tight");
    if (over()) row.classList.remove("is-named", "is-tight");
    then();
  };
  // The words themselves can grow after it was measured: their styles or their font arrive.
  const sees = new ResizeObserver((all) => fit(all.some((one) => one.target !== row)));
  for (const one of [row, ...row.querySelectorAll(":scope > button")]) sees.observe(one);
  document.fonts?.ready?.then(() => fit(true));
  return () => fit(true);
}
