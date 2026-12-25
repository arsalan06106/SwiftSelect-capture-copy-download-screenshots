/**
 * The camera, opened once for the film and for the page.
 *
 *   const camera = createCamera({ onChange });
 *   camera.state()    "coming", "on", "off", or "lost" when there is none
 *   camera.picture()  the newest picture (a VideoFrame), or null
 *   camera.onPicture  called with every one
 *   camera.show       called with small ones for the page, as data URLs; the
 *                     next one comes once `seen` was called, so a busy page
 *                     gets fewer
 *   camera.toggle()   let go of it, light and all, or open it again
 *   camera.end()
 */
const WANTED = { width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 }, facingMode: "user" };
const SMALL = 360; // the height of the pictures for the page
const EVERY = 30; // ms between them

const asText = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

export function createCamera({ onChange = () => {} } = {}) {
  let state = "off";
  let stream = null;
  let latest = null;
  let turn = 0; // which opening this is: one that comes too late is let go
  const it = { state: () => state, picture: () => (state === "on" ? latest : null), onPicture: null, show: null, seen: () => (waits = false), toggle, end: stop };

  const become = (next) => {
    if (state === next) return;
    state = next;
    onChange(next);
  };

  // ── For the page ──
  let sentAt = 0;
  let waits = false;
  let small = null;
  async function send(frame) {
    const at = performance.now();
    if (!it.show || at - sentAt < (waits ? 1000 : EVERY)) return;
    waits = true;
    sentAt = at;
    try {
      const width = Math.round((frame.displayWidth / frame.displayHeight) * SMALL);
      if (small?.width !== width) small = new OffscreenCanvas(width, SMALL);
      small.getContext("2d", { alpha: false }).drawImage(frame, 0, 0, width, SMALL);
      const picture = await asText(await small.convertToBlob({ type: "image/jpeg", quality: 0.78 }));
      if (state === "on") it.show?.(picture);
    } catch (err) {
      console.debug("SwiftSelect: no picture of the camera for the page", err);
    }
  }

  function letGo() {
    turn++;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    latest?.close();
    latest = null;
    waits = false;
  }

  async function open() {
    const mine = ++turn;
    become("coming");
    try {
      const got = await navigator.mediaDevices.getUserMedia({ video: WANTED });
      if (turn !== mine) return got.getTracks().forEach((t) => t.stop());
      stream = got;
      const [track] = got.getVideoTracks();
      // Switched off by a key on the computer: rather nobody than a still face.
      track.addEventListener("mute", () => {
        if (turn !== mine) return;
        latest?.close();
        latest = null;
        it.onPicture?.();
      });
      const pictures = new MediaStreamTrackProcessor({ track }).readable.getReader();
      for (;;) {
        const { value, done } = await pictures.read();
        if (done || turn !== mine) {
          value?.close();
          break;
        }
        latest?.close();
        latest = value;
        become("on");
        send(value);
        it.onPicture?.();
      }
      if (turn !== mine) return;
    } catch (err) {
      if (turn !== mine) return;
      console.warn("SwiftSelect: the camera cannot be used:", err?.message || err);
    }
    letGo(); // unplugged, in use elsewhere, or taken back in Chrome's settings
    become("lost");
    it.onPicture?.();
  }

  function toggle(on = state === "off" || state === "lost") {
    if (on === ["on", "coming"].includes(state)) return;
    if (on) return void open();
    letGo();
    become("off");
    it.onPicture?.();
  }

  function stop() {
    it.onPicture = it.show = null;
    letGo();
    become("off");
  }

  open();
  return it;
}
