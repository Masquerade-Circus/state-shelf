// Modified from the Native Store module of Valyrian.js by Masquerade Circus (Apache-2.0).

/* eslint-disable no-console */
export enum StorageType {
  // eslint-disable-next-line no-unused-vars
  Session = "session",
  // eslint-disable-next-line no-unused-vars
  Local = "local"
}

export interface NativeStorageInterface {
  state: Record<string, any>;
  // eslint-disable-next-line no-unused-vars
  set(key: string, value: any): void;
  // eslint-disable-next-line no-unused-vars
  get(key: string): any;
  // eslint-disable-next-line no-unused-vars
  delete(key: string): void;
  load(): void;
  clear(): void;
  cleanup(): void;
}

type StoreRegistry = Map<string, NativeStorageInterface>;
const storesByWindow = new WeakMap<Window, StoreRegistry>();
const storesWithoutWindow: StoreRegistry = new Map();

export function createNativeStore<T>(
  id: string,
  definition: Record<string, any> = {},
  storageType: StorageType = StorageType.Local,
  reuseIfExist = false
): NativeStorageInterface & T {
  const nativeStore = storageType === StorageType.Session ? sessionStorage : localStorage;
  const activeWindow = typeof window === "undefined" ? null : window;
  let stores = activeWindow ? storesByWindow.get(activeWindow) : storesWithoutWindow;
  if (activeWindow && !stores) {
    stores = new Map();
    storesByWindow.set(activeWindow, stores);
  }
  const registry = stores ?? storesWithoutWindow;

  if (registry.has(id)) {
    if (reuseIfExist) {
      // eslint-disable-next-line no-console
      console.warn(`Store with key ${id} already exists and will be reused`);
      return registry.get(id) as NativeStorageInterface & T;
    } else {
      throw new Error(`Store with key ${id} already exists`);
    }
  }

  const Store: NativeStorageInterface = {
    state: {},
    set(key, value) {
      try {
        this.state[key] = value;
        nativeStore.setItem(id, JSON.stringify(this.state));
      } catch (e) {
        console.error("Error setting item in storage:", e);
      }
    },
    get(key) {
      if (Object.keys(this.state).length === 0) {
        this.load();
      }
      return this.state[key];
    },
    delete(key) {
      try {
        Reflect.deleteProperty(this.state, key);
        nativeStore.setItem(id, JSON.stringify(this.state));
      } catch (e) {
        console.error("Error deleting item in storage:", e);
      }
    },
    load() {
      try {
        const state = nativeStore.getItem(id);
        if (!state) {
          this.state = {};
          nativeStore.setItem(id, JSON.stringify(this.state));
          return;
        }
        this.state = JSON.parse(state);
      } catch (e) {
        console.error("Error loading state from storage:", e);
        this.state = {};
      }
    },
    clear() {
      try {
        this.state = {};
        nativeStore.removeItem(id);
      } catch (e) {
        console.error("Error clearing storage:", e);
      }
    },
    cleanup() {},
    ...definition
  };

  let storageListener: ((e: StorageEvent) => void) | null = null;

  let listenerWindow = storageType === StorageType.Local ? activeWindow : null;
  if (listenerWindow) {
    storageListener = (e: StorageEvent) => {
      if (e.key === id) {
        try {
          Store.state = e.newValue === null ? {} : JSON.parse(e.newValue);
        } catch (err) {
          console.error(`Error syncing store ${id} from storage event`, err);
        }
      }
    };

    listenerWindow.addEventListener("storage", storageListener);
  }

  Store.load();

  registry.set(id, Store);

  Store.cleanup = () => {
    if (listenerWindow && storageListener) {
      listenerWindow.removeEventListener("storage", storageListener);
      storageListener = null;
      listenerWindow = null;
    }
    if (registry.get(id) === Store) {
      registry.delete(id);
    }
  };

  return Store as NativeStorageInterface & T;
}
