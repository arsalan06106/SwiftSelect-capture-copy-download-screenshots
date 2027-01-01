/**
 * Settings controller, mounted by the Gallery's Settings view. Every control writes straight to
 * chrome.storage.local; the page re-renders from storage.onChanged, so it
 * stays correct when a setting is changed from the context menu or a
 * second Settings tab.
 */
import {
  DEFAULTS,
  getSettings,
  setSettings,
  buildFilename,
  formatInfo,
  wantsCopy,
  wantsDownload,
  destinationFromToggles,
} from "./src/settings.js";
import { getStats, formatBytes, onGalleryChange, emptyTrash, countTexts, clearTexts } from "./src/storage.js";
import { hydrateIcons, mountPill, formatNumber, formatRelative, confirmDialog, toast } from "./src/pageKit.js";
import { mountPlaces } from "./src/settingsPlaces.js";
import { label } from "./src/labels.js";
import { keysToHtml, rangeFill } from "./src/shared.js";

const $ = (id) => document.getElementById(id);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

let settings = { ...DEFAULTS };
const pillSyncs = [];

// ─── Save feedback ───────────────────────────────────────────────────

let syncTimer = 0;

async function save(patch) {
  const sync = $("sync");
  clearTimeout(syncTimer);
  sync.classList.remove("is-saved", "is-error");
  sync.classList.add("is-saving");
  $("sync-text").textContent = "Saving…";
  const ok = await setSettings(patch);
  sync.classList.remove("is-saving");
  void sync.offsetWidth; // restart the pop
  sync.classList.add(ok ? "is-saved" : "is-error");
  $("sync-text").textContent = ok ? "Saved just now" : "Could not save";
  syncTimer = setTimeout(() => {
    sync.classList.remove("is-saved");
    if (ok) $("sync-text").textContent = "All changes saved";
  }, 2400);
}

// ─── Rendering from state ────────────────────────────────────────────

function renderSegments() {
  document.querySelectorAll("#settings-view .seg[data-key]").forEach((seg) => {
    const value = String(settings[seg.dataset.key]);
    seg.querySelectorAll("button").forEach((btn) => {
      const on = btn.dataset.value === value;
      btn.setAttribute("aria-checked", String(on));
      btn.tabIndex = on ? 0 : -1;
    });
  });
  pillSyncs.forEach((sync) => sync());
}

function renderQuality() {
  const lossless = settings.outputFormat === "png";
  const input = $("quality");
  input.disabled = lossless;
  input.value = String(settings.outputQuality);
  $("quality-value").textContent = lossless ? "Lossless" : `${Math.round(settings.outputQuality * 100)}%`;
  rangeFill(input);
  $("quality-wrap").classList.toggle("is-off", lossless);
  $("quality-note").textContent = lossless
    ? "PNG is lossless, so quality does not apply."
    : "Higher is sharper and larger.";
}

function renderToggles() {
  $("auto-copy").setAttribute("aria-checked", String(wantsCopy(settings.outputDestination)));
  $("auto-download").setAttribute("aria-checked", String(wantsDownload(settings.outputDestination)));
  $("save-gallery").setAttribute("aria-checked", String(settings.saveToGallery));
  document.querySelectorAll(".ss-switch[data-bool]").forEach((sw) => {
    sw.setAttribute("aria-checked", String(!!settings[sw.dataset.bool]));
  });
  // Closed, it is on no page, whatever it was switched to before.
  const closed = settings.clipShelf && settings.clipClosed;
  if (closed) $("clip-shelf").setAttribute("aria-checked", "false");
  $("clip-closed").hidden = !closed;
  document.querySelectorAll(".shortcut-block[data-block]").forEach((block) => {
    block.classList.toggle("is-off", !settings[block.dataset.block]);
  });
}

function renderTemplatePreview() {
  const template = $("template").value.trim() || DEFAULTS.filenameTemplate;
  $("template-preview").textContent = buildFilename(template, {
    title: "Quarterly report",
    url: "https://www.example.com/reports/q3",
    type: "fullpage",
    ext: formatInfo(settings.outputFormat).ext,
  });
}

function render() {
  renderSegments();
  renderQuality();
  renderToggles();
  if (document.activeElement !== $("template")) $("template").value = settings.filenameTemplate;
  renderTemplatePreview();
}

// ─── Shortcuts table ─────────────────────────────────────────────────

async function renderShortcuts() {
  const body = $("global-shortcuts");
  let commands = [];
  try {
    commands = await chrome.commands.getAll();
  } catch {}
  const labels = {
    "activate-selection": "Select an area",
    "capture-visible-download": "Visible area",
    "capture-horizontal": "Full width",
    "capture-full-page": "Full page",
    "capture-timer": "Capture after a delay",
    "capture-last-region": "Repeat the last area",
    "copy-text": "Copy text",
    "capture-several": "Several areas",
    "capture-panel": "Whole panel",
    "clip-moment": "Clip a moment of a video",
    "record-tab": "Record, or stop recording",
    "open-clipboard": "Open the clipboard",
  };
  body.replaceChildren();
  for (const cmd of commands) {
    if (!labels[cmd.name]) continue;
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    name.textContent = labels[cmd.name];
    const keys = document.createElement("td");
    keys.innerHTML = cmd.shortcut ? keysToHtml(cmd.shortcut) : '<span class="unset">Not set</span>';
    tr.append(name, keys);
    body.appendChild(tr);
  }
  if (isMac) document.querySelectorAll("[data-mod]").forEach((el) => (el.textContent = "⌘"));
}

async function renderGallerySummary() {
  try {
    const { count, bytes, trashCount, trashBytes } = await getStats();
    $("storage-summary").replaceChildren(
      label(`${formatNumber(count)} capture${count === 1 ? "" : "s"}`, "blue"),
      label(`${formatBytes(bytes + trashBytes)} used`, "slate"),
      ...(trashCount ? [label(`${formatNumber(trashCount)} in Trash`, "red")] : []),
    );
    $("empty-trash").hidden = !trashCount;
    const { lastBackup } = await chrome.storage.local.get("lastBackup");
    $("backup-note").textContent = lastBackup
      ? `Last saved ${formatRelative(lastBackup.at).toLowerCase()}, ${formatNumber(lastBackup.count)} capture${lastBackup.count === 1 ? "" : "s"}. Removing SwiftSelect from Chrome deletes the Gallery.`
      : "Removing SwiftSelect from Chrome also deletes the Gallery. A backup keeps all of it in one ZIP file.";
    const texts = await countTexts();
    $("delete-texts").hidden = !texts;
    $("keep-text-note").textContent = texts
      ? `Find a capture by any word in it. The text of ${formatNumber(texts)} capture${texts === 1 ? " is" : "s is"} kept on this device.`
      : "Find a capture by any word in it, and copy or select its text later.";
  } catch {}
}

// ─── Wiring ──────────────────────────────────────────────────────────

function wireSegments() {
  document.querySelectorAll("#settings-view .seg[data-key]").forEach((seg) => {
    pillSyncs.push(mountPill(seg, '[aria-checked="true"]'));
    const key = seg.dataset.key;
    const cast = (v) => (seg.dataset.type === "number" ? Number(v) : v);

    const choose = (btn) => {
      settings = { ...settings, [key]: cast(btn.dataset.value) };
      render();
      btn.focus();
      save({ [key]: cast(btn.dataset.value) });
    };

    seg.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-value]");
      if (btn) choose(btn);
    });

    // Radio group keyboard model: arrows move and select.
    seg.addEventListener("keydown", (e) => {
      const buttons = [...seg.querySelectorAll("button[data-value]")];
      const i = buttons.indexOf(document.activeElement);
      if (i === -1) return;
      let next = -1;
      if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % buttons.length;
      if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + buttons.length) % buttons.length;
      if (next !== -1) {
        e.preventDefault();
        choose(buttons[next]);
      }
    });
  });
}

function wireQuality() {
  const input = $("quality");
  let timer = 0;
  input.addEventListener("input", () => {
    settings = { ...settings, outputQuality: Number(input.value) };
    renderQuality();
    renderTemplatePreview();
    clearTimeout(timer);
    timer = setTimeout(() => save({ outputQuality: settings.outputQuality }), 160);
  });
}

function wireToggles() {
  const flip = (el) => el.getAttribute("aria-checked") !== "true";

  const saveDestination = () => {
    const destination = destinationFromToggles(
      $("auto-copy").getAttribute("aria-checked") === "true",
      $("auto-download").getAttribute("aria-checked") === "true",
    );
    settings = { ...settings, outputDestination: destination };
    save({ outputDestination: destination });
  };

  $("auto-copy").addEventListener("click", (e) => {
    e.currentTarget.setAttribute("aria-checked", String(flip(e.currentTarget)));
    saveDestination();
  });
  $("auto-download").addEventListener("click", (e) => {
    e.currentTarget.setAttribute("aria-checked", String(flip(e.currentTarget)));
    saveDestination();
  });
  document.querySelectorAll(".ss-switch[data-bool]").forEach((sw) => {
    sw.addEventListener("click", () => {
      const key = sw.dataset.bool;
      const on = sw.getAttribute("aria-checked") !== "true";
      const change = { [key]: on };
      // Copies are remembered only where the clipboard is.
      if (key === "clipAll" && on) {
        change.clipShelf = true;
        // Pictures and Copy buttons: Chrome asks whether we may read them.
        chrome.permissions.request({ permissions: ["clipboardRead"] }).catch(() => {});
        chrome.storage.local.set({ clipAsked: true, clipReadAsked: true });
      }
      if (key === "clipShelf") Object.assign(change, on ? { clipClosed: false } : { clipAll: false });
      if (!on && ["clipShelf", "clipAll"].includes(key)) change.clipAsked = true;
      settings = { ...settings, ...change };
      renderToggles();
      save(change);
    });
  });
  $("save-gallery").addEventListener("click", (e) => {
    const on = flip(e.currentTarget);
    e.currentTarget.setAttribute("aria-checked", String(on));
    settings = { ...settings, saveToGallery: on };
    save({ saveToGallery: on });
  });
}

function wireTemplate() {
  const input = $("template");
  let timer = 0;

  const commit = () => {
    const value = input.value.trim() || DEFAULTS.filenameTemplate;
    settings = { ...settings, filenameTemplate: value };
    save({ filenameTemplate: value });
  };

  input.addEventListener("input", () => {
    renderTemplatePreview();
    clearTimeout(timer);
    timer = setTimeout(commit, 350);
  });
  input.addEventListener("blur", () => {
    if (!input.value.trim()) {
      input.value = DEFAULTS.filenameTemplate;
      renderTemplatePreview();
      commit();
    }
  });

  $("template-chips").addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.setRangeText(chip.dataset.tag, start, end, "end");
    input.focus();
    renderTemplatePreview();
    clearTimeout(timer);
    commit();
  });
}

let mounted = false;

/** Wire the Settings view once, the first time it is shown. */
export async function mountSettings() {
  if (mounted) {
    pillSyncs.forEach((sync) => sync());
    renderShortcuts();
    renderGallerySummary();
    return;
  }
  mounted = true;
  mountPlaces();
  hydrateIcons();
  if ($("version")) $("version").textContent = `v${chrome.runtime.getManifest().version}`;

  settings = await getSettings();
  wireSegments();
  wireQuality();
  wireToggles();
  wireTemplate();
  render();
  renderShortcuts();
  renderGallerySummary();

  $("open-shortcuts").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
  $("empty-trash").addEventListener("click", async () => {
    const { trashCount } = await getStats();
    const ok = await confirmDialog({
      title: "Empty Trash?",
      body: `${formatNumber(trashCount)} capture${trashCount === 1 ? "" : "s"} will be deleted forever. This cannot be undone.`,
      confirm: "Empty Trash",
    });
    if (!ok) return;
    const n = await emptyTrash();
    renderGallerySummary();
    toast(`${formatNumber(n)} deleted forever`, { icon: "trash" });
  });

  const saveKey = $("backup-save");
  const restoreKey = $("backup-restore");
  /** The key says how far it is; both rest while one works. */
  const working = async (key, verb, work) => {
    const label = key.querySelector("span");
    const was = label.textContent;
    saveKey.disabled = restoreKey.disabled = true;
    label.textContent = `${verb}…`;
    try {
      await work((done, of) => (label.textContent = `${verb} ${Math.round((done / of) * 100)}%`));
    } finally {
      label.textContent = was;
      saveKey.disabled = restoreKey.disabled = false;
      renderGallerySummary();
    }
  };
  saveKey.addEventListener("click", () => working(saveKey, "Saving", async (step) => (await import("./src/gallery/backupKeys.js")).runBackup(step)));
  restoreKey.addEventListener("click", () => $("backup-file").click());
  $("backup-file").addEventListener("change", (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (file) working(restoreKey, "Restoring", async (step) => (await import("./src/gallery/backupKeys.js")).runRestore(file, step));
  });

  $("delete-texts").addEventListener("click", async () => {
    const n = await countTexts();
    const ok = await confirmDialog({
      title: "Delete the kept text?",
      body: `The text of ${formatNumber(n)} capture${n === 1 ? "" : "s"} is deleted from this device. The pictures stay, but can no longer be found by the words in them.`,
      confirm: "Delete text",
    });
    if (!ok) return;
    await clearTexts();
    renderGallerySummary();
    toast("Kept text deleted", { icon: "trash" });
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    settings = await getSettings();
    // What was kept a moment ago does not pull the handle back from under the pointer.
    if ($("quality").matches(":active")) settings.outputQuality = Number($("quality").value);
    render();
  });
  onGalleryChange(renderGallerySummary);
  // Shortcuts may have been edited on chrome://extensions/shortcuts.
  window.addEventListener("focus", renderShortcuts);
}
