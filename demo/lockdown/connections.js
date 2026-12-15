// The connections window (desktop): the web of accounts (web.js) in a window of its own, so it can be made bigger
// than the main window. It reads the same analysis as the main window's dialog (Rust: analyze_links: plain fields
// only, never a password), and Rust closes it when the vault locks.
"use strict";
const T = window.__TAURI__;
const invoke = T.core.invoke;

function showText(text) {
  document.getElementById("content").replaceChildren(h("p", { class: "empty", text }));
}

async function load() {
  let r;
  try { r = await invoke("analyze_links"); } catch (e) { return showText(String(e)); }
  if (r.nodes.length < 2) return showText("Add at least two logins or identities first: this compares them with each other.");
  const web = buildWeb(r, (id) => invoke("open_in_main", { id }).catch(() => {}));
  web.tools.append(h("button", { class: "refresh", type: "button", text: "Analyze again", title: "Analyze again, after you've changed accounts", onclick: load }));
  document.getElementById("content").replaceChildren(web.tools, h("div", { class: "webPane" }, web.view, web.side), web.note);
  web.ready();
}

// The window frame (drawn by the page, as in the main window).
const win = T.window.getCurrentWindow();
document.getElementById("winMin").addEventListener("click", () => win.minimize());
document.getElementById("winMax").addEventListener("click", () => win.toggleMaximize());
document.getElementById("winClose").addEventListener("click", () => win.close());

// Opening "Analyze connections" again while this window is open analyzes again.
T.event.listen("connections-refresh", load);

// Activity here counts as using lockDown (the auto-lock), at most every 10 seconds.
let lastActive = 0;
for (const ev of ["pointerdown", "keydown", "wheel"]) {
  document.addEventListener(ev, () => {
    const now = Date.now();
    if (now - lastActive < 10000) return;
    lastActive = now;
    invoke("connections_active").catch(() => {});
  }, { passive: true });
}
// No browser menu (Back, Reload, Print, Inspect), as in the main window.
document.addEventListener("contextmenu", (e) => e.preventDefault());

load();
