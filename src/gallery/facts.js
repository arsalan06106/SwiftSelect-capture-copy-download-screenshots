/**
 * What this is and where it runs: SwiftSelect's version, the browser, the
 * system. Shown on the About card, and added to feedback when the person
 * lets it. Nothing about the person is in it.
 */
import { bead } from "../icons/index.js";
import { logo } from "../icons/logo.js";

export function facts() {
  const data = navigator.userAgentData;
  const brand = data?.brands.find((b) => !/not.?a.?brand|chromium/i.test(b.brand));
  const browser = brand ? `${brand.brand.replace(/^(Google|Microsoft) /, "")} ${brand.version}` : `Chrome ${/Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] || ""}`.trim();
  return { version: chrome.runtime.getManifest().version, browser, system: data?.platform || navigator.platform || "" };
}

/** On one line, for a letter. */
export function factsLine() {
  const { version, browser, system } = facts();
  return [`SwiftSelect ${version}`, browser, system].filter(Boolean).join(" · ");
}

/** `beside` the name and the mark: the version needs no mark of its own there, and the system can go. */
export function factsHtml({ beside = false } = {}) {
  const { version, browser, system } = facts();
  const fact = (hue, sign, text) => (text ? `<span class="ss-label ss-fact" data-hue="${hue}">${sign}${text.replace(/[<>&"]/g, "")}</span>` : "");
  if (beside) return fact("indigo", "", `Version ${version}`) + fact("teal", bead("globe"), browser);
  return fact("indigo", logo("", { still: true }), version) + fact("teal", bead("globe"), browser) + fact("slate", bead("system"), system);
}
