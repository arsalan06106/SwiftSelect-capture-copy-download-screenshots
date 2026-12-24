import { capture } from "./capture.mjs";
import { long } from "./long.mjs";
import { studio } from "./studio.mjs";
import { marks } from "./marks.mjs";
import { pinning } from "./pin.mjs";
import { clipboard } from "./clips.mjs";
import { drags } from "./drags.mjs";
import { select } from "./select.mjs";
import { text } from "./text.mjs";
import { hiding } from "./private.mjs";
import { pages } from "./pages.mjs";
import { covered } from "./covered.mjs";
import { gallery } from "./gallery.mjs";
import { welcome } from "./welcome.mjs";
import { trouble } from "./trouble.mjs";
import { recording } from "./record.mjs";

export const groups = [
  { name: "capture", cases: capture },
  { name: "long", cases: long },
  { name: "select", cases: select },
  { name: "text", cases: text },
  { name: "studio", cases: studio },
  { name: "marks", cases: marks },
  { name: "pin", cases: pinning },
  { name: "clipboard", cases: clipboard },
  { name: "drags", cases: drags },
  { name: "private", cases: hiding },
  { name: "pages", cases: pages },
  { name: "covered", cases: covered },
  { name: "gallery", cases: gallery },
  { name: "welcome", cases: welcome },
  { name: "trouble", cases: trouble },
  { name: "record", cases: recording, options: { sound: true, args: ["--use-fake-device-for-media-stream"] } },
];
