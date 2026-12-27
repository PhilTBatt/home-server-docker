// @ts-check
import { readFileSync } from "node:fs";
import { build } from "esbuild";

/**
 * @param {string} file
 * @returns {Promise<any>}
 */
export async function bundled(file) {
  const built = await build({ entryPoints: [new URL(file, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {string} contents
 * @returns {Promise<any>}
 */
export async function bundledText(contents) {
  const resolveDir = new URL(".", import.meta.url).pathname;
  const built = await build({ stdin: { contents, resolveDir, loader: "tsx" }, bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: resolveDir });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/** @type {Promise<any> | null} */
let loaded = null;

/** @returns {Promise<any>} */
export function manifold() {
  loaded ??= import("manifold-3d").then(async (module) => {
    const wasm = await module.default();
    wasm.setup();
    return wasm;
  });
  return loaded;
}

/**
 * @param {string} id
 * @param {any} shape
 * @param {any[]} [at]
 */
export function part(id, shape, at = [0, 0, 0]) {
  return { id, name: `Example ${id}`, colour: "grey", at, turn: [0, 0, 0], shape, does: "" };
}

/** @param {string} name */
export function source(name) {
  return readFileSync(new URL(name, import.meta.url), "utf8");
}
