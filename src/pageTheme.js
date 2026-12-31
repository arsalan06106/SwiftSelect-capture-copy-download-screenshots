/**
 * Theme bootstrap for extension pages. Loaded as a classic script in <head>
 * so the right palette is on <html> before first paint (no flash).
 *
 * Preference lives in chrome.storage.local.userTheme: system | light | dark.
 * A localStorage mirror makes the very first frame correct, because
 * chrome.storage is asynchronous.
 */
(function () {
  var root = document.documentElement;
  var media = window.matchMedia("(prefers-color-scheme: dark)");
  var pref = "system";
  // The menu of the icon is laid out right from its first frame (pages.css):
  // Chrome makes its window as large as what is in it.
  var view = new URLSearchParams(location.search).get("view");
  if (view) root.dataset.view = view;
  // As tall as it was last time, from the first frame: what arrives a moment
  // later (the recent pictures) does not make the window jump.
  try {
    var was = localStorage.getItem("popupHeight:" + (view || "page"));
    if (was) root.style.setProperty("--popup-was", was + "px");
  } catch (e) {}

  // System (follow the OS) unless the user picked Light or Dark in Settings.
  function normalize(value) {
    return value === "dark" || value === "light" ? value : "system";
  }

  function apply() {
    // In the toolbar's panel it is as the glass there: that goes by the page.
    var lent = /:(dark|light)$/.exec(location.hash);
    var resolved = pref === "system" ? (lent ? lent[1] : media.matches ? "dark" : "light") : pref;
    root.dataset.theme = resolved;
    root.dataset.themePref = pref;
  }

  // Colour is one setting (dynamic | calm | plain); the palette and how much
  // of the interface wears it follow from it. On Dynamic the whole
  // extension wears one colour at a time: every page and the toolbar on
  // web pages share the choice in chrome.storage.local "ssLook", which moves
  // on at most every half hour (src/capture/utils.js pickToolbarLook). A
  // localStorage mirror gives the very first frame the right colour.
  // Green (forest) and grey (balanced) are left out of the rotation.
  var DYNAMIC = ["ocean", "aurora", "sunset"];
  var LOOK_TTL = 30 * 60 * 1000;
  var current = null;
  var shared = null;
  function setColour(mode) {
    var m = mode === "calm" || mode === "plain" ? mode : "dynamic";
    var palette = "balanced";
    var tint = "full";
    if (m === "plain") {
      palette = "mono";
      tint = "none";
    } else if (m === "dynamic") {
      if (!shared) {
        try {
          shared = localStorage.getItem("ss-last-palette");
        } catch (e) {}
      }
      palette = DYNAMIC.indexOf(shared) >= 0 ? shared : DYNAMIC[0];
      tint = "hybrid";
    }
    current = m;
    root.dataset.colour = m;
    root.dataset.palette = palette;
    root.dataset.tint = tint;
    try {
      localStorage.setItem("ss-colour", m);
    } catch (e) {}
  }
  function adoptLook(v, mayPick) {
    var fresh = v && DYNAMIC.indexOf(v.name) >= 0 && Date.now() - (Number(v.at) || 0) < LOOK_TTL;
    if (fresh || (v && DYNAMIC.indexOf(v.name) >= 0 && !mayPick)) {
      shared = v.name;
    } else if (mayPick && current === "dynamic") {
      var last = v && v.name;
      var choices = DYNAMIC.filter(function (p) {
        return p !== last;
      });
      shared = choices[Math.floor(Math.random() * choices.length)];
      try {
        chrome.storage.local.set({ ssLook: { name: shared, at: Date.now() } });
      } catch (e) {}
    }
    try {
      localStorage.setItem("ss-last-palette", shared);
    } catch (e) {}
    if (current === "dynamic") root.dataset.palette = shared;
  }

  try {
    pref = normalize(localStorage.getItem("ss-theme"));
    setColour(localStorage.getItem("ss-colour"));
  } catch (e) {
    setColour();
  }
  apply();

  media.addEventListener("change", apply);
  // A switch made while this page was hidden may arrive without an event.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") apply();
  });
  window.addEventListener("focus", apply);

  function adopt(value) {
    pref = normalize(value);
    try {
      localStorage.setItem("ss-theme", pref);
    } catch (e) {}
    apply();
  }

  try {
    chrome.storage.local.get(["userTheme", "uiColour", "ssLook"], function (data) {
      adopt(data && data.userTheme);
      setColour(data && data.uiColour);
      adoptLook(data && data.ssLook, true);
    });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local") return;
      if (changes.userTheme) adopt(changes.userTheme.newValue);
      if (changes.uiColour) setColour(changes.uiColour.newValue);
      if (changes.ssLook) adoptLook(changes.ssLook.newValue, false);
    });
  } catch (e) {}
})();
