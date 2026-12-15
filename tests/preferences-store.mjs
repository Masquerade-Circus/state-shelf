import { createNativeStore, StorageType } from "state-shelf";

export const id = "demo:preferences";

const definition = {
  setTheme(theme) {
    this.set("theme", theme);
  },
};

export function openStore(reuseIfExist = false) {
  return createNativeStore(id, definition, StorageType.Session, reuseIfExist);
}
