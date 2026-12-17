import assert from "node:assert/strict";
import { test } from "node:test";
import { createNativeStore, StorageType } from "state-shelf";

switch (process.argv[2]) {
  case "session-only":
    test("a failed local store does not prevent using the same ID with session storage", () => {
      const id = `state-shelf:${crypto.randomUUID()}`;
      assert.throws(() => globalThis.localStorage, "fixture requires native localStorage to be unavailable");

      assert.throws(() => createNativeStore(id));
      assert.equal(sessionStorage.getItem(id), null);

      const store = createNativeStore(id, {}, StorageType.Session);
      try {
        store.set("theme", "dark");
        assert.throws(() => createNativeStore(id, {}, StorageType.Local, true));
        assert.equal(createNativeStore(id, {}, StorageType.Session, true), store);
        assert.equal(store.get("theme"), "dark");
        assert.equal(JSON.parse(sessionStorage.getItem(id)).theme, "dark");
      } finally {
        store.cleanup();
        sessionStorage.removeItem(id);
      }
    });
    break;

  case "both":
    test("rejects a duplicate ID without changing either storage area", () => {
      const id = `state-shelf:${crypto.randomUUID()}`;
      const store = createNativeStore(id);

      try {
        store.set("theme", "dark");
        const persisted = localStorage.getItem(id);
        assert.throws(() => createNativeStore(id, {}, StorageType.Session));
        assert.equal(store.get("theme"), "dark");
        assert.equal(localStorage.getItem(id), persisted);
        assert.equal(sessionStorage.getItem(id), null);

        const reused = createNativeStore(id, {}, StorageType.Session, true);
        assert.equal(reused, store);
        reused.set("theme", "light");
        assert.equal(JSON.parse(localStorage.getItem(id)).theme, "light");
        assert.equal(sessionStorage.getItem(id), null);
      } finally {
        store.cleanup();
        localStorage.removeItem(id);
        sessionStorage.removeItem(id);
      }
    });

    test("leaves malformed persisted JSON untouched and allows a later write", () => {
      const id = `state-shelf:${crypto.randomUUID()}`;
      const malformed = "{";
      sessionStorage.setItem(id, malformed);
      try {
        const store = createNativeStore(id, {}, StorageType.Session);
        try {
          assert.equal(store.get("theme"), void 0);
          assert.equal(sessionStorage.getItem(id), malformed);
          store.set("theme", "dark");
          assert.equal(JSON.parse(sessionStorage.getItem(id)).theme, "dark");
        } finally {
          store.cleanup();
        }
      } finally {
        sessionStorage.removeItem(id);
      }
    });

    for (const storageType of [StorageType.Local, StorageType.Session]) {
      test(`persists and restores values in ${storageType} storage`, () => {
        const id = `state-shelf:${crypto.randomUUID()}`;
        const [target, other] =
          storageType === StorageType.Local ? [localStorage, sessionStorage] : [sessionStorage, localStorage];
        const store = createNativeStore(
          id,
          {
            increment() {
              this.set("count", this.get("count") + 1);
            },
          },
          storageType,
        );

        try {
          assert.deepEqual(store.state, {});
          target.setItem(id, JSON.stringify({ count: 1 }));
          assert.equal(store.get("count"), 1);
          store.increment();
          assert.equal(JSON.parse(target.getItem(id)).count, 2);
          assert.equal(other.getItem(id), null);

          target.setItem(id, JSON.stringify({ count: 3, saved: true }));
          store.load();
          assert.equal(store.get("count"), 3);
          store.delete("count");
          const saved = JSON.parse(target.getItem(id));
          assert.equal(saved.count, void 0);
          assert.equal(saved.saved, true);
          assert.equal(store.get("count"), void 0);

          store.clear();
          assert.deepEqual(store.state, {});
          assert.equal(target.getItem(id), null);
          assert.equal(other.getItem(id), null);
        } finally {
          store.cleanup();
          target.removeItem(id);
          other.removeItem(id);
        }
      });
    }

    test("releases the ID on cleanup while keeping data for a new instance", () => {
      const id = `state-shelf:${crypto.randomUUID()}`;
      const original = createNativeStore(id);
      let reopened = null;

      try {
        original.set("theme", "dark");
        original.cleanup();
        reopened = createNativeStore(id);
        assert.notEqual(reopened, original);
        assert.equal(reopened.get("theme"), "dark");
      } finally {
        (reopened ?? original).cleanup();
        localStorage.removeItem(id);
      }
    });

    test("without a window, reuses the session store across async calls and restores data after cleanup", async () => {
      assert.equal(typeof window, "undefined");
      const id = `state-shelf:${crypto.randomUUID()}`;
      const original = await Promise.resolve().then(() => createNativeStore(id, {}, StorageType.Session));
      let reopened = null;

      try {
        original.set("count", 3);
        assert.equal(await Promise.resolve().then(() => createNativeStore(id, {}, StorageType.Session, true)), original);
        original.cleanup();
        reopened = createNativeStore(id, {}, StorageType.Session);
        assert.notEqual(reopened, original);
        assert.equal(reopened.get("count"), 3);
      } finally {
        (reopened ?? original).cleanup();
        sessionStorage.removeItem(id);
      }
    });
    break;

  default:
    throw new Error("Select either session-only or both Web Storage areas");
}
