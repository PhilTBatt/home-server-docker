import { setFlagsFromString } from "node:v8";
import { work } from "./work.js";

export const engineFlags = ["--no-wasm-tier-up", "--no-wasm-dynamic-tiering"];
for (const flag of engineFlags) setFlagsFromString(flag);

void work(
  (message) => process.send?.(message),
  (handle) => process.on("message", handle),
  () => process.exit(0),
);
