/**
 * Icons of the in-page surfaces (the toolbar and the status message).
 *
 * The class names inside are hooks for the hover motion in styles.css: the
 * eye blinks, the page corners move apart, the pen writes.
 */
const line = (body, { width = 2, box = "0 0 24 24", cls = "" } = {}) =>
  `<svg viewBox="${box}"${cls ? ` class="${cls}"` : ""} fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const PEN =
  '<path class="ann-line" d="M12 20h9"/><path class="ann-pen" d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>';

export const ICONS = {
  visible:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="eye-lid" d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5z"/><circle class="eye-pupil" cx="12" cy="12" r="3"/></svg>',
  full:
    '<svg viewBox="0 -960 960 960" aria-hidden="true">' +
    '<path class="fp-corner fp-tl" d="M67-743.87V-933h189.13v73H140v116.13H67Z"/>' +
    '<path class="fp-corner fp-tr" d="M893-743.87V-933H703.87v73H820v116.13h73Z"/>' +
    '<path class="fp-corner fp-br" d="M893-216.13V-27H703.87v-73H820v-116.13h73Z"/>' +
    '<path class="fp-corner fp-bl" d="M67-216.13V-27H256.13v-73H140v-116.13H67Z"/>' +
    '<path class="fp-box" d="M273-233h414v-494H273v494Zm0 79.22q-31.38 0-55.3-23.92-23.92-23.92-23.92-55.3v-494q0-31.38 23.92-55.3 23.92-23.92 55.3-23.92h414q31.38 0 55.3 23.92 23.92 23.92 23.92 55.3v494q0 31.38-23.92 55.3-23.92 23.92-55.3 23.92H273Z"/>' +
    '<path class="fp-inner-lines" d="M367.74-567.74h225.09v-65.09H367.74v65.09Zm0 120h225.09v-65.09H367.74v65.09Zm0 120h225.09v-65.09H367.74v65.09Z"/></svg>',
  annotate: line(PEN, { box: "-4 -4 32 32", cls: "ann-icon-svg" }),
  annotateSmall: line(PEN, { cls: "ann-icon-svg" }),
  gallery: line(
    '<rect class="gal-frame" x="3" y="4" width="18" height="16" rx="3"/><circle class="gal-sun" cx="8.5" cy="9.5" r="1.6"/><path class="gal-hills" d="m4 17 5-4.5 3.5 3L16 12l4.5 4.5"/>',
  ),
  convert: line('<path class="cv-r" d="M4 8h13M13.5 4.5 17 8l-3.5 3.5"/><path class="cv-l" d="M20 16H7M10.5 12.5 7 16l3.5 3.5"/>'),
  settings: line(
    '<path class="st-a" d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle class="st-b" cx="15" cy="7" r="2"/><circle class="st-c" cx="9" cy="17" r="2"/>',
  ),
  more: line('<path d="m6 9 6 6 6-6"/>', { width: 2.4 }),
  download: line('<path class="dl-arrow" d="M12 4v10.5M7.5 10L12 14.5 16.5 10"/><path class="dl-bar" d="M5 19.5h14"/>'),
  pdf: line('<path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8z"/><path d="M14 3.5V8h4.5"/><path d="M8.8 12.6h6.4M8.8 16h4.2"/>', {
    width: 1.9,
  }),
  busy: line('<path d="M12 4.5a7.5 7.5 0 1 1-7.5 7.5"/>', { width: 2.2 }),
  done: line('<path d="M6 12.5l4 4 8-8.5"/>', { width: 2.4 }),
  failed: line('<path d="M12 7v6.5M12 17v.01"/>', { width: 2.4 }),
};
