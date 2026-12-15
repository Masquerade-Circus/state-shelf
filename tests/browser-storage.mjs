// Call with the real package exports from a browser page served on a local,
// dedicated origin. A same-origin frame generates actual StorageEvents.
export async function verifyBrowserStorage({ createNativeStore, StorageType }) {
  const id = `state-shelf:${crypto.randomUUID()}`;
  const marker = `${id}:marker`;
  const frame = document.createElement("iframe");
  const local = createNativeStore(id);
  let session = null;
  let localReleased = false;

  try {
    local.set("theme", "dark");
    const persisted = localStorage.getItem(id);
    let duplicate = null;
    let rejected = false;
    try {
      duplicate = createNativeStore(id, {}, StorageType.Session);
    } catch {
      rejected = true;
    }
    duplicate?.cleanup();
    if (!rejected || localStorage.getItem(id) !== persisted || sessionStorage.getItem(id) !== null) {
      throw new Error("A duplicate browser ID was accepted or changed persisted data");
    }
    if (createNativeStore(id, {}, StorageType.Local, true) !== local) {
      throw new Error("The browser did not reuse the registered store");
    }

    session = createNativeStore(`${id}:session`, {}, StorageType.Session);
    session.set("theme", "dark");
    document.body.append(frame);
    const peer = frame.contentWindow;
    const peerLocal = peer.localStorage;
    const peerSession = peer.sessionStorage;

    // The marker is queued after each write, including when the store must ignore it.
    function observePeerWrite(write) {
      return new Promise((resolve, reject) => {
        const timeout = AbortSignal.timeout(3000);
        timeout.addEventListener("abort", () => reject(new Error("No storage event from peer document")));
        window.addEventListener(
          "storage",
          function onMarker(event) {
            if (event.key === marker) {
              window.removeEventListener("storage", onMarker);
              resolve();
            }
          },
          { signal: timeout },
        );
        write();
        peerLocal.setItem(marker, crypto.randomUUID());
      });
    }

    await observePeerWrite(() => peerLocal.setItem(`${id}:other`, JSON.stringify({ theme: "other" })));
    if (local.get("theme") !== "dark") {
      throw new Error("An unrelated storage key changed the local store");
    }

    await observePeerWrite(() => peerLocal.setItem(id, "{"));
    if (local.get("theme") !== "dark") {
      throw new Error("Malformed JSON from the peer replaced the current state");
    }

    await observePeerWrite(() => peerSession.setItem(`${id}:session`, JSON.stringify({ theme: "peer" })));
    if (session.get("theme") !== "dark") {
      throw new Error("A peer storage event changed the session store");
    }

    await observePeerWrite(() => peerLocal.setItem(id, JSON.stringify({ theme: "light" })));
    if (local.get("theme") !== "light") {
      throw new Error("A local storage write from another document did not update the store");
    }

    await observePeerWrite(() => peerLocal.removeItem(id));
    if (local.state.theme !== void 0 || localStorage.getItem(id) !== null) {
      throw new Error("Removing the persisted key did not clear memory or recreated the key");
    }

    local.cleanup();
    localReleased = true;
    await observePeerWrite(() => peerLocal.setItem(id, JSON.stringify({ theme: "after cleanup" })));
    if (local.state.theme !== void 0) {
      throw new Error("A cleaned-up store still received storage events");
    }
  } finally {
    if (!localReleased) {
      local.cleanup();
    }
    session?.cleanup();
    frame.remove();
    localStorage.removeItem(id);
    localStorage.removeItem(`${id}:other`);
    localStorage.removeItem(marker);
    sessionStorage.removeItem(id);
    sessionStorage.removeItem(`${id}:session`);
  }
}
