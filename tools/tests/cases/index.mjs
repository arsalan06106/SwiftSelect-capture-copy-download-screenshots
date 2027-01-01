import { capture } from "./capture.mjs";
import { long } from "./long.mjs";
import { studio } from "./studio.mjs";
import { marks } from "./marks.mjs";
import { pinning } from "./pin.mjs";
import { clipboard } from "./clips.mjs";
import { catching } from "./catching.mjs";
import { drags } from "./drags.mjs";
import { select } from "./select.mjs";
import { text } from "./text.mjs";
import { bar } from "./bar.mjs";
import { hiding } from "./private.mjs";
import { pages } from "./pages.mjs";
import { covered } from "./covered.mjs";
import { smart } from "./smart.mjs";
import { media } from "./media.mjs";
import { video } from "./video.mjs";
import { moment } from "./moment.mjs";
import { manners } from "./manners.mjs";
import { youtube, youtubeOff } from "./youtube.mjs";
import { gallery } from "./gallery.mjs";
import { welcome } from "./welcome.mjs";
import { trouble } from "./trouble.mjs";
import { recording, screens, sharedTabs } from "./record.mjs";

export const groups = [
  { name: "capture", cases: capture },
  { name: "long", cases: long },
  { name: "select", cases: select },
  { name: "text", cases: text },
  { name: "bar", cases: bar },
  { name: "smart", cases: smart },
  { name: "media", cases: media },
  { name: "video", cases: video },
  { name: "moment", cases: moment },
  youtube,
  youtubeOff,
  { name: "manners", cases: manners },
  { name: "studio", cases: studio },
  { name: "marks", cases: marks },
  { name: "pin", cases: pinning },
  { name: "clipboard", cases: clipboard },
  { name: "catching", cases: catching },
  { name: "drags", cases: drags },
  { name: "private", cases: hiding },
  { name: "pages", cases: pages },
  { name: "covered", cases: covered },
  { name: "gallery", cases: gallery },
  { name: "welcome", cases: welcome },
  { name: "trouble", cases: trouble },
  { name: "record", cases: recording, options: { sound: true, args: ["--use-fake-device-for-media-stream"] } },
  // Chrome's picker answers itself: with the whole screen, or with one tab.
  // Without a window there is no screen to film, only a pretended one; with
  // SHOW=1 (on a display of its own, at best) the film's pictures are checked.
  { name: "screen", cases: screens, options: { sound: true, args: ["--use-fake-device-for-media-stream", ...(process.env.SHOW ? ["--auto-select-desktop-capture-source=Entire screen", "--disable-accelerated-video-decode"] : ["--use-fake-ui-for-media-stream"])] } },
  { name: "shared tab", cases: sharedTabs, options: { sound: true, args: ["--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=Tally"] } },
];
