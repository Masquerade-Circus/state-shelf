# State Shelf

**State Shelf lets you keep one store definition for preferences in the browser and on the server.** Each store saves its state as JSON under one key in `localStorage` or `sessionStorage`. In the browser you can reopen a store after a reload, and stores backed by `localStorage` can pick up changes from other tabs on the same origin.

## Quick start: save and reopen a preference

```sh
npm install state-shelf
```

Define the store in `preferences-store.mjs`. The module can be shared between your browser app and your Node.js host without changing the definition, ID, or storage type:

```js
import { createNativeStore, StorageType } from "state-shelf";

const definition = {
  setTheme(theme) {
    this.set("theme", theme);
  },
};

export function openPreferences() {
  return createNativeStore("my-app:appearance", definition, StorageType.Session);
}
```

In your browser entry point, `app.mjs`, save a theme and read it back from a new instance:

```js
import { openPreferences } from "./preferences-store.mjs";

const preferences = openPreferences();
preferences.setTheme("dark");
preferences.cleanup();

const reopened = openPreferences();
console.log(reopened.get("theme")); // dark
reopened.cleanup();
```

## Choose your entry point

### Compiled JavaScript: ESM or CommonJS

Use the `state-shelf` entry point for compiled JavaScript. Choose one module format per application. The quick start uses ESM. The CommonJS equivalent is:

```js
const { createNativeStore, StorageType } = require("state-shelf");
```

TypeScript picks up declarations from the same entry point for both formats. State Shelf depends on `contextbox@1.0.0` for its in-memory store registry. Your browser code can import State Shelf without importing or configuring ContextBox, which uses its application map by default.

### Browser modules: import map

With no bundler, serve both ESM builds at the paths in the import map. Put the map before the script that loads `app.mjs` from the quick start:

```html
<script type="importmap">
{
  "imports": {
    "state-shelf": "./vendor/state-shelf/index.mjs",
    "contextbox": "./vendor/contextbox/index.mjs"
  }
}
</script>
<script type="module" src="./app.mjs"></script>
```

### Browser script: UMD

State Shelf provides a minified UMD bundle for CommonJS, AMD, and classic browser scripts. On a page without a module loader, load ContextBox first to expose `Contextbox`, then State Shelf to expose `StateShelf`. No call to `createContext()` is needed.

```html
<script src="https://unpkg.com/contextbox@1.0.0/dist/index.min.js"></script>
<script src="https://unpkg.com/state-shelf@1.0.0/dist/index.min.js"></script>
<script>
  const preferences = StateShelf.createNativeStore("my-app:appearance");
  preferences.set("theme", "dark");
  console.log(preferences.get("theme")); // dark
</script>
```

### TypeScript source

Use `state-shelf/source` with Bun or a tool that transpiles TypeScript dependencies. For ordinary Node.js use, import or require `state-shelf` to load the compiled JavaScript.

```ts
import { createNativeStore, StorageType } from "state-shelf/source";
```

### Web Storage in Node.js

The package manifest declares Node.js `>=22.0.0`. The support policy covers only branches in Active LTS or Maintenance LTS, starting with the oldest branch still in LTS that meets the declared minimum. Check the [official Node.js release schedule](https://nodejs.org/en/about/previous-releases#release-schedule) when choosing a version.

To create a store, your Node.js environment also needs to expose the storage area selected by `StorageType`. State Shelf accesses only that area. It does not install Web Storage or fall back to the other area if the selected global is unavailable.

On Node.js 24.18.0, the tested setup uses `--experimental-webstorage` and passes a file path via `--localstorage-file` when using `localStorage`. You can use `StorageType.Session` in that setup without a `localStorage` file.

### Reuse a store definition across Node.js requests

The application can call `openPreferences()` from the quick start unchanged. To give each request its own store instances, the host configures ContextBox once with `createContext({ storeKey, getActiveStore })` before using stores in requests. Use a reserved `storeKey` and provide a separate mutable object for each request. `getActiveStore` returns that request's object, or `null` or `undefined` when no request is active. Without an active scope, State Shelf uses the application registry.

For example, an ESM host can use `AsyncLocalStorage` to hold the request object:

```js
import { AsyncLocalStorage } from "node:async_hooks";
import { createContext } from "contextbox";

export const requests = new AsyncLocalStorage();
createContext({
  storeKey: Symbol("my-app:request-context"),
  getActiveStore: () => requests.getStore(),
});
```

The host runs each handler with `requests.run({}, handler)`. That scope separates store instances for requests that use the same ID. For the values themselves, the host must provide the selected Web Storage and keep each session's records separate, including during overlapping requests.

To recover a preference on a later request, the host must make the saved record available in that storage for the same user's session before the app opens the store. The later request gets a new instance that reads the saved value. Neither selecting `StorageType.Session` nor configuring ContextBox creates a user session or makes the Web Storage global session-aware.

Configure the same ContextBox module instance that State Shelf uses. Loading a different entry point can create a separate configuration and application map.

| State Shelf entry | ContextBox entry for the host |
| --- | --- |
| Node.js ESM | `import { createContext } from "contextbox"`. |
| Node.js CommonJS or UMD via CommonJS | `const { createContext } = require("contextbox")`. |
| UMD via AMD | Configure the instance that the AMD loader supplies for `contextbox`. |
| `state-shelf/source` with Bun | `import { createContext } from "contextbox"`, matching the dependency imported by the source entry. |

## API

### Create and reuse a store

```ts
createNativeStore<T>(
  id: string,
  definition?: Record<string, any>,
  storageType?: StorageType,
  reuseIfExist?: boolean
): NativeStorageInterface & T
```

- `id` is both the storage key for the JSON record and the key in the instance registry for the current ContextBox scope. Both storage types share that registry.
- `definition` defaults to `{}`. It can add methods or properties to the returned store. Use the generic `T` to type those additions. The store calls `load()` during creation, so its initial state comes from storage with the default `load()`.
- `storageType` defaults to `StorageType.Local` (`"local"`), which uses `localStorage`. `StorageType.Session` (`"session"`) uses `sessionStorage` and does not listen for browser storage updates.
- `reuseIfExist` defaults to `false`. A duplicate ID in the same registry throws, even if you pick a different storage type. Pass `true` to return the existing instance with a warning. It keeps its original definition and storage area. The selected storage global must be accessible even when reusing a store.

### Read, write, and release a store

| Member | Behavior |
| --- | --- |
| `state: Record<string, any>` | Holds the current in-memory state. Use `set()` or `delete()` to persist changes rather than editing `state` directly. |
| `set(key: string, value: any): void` | Updates the field in memory and writes the whole state as JSON under the store ID. Use values that round-trip through JSON. |
| `get(key: string): any` | Returns `state[key]`. If the in-memory state has no own enumerable string keys, it first calls `load()`. |
| `delete(key: string): void` | Removes one field from memory and saves the remaining state. |
| `load(): void` | Reads the store's key from the selected storage area and updates the in-memory state. See [how `load()` handles stored values](#how-load-handles-stored-values). |
| `clear(): void` | Empties the in-memory state and removes the stored record. The instance stays registered. |
| `cleanup(): void` | Releases the ID and removes the instance's storage listener, if present. The stored record stays available to a new instance. |

The default `set()`, `delete()`, and `clear()` methods log storage or serialization errors rather than returning a success flag. An in-memory change can remain even if the write fails.

### How load handles stored values

The default `load()` reads the value returned by `getItem()` for the store ID:

- If the key is missing (`null`) or contains the zero-length string (`""`), `load()` sets `state` to `{}` and writes the string `"{}"` under that key.
- If the stored text is valid JSON, `load()` parses it without rewriting it. For example, the stored text `"{}"` loads as an empty object.
- If non-empty text fails to parse, `load()` logs the error and sets `state` to `{}` without overwriting the stored text.

### Follow changes from another browser tab

When a `window` is available, a `StorageType.Local` store listens for `storage` events with a key matching its ID. A write from another tab on the same origin can replace the store's in-memory state. Removing the key in the other tab empties that state. Unrelated keys are ignored, and a matching event with malformed JSON leaves the current state intact.

## Develop

1. Clone the [State Shelf source repository on GitHub](https://github.com/Masquerade-Circus/state-shelf) or a fork. Add or edit the code, tests, or documentation for your change.
2. Use the Node.js version pinned in `.nvmrc`, with npm and Bun available. From the repository root, install the development dependencies, build, and run the tests:

   ```sh
   npm ci
   bun run build
   bun run test
   ```

   The Bun test runner starts Node.js with native Web Storage enabled and supplies a temporary file for the `localStorage` cases. To run the separate request integration fixture, point it to a compiled Valyrian.js Node entry that exports `NodeRuntime` and `ServerStorage`:

   ```sh
   STATE_SHELF_TEST_HOST="/absolute/path/to/valyrian/dist/node/index.js" node --test tests/preferences-session.node.mjs
   ```

   The fixture uses an in-memory backing store with fictional identities to check which values are restored on later requests.

3. Open a pull request against State Shelf describing what changed and how you checked it.

## License and origin

State Shelf is licensed under Apache-2.0. See [LICENSE](LICENSE).

This code was extracted from the Native Store module (`valyrian.js/native-store`) of [Valyrian.js](https://github.com/Masquerade-Circus/valyrian.js) by Masquerade Circus so other frameworks and tools can reuse its Web Storage-backed stores independently. See [NOTICE](NOTICE) for attribution and the modification notice.
