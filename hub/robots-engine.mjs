import { readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const engineFile = "robots-engine.wasm";
const inside = /[\w$]+(?:\.[\w$]+)*\.toByteArray\("(AGFzb[A-Za-z0-9+/]+=*)"\)\.buffer/g;

export function engineApart(folder) {
  let moved = 0;
  for (const name of readdirSync(folder).filter((one) => /^chunk-.*\.js$/.test(one))) {
    const text = readFileSync(join(folder, name), "utf8");
    const found = [...text.matchAll(inside)];
    if (found.length !== 1) continue;
    writeFileSync(join(folder, engineFile), Buffer.from(found[0][1], "base64"));
    writeFileSync(join(folder, `${name}.new`), text.replace(found[0][0], () => `new URL("./${engineFile}",import.meta.url)`));
    renameSync(join(folder, `${name}.new`), join(folder, name));
    moved += 1;
  }
  return moved;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) engineApart(process.argv[2]);
