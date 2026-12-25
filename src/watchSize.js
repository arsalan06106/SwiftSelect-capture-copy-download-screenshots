/**
 * Tells when something has another size, in the frame after. What is done
 * then may change the layout as it likes: done at once, while Chrome is still
 * measuring, it can change what is being measured, and Chrome reports a
 * "ResizeObserver loop". Every watcher of sizes is made here for that reason.
 * Returns { observe, disconnect }.
 */
export function watchSize(fn, ...els) {
  if (typeof ResizeObserver !== "function") return { observe() {}, disconnect() {} };
  let due = 0;
  const sizes = new ResizeObserver(() => {
    cancelAnimationFrame(due);
    due = requestAnimationFrame(() => fn());
  });
  for (const el of els) sizes.observe(el);
  return {
    observe: (el) => sizes.observe(el),
    disconnect() {
      cancelAnimationFrame(due);
      sizes.disconnect();
    },
  };
}
