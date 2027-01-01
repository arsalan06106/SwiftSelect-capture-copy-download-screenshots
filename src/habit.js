/**
 * The same spot again. When the last two things done were the same one, made
 * of the same area, the toolbar offers it as one key: "Same Spot". It can be
 * put away by its second half (toolbar.js), and goes as
 * soon as anything else is done, or after half an hour. A whole way to capture
 * is never offered: that would only be a second key for what has one.
 *
 * Remembered are the last two steps as numbers, in this browser only: never
 * what was in the picture or which page it was. A step is { do, rect, at }:
 * `do` is a capture mode, or what an area became ("picture", "words",
 * "annotate", "pin"), and only an area has a rect.
 */
const KEPT = 2;
const FRESH = 30 * 60 * 1000;
/** A hand does not find the very same pixel twice. */
const NEAR = 14;

const same = (a, b) => a.do === b.do && ["x", "y", "width", "height"].every((k) => Math.abs(a.rect[k] - b.rect[k]) <= NEAR);

/** The step to offer once more, or null. `steps` begin with the newest. */
export function habitOf([last, before] = [], now = Date.now()) {
  return last?.rect && before?.rect && same(last, before) && now - last.at < FRESH ? last : null;
}

export const addStep = (steps, step) => [step, ...steps].slice(0, KEPT);

let known = [];

async function load() {
  try {
    const { steps } = await chrome.storage.local.get("steps");
    known = Array.isArray(steps) ? steps.filter((s) => s?.do) : [];
  } catch {}
  return known;
}

export async function noteStep(what, rect = null) {
  const steps = addStep(await load(), { do: what, ...(rect && { rect }), at: Date.now() });
  known = steps;
  try {
    await chrome.storage.local.set({ steps });
  } catch {}
}

/** Not wanted now: it is offered again once a spot is taken twice anew. */
export async function forgetHabit() {
  known = [];
  try {
    await chrome.storage.local.remove("steps");
  } catch {}
}

/** Read before the toolbar opens, so that it opens with the key in its place. */
export const learnHabit = load;
export const habitNow = () => habitOf(known);
