import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const fixture = fileURLToPath(new URL("./native-storage.node.mjs", import.meta.url));

function runStorageContract(options: { mode: "session-only" } | { mode: "both"; localStorageFile: string }) {
  const storageArgs = ["--experimental-webstorage"];
  if (options.mode === "both") {
    storageArgs.push(`--localstorage-file=${options.localStorageFile}`);
  }
  const result = spawnSync(
    "node",
    [...storageArgs, fixture, options.mode],
    { encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "" } },
  );
  if (result.error) {
    throw result.error;
  }
  expect(result.status, [result.stdout, result.stderr].join("\n")).toBe(0);
}

test("uses native sessionStorage without configured localStorage", () => {
  runStorageContract({ mode: "session-only" });
});

test("preserves the store contract with both native Web Storage areas", () => {
  const tmp = fileURLToPath(new URL("../tmp/", import.meta.url));
  mkdirSync(tmp, { recursive: true });
  const directory = mkdtempSync(join(tmp, "web-storage-"));
  try {
    runStorageContract({ mode: "both", localStorageFile: join(directory, "storage.sqlite") });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
