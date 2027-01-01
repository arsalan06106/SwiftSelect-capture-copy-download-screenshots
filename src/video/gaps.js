/**
 * Where sound is missing, by the times of its bits: [{ at, long }] in seconds. `at` counts only what can be heard.
 * A bit whose time is a little off is only badly noted (Chrome does that in recordings): that is no gap.
 */
export function gapsIn(times) {
  const steps = times.slice(1).map((t, i) => t - times[i]);
  const middle = steps.toSorted((a, b) => a - b)[steps.length >> 1];
  const isGap = (step) => step > middle * 2 + 0.1;
  const usual = steps.filter((step) => !isGap(step));
  const one = usual.reduce((sum, v) => sum + v, 0) / (usual.length || 1); // how long a bit is
  return steps.flatMap((step, i) => (isGap(step) ? [{ at: times[0] + (i + 0.5) * one, long: step - one }] : []));
}
