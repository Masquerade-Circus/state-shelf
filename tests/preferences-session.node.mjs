import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { isAbsolute } from "node:path";
import { test } from "node:test";
import { createContext } from "contextbox";
import { id, openStore } from "./preferences-store.mjs";

const host = process.env.STATE_SHELF_TEST_HOST;
if (typeof host !== "string" || !isAbsolute(host)) {
  throw new Error("STATE_SHELF_TEST_HOST must point to the absolute path of the compiled Valyrian.js Node entry");
}

const { NodeRuntime, ServerStorage } = createRequire(import.meta.url)(host);
assert.ok(sessionStorage instanceof ServerStorage);

const requestContext = new ServerStorage();
createContext({
  storeKey: Symbol("state-shelf-test:context"),
  getActiveStore: () => (requestContext.isContextActive() ? requestContext.store : null),
});

function runSession({ sessions, identity, use }) {
  return NodeRuntime.run(async () => {
    // The host restores and saves only the persisted Web Storage record for this fixture.
    const saved = sessions.get(identity);
    if (typeof saved === "string") {
      sessionStorage.setItem(id, saved);
    }

    const result = await use();
    const persisted = sessionStorage.getItem(id);
    if (persisted === null) {
      sessions.delete(identity);
    } else {
      sessions.set(identity, persisted);
    }
    return result;
  });
}

test("keeps one store per request without sharing it across overlapping requests", async () => {
  const sessions = new Map();
  const writeInRequest = ({ identity, theme }) =>
    runSession({
      sessions,
      identity,
      async use() {
        assert.equal(sessionStorage.getItem(id), null);
        const store = openStore();
        try {
          assert.equal(store.get("theme"), void 0);
          store.setTheme(theme);
          // Both requests start before this microtask resumes and releases the store.
          await Promise.resolve();

          assert.equal(openStore(true), store);
          assert.equal(store.get("theme"), theme);
          assert.equal(JSON.parse(sessionStorage.getItem(id)).theme, theme);
          return store;
        } finally {
          store.cleanup();
        }
      },
    });

  const [ana, bruno] = await Promise.all([
    writeInRequest({ identity: "ana", theme: "dark" }),
    writeInRequest({ identity: "bruno", theme: "light" }),
  ]);
  assert.notEqual(ana, bruno);
});

test("loads the same user's saved preference into a new instance on a later request", async () => {
  const sessions = new Map();
  const savedStore = await runSession({
    sessions,
    identity: "ana",
    use() {
      const store = openStore();
      try {
        store.setTheme("dark");
        return store;
      } finally {
        store.cleanup();
      }
    },
  });

  for (const { identity, expectedTheme } of [
    { identity: "bruno", expectedTheme: void 0 },
    { identity: "ana", expectedTheme: "dark" },
  ]) {
    await runSession({
      sessions,
      identity,
      use() {
        const store = openStore();
        try {
          assert.notEqual(store, savedStore);
          assert.equal(store.get("theme"), expectedTheme);
        } finally {
          store.cleanup();
        }
      },
    });
  }
});
