/** The clipboard in a window of its own, beside whatever page. */
import { mountClipboard } from "./src/clips/inside.js";

mountClipboard(document.body).then((clips) => clips.swellIn());
