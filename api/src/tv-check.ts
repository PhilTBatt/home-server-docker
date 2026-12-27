import { pathToFileURL } from "node:url";
import { privateIPv4 } from "./config.js";
import { askHello, askHub, askPort, checkTv } from "./modules/projector/lg-check.js";
import { readTvs } from "./modules/projector/tvs.js";

export function checkFrom(env: Readonly<Record<string, string | undefined>>, asked: string, say: (line: string) => void): Promise<boolean> {
  return checkTv({ tvs: readTvs(env.PROJECTOR_TVS ?? "", privateIPv4), asked, say, port: askPort, hello: askHello, hub: askHub(env.API_TOKEN ?? ""), pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) });
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!(await checkFrom(process.env, process.argv.slice(2).join(" "), console.log))) process.exitCode = 1;
}
