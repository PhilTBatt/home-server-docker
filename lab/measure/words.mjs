import { cpSync, existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { tokens } from "../week/settings.mjs";
import { between, checkHere, middle, readAsked, refuse, repo, startHub, tenth, wait, worst } from "./hub-up.mjs";

const asked = readAsked(process.argv.slice(2));
const built = join(repo, "jarvis/dist/real-jarvis-stand-in.js");
if (existsSync(join(repo, "jarvis/.env"))) refuse("this looks like the real server, so it won't run here");
checkHere([["jarvis/dist/real-jarvis-stand-in.js", "build Jarvis first: npx tsc in jarvis/"]]);
const { realJarvis, toClaude, toKokoro } = await import(pathToFileURL(built).href);
const times = Number(asked.times ?? 24);
const questions = ["why is the sky blue", "tell me something about dinosaurs", "how far is the moon", "what makes bread rise", "who built the pyramids", "is a tomato a fruit"];
const smallTalk = ["what time is it", "how are you", "what can you do"];

const copyOf = (folder) => {
  const root = mkdtempSync(join(tmpdir(), "measure-words-"));
  cpSync(folder, root, { recursive: true });
  return root;
};
const seen = [];
const hub = await startHub({ root: asked.data === undefined ? undefined : copyOf(resolve(asked.data)) });
await hub.tell("run");
const door = await between(hub.port, { "x-forwarded-for": "172.18.0.9", "x-forwarded-proto": "http" }, (one) => seen.push({ what: "hub", ...one }));
const house = await realJarvis({ swaps: [{ file: "hub-tools", from: /hubApiUrl = "http:\/\/127\.0\.0\.1:\d+"/, to: `hubApiUrl = "http://127.0.0.1:${door.port}"` }] });
const push = house.asked.push.bind(house.asked);
house.asked.push = (one) => {
  seen.push({ at: performance.now(), what: toClaude(one) ? "claude" : toKokoro(one) ? "sound" : `${one.method} ${one.path}` });
  return push(one);
};
const him = await house.start({ API_TOKEN: tokens.jarvis, JARVIS_HUB_ACTIONS: "on", JARVIS_VOICE: "kokoro" });
await wait(4000);
const ask = async (words) => {
  seen.length = 0;
  const before = house.played().length;
  const at = performance.now();
  await him.type(words);
  await house.until(() => house.played().length > before || !seen.some((one) => one.what === "sound"), "the words to be played");
  await wait(250);
  const claude = seen.filter((one) => one.what === "claude").map((one) => one.at - at);
  const sound = seen.find((one) => one.what === "sound");
  return { claude, sound: sound === undefined ? null : sound.at - at, hub: seen.filter((one) => one.what === "hub" && one.at - at < (sound?.at ?? Infinity) - at).map((one) => ({ path: `${one.method} ${one.path}`, at: Math.round(one.at - at), took: Math.round(one.took) })) };
};
const report = {};
for (const [name, list] of [["questions", questions], ["smallTalk", smallTalk]]) {
  const got = [];
  for (let one = 0; one < times; one += 1) got.push(await ask(list[one % list.length]));
  const heard = got.filter((one) => one.sound !== null);
  const throughClaude = heard.filter((one) => one.claude.length > 0);
  const toFirst = throughClaude.map((one) => one.claude[0]);
  const after = throughClaude.map((one) => one.sound - one.claude.at(-1));
  report[name] = { asked: times, silent: got.length - heard.length, withoutClaude: heard.length - throughClaude.length, toClaudeMs: { middle: tenth(middle(toFirst)), worst: tenth(worst(toFirst)) }, claudeToSoundMs: { middle: tenth(middle(after)), worst: tenth(worst(after)) }, wholeMs: { middle: tenth(middle(heard.map((one) => one.sound))), worst: tenth(worst(heard.map((one) => one.sound))) }, asksOfClaude: middle(got.map((one) => one.claude.length)), hubBefore: got.at(-1).hub };
}
if (asked.loud !== undefined) process.stderr.write(him.output());
await him.end();
await house.close();
door.close();
await hub.stop();
process.stdout.write(`${JSON.stringify(report)}\n`);
process.exit(0);
