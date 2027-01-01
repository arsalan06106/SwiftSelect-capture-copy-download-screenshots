/**
 * Sites that do not hand their player an address, and where theirs are. Written
 * from what the sites themselves put into their pages; which fields matter was
 * learned from yt-dlp (public domain).
 *
 *   siteVideos()     run in the page's own world by its text, so it uses nothing
 *                    from outside → per player, as deepVideos() in find.js:
 *                    { src, seconds, wide, film, title, versions }
 *   isSite(url)      has this page a reader here?
 *   askedOf(url)     an address to ask for what such a page plays, or ""
 *   toldIn(json)     → the versions named in the answer; namesIn(json) → what it calls it
 */
const SITES = /(?:^|\.)(?:tiktok\.com|douyin\.com|bilibili\.(?:com|tv)|ok\.ru|vk\.(?:com|ru)|vkvideo\.ru)$/;
const hostOf = (url) => URL.parse(url || "")?.hostname || "";
export const isSite = (url) => SITES.test(hostOf(url));

export function askedOf(url) {
  const at = URL.parse(url || "");
  if (!/(?:^|\.)dailymotion\.com$/.test(at?.hostname || "")) return "";
  const id = /^\/(?:embed\/)?video\/([a-z0-9]{5,12})/i.exec(at.pathname)?.[1] || (/player/.test(at.pathname) && at.searchParams.get("video")) || "";
  return /^[a-z0-9]{5,12}$/i.test(id) ? `https://www.dailymotion.com/player/metadata/video/${id}` : "";
}
export function toldIn(said) {
  const urls = (said?.qualities?.auto || []).map((q) => q?.url).filter((url) => /^https:\/\//.test(url || ""));
  return urls.slice(0, 2).map((url) => ({ url, kind: "hls", height: 0 }));
}
/** What the same answer calls it. */
export const namesIn = (said) => [{ text: said?.title, how: "site" }, { text: said?.owner?.screenname, how: "by" }].filter((n) => typeof n.text === "string" && n.text);

export function siteVideos() {
  const on = (...names) => names.some((n) => location.hostname === n || location.hostname.endsWith(`.${n}`));
  const web = (url) => (typeof url === "string" && /^(?:https?:)?\/\//.test(url) ? new URL(url, location.href).href : "");
  const list = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  const safe = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

  // ── TikTok and Douyin: one file for each quality, under names that differ a little ──
  function filesOf(video) {
    const out = [];
    const urlsIn = (a) => list(a?.UrlList || a?.url_list || a?.urlList || a).map((u) => web(typeof u === "string" ? u : u?.src)).filter(Boolean);
    for (const one of list(video.bitrateInfo || video.bitRateList || video.bit_rate)) {
      const a = one?.PlayAddr || one?.play_addr || one?.playAddr;
      const [url] = urlsIn(a);
      if (!url) continue;
      const hard = /265|hvc|hev|vc2|av1/i.test(`${one.CodecType || ""} ${one.codecType || ""} ${one.GearName || ""}`) || !!(one.isH265 || one.is_h265 || one.is_bytevc1) || /media-video-h(?:vc|ev)1/.test(url);
      out.push({ url, kind: "file", width: Number(a.Width || a.width || one.width) || 0, height: Number(a.Height || a.height || one.height) || 0, bytes: Number(a.DataSize || a.data_size || one.dataSize) || 0, rate: Number(one.Bitrate || one.bitRate || one.bit_rate) || 0, ...(hard && { hard }) });
    }
    if (!out.length) for (const url of urlsIn(video.playAddr || video.play_addr).slice(0, 1)) out.push({ url, kind: "file", width: Number(video.width) || 0, height: Number(video.height) || 0, bytes: 0, rate: 0 });
    return out;
  }
  const isFilm = (o) => o && typeof o === "object" && (Array.isArray(o.bitrateInfo) || Array.isArray(o.bitRateList) || Array.isArray(o.bit_rate) || typeof o.playAddr === "string" || (o.playAddr && o.width) || o.play_addr);
  /** The part of the page a player is in was given its film: the nearest one counts, the next films stand further off. */
  function givenTo(el) {
    for (let up = el, i = 0; up && i < 10; up = up.parentElement, i++) {
      const key = Object.keys(up).find((k) => /^__react(?:Fiber|InternalInstance)\$/.test(k));
      if (!key) continue;
      let plain = null;
      for (let part = up[key], n = 0; part && n < 24; part = part.return, n++) {
        const props = part.memoizedProps;
        if (!props || typeof props !== "object") continue;
        for (const o of [props, ...Object.values(props).slice(0, 80)]) {
          if (!o || typeof o !== "object" || o.nodeType) continue;
          for (const film of [o, o.video, o.videoInfo, o.awemeInfo?.video]) {
            if (!isFilm(film)) continue;
            const its = filesOf(film);
            const said = { files: its, title: String(o.desc || props.desc || props.item?.desc || "") };
            if (its.length > 1 || its[0]?.height) return said;
            if (its.length) plain ||= said;
          }
        }
        // Where several players come together, what is named may be the others'.
        if (part.stateNode?.nodeType === 1 && part.stateNode.getElementsByTagName("video").length > 1) break;
      }
      return plain;
    }
    return null;
  }
  const textsOf = (video) => list(video?.subtitleInfos || video?.subtitle_infos).filter((t) => web(t?.Url || t?.url) && !/srt|creator_caption_json/i.test(t.Format || "")).map((t) => ({ url: web(t.Url || t.url), lang: String(t.LanguageCodeName || t.language_code || "").split("-")[0], name: String(t.LanguageCodeName || "") }));
  /**
   * In the newer look all players share one layer with the words of the one that is
   * seen. That layer was given the film's own data, with its number.
   */
  function saidOf(film) {
    if (!film) return null;
    for (const el of [...document.querySelectorAll('[data-e2e="anchoring-description-layer"], [data-e2e="video-desc"], [data-e2e="browse-video-desc"]')].slice(0, 12)) {
      const key = Object.keys(el).find((k) => /^__react(?:Fiber|InternalInstance)\$/.test(k));
      for (let part = key && el[key], n = 0; part && n < 45; part = part.return, n++) {
        const props = part.memoizedProps;
        for (const o of [props?.item, props?.value?.item, props?.props?.item, props?.value, props]) {
          if (o && typeof o === "object" && String(o.id) === film && typeof o.desc === "string") return { title: o.desc, by: (typeof o.author === "object" ? o.author?.nickname || o.author?.uniqueId : o.nickname || o.author) || "", texts: textsOf(o.video) };
        }
      }
    }
    return null;
  }
  function short(el) {
    const film = /(\d{15,22})$/.exec(el.closest('[id^="xgwrapper"]')?.id || "")?.[1] || el.closest("[data-e2e-vid]")?.getAttribute("data-e2e-vid") || "";
    const got = givenTo(el);
    const said = saidOf(film);
    if (got) return { film, title: got.title || said?.title, by: said?.by, texts: said?.texts, versions: got.files };
    // A page of one film has it in its text.
    try {
      const item = JSON.parse(document.querySelector("#__UNIVERSAL_DATA_FOR_REHYDRATION__")?.textContent || "{}").__DEFAULT_SCOPE__?.["webapp.video-detail"]?.itemInfo?.itemStruct;
      if (item?.video && (film ? item.id === film : location.pathname.includes(item.id))) return { film: item.id, title: item.desc, by: item.author?.nickname, texts: textsOf(item.video), versions: filesOf(item.video) };
    } catch {}
    return { film, ...said };
  }

  // ── Bilibili: pictures and sound apart, each one file ──
  function bili(el) {
    let its = null;
    try {
      its = window.player?.getManifest?.();
    } catch {}
    const first = window.__playinfo__;
    const title = document.querySelector("h1[title], h1.video-title, .video-info-title h1")?.textContent || "";
    for (const said of [its, first?.data, first?.result?.video_info, first?.result]) {
      const dash = said?.dash || (said?.video && said?.audio ? said : null);
      const see = list(dash?.video).filter((v) => web(v.baseUrl || v.base_url));
      const long = Number(dash?.duration) || Number(said?.timelength) / 1000 || 0;
      // Gone on to another film, the page still has the first one's.
      if (see.length && !(long && el.duration > 0 && Math.abs(long - el.duration) > 2.5)) {
        const part = (v, i, kind) => `<Representation id="${kind}${i}" bandwidth="${Number(v.bandwidth) || 0}" codecs="${safe(v.codecs || "")}"${v.height ? ` width="${Number(v.width)}" height="${Number(v.height)}"` : ""}>${[v.baseUrl || v.base_url, ...list(v.backupUrl || v.backup_url)].map(web).filter(Boolean).slice(0, 3).map((u) => `<BaseURL>${safe(u)}</BaseURL>`).join("")}</Representation>`;
        const set = (all, kind) => (all.length ? `<AdaptationSet contentType="${kind}">${all.map((v, i) => part(v, i, kind)).join("")}</AdaptationSet>` : "");
        const seconds = el.duration > 0 && Number.isFinite(el.duration) ? el.duration : long;
        return { title, versions: [{ kind: "dash", height: 0, text: `<MPD type="static" mediaPresentationDuration="PT${seconds}S"><Period>${set(see, "video")}${set(list(dash.audio).filter((v) => web(v.baseUrl || v.base_url)), "audio")}</Period></MPD>` }] };
      }
      // Old ones are one file.
      const [whole] = list(said?.durl);
      if (said?.durl?.length === 1 && web(whole.url)) return { title, versions: [{ url: web(whole.url), kind: "file", height: 0, bytes: Number(whole.size) || 0 }] };
    }
    return {};
  }

  // ── OK and VK: a file for each size, named in the player's settings ──
  const STEPS = { mobile: 144, lowest: 240, low: 360, sd: 480, hd: 720, full: 1080, quad: 1440, ultra: 2160 };
  function odno(el) {
    // Its player lies in a shadow root, some way under the part with the settings.
    const over = [];
    for (let up = el; up; up = up.parentElement || up.getRootNode().host) if (up.dataset?.options) over.push(up);
    const named = [...document.querySelectorAll('[data-options*="flashvars"]')];
    if (!over.length && named.length === 1) over.push(...named);
    for (const up of over) {
      try {
        const has = JSON.parse(up.dataset.options).flashvars?.metadata;
        const its = typeof has === "string" ? JSON.parse(has) : has;
        const versions = list(its?.videos).filter((v) => web(v.url)).map((v) => ({ url: web(v.url), kind: "file", height: STEPS[v.name] || 0 }));
        const hls = web(its?.hlsManifestUrl || its?.ondemandHls);
        if (!versions.length && hls) versions.push({ url: hls, kind: "hls", height: 0 });
        if (versions.length) return { film: /^\d+$/.test(its.movie?.id) ? its.movie.id : "", title: its.movie?.title || "", versions };
      } catch {}
    }
    return {};
  }
  function vk() {
    const params = window.cur?.videoPlayer?.vars || window.cur?.playerData?.params?.[0] || window.playerParams?.params?.[0] || window.mvcur?.player?.params?.[0];
    if (!params) return {};
    const versions = Object.entries(params).flatMap(([k, v]) => (/^(?:url|cache)\d{3,4}$/.test(k) && web(v) ? [{ url: web(v), kind: "file", height: Number(/\d+/.exec(k)[0]) }] : []));
    if (!versions.length && web(params.hls)) versions.push({ url: web(params.hls), kind: "hls", height: 0 });
    return { title: params.md_title || "", versions };
  }

  const read = on("tiktok.com", "douyin.com") ? short : on("bilibili.com", "bilibili.tv") ? bili : on("ok.ru") ? odno : vk;
  const all = [];
  (function walk(root) {
    all.push(...root.querySelectorAll("video"));
    for (const el of root.querySelectorAll("*")) if (el.shadowRoot) walk(el.shadowRoot);
  })(document);
  return all.slice(0, 40).map((el) => {
    const its = { src: el.currentSrc || el.src || "", seconds: Number.isFinite(el.duration) ? el.duration : 0, wide: Math.round(el.getBoundingClientRect().width), film: "", title: "", versions: [] };
    if (read === vk && all.filter((v) => v.getBoundingClientRect().width > 200).length > 1) return its; // one film is named, whose it is not
    try {
      const got = read(el);
      return { ...its, film: String(got.film || ""), title: String(got.title || "").replace(/\s+/g, " ").trim().slice(0, 600), by: String(got.by || "").slice(0, 60), texts: list(got.texts).slice(0, 12), versions: list(got.versions).slice(0, 24) };
    } catch {
      return its; // it is not as it was
    }
  });
}
