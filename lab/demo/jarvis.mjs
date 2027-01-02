import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import kept, { home } from "demo-jarvis-files";
import { claudeStandIn } from "./jarvis-claude.mjs";
import { closeWindows, settle } from "./jarvis-node.mjs";

export { claudeStandIn };
export { soundAsWords, wordsAsSound } from "./jarvis-words.mjs";

export const settings = {
  ANTHROPIC_API_KEY: "demo-no-key",
  EARS_TOKEN: "demo-no-ears",
  JARVIS_ENGINE: "api",
  JARVIS_EARS: "push",
  JARVIS_VOICE: "off",
  JARVIS_LOG: "on",
  JARVIS_CHATS: "fresh",
  JARVIS_HUB_ACTIONS: "on",
};
const notes = "# Notes\n\nThis is the demo's empty notebook. The real one holds the notes Jarvis reads from.\n";
let began = false;

export async function startJarvis({ hubUrl = "", token, now = null, fetch = null, claude = claudeStandIn, maker = null, env = {}, print = () => {} }) {
  if (began) throw new Error("Jarvis is already running here: start a new Worker for another");
  began = true;
  const at = typeof now === "function" ? now() : now;
  const offset = at === null || Math.abs(at - Date.now()) < 1_000 ? 0 : at - Date.now();
  for (const [path, text] of Object.entries({ ...kept, [`${home}/brain/index.md`]: notes, [`${home}/mcp/dist/server.js`]: "" })) {
    if (existsSync(path)) continue;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  }
  await mkdir(`${home}/app/data`, { recursive: true });
  const hub = hubUrl.replace(/\/$/, "");
  const ask = fetch ?? globalThis.fetch;
  let over = false;
  let listening;
  const open = new Promise((done) => (listening = done));
  const ready = open.then(async (yes) => {
    while (yes && !over) {
      const seen = await ask(`${hub}/talk/status`, { headers: { authorization: `Bearer ${token}` } }).then((reply) => reply.json()).catch(() => ({}));
      if (seen.jarvis === true) return true;
      await new Promise((done) => setTimeout(done, 50));
    }
    return false;
  });
  settle({
    hub,
    env: { ...settings, API_TOKEN: token, ...env },
    fetch,
    claude: (request, signal) => claude(request, signal, { maker }),
    offset,
    over: closeWindows,
    print: (text) => {
      print(text);
      if (text.includes("Jarvis is listening")) listening(true);
    },
  });
  const ended = import("../../jarvis/dist/jarvis.js").then(() => {
    over = true;
    listening(false);
  });
  return { ready, ended, stop: () => (closeWindows(), ended) };
}
