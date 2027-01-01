/**
 * What the sources of videos are: their lists are read, their files asked for
 * their size. Used by the side panel and by the key on a video itself.
 *
 *   createStudy({ page, lend, pictureOf })
 *     page()        the page they are on; lend(url, page) names it to a site that wants that
 *     pictureOf     (url) → { width, height, seconds } of a file, where something can play it
 *     ask(url)      its answer, asked as its page would
 *   → { known, ask, study(source) → was it asked now?, settle(videos) → the videos as they stand, with `ways` }
 */
import { waysOf } from "./rules.js";
import { readStream } from "./streams.js";

export const nameOf = (s) => s.url || s.text;
const bare = (url) => url.split("?")[0];
/** Each language once; what only its page can read is left out. */
const textsOf = (all) => [...new Map(all.filter((t) => /^(?:https?|data):/.test(t.url)).map((t) => [`${t.lang} ${t.name}`, t])).values()].slice(0, 12);
const answer = (url, how) => fetch(url, { credentials: "include", signal: AbortSignal.timeout(12000), ...how }).then((r) => (r.ok ? r : null)).catch(() => null);

export function createStudy({ page, lend, pictureOf = async () => null }) {
  const known = new Map(); // address of a source → what was found out about it, null while it is asked
  const ask = async (url, how) => (await answer(url, how)) || ((await lend(url, page())) && (await answer(url, how))) || null;

  async function study(s) {
    if (known.has(nameOf(s))) return false;
    known.set(nameOf(s), null);
    let said = null;
    if (s.inPage) said = { bytes: s.bytes }; // the page has it whole
    else if (s.text) said = readStream(s.text, page());
    else if (s.kind === "file") {
      const r = await ask(s.url, { headers: { range: "bytes=0-0" } });
      const type = r?.headers.get("content-type") || "";
      const bytes = Number(/\/(\d+)$/.exec(r?.headers.get("content-range") || "")?.[1] || r?.headers.get("content-length")) || 0;
      r?.body?.cancel().catch(() => {});
      const seen = r && !/^text\//.test(type) ? await pictureOf(s.url) : null;
      said = !r || /^text\//.test(type) ? { gone: true } : { bytes, ...seen, ...(seen && !seen.width && { gone: true }) };
    } else {
      const r = await ask(s.url);
      said = r && readStream(await r.text(), r.url || s.url);
      // A list of one quality says how long it is; a list of lists does not, so the first is asked.
      if (said && !said.single && !said.seconds && said.ways[0] && !said.locked) {
        const one = await ask(said.ways.at(-1).url);
        const its = one && readStream(await one.text(), one.url);
        if (its) Object.assign(said, { seconds: its.seconds, live: its.live, locked: its.locked });
      }
    }
    known.set(nameOf(s), said || { gone: true });
    return true;
  }

  /** Without lists that are only one quality of another. */
  function settle(videos) {
    const parts = new Set();
    for (const k of known.values()) for (const url of k?.parts || []) parts.add(bare(url));
    const all = [];
    for (const v of videos) {
      const sources = v.sources.filter((s) => !(s.url && parts.has(bare(s.url))) && !known.get(nameOf(s))?.gone);
      const asked = sources.map((s) => known.get(nameOf(s)));
      if (!sources.length && !v.locked) continue;
      const some = asked.filter(Boolean);
      const ways = waysOf({ ...v, sources }, (s) => known.get(nameOf(s)));
      const streams = some.filter((k) => k.ways);
      all.push({
        ...v,
        ways,
        texts: textsOf([...(v.texts || []), ...streams.flatMap((k) => k.texts || [])]),
        waits: asked.some((k) => !k),
        seconds: v.seconds || Math.max(0, ...some.map((k) => k.seconds || 0)),
        live: v.live || streams.some((k) => k.live),
        // Many players are made ready for protection and then play what is open to all: what counts is what was found.
        locked: !ways.length && (streams.some((k) => k.locked) || (v.locked && !asked.some((k) => !k))),
      });
    }
    return all;
  }
  return { known, study, settle, ask };
}
