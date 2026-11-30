import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { hubPolicy, rehearsalRefusal, rehearsePort, serveRehearsal } from "./rehearse.js";

const refusal = rehearsalRefusal(process.env);
if (refusal !== null) {
  process.stderr.write(`lab rehearsal: refused, ${refusal}\n`);
  process.exit(2);
}
const policy = hubPolicy(await readFile(process.env.REHEARSE_CADDYFILE ?? "/srv/Caddyfile", "utf8"));
if (policy === null) {
  process.stderr.write("lab rehearsal: refused, the Caddyfile has no policy for the hub's pages\n");
  process.exit(2);
}
for (const script of ["dist/modules/lab/run.js", "dist/server.js"]) {
  const child = spawn(process.execPath, [script], { stdio: "inherit" });
  child.on("exit", (code) => {
    process.stderr.write(`lab rehearsal: ${script} stopped (${code ?? "signal"})\n`);
    process.exit(1);
  });
}
const { server } = serveRehearsal({ root: process.env.REHEARSE_HUB ?? "/srv/hub", policy, tokens: { hub: process.env.API_TOKEN ?? "", wall: process.env.WALL_TOKEN ?? "" }, apiPort: 3000 });
server.listen(rehearsePort, "0.0.0.0");
