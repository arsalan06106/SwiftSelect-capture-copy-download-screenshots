/**
 * Settings tab of the capture toolbar's panel: the settings people change
 * most, applied the moment they change, laid out to fit without scrolling.
 * Shortcuts, retention and the file name template stay on the full
 * Settings page ("All settings").
 */
import { getSettings, setSettings, wantsCopy, wantsDownload, destinationFromToggles } from "./settings.js";
import { pickToolbarLook } from "./capture/utils.js";
import { rangeFill, slidePill } from "./shared.js";

function field(label, key, options) {
  return `<div class="qs-ps-field"><span class="qs-ps-label">${label}</span>
    <div class="qs-ps-seg" role="radiogroup" aria-label="${label}" data-key="${key}">${options
      .map(([v, text]) => `<button type="button" role="radio" data-value="${v}">${text}</button>`)
      .join("")}</div></div>`;
}

// Each option is a labelled mini switch: the label says what it does, the
// track and knob say whether it is on, the way every switch does.
function chip(key, label) {
  return `<button type="button" class="qs-ps-chip" role="switch" aria-label="${label}" data-toggle="${key}"><span class="qs-ps-chip-label">${label}</span><i class="qs-ps-knob" aria-hidden="true"></i></button>`;
}

export function mountSettingsTab(root) {
  root.innerHTML = `
    <div class="qs-ps">
      <div class="qs-ps-grid">
        ${field("Theme", "userTheme", [["light", "Light"], ["dark", "Dark"], ["system", "System"]])}
        ${field("Colour", "uiColour", [["dynamic", "Dynamic"], ["calm", "Calm"], ["plain", "Plain"]])}
        ${field("Format", "outputFormat", [["png", "PNG"], ["jpg", "JPG"], ["webp", "WebP"]])}
        ${field("Delay", "captureDelay", [["0", "Off"], ["3", "3 s"], ["5", "5 s"]])}
        ${field("Full page", "captureSpeed", [["fast", "Fast"], ["optimal", "Optimal"], ["lazy", "Lazy"]])}
        <div class="qs-ps-field qs-ps-quality">
          <span class="qs-ps-label">Quality</span>
          <b class="qs-ps-q"></b>
          <input type="range" min="50" max="100" step="1" data-range="outputQuality" aria-label="Quality">
        </div>
      </div>
      <div class="qs-ps-field">
        <span class="qs-ps-label">After a capture</span>
        <div class="qs-ps-chips">
          ${chip("copy", "Copy")}
          ${chip("download", "Save file")}
          ${chip("saveToGallery", "Gallery")}
          ${chip("captureFlash", "Flash")}
        </div>
      </div>
    </div>`;

  let settings = null;

  const render = () => {
    if (!settings) return;
    root.querySelectorAll(".qs-ps-seg").forEach((group) => {
      const value = String(settings[group.dataset.key]);
      group.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === value)));
      slidePill(group, group.querySelector('button[aria-checked="true"]'));
    });
    const lossless = settings.outputFormat === "png";
    const q = root.querySelector('[data-range="outputQuality"]');
    q.value = String(Math.round(settings.outputQuality * 100));
    q.disabled = lossless;
    rangeFill(q);
    root.querySelector(".qs-ps-quality").classList.toggle("is-off", lossless);
    root.querySelector(".qs-ps-q").textContent = lossless ? "Lossless" : q.value;
    const on = {
      copy: wantsCopy(settings.outputDestination),
      download: wantsDownload(settings.outputDestination),
      saveToGallery: settings.saveToGallery,
      captureFlash: settings.captureFlash,
    };
    root.querySelectorAll("[data-toggle]").forEach((b) => b.setAttribute("aria-checked", String(!!on[b.dataset.toggle])));
  };

  const save = (patch) => {
    settings = { ...settings, ...patch };
    render();
    setSettings(patch);
  };

  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !settings) return;
    const group = b.closest("[data-key]");
    if (group) {
      const key = group.dataset.key;
      const value = key === "captureDelay" ? Number(b.dataset.value) : b.dataset.value;
      save({ [key]: value });
      if (key === "uiColour") {
        // Show the change on this toolbar straight away.
        const guide = root.closest(".qs-guide");
        setTimeout(() => guide && (guide.dataset.look = pickToolbarLook()), 120);
      }
      return;
    }
    const t = b.dataset.toggle;
    if (!t) return;
    if (t === "copy" || t === "download") {
      const copy = t === "copy" ? !wantsCopy(settings.outputDestination) : wantsCopy(settings.outputDestination);
      const download = t === "download" ? !wantsDownload(settings.outputDestination) : wantsDownload(settings.outputDestination);
      save({ outputDestination: destinationFromToggles(copy, download) });
    } else {
      save({ [t]: !settings[t] });
    }
  });
  const range = root.querySelector('[data-range="outputQuality"]');
  range.addEventListener("input", () => {
    root.querySelector(".qs-ps-q").textContent = range.value;
    rangeFill(range);
  });
  range.addEventListener("change", () => save({ outputQuality: Number(range.value) / 100 }));

  // Stay in step with changes made elsewhere (the Settings page, another tab).
  const onChanged = (changes, area) => {
    if (!root.isConnected) {
      chrome.storage.onChanged.removeListener(onChanged);
      return;
    }
    if (area !== "local") return;
    getSettings().then((next) => {
      settings = next;
      render();
    });
  };
  try {
    chrome.storage.onChanged.addListener(onChanged);
  } catch {}

  getSettings().then((s) => {
    settings = s;
    render();
  });
}
