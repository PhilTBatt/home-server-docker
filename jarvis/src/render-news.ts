import { fileURLToPath } from "node:url";
import { hubAsk } from "./code-words.js";
import { filmSaysMost, watchEnded, type EndedNews, type FilmEnded, type FilmNewsDeps } from "./film-news.js";
import { hubApiUrl } from "./hub-tools.js";

export type RenderEvent = { kind: "renders" } | { kind: "renders note"; line: string };
export type RenderNews = EndedNews<RenderEvent>;

export const whyRender = "a picture or a film of a model you asked for was made, or couldn't be";
export const guestRenderNote = "a model's picture ended; it isn't said in guest mode";
export const rendersBackNote = "the model pictures' news: the hub is answering again";
export const renderMadeSay = "The picture you asked for is ready, on the model's page on your phone.";
export const renderFailedSay = "I couldn't make the picture you asked for. The model's page on your phone has the reason.";
export const rendersHeardFile = fileURLToPath(new URL("../data/render-news.json", import.meta.url));

export function rendersUnreachableNote(why: string): string {
  return `the model pictures' news: couldn't ask the hub (${why}), so trying again every 15 seconds`;
}

const madeSays = /^The (?:picture|film) of [\p{L}\p{M}\p{N} ,;:'"()!?&+/%\u00b0#.-]{1,200} is ready\.$/u;
const failedSays = /^I couldn't make [\p{L}\p{M}\p{N} ,;:'"()!?&+/%\u00b0#.-]{3,380}\.$/u;
const address = /:\/\/|\bwww\.|\b\p{L}[\p{L}\p{N}-]*\.\p{L}{2,}\b|\S@\S|\. \S/u;

export function renderSaid(ended: FilmEnded["ended"], says: unknown): string {
  const usual = ended === "made" ? renderMadeSay : renderFailedSay;
  if (typeof says !== "string" || says.length > filmSaysMost || / {2}/.test(says)) return usual;
  const mostly = ended === "made" ? address.test(says) : address.test(says.replace(/\. (?=\p{Lu})/gu, " "));
  return !mostly && (ended === "made" ? madeSays : failedSays).test(says) ? says : usual;
}

export function askHubForRenderNews(token: string, url = hubApiUrl): FilmNewsDeps["ask"] {
  return (after, signal) => hubAsk(`/renders/news?after=${after}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url);
}

export function watchRenderNews(deps: FilmNewsDeps): RenderNews {
  return watchEnded<RenderEvent>(deps, { ready: { kind: "renders" }, note: (line) => ({ kind: "renders note", line }), said: renderSaid, unreachable: rendersUnreachableNote, back: rendersBackNote });
}
