// A clock the camera holds in its hand. Installed in every world a page has
// (the page's own, and the extension's isolated one), it stands in for timers,
// animation frames and the time of day. It runs with real time until it is
// held; from then on time passes only when step() says so, and by exactly as
// much. CSS and Web Animations are stepped by hand in the same breath, so no
// picture is ever late, doubled or missing.
function installClock(opts = {}) {
  const g = globalThis;
  if (g.__clock) return;
  const real = {
    setTimeout: g.setTimeout.bind(g), clearTimeout: g.clearTimeout.bind(g),
    raf: g.requestAnimationFrame?.bind(g), now: performance.now.bind(performance), Date: g.Date,
  };
  const day0 = opts.day ? new real.Date(opts.day).getTime() : real.Date.now();
  const at0 = real.now();
  let held = false, V = at0, last = at0; // virtual milliseconds, as performance.now
  let n = 1e6, pump = 0;
  const timers = new Map(), frames = new Map();
  const now = () => { if (!held) { const r = real.now(); V += r - last; last = r; } return V; };
  const call = (fn, ...a) => { try { typeof fn === 'function' ? fn(...a) : g.eval(fn); } catch (e) { real.setTimeout(() => { throw e; }); } };
  const runTimers = (upTo) => {
    for (let guard = 0; guard < 5000; guard++) {
      let next = null;
      for (const t of timers.values()) if (t.due <= upTo && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) next = t;
      if (!next) break;
      if (next.every !== null) next.due += Math.max(1, next.every); else timers.delete(next.id);
      call(next.fn, ...next.args);
    }
  };
  const live = () => {
    if (held || pump) return;
    let due = Infinity; for (const t of timers.values()) due = Math.min(due, t.due);
    if (due === Infinity) return;
    pump = real.setTimeout(() => { pump = 0; if (held) return; runTimers(now()); live(); }, Math.max(0, due - now()));
  };
  const add = (fn, ms, args, every) => { const id = ++n; timers.set(id, { id, fn, args, due: now() + Math.max(0, +ms || 0), every: every ? +ms || 0 : null }); if (pump) { real.clearTimeout(pump); pump = 0; } live(); return id; };
  g.setTimeout = (fn, ms, ...a) => add(fn, ms, a, false);
  g.setInterval = (fn, ms, ...a) => add(fn, ms, a, true);
  g.clearTimeout = g.clearInterval = (id) => { timers.delete(id); };
  const runFrames = () => { const list = [...frames]; frames.clear(); for (const [, fn] of list) call(fn, V); };
  let armed = false;
  const arm = () => { if (armed || held || !frames.size) return; armed = true; real.raf(() => { armed = false; if (held) return; now(); runFrames(); arm(); }); };
  if (real.raf) {
    g.requestAnimationFrame = (fn) => { const id = ++n; frames.set(id, fn); arm(); return id; };
    g.cancelAnimationFrame = (id) => { frames.delete(id); };
  }
  if (g.requestIdleCallback) {
    g.requestIdleCallback = (fn) => add(() => fn({ didTimeout: false, timeRemaining: () => 20 }), 1, [], false);
    g.cancelIdleCallback = (id) => { timers.delete(id); };
  }
  performance.now = now;
  // An event says when it happened by the same clock.
  try { Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { return now(); } }); } catch {}
  // A film inside the page plays by our clock too: it is moved on by hand.
  if (g.HTMLMediaElement && !opts.isolated) {
    const M = g.HTMLMediaElement.prototype, play = M.play, pause = M.pause, paused = Object.getOwnPropertyDescriptor(M, 'paused').get;
    M.play = function () { if (!held) return play.call(this); this.__plays = true; this.dispatchEvent(new Event('play')); this.dispatchEvent(new Event('playing')); return Promise.resolve(); };
    M.pause = function () { if (this.__plays) { this.__plays = false; this.dispatchEvent(new Event('pause')); } return pause.call(this); };
    Object.defineProperty(M, 'paused', { configurable: true, get() { return this.__plays ? false : paused.call(this); } });
  }
  const wall = () => day0 + (now() - at0);
  g.Date = class extends real.Date { constructor(...a) { if (a.length) super(...a); else super(wall()); } static now() { return Math.floor(wall()); } };
  const roots = () => { const out = [document]; for (let i = 0; i < out.length; i++) for (const el of out[i].querySelectorAll('*')) if (el.shadowRoot) out.push(el.shadowRoot); return out; };
  const films = () => roots().flatMap((r) => [...r.querySelectorAll('video')]);
  g.__clock = {
    now, hold: () => { now(); held = true; }, get held() { return held; },
    free: () => { held = false; last = real.now(); live(); arm(); },
    /** One picture further. The main world also moves what CSS moves. */
    step: (dt, moves) => {
      if (moves) {
        const seen = new Set();
        for (const r of roots()) for (const a of r.getAnimations()) seen.add(a);
        for (const a of seen) {
          if (a.playState !== 'running' || a.timeline !== document.timeline) continue;
          try { a.currentTime = (+a.currentTime || 0) + dt * a.playbackRate; } catch {}
        }
        for (const v of films()) if (v.__plays) { v.currentTime = Math.min(v.duration || 0, v.currentTime + (dt / 1000) * (v.playbackRate || 1)); }
      }
      V += dt; runTimers(V); runFrames();
      return V;
    },
    timers, frames,
  };
}
