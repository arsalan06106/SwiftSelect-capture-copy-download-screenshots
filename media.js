/**
 * The side panel's Media view inside the toolbar's panel on a page
 * (src/panelMedia.js), for the tab it is in. Any page could frame this one:
 * it stays empty unless the service worker knows the word it was opened with.
 */
import { enableTooltips, send } from "./src/pageKit.js";
import { softKeys } from "./src/jelly.js";
import { mountMedia } from "./src/smart/mediaView.js";

const [token, kind] = location.hash.slice(1).split(":");
history.replaceState(null, "", location.pathname);
const root = document.getElementById("view-media");
const tab = await chrome.tabs.getCurrent();
if (tab && (await send({ type: "media-frame-open", token }))?.success) {
  const say = (does, more) => chrome.tabs.sendMessage(tab.id, { type: "ss-media", does, ...more }, { frameId: 0 }).catch(() => {});
  root.hidden = false;
  const media = mountMedia(root, { told: (which) => say("kind", { kind: which }) });
  if (kind) media.show(kind);
  media.look(tab);
  enableTooltips();
  softKeys(document);
  say("ready");
  chrome.runtime.onMessage.addListener((m, from) => {
    if (m?.type === "media-frame-show" && from.tab?.id === tab.id) media.show(m.kind);
  });
  chrome.tabs.onUpdated.addListener(async (id, change) => {
    if (id === tab.id && (change.title || change.url)) media.look(await chrome.tabs.get(id));
  });
  // Whatever is open in here is shut first.
  addEventListener("keydown", (e) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector(".is-finding, :popover-open, dialog[open]") && say("close"));
  addEventListener("dragstart", () => say("away"));
}
