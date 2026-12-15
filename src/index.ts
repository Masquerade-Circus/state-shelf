// Modified from the Native Store module of Valyrian.js by Masquerade Circus (Apache-2.0).
import { createContextScope, getContext, setContext } from "contextbox";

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

const storeRegistry = createContextScope<Map<string, NativeStorageInterface>>("state-shelf:stores");

export function createNativeStore<T>(
  id: string,
  definition: Record<string, any> = {},
  storageType: StorageType = StorageType.Local,
  reuseIfExist = false
): NativeStorageInterface & T {
  const nativeStore = storageType === StorageType.Session ? sessionStorage : localStorage;
  let stores = getContext(storeRegistry);
  if (stores === void 0) {
    stores = new Map();
    setContext(storeRegistry, stores);
  }

  if (stores.has(id)) {
    if (reuseIfExist) {
      // eslint-disable-next-line no-console
      console.warn(`Store with key ${id} already exists and will be reused`);
      return stores.get(id) as NativeStorageInterface & T;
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

  if (storageType === StorageType.Local && typeof window !== "undefined") {
    storageListener = (e: StorageEvent) => {
      if (e.key === id) {
        try {
          Store.state = e.newValue === null ? {} : JSON.parse(e.newValue);
        } catch (err) {
          console.error(`Error syncing store ${id} from storage event`, err);
        }
      }
    };

    window.addEventListener("storage", storageListener);
  }

  Store.load();

  stores.set(id, Store);

  Store.cleanup = () => {
    if (storageListener) {
      window.removeEventListener("storage", storageListener);
      storageListener = null;
    }
    stores.delete(id);
  };

  return Store as NativeStorageInterface & T;
}
