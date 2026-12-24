// Two builds of the stylesheets on one and the same page: does any element
// look different to Chrome, also when hovered, pressed or focused? Stricter
// than pictures, and nothing can differ by chance. For changing CSS that
// should not change the look. Used by surfaces.mjs:
//
//   node tools/tests/surfaces.mjs styles /path/to/the/old/dist/unpacked [names]
import fs from "node:fs";
import path from "node:path";

/** Every stylesheet of a build, with states turned into something we can set. */
export function sheetsOf(dir) {
  const read = (file) => {
    const css = fs.readFileSync(path.join(dir, file), "utf8");
    return css.replace(/@import\s+(?:url\()?["']?([^"')]+)["']?\)?\s*;/g, (_, f) => read(path.posix.join(path.posix.dirname(file), f)));
  };
  const script = fs.readFileSync(path.join(dir, "contentScript.js"), "utf8");
  // esbuild inlines the page's part as a string that starts like this.
  const core = fs.existsSync(path.join(dir, "../../src/styles.core.min.css")) ? fs.readFileSync(path.join(dir, "../../src/styles.core.min.css"), "utf8") : "";
  if (!core || !script.includes(JSON.stringify(core.slice(-60)).slice(1, -1).slice(0, 40))) console.warn(`the page's stylesheet of ${dir} may be from another build`);
  const settable = (css) =>
    css
      .replace(/(?<!hover)(?<!hover: ):(hover|active|focus-visible|focus-within|focus)(?![\w-])/g, "[data-st~=$1]")
      .replaceAll("url(fonts/", "url(/fonts/");
  return Object.fromEntries(Object.entries({ core, studio: read("studio.css"), pages: read("pages.css") }).map(([k, v]) => [k, settable(v)]));
}

const STATES = ["", "hover", "hover active", "focus focus-visible focus-within"];

/** In the page. The first list belongs to the build that is running. */
export function compareStyles(p, now, before) {
  return p.evaluate(
    async (now, before, STATES) => {
      const roots = [document];
      for (let i = 0; i < roots.length; i++) for (const el of roots[i].querySelectorAll("*")) if (el.shadowRoot) roots.push(el.shadowRoot);
      // Our own stylesheets, wherever they are.
      const slots = [];
      for (const root of roots) {
        for (const el of root.querySelectorAll("link[rel=stylesheet], style")) {
          const kind = el.href ? el.href.match(/\/(pages|studio)\.css/)?.[1] : el.textContent.length > 250000 || root === document ? null : "core";
          const found = kind || (el.textContent.includes("qs-annotate-root") && el.textContent.length > 90000 && root === document ? "studio" : null);
          if (!found) continue;
          const style = document.createElement("style");
          el.after(style);
          if (el.href) el.disabled = true;
          else el.textContent = "";
          slots.push({ style, kind: found });
        }
        const own = [...root.adoptedStyleSheets].filter((s) => s.cssRules.length > 300);
        if (own.length) {
          const sheet = new CSSStyleSheet();
          root.adoptedStyleSheets = root.adoptedStyleSheets.map((s) => (own.includes(s) ? sheet : s));
          slots.push({ sheet, kind: "core" });
        }
      }
      // Every property our stylesheets touch, shorthands taken apart.
      const probe = document.createElement("i").style;
      const props = [...new Set(slots.flatMap(({ kind }) => [now, before].flatMap((set) => set[kind].match(/(?<=[{;]\s*)-?[a-z][a-z-]+(?=\s*:)/g))))].flatMap((n) => {
        probe.cssText = "";
        probe.setProperty(n, "inherit");
        return [...probe];
      });
      const wear = (set) => slots.forEach((s) => (s.sheet ? s.sheet.replaceSync(set[s.kind]) : (s.style.textContent = set[s.kind])));
      const all = roots.flatMap((r) => [...r.querySelectorAll("*")]).filter((el) => !/^(style|script|link|meta|title|head|option)$/i.test(el.tagName) && (slots.length > 0));
      const still = () => {
        for (const a of roots.flatMap((r) => r.getAnimations?.() || [])) {
          try {
            a.finish();
          } catch {
            a.cancel();
          }
        }
      };
      const look = () => {
        void document.body.offsetWidth;
        still();
        still();
        return all.map((el) => ["", "::before", "::after", "::-webkit-slider-thumb"].map((pe) => {
          if (pe[2] === "-" && el.type !== "range") return "";
          const st = getComputedStyle(el, pe || null);
          return pe && pe[2] !== "-" && st.content === "none" ? "" : props.map((n) => st.getPropertyValue(n)).join("\0");
        }));
      };
      const out = [];
      for (const state of STATES) {
        for (const el of all) state ? el.setAttribute("data-st", state) : el.removeAttribute("data-st");
        wear(before);
        const a = look();
        wear(now);
        const b = look();
        let again = null; // what will not hold still by itself does not count
        const steady = (i, k) => {
          if (!again) {
            wear(before);
            again = look();
          }
          return again[i][k] === a[i][k];
        };
        a.forEach((was, i) => was.forEach((text, k) => {
          if (text === b[i][k] || !steady(i, k)) return;
          const [x, y] = [text, b[i][k]].map((t) => Object.fromEntries(t.split("\0").map((v, j) => [props[j], v])));
          const names = props.filter((n) => x[n] !== y[n]);
          const el = all[i];
          const name = (e) => e && `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ""}${[...e.classList].map((c) => `.${c}`).join("")}`;
          out.push({ el: `${name(el.parentElement) || ""} > ${name(el)}${["", "::before", "::after", "::thumb"][k]}`, state, changed: names.slice(0, 4).map((n) => `${n}: ${(x[n] || "").slice(0, 90)} → ${(y[n] || "").slice(0, 90)}`) });
        }));
      }
      return { sheets: slots.map((s) => s.kind), elements: all.length, length: props.length, out };
    },
    now,
    before,
    STATES,
  );
}
