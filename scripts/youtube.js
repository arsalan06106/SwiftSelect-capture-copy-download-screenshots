/**
 * The one letter between the two versions of SwiftSelect.
 *   1  saves videos from YouTube: the open version, on GitHub
 *   0  YouTube is blocked: the card and the badge say that YouTube does not allow it, and the build leaves the code for it out
 * `npm run package` builds what it says here. `npm run package:store` builds with 0, always.
 */
const YOUTUBE = 1;

export const YOUTUBE_SAVING = YOUTUBE === 1 && !process.argv.includes("--store");
