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

TypeScript picks up declarations from the same entry point for both formats. State Shelf ships with no runtime dependencies.

### Browser modules: import map

Use an import map to run the quick start directly in the browser. Serve the State Shelf ESM build at the mapped path and put the map before `app.mjs`:

```html
<script type="importmap">
{
  "imports": {
    "state-shelf": "./vendor/state-shelf/index.mjs"
  }
}
</script>
<script type="module" src="./app.mjs"></script>
```

### Browser script: UMD

State Shelf provides a minified UMD bundle for CommonJS, AMD, and classic browser scripts. In a classic script, use the `StateShelf` global:

```html
<script src="./vendor/state-shelf/index.min.js"></script>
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

Choose `StorageType.Session` to use the runtime's `sessionStorage` or `StorageType.Local` to use its `localStorage`.

On Node.js 24.18.0, the tested setup uses `--experimental-webstorage` and passes a file path via `--localstorage-file` when using `localStorage`. You can use `StorageType.Session` in that setup without a `localStorage` file.

## Server-side rendering with Node Web Session

Render each request with its own preferences while sharing the same store definition with your browser app. Add `node-web-session` to your Node.js application alongside State Shelf:

```sh
npm install node-web-session
```

Use `openPreferences()` from the quick start unchanged. Open the store inside `NodeRuntime.run()` so State Shelf uses the request's `window` and `sessionStorage`. Save this example as `render.mjs` next to `preferences-store.mjs` and run `node render.mjs`:

```js
import { NodeRuntime } from "node-web-session";
import { openPreferences } from "./preferences-store.mjs";

function renderPage(theme = "light") {
  return NodeRuntime.run(() => {
    const preferences = openPreferences();
    preferences.setTheme(theme);
    const label = preferences.get("theme") === "dark" ? "Dark" : "Light";
    return `<h1>${label} theme</h1>`;
  });
}

console.log(renderPage("dark")); // <h1>Dark theme</h1>
console.log(renderPage());       // <h1>Light theme</h1>
```

Each call gets a fresh window and its own `sessionStorage`. Both requests use the same store ID while keeping their instances and values separate. To carry preferences across requests, load the user's saved values from your application's session storage or backing store before rendering, and pass the selected theme to `renderPage()`.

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

- `id` is both the storage key for the JSON record and the key in the instance registry. Each `window` has its own registry. Runtimes without a `window` use a registry shared by the loaded module. Both storage types share the registry for their scope.
- `definition` defaults to `{}`. It can add methods or properties to the returned store. Use the generic `T` to type those additions. The store calls `load()` during creation, so its initial state comes from storage with the default `load()`.
- `storageType` defaults to `StorageType.Local` (`"local"`), which uses `localStorage`. `StorageType.Session` (`"session"`) uses `sessionStorage` and does not listen for browser storage updates.
- `reuseIfExist` defaults to `false`. The runtime must provide access to the storage area selected by `storageType` on every call, including when `reuseIfExist` is `true`. Pass `true` to return the existing instance for that ID in the same registry, with its original definition and storage area. With the default `false`, a duplicate ID in the same registry throws, even when the requested storage type differs.

### Read, write, and release a store

| Member | Behavior |
| --- | --- |
| `state: Record<string, any>` | Holds the current in-memory state. Use `set()` or `delete()` to persist changes rather than editing `state` directly. |
| `set(key: string, value: any): void` | Updates the field in memory and writes the whole state as JSON under the store ID. Use values that round-trip through JSON. |
| `get(key: string): any` | Returns `state[key]`. If the in-memory state has no own enumerable string keys, it first calls `load()`. |
| `delete(key: string): void` | Removes one field from memory and saves the remaining state. |
| `load(): void` | Reads the store's key from the selected storage area and updates the in-memory state. See [how `load()` handles stored values](#how-load-handles-stored-values). |
| `clear(): void` | Empties the in-memory state and removes the stored record. The instance stays registered. |
| `cleanup(): void` | Releases the ID from the original registry and detaches any storage listener from the window where the store was created. The record stays in its storage area for a new instance to load. |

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

   The suite covers native Web Storage in Node.js and request isolation with `node-web-session`. State Shelf lists `node-web-session` as a development dependency for these integration tests.

3. Open a pull request against State Shelf describing what changed and how you checked it.

## License and origin

State Shelf is licensed under Apache-2.0. See [LICENSE](LICENSE).

This code was extracted from the Native Store module (`valyrian.js/native-store`) of [Valyrian.js](https://github.com/Masquerade-Circus/valyrian.js) by Masquerade Circus so other frameworks and tools can reuse its Web Storage-backed stores independently. See [NOTICE](NOTICE) for attribution and the modification notice.
