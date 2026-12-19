import { errorOf, hubAsk, hubOffNote, reasonOf, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export const keptSay = "Kept. It's on the map of maps now, sir.";
export const keptAgainSay = "Kept, in place of the one with that name.";
export const nothingToKeepSay = "There's no page of mine on the wall to keep.";
export const tooManyKeptSay = "I've kept twelve pages already, so forget one first.";
export const keptPrivateSay = "Not while guests are here.";
export const forgotSay = "Forgotten.";
export const keptUnreadableSay = "The kept pages couldn't be read, so I've left them as they are.";
export const keptNoWordsSay = "That page's title has no words to open it by, so I can't keep it.";
export const keptTakenSay = "Another kept page has that name, so forget that one first.";
const keepFailed = "I couldn't keep that page.";
const forgetFailed = "I couldn't forget that page.";
const builtOffNote = "the pages Jarvis builds go on the wall, which is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub";

async function post(path: string, body: unknown, token: string, signal: AbortSignal, url: string): Promise<{ status: number; fields: Record<string, unknown> }> {
  return hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, signal, url);
}

function builtOff(fields: Record<string, unknown>): boolean {
  return typeof fields.error === "string" && fields.error.startsWith("Pages Jarvis builds are switched off");
}

function offNote(fields: Record<string, unknown>, status: number): string {
  return builtOff(fields) ? builtOffNote : `the hub said: ${errorOf(fields, status)}`;
}

export async function keepBuiltPage(token: string | null, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(keepFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await post("/wall/built/keep", { by: "words" }, token, signal, url);
    if (status === 200) return { say: fields.replaced === true ? keptAgainSay : keptSay };
    if (status === 503) return { say: keptUnreadableSay, note: `the hub said: ${errorOf(fields, status)}` };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("Twelve pages")) return { say: tooManyKeptSay };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("That page's title has no words")) return { say: keptNoWordsSay };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("Another kept page")) return { say: keptTakenSay };
    if (status === 409) return { say: nothingToKeepSay };
    if (status === 403) return { say: keptPrivateSay };
    return { say: failed(keepFailed, builtOff(fields) ? offInHubWhy : hubErrorWhy), note: offNote(fields, status) };
  } catch (error) {
    return { say: failed(keepFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export async function forgetBuiltPage(token: string | null, id: string, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  if (token === null) return { say: failed(forgetFailed, hubToolsOffWhy), note: hubOffNote };
  try {
    const { status, fields } = await post("/wall/built/forget", { id }, token, signal, url);
    if (status === 200) return { say: forgotSay };
    if (status === 503) return { say: keptUnreadableSay, note: `the hub said: ${errorOf(fields, status)}` };
    if (status === 403) return { say: keptPrivateSay };
    return { say: failed(forgetFailed, builtOff(fields) ? offInHubWhy : hubErrorWhy), note: offNote(fields, status) };
  } catch (error) {
    return { say: failed(forgetFailed, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}
