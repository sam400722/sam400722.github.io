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
      mode = "unlock"; keyFilePath = st.keyFile;
      return showVault();
    }
    await realShowLock();
    $("lockHint").textContent += " This is the demo: any password unlocks it.";
  };
}
