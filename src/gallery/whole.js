/**
 * A capture on its card is never cut at its sides: one wider than the card is
 * shown whole (`is-whole`), a low or a small one in the middle of what is
 * free over the name (`is-low`), and the rest of the card is its own picture
 * again, soft (`--pic`). One taller than the card begins at its top.
 * `el` holds the <img>; `shape` is the card's height by its width. `full`
 * gives an address of the whole file: the small pictures of wide captures
 * lost their right side in earlier versions.
 */
export function showWhole(el, { width, height }, url, shape, full) {
  const small = width < 220 && height < 220;
  if (!width || !height || (height / width >= shape && !small)) return;
  const low = small || height / width < shape * 0.62;
  const img = el.querySelector("img");
  const ground = (from) => el.style.setProperty("--pic", `url("${from}")`);
  el.classList.add("is-whole");
  el.classList.toggle("is-low", low);
  el.style.setProperty("--w", `${Math.round(width * 1.5)}px`); // a small one is not blown up
  ground(url);
  if (width / height > 2.35) {
    img.addEventListener("load", async () => {
      if (img.naturalWidth / img.naturalHeight > (width / height) * 0.96) return;
      const whole = await full().catch(() => null);
      if (whole) ground((img.src = whole));
    }, { once: true });
  }
}
