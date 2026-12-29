import { errorOf, hubAsk, hubOffNote, openWallPage, pagePrivateSay, reasonOf, wallNamed, type CodeWordReply, type WallPageWords } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import { readPointed, type PhonePointing } from "./phone.js";

export const notPointingSay = "You're not pointing at anything.";
export const cantOpenSay = "That can't be opened on the wall.";
export const placePages = { day: "daymap", travel: "train", house: "myroom", play: "music", workshop: "printer", server: "server", jarvis: "ask", settings: "settings" } as const;
export const mailPage = "inbox";
export const wandFailedSay = "I couldn't ask the wand what it's pointing at.";

export function readWandState(fields: Record<string, unknown>): { pointing: PhonePointing | null } | null {
  if (!("pointing" in fields)) return null;
  if (fields.pointing === null) return { pointing: null };
  const pointing = readPointed(fields.pointing);
  return pointing === null ? null : { pointing };
}

function pageNameOf(kind: PhonePointing["kind"], key: string): string | null {
  if (kind === "firefly" || kind === "spot" || kind === "more") return null;
  if (kind === "mail") return mailPage;
  if (kind === "place") return Object.entries(placePages).find(([place]) => place === key)?.[1] ?? null;
  return key;
}

export async function openPointed(token: string | null, pages: readonly WallPageWords[] | null, guest: boolean, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply | "wand off"> {
  if (token === null) return { say: failed(wandFailedSay, hubToolsOffWhy), note: hubOffNote };
  let state: { pointing: PhonePointing | null } | null;
  try {
    const { status, fields } = await hubAsk("/wand/state", { headers: { Authorization: `Bearer ${token}` } }, signal, url);
    if (status === 404) return "wand off";
    if (status !== 200) return { say: failed(wandFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
    state = readWandState(fields);
  } catch (error) {
    return { say: failed(wandFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
  if (state === null) return { say: failed(wandFailedSay, hubOddWhy), note: "the hub's answer about the wand couldn't be read" };
  if (state.pointing === null) return { say: notPointingSay };
  const { key, kind } = state.pointing;
  const name = pageNameOf(kind, key);
  const page = name === null ? undefined : wallNamed(pages, name);
  if (page === undefined) return { say: cantOpenSay };
  if (guest && page.private) return { say: pagePrivateSay };
  return openWallPage(token, page.id, signal, url, "wand");
}
