import { mkdirSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";

const leftOut = /\.test\.js$|-rig\.js$|^old\.(js|css)$/;

export async function makeSmall(from, to) {
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).filter((name) => /\.(js|css)$/.test(name) && !leftOut.test(name));
  for (const name of names) {
    const file = join(from, name);
    const saved = statSync(file).mtimeMs;
    const loader = name.endsWith(".css") ? "css" : "js";
    const { code } = await transform(readFileSync(file, "utf8"), { loader, format: loader === "js" ? "esm" : undefined, target: "esnext", minifyWhitespace: true, minifySyntax: loader === "js", minifyIdentifiers: loader === "js", legalComments: "none", charset: "utf8" });
    writeFileSync(join(to, name), code);
    utimesSync(join(to, name), (saved + 1) / 1000, (saved + 1) / 1000);
  }
  return names;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = fileURLToPath(new URL(".", import.meta.url));
  await makeSmall(here, join(resolve(process.argv[2]), "small"));
}
