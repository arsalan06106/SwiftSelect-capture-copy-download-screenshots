/**
 * In the page's own world, on the few sites with voice messages: remembers
 * where their sound is, for as long as the page is open. Sites make it in
 * memory or play it without an element on the page, where nobody else sees it.
 * Nothing is sent anywhere; voice.js asks by an event, with the length of the
 * message, and is told the address.
 */
(() => {
  if (window.__swiftVoice) return;
  window.__swiftVoice = true;
  const known = []; // { url, seconds, at }
  const MOST = 120;
  let quietUntil = 0;

  const say = (what) => document.dispatchEvent(new CustomEvent("ss-voice-have", { detail: JSON.stringify(what) }));
  function keep(url, seconds) {
    if (!url || !(seconds >= 0.4) || seconds > 3600) return;
    const same = known.find((k) => k.url === url);
    if (same) same.at = Date.now();
    else known.push({ url, seconds, at: Date.now() });
    if (known.length > MOST) known.shift();
    say({ url, seconds });
  }

  const make = URL.createObjectURL;
  URL.createObjectURL = function (thing) {
    const url = make.apply(this, arguments);
    try {
      if (thing instanceof Blob && /^(?:audio\/|video\/mp4|application\/ogg)/.test(thing.type) && thing.size > 1500 && thing.size < 2e8) {
        // An address of our own: the site takes its own back after playing.
        const mine = make.call(URL, thing);
        const probe = document.createElement("audio");
        probe.preload = "metadata";
        probe.onloadedmetadata = () => {
          if (Number.isFinite(probe.duration)) return keep(mine, probe.duration);
          probe.ondurationchange = () => Number.isFinite(probe.duration) && keep(mine, probe.duration);
          probe.currentTime = 1e7; // a recording that does not know its own length
        };
        probe.src = mine;
      }
    } catch {}
    return url;
  };

  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    try {
      if (this.tagName === "AUDIO") {
        const el = this;
        const met = () => keep(el.currentSrc || el.src, el.duration);
        if (el.duration > 0) met();
        else el.addEventListener("loadedmetadata", met, { once: true });
        if (Date.now() < quietUntil) {
          quietUntil = 0;
          const was = el.muted;
          el.muted = true;
          const hush = () => {
            el.pause();
            el.muted = was;
            el.currentTime = 0;
          };
          if (el.duration > 0) setTimeout(hush, 60);
          else el.addEventListener("loadedmetadata", () => setTimeout(hush, 60), { once: true });
        }
      }
    } catch {}
    return play.apply(this, arguments);
  };

  document.addEventListener("ss-voice-ask", (e) => {
    const { seconds, quiet } = JSON.parse(e.detail || "{}");
    if (quiet) quietUntil = Date.now() + 5000;
    const near = known.filter((k) => Math.abs(k.seconds - seconds) <= 1.05).sort((a, b) => Math.abs(a.seconds - seconds) - Math.abs(b.seconds - seconds) || b.at - a.at)[0];
    say({ asked: seconds, url: near?.url || "", seconds: near?.seconds || 0 });
  });
})();
