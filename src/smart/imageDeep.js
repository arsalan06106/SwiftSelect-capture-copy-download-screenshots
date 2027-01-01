/**
 * Sites often show a small or a cut picture while they hold the address of the
 * whole one already: in the data their page is drawn from. This looks there, in
 * the page's own world, for other versions of the pictures it shows. Run by its
 * text (chrome.scripting, world MAIN), so it uses nothing from outside of
 * itself. It changes nothing, and works in short turns, so that the page never
 * waits for it.
 *
 *   → [{ url, width, height, of }]: a size of 0 is not known; `of` is the shown
 *     picture it stands beside in the data, where its name does not say so.
 */
export async function deepImages() {
  const [MOST, LOOKS, TIME, TURN] = [3000, 400000, 2500, 24];
  const until = performance.now() + TIME;
  let turn = performance.now() + TURN;
  const rest = async () => {
    if (performance.now() < turn) return;
    await new Promise((go) => setTimeout(go));
    turn = performance.now() + TURN;
  };
  const out = new Map();
  const IMAGE = /\.(?:jpe?g|jfif|png|webp|avif|gif)(?=$|[?#&:!@/])/i;
  const LARGER = /large|full|orig|image|media|preview|photo|picture|download|playable|high|max|src|uri|url/i;
  const SOMEBODY = /avatar|profile|icon|logo|sender|author|user|badge|emoji|thumb|blur|tiny|placeholder/i;
  /** The start of its file's name, without what says its size: enough to tell which may belong together. */
  const stem = (url) => (url.split(/[?#]/)[0].split("/").pop() || "").replace(/\.\w{2,5}$/, "").replace(/[-_@](?:\d+x\d*|\d+w|\dx)$/, "").replace(/^\d+px-/, "").slice(0, 14);

  const shown = [];
  for (const el of document.querySelectorAll("img, image, video[poster], [style*='url(']")) {
    const url = el.currentSrc || el.poster || el.src || el.href?.baseVal || /url\(["']?([^"')]+)/.exec(el.getAttribute("style") || "")?.[1] || "";
    if (/^(?:https?|blob):/.test(url) && el.getBoundingClientRect().width > 40) shown.push([el, url]);
  }
  if (!shown.length) return [];
  const onPage = new Set(shown.map(([, url]) => url));
  const stems = new Set(shown.map(([, url]) => (url.startsWith("blob:") ? "" : stem(url))).filter((s) => s.length > 2));

  const isPicture = (v) => typeof v === "string" && v.length < 3000 && (v.startsWith("blob:") || (/^https?:\/\//.test(v) && IMAGE.test(v)));
  const number = (...all) => all.find((n) => Number.isFinite(n) && n > 0 && n < 50000) || 0;
  const known = (url, width, height, of) => {
    if (out.size < MOST && !(out.get(url)?.width || (out.has(url) && !width))) out.set(url, { url, width, height, of: of || out.get(url)?.of || "" });
  };
  /** The versions of pictures that are shown, by their names: { url, width } or { previewUrl, previewWidth }. */
  function take(o) {
    const here = [];
    for (const k in o) {
      const v = o[k];
      if (!isPicture(v) || v.startsWith("blob:") || !stems.has(stem(v))) continue;
      const pre = k.replace(/(?:Url|URL|Uri|URI|Src|_url|_uri|_src)$/, "");
      const own = pre !== k;
      here.push([v, number(own && (o[`${pre}Width`] ?? o[`${pre}_width`] ?? o[`${k}Width`]), o.width, o.original_width), number(own && (o[`${pre}Height`] ?? o[`${pre}_height`] ?? o[`${k}Height`]), o.height, o.original_height)]);
    }
    for (const [url, width, height] of here) known(url, width, height, "");
  }
  /**
   * Under another name: one piece of data that names a picture of the page, only
   * that one, and others with it. A list names many; its pieces come by themselves.
   */
  function beside(o) {
    const names = [];
    let left = 90;
    const gather = (v, path, deep) => {
      for (const k in v) {
        if (--left < 0) return;
        const w = v[k];
        if (isPicture(w)) names.push([`${path} ${k}`, w]);
        else if (deep && plain(w) && !(w instanceof Map || w instanceof Set) && k !== "children") gather(w, `${path} ${k}`, deep - 1);
      }
    };
    gather(o, "", 2);
    if (names.length < 2) return;
    const those = new Set(names.map(([, url]) => url).filter((url) => onPage.has(url)));
    if (those.size !== 1) return;
    const [of] = those;
    // Whose face stands beside it says nothing about the picture sent.
    if (names.some(([path, url]) => url === of && SOMEBODY.test(path.replace(/thumb\w*|preview\w*/gi, "")))) return;
    for (const [path, url] of names) if (url !== of && LARGER.test(path) && !SOMEBODY.test(path)) known(url, 0, 0, of);
  }

  let looks = 0;
  const seen = new WeakSet();
  const plain = (o) => o && typeof o === "object" && !o.nodeType && !o.$$typeof && o !== window && !(o instanceof Promise) && !ArrayBuffer.isView(o);
  /** Through data, from the outside in. */
  async function through(from, deep) {
    let row = [from];
    for (let level = 0; level <= deep && row.length; level++) {
      const next = [];
      for (const o of row) {
        if (!plain(o) || seen.has(o)) continue;
        if (++looks > LOOKS || performance.now() > until) return;
        if (looks % 50 === 0) await rest();
        seen.add(o);
        try {
          if (o instanceof Map || o instanceof Set) {
            next.push(...[...o.values()].slice(0, 5000));
            continue;
          }
          if (!Array.isArray(o)) {
            take(o);
            beside(o);
          }
          for (const v of Array.isArray(o) ? o : Object.values(o)) if (v && typeof v === "object") next.push(v);
        } catch {} // it does not like to be looked at
      }
      row = next;
    }
  }

  const stores = new Set();
  /** What a site keeps all of its data in, handed down to its parts. */
  async function store(v) {
    try {
      const all =
        (v.environment?.getStore || v.getStore)?.call(v.environment?.getStore ? v.environment : v)?.getSource?.()?.toJSON?.() || // Relay
        v.client?.cache?.extract?.() || v.cache?.extract?.() || // Apollo
        (v.store?.getState || v.getState)?.call(v.store?.getState ? v.store : v); // Redux and those like it
      if (all) await through(all, 7);
    } catch {}
  }

  // First what each picture was given itself, for all of them; the stores, which hold everything, after that.
  const [NEAR, FAR] = [22, 600];
  const chains = new WeakSet();
  // Facebook takes the way from a picture to its part off the page; from the page's root it still leads down to it.
  let parts = null;
  const partFromRoot = (el) => {
    if (!parts) {
      parts = new Map();
      for (const box of [document, document.documentElement, document.body, ...document.querySelectorAll("body > *, body > * > *, body > * > * > *")]) {
        const key = Object.getOwnPropertyNames(box).find((k) => k.startsWith("__reactContainer$"));
        const top = key && (box[key]?.stateNode?.current || box[key]);
        for (let part = top, n = 0; part && n < 400000; n++) {
          if (part.stateNode?.nodeType === 1) parts.set(part.stateNode, part);
          if (part.child) {
            part = part.child;
            continue;
          }
          while (part && part !== top && !part.sibling) part = part.return;
          part = !part || part === top ? null : part.sibling;
        }
      }
    }
    return parts.get(el);
  };
  for (const [el] of shown) {
    if (performance.now() > until) break;
    // React: from the picture up through the parts it is in.
    const key = Object.keys(el).find((k) => /^__react(?:Fiber|InternalInstance)\$/.test(k));
    let part = key ? el[key] : partFromRoot(el);
    for (let up = 0; part && up < FAR; up++, part = part.return) {
      if (chains.has(part)) break; // from here on another one went already
      chains.add(part);
      const props = part.memoizedProps;
      if (up <= NEAR) {
        if (plain(props)) await through({ ...props, children: null }, 4);
        for (let hook = part.memoizedState, i = 0; hook && i < 12; i++, hook = hook.next) if (plain(hook.memoizedState)) await through(Array.isArray(hook.memoizedState) ? hook.memoizedState[0] : hook.memoizedState, 3);
      }
      if (props && typeof props === "object") for (const v of [props.value, props.store && props, props.client && props]) if (v && typeof v === "object") stores.add(v);
    }
    // Vue
    for (let up = 0, at = el; at && up < 5; up++, at = at.parentElement) {
      const vue = at.__vueParentComponent || at.__vue__;
      if (vue) await through({ a: vue.props || vue.$props, b: vue.setupState || vue.$data }, 4);
    }
  }
  if (window.__APOLLO_CLIENT__) stores.add(window.__APOLLO_CLIENT__);
  for (const v of stores) await store(v);
  return [...out.values()];
}
