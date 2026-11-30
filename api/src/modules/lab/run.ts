import { serveStandin, scoutEveryMs, writeScout } from "./standin.js";
import { standinPort } from "./settings.js";

const scoutPath = "/home/node/scout.json";
const { server, counts } = serveStandin();
const refresh = () => {
  writeScout(scoutPath, new Date()).catch(() => {
    process.stderr.write("lab stand-in: the scout file couldn't be written\n");
  });
};
refresh();
setInterval(refresh, scoutEveryMs);
setInterval(() => {
  const answered = Object.values(counts.answered).reduce((sum, n) => sum + n, 0);
  const missed = Object.values(counts.notInLab).reduce((sum, n) => sum + n, 0);
  process.stdout.write(`${JSON.stringify({ answered, notInLab: missed })}\n`);
}, 10 * 60_000);
server.listen(standinPort, "0.0.0.0");
