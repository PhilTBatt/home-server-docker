import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { knownParts } from "../../api/dist/modules/design/known.js";

const folder = mkdtempSync(join(tmpdir(), "parts-"));
const baked = knownParts.map((part) => {
  const [source, made] = [join(folder, "part.scad"), join(folder, "part.stl")];
  writeFileSync(source, part.scad);
  execFileSync("openscad", ["-o", made, "--export-format", "binstl", ...part.sizes.flatMap((size) => ["-D", `${size.name}=${size.value}`]), source], { stdio: "pipe" });
  const bytes = readFileSync(made);
  const [points, kept, corners] = [[], new Map(), []];
  for (let face = 0; face < bytes.readUInt32LE(80); face += 1) {
    const three = [0, 1, 2].map((corner) => {
      const point = [0, 1, 2].map((axis) => Math.round(bytes.readFloatLE(84 + face * 50 + 12 + corner * 12 + axis * 4) * 100));
      const key = point.join();
      if (!kept.has(key)) kept.set(key, points.push(point) - 1);
      return kept.get(key);
    });
    if (new Set(three).size === 3) corners.push(three);
  }
  return { id: part.id, scad: part.scad.replace(/\s+/g, " ").trim(), sizes: Object.fromEntries(part.sizes.map((size) => [size.name, size.value])), points: Buffer.from(Int16Array.from(points.flat()).buffer).toString("base64"), corners: Buffer.from(Uint16Array.from(corners.flat()).buffer).toString("base64") };
});
rmSync(folder, { recursive: true });
writeFileSync(new URL("./files-making-parts.json", import.meta.url), `${JSON.stringify(baked)}\n`);
