// Hands out a video by an address that is nowhere on the web, in parts, as chats do.
addEventListener("install", () => skipWaiting());
addEventListener("activate", (e) => e.waitUntil(clients.claim()));
addEventListener("fetch", (e) => {
  if (!e.request.url.includes("/stream/video")) return;
  e.respondWith((async () => {
    const all = await (await fetch("/video/fox_360p.enc")).blob();
    const [, from = 0, to] = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get("range") || "") || [];
    const end = Math.min(all.size, to ? Number(to) + 1 : Number(from) + 100000);
    return new Response(all.slice(from, end), { status: 206, headers: { "content-type": "video/mp4", "content-range": `bytes ${from}-${end - 1}/${all.size}` } });
  })());
});
