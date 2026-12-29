import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import { namesAt, nearestSay } from "./nearest.js";

export type SceneWord = { kind: "set"; id: string; name: string };

const name = "[a-z0-9]+(?: [a-z0-9]+){0,2}";
const also: Readonly<Record<string, string>> = { movie: "film", movies: "film", films: "film", "film night": "film", "movie night": "film", games: "gaming", game: "gaming", "a game": "gaming", sleep: "bed", sleeping: "bed", bedtime: "bed", "going to bed": "bed" };
export const builtInScenes: readonly string[] = ["gaming", "film", "bed"];
const builtIn = [...builtInScenes, ...Object.keys(also)].join("|");
const patterns: readonly RegExp[] = [
  new RegExp(`^(?:set |put on |put |start |do )?(?:the )?scene (${name})$`),
  new RegExp(`^(?:set |put |get )?(?:the |my )?room (?:to|for|into) (?:a |an |the )?(${name})$`),
  new RegExp(`^(?:set |put on |put |start |do )?(?:the )?(${builtIn}) (?:scene|lights)$`),
  /^(?:set |put on |start )(?:the )?(film|movie) (?:mode|time|night)$/,
  /^(film|movie) mode$/,
];
const notNames = /\b(?:on|off|up|down|the|my|all|what|which|how|is|are|party|fairy|printer|ceiling|lamp|led|strip|christmas|traffic|room|turn|switch|dim|make)\b/;
export const mostSceneNameChars = 24;

function wordIn(said: string): SceneWord | null {
  const request = requestIn(said);
  for (const pattern of patterns) {
    const match = pattern.exec(request);
    if (match === null) continue;
    const asked = also[match[1]] ?? match[1];
    if (asked.length > mostSceneNameChars || notNames.test(asked)) return null;
    return { kind: "set", id: asked.replace(/ /g, "-"), name: asked };
  }
  return null;
}

export function sceneWordIn(said: string): SceneWord | null {
  if (/\?\s*$/.test(said)) return null;
  const whole = wordIn(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null || /\?\s*$/.test(last) ? null : wordIn(last);
}

export function sceneDoes(word: SceneWord): string {
  return `set the room for ${word.name}`;
}

export const scenesOffNote = "room scenes come with the room's lights, so set LIGHTS=on in api/.env and restart the hub";
export const mostSaidChars = 240;

export function sceneSaid(fields: Record<string, unknown>): string | null {
  const said = fields.said;
  if (typeof said !== "string" || said.length === 0 || said.length > mostSaidChars || !/^[\p{L}\p{N} ,;:.'’-]+$/u.test(said)) return null;
  return said;
}

export async function sceneAction(token: string | null, word: SceneWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const problem = `I couldn't set the room for ${word.name}.`;
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: "scenes go through the hub, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  try {
    const { status, fields } = await hubAsk(`/scenes/${encodeURIComponent(word.id)}/set`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" }, signal, url);
    if (status === 200) {
      const said = sceneSaid(fields);
      return said === null ? { say: failed(problem, hubOddWhy), note: "the hub's answer about the scene couldn't be read" } : { say: said };
    }
    if (status === 404 && fields.error === "There's no scene called that") return { say: `I don't know a scene called ${word.name}.${nearestSay(await namesAt("/scenes", "scenes", { Authorization: `Bearer ${token}` }, signal, url), "I've got")}`, note: "scenes are made on the phone, on the House page" };
    if (status === 404) return { say: failed(problem, offInHubWhy), note: scenesOffNote };
    if (status === 409) return { say: "Only the built-in scenes' lights can be set in guest mode." };
    if (status === 423) return { say: "Scenes wait while the hub's locked down. The lights still work." };
    return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
