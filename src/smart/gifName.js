const clean = (s) => String(s || "").replace(/[<>:"|?*\\/\x00-\x1f~]/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80);
/** A GIF's name in Downloads: folder, site, and its own name or what it shows. */
export function gifName({ url, kind, alt }, page, folder) {
  let own = "";
  let site = "";
  try {
    own = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || "");
  } catch {}
  try {
    site = new URL(page || url).hostname.replace(/^www\./, "");
  } catch {}
  const ext = /\.(gif|webp|apng|png|mp4|webm)$/i.exec(own)?.[1].toLowerCase() || { gif: "gif", picture: "webp", loop: "mp4" }[kind] || "gif";
  const plain = clean(own.replace(/\.[a-z0-9]{2,5}$/i, ""));
  const name = /^(?:giphy|source|tenor|image|media|original|\d{1,3}w?|)$/i.test(plain) ? clean(alt) || `GIF ${Date.now().toString(36)}` : plain;
  return `${[...folder.split("/").map(clean), clean(site)].filter(Boolean).join("/")}/${name}.${ext}`;
}
