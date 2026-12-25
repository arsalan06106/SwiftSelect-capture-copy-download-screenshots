/**
 * What is done again and again. The last few steps are remembered as what was
 * done and where in the window, as numbers, in this browser only: never what
 * was in the picture or which page it was. Done three times lately, a step is
 * offered on the toolbar as one key; it goes again when other things are done.
 *
 * A step is { do, rect }: `do` is a capture mode, or what an area became
 * ("picture", "words", "annotate", "pin"), and only an area has a rect.
 */
const KEPT = 6;
const OFTEN = 3;
/** A hand does not find the very same pixel twice. */
const NEAR = 14;

const same = (a, b) => a.do === b.do && !a.rect === !b.rect && (!a.rect || ["x", "y", "width", "height"].every((k) => Math.abs(a.rect[k] - b.rect[k]) <= NEAR));

/** The step that is done again and again, or null. `steps` begin with the newest. */
export function habitOf(steps = []) {
  return steps.find((step) => steps.filter((other) => same(step, other)).length >= OFTEN) || null;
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
  const steps = addStep(await load(), rect ? { do: what, rect } : { do: what });
  known = steps;
  try {
    await chrome.storage.local.set({ steps });
  } catch {}
}

/** Read before the toolbar opens, so that it opens with the key in its place. */
export const learnHabit = load;
export const habitNow = () => habitOf(known);
