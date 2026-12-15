import { copyFile, writeFile } from "node:fs/promises";
import { build, transform, type BuildOptions } from "esbuild";
import { rollup } from "rollup";

const options = {
  entryPoints: ["src/index.ts"],
  bundle: true,
  external: ["contextbox"],
  platform: "neutral",
  target: "es2022",
  tsconfig: "tsconfig.json",
} satisfies BuildOptions;

await Promise.all([
  build({ ...options, format: "cjs", outfile: "dist/index.js" }),
  build({ ...options, format: "esm", outfile: "dist/index.mjs" }),
]);

const bundle = await rollup({ input: "dist/index.mjs", external: options.external });
try {
  const { output: [umd] } = await bundle.generate({
    format: "umd",
    name: "StateShelf",
    exports: "named",
    globals: { contextbox: "Contextbox" },
  });
  const { code } = await transform(umd.code, { minify: true, target: options.target });
  await writeFile("dist/index.min.js", code);
} finally {
  await bundle.close();
}

const types = Bun.spawnSync(["node", require.resolve("typescript/bin/tsc"), "--emitDeclarationOnly", "-p", "tsconfig.json"], {
  stdout: "inherit",
  stderr: "inherit",
});
if (types.exitCode !== 0) {
  throw new Error(`TypeScript declaration build failed (exit ${types.exitCode})`);
}

await copyFile("dist/types/index.d.ts", "dist/types/index.d.mts");
