import { errorOf, hubAsk, lastSentenceOf, reasonOf, requestIn, wallOffNote, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";

export type FavouriteWord = { kind: "add" } | { kind: "remove" } | { kind: "read" };

export const favouriteAddWords = ["make this a favourite", "make this page a favourite", "make this one a favourite", "make this one of my favourites", "add this to my favourites", "add this page to my favourites", "put this in my favourites", "favourite this page", "star this page"];
export const favouriteRemoveWords = ["take this off my favourites", "take this page off my favourites", "take this out of my favourites", "remove this from my favourites", "remove this page from my favourites", "this isn't a favourite", "this isn't a favourite any more", "unstar this page"];
export const favouriteReadWords = ["what are my favourite pages", "which pages are my favourites", "which pages have i starred", "read me my favourite pages", "tell me my favourite pages"];
export const mostFavouritesSaid = 12;

function alone(said: string): FavouriteWord | null {
  const request = requestIn(said);
  if (favouriteAddWords.includes(request)) return { kind: "add" };
  if (favouriteRemoveWords.includes(request)) return { kind: "remove" };
  if (favouriteReadWords.includes(request)) return { kind: "read" };
  return null;
}

export function favouriteWordIn(said: string): FavouriteWord | null {
  const whole = alone(said);
  if (whole !== null) return whole;
  const last = lastSentenceOf(said);
  return last === null ? null : alone(last);
}

export const favouriteFailedSay = "I couldn't change your favourites.";
export const favouritesNotReadSay = "I couldn't get your favourites.";
export const nothingOpenSay = "There's no page open on the wall to make a favourite.";
export const nothingOpenOffSay = "There's no page open on the wall to take off.";
export const notThatPageSay = "That page only comes up by itself, so it can't be a favourite.";
export const favouritesFullSay = "Your favourites are full. Take one off first.";
export const noFavouritesSay = "You haven't any favourite pages yet. Say make this a favourite while one's on the wall.";

function cleanTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const title = value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  return title === "" || title.length > 60 ? null : title;
}

export function readFavouriteTitles(fields: Record<string, unknown>): string[] | null {
  if (!Array.isArray(fields.favourites)) return null;
  const titles = fields.favourites.slice(0, mostFavouritesSaid).map((one) => (typeof one === "object" && one !== null ? cleanTitle((one as Record<string, unknown>).title) : null));
  return titles.every((title): title is string => title !== null) ? titles : null;
}

export function favouritesSaid(titles: readonly string[]): string {
  if (titles.length === 0) return noFavouritesSay;
  if (titles.length === 1) return `Your one favourite page is ${titles[0]}.`;
  return `Your favourite pages are ${titles.slice(0, -1).join(", ")} and ${titles[titles.length - 1]}.`;
}

export async function onFavouriteWord(token: string | null, word: FavouriteWord, signal: AbortSignal, url = hubApiUrl): Promise<CodeWordReply> {
  const problem = word.kind === "read" ? favouritesNotReadSay : favouriteFailedSay;
  if (token === null) return { say: failed(problem, hubToolsOffWhy), note: "favourite pages are the hub's, so put JARVIS_API_TOKEN in api/.env and start Jarvis again with bash host/jarvis.sh" };
  const headers = { Authorization: `Bearer ${token}` };
  try {
    if (word.kind === "read") {
      const { status, fields } = await hubAsk("/wall/favourites", { headers }, signal, url);
      if (status === 404) return { say: failed(problem, offInHubWhy), note: wallOffNote };
      if (status !== 200) return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
      const titles = readFavouriteTitles(fields);
      return titles === null ? { say: failed(problem, hubOddWhy), note: "the hub's list of favourite pages wasn't the right shape" } : { say: favouritesSaid(titles) };
    }
    const on = word.kind === "add";
    const { status, fields } = await hubAsk("/wall/favourites", { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ on }) }, signal, url);
    const title = cleanTitle(fields.title);
    if (status === 200 && title !== null && fields.on === on) {
      if (fields.changed === false) return { say: on ? `${title} is a favourite already.` : `${title} wasn't a favourite.` };
      return { say: on ? `${title} is a favourite now. It'll come first on the map of pages.` : `${title} is off your favourites.` };
    }
    if (status === 200) return { say: failed(problem, hubOddWhy), note: "the hub's answer about a favourite page wasn't the right shape" };
    if (status === 404) return { say: failed(problem, offInHubWhy), note: wallOffNote };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("No page is open")) return { say: on ? nothingOpenSay : nothingOpenOffSay };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("That page only comes up by itself")) return { say: notThatPageSay };
    if (status === 409 && typeof fields.error === "string" && fields.error.startsWith("That's the most favourites")) return { say: favouritesFullSay };
    return { say: failed(problem, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
  } catch (error) {
    return { say: failed(problem, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
  }
}

export function favouriteDoes(word: FavouriteWord): string {
  return { add: "make the page that's on the wall a favourite", remove: "take the page that's on the wall off your favourites", read: "tell you your favourite pages" }[word.kind];
}
