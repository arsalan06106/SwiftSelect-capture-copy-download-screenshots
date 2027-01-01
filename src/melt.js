/**
 * Two drops of colour that belong together melt into each other: what lies
 * between them goes from the colour of one into that of the next. Both are
 * `.ss-melts` with a `data-hue`; how it looks is in design/parts.css.
 */
export function melt(tile, next) {
  let neck = tile.querySelector(".ss-neck");
  if (!next) return neck?.remove();
  if (!neck) {
    neck = document.createElement("i");
    neck.className = "ss-neck";
    neck.innerHTML = "<i></i>";
    tile.prepend(neck);
  }
  neck.firstChild.dataset.hue = next.dataset.hue;
}
