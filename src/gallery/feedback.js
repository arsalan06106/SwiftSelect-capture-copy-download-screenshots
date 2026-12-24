/**
 * Feedback: a problem or an idea. It can be written here and goes along to
 * GitHub or into a letter, or be written there from the start: both keys
 * always work. SwiftSelect itself sends nothing.
 *
 * A review is another matter: it is written at the Chrome Web Store, so here
 * there is only the way to it, on a pane of its own.
 *
 * It wears the text window's looks (design/text.css) and design/about.css.
 */
import { bead, white } from "../icons/index.js";
import { jellyIn, jellyOut, softKeys } from "../jelly.js";
import { slidePill } from "../shared.js";
import { icon } from "../pageKit.js";
import { LINKS, issueLink, mailLink } from "../links.js";
import { factsHtml, factsLine } from "./facts.js";

const DRAFT = "feedback";
const KINDS = {
  problem: { label: "Problem", sign: "bug", ask: "What happened, and what did you expect? Or write it on GitHub." },
  idea: { label: "Idea", sign: "bulb", ask: "What would make SwiftSelect better for you? Or write it on GitHub." },
};

export function openFeedback({ dark = false, look = "", kind = "" } = {}) {
  let draft = {};
  try {
    draft = JSON.parse(sessionStorage.getItem(DRAFT)) || {};
  } catch {}
  let now = KINDS[kind] ? kind : KINDS[draft.kind] ? draft.kind : "problem";

  const win = document.createElement("dialog");
  win.className = `ss-read ss-feedback ${dark ? "qs-theme-glass-dark" : ""}`;
  if (look) win.dataset.look = look;
  win.setAttribute("aria-labelledby", "ss-feedback-title");
  win.innerHTML = `
    <header class="ss-read-head">
      <span class="ss-read-tile">${bead("chat")}</span>
      <div class="ss-read-names"><h1 id="ss-feedback-title">Send feedback</h1><p>Write it here, or go straight to GitHub.</p></div>
      <button type="button" class="ss-read-key is-round" data-do="close" aria-label="Close">${bead("close")}</button>
    </header>
    <div class="ss-read-tools"><div class="ss-read-ways" role="radiogroup" aria-label="What it is about">
      ${Object.entries(KINDS).map(([id, { label, sign }]) => `<button type="button" role="radio" data-kind="${id}">${bead(sign)}${label}</button>`).join("")}
    </div></div>
    <textarea class="ss-read-area" dir="auto" maxlength="5000" aria-label="Your feedback"></textarea>
    <div class="fb-facts">
      <span><b id="fb-facts-name">Add what it runs on</b><span class="ss-facts">${factsHtml()}</span></span>
      <button type="button" class="switch" role="switch" aria-checked="true" aria-labelledby="fb-facts-name"></button>
    </div>
    <footer class="ss-read-foot">
      <p class="ss-read-note is-on">Anyone can read GitHub. An email is private.</p>
      <button type="button" class="ss-read-key" data-do="mail">${bead("mail")}<span>Email</span></button>
      <button type="button" class="ss-read-key is-main ss-tinted" data-hue="blue" data-do="go">${white("github")}<span></span></button>
    </footer>
    <div class="fb-praise">
      ${bead("star")}
      <span><b>Happy with it?</b>Say so on the Chrome Web Store.</span>
      <button type="button" class="ss-read-key" data-do="review"><span class="fb-stars" aria-hidden="true">${icon("star").repeat(5)}</span><span>Write a review</span></button>
    </div>`;
  const $ = (sel) => win.querySelector(sel);
  const area = $("textarea");
  const share = $(".switch");
  area.value = draft.text || "";

  function show({ move = true } = {}) {
    for (const b of win.querySelectorAll("[data-kind]")) {
      b.setAttribute("aria-checked", String(b.dataset.kind === now));
      b.tabIndex = b.dataset.kind === now ? 0 : -1;
    }
    if (move) slidePill($(".ss-read-ways"), $(`[data-kind="${now}"]`));
    area.placeholder = KINDS[now].ask;
    tell();
  }
  const tell = () => {
    $('[data-do="go"] > span').textContent = area.value.trim() ? "Continue on GitHub" : "Open GitHub";
  };

  let closing = false;
  async function close({ sent = false } = {}) {
    if (closing) return;
    closing = true;
    sessionStorage.setItem(DRAFT, JSON.stringify({ kind: now, text: sent ? "" : area.value }));
    await jellyOut(win, { to: "0.96 0.95", shift: "0 8px" });
    if (win.open) win.close();
    win.remove();
  }
  win.addEventListener("click", (e) => {
    const key = e.target.closest("button");
    if (!key) return;
    if (key.dataset.kind) {
      now = key.dataset.kind;
      show();
      key.focus();
    }
    if (key === share) return share.setAttribute("aria-checked", String(share.getAttribute("aria-checked") !== "true"));
    const said = { kind: now, text: area.value, about: share.getAttribute("aria-checked") === "true" ? factsLine() : "" };
    if (key.dataset.do === "close") close();
    if (key.dataset.do === "review") {
      chrome.tabs.create({ url: LINKS.reviews });
      close();
    }
    if (key.dataset.do === "mail") {
      chrome.tabs.create({ url: mailLink(said) });
      close(); // the letter may still be thrown away there, so the words stay here
    }
    if (key.dataset.do === "go") {
      chrome.tabs.create({ url: issueLink(said) });
      close({ sent: true });
    }
  });
  $(".ss-read-ways").addEventListener("keydown", (e) => {
    if (!/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const ids = Object.keys(KINDS);
    $(`[data-kind="${ids[(ids.indexOf(now) + 1) % ids.length]}"]`).click();
  });
  area.addEventListener("input", tell);
  win.addEventListener("cancel", (e) => {
    e.preventDefault();
    close();
  });
  win.addEventListener("keydown", (e) => e.stopPropagation()); // not for the Gallery's shortcuts
  // What was written stays for the next time, so a press beside it may close it.
  win.addEventListener("pointerdown", (e) => {
    const r = win.getBoundingClientRect();
    if (e.target === win && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) close();
  });

  document.body.append(win);
  softKeys(win);
  show({ move: false });
  win.showModal();
  area.focus();
  requestAnimationFrame(() => slidePill($(".ss-read-ways"), $(`[data-kind="${now}"]`)));
  jellyIn(win, { from: "0.94 0.92", shift: "0 14px" });
}
