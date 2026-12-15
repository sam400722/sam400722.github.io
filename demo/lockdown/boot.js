// The demo's start: the real app opens on its lock screen; the demo opens straight into the made-up vault. After
// a lock (the Lock button, or 5 minutes idle) the real lock screen shows, and any password unlocks it again.
"use strict";
{
  const realShowLock = showLock;
  let first = true;
  window.showLock = async function () {
    if (first) {
      first = false;
      st = await invoke("status");
      document.body.classList.toggle("mobile", st.mobile); // what the real lock screen does first
      // A phone has no window buttons, but this demo fills the portfolio page: keep Close, so it can be left.
      if (st.mobile) document.head.append(Object.assign(document.createElement("style"), {
        textContent: "body.mobile .title-bar-controls:has(#winClose){display:flex}body.mobile #winMin,body.mobile #winMax{display:none}" }));
      mode = "unlock"; keyFilePath = st.keyFile;
      return showVault();
    }
    await realShowLock();
    $("lockHint").textContent += " This is the demo: any password unlocks it.";
  };
}
