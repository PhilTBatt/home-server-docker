import type { FastifyPluginAsync } from "fastify";
import { unseenCharacters } from "../../unseen.js";
import { hubSettings, settingCategories } from "../settings/registry.js";

export const searchSources = ["reminders", "deliveries", "countdowns", "phrases", "settings"] as const;
export type SearchSource = (typeof searchSources)[number];
export type Found = { source: SearchSource; id: string; title: string; when: string | null };
export type SearchItem = Omit<Found, "source"> & { words: string };
export type SearchReaders = Partial<Record<SearchSource, (at: Date) => Promise<SearchItem[]>>>;
export type SearchAnswer = { query: string; sources: Partial<Record<SearchSource, "ok" | "failed">>; results: Found[]; more: number };

export const mostResults = 20;
export const mostSettings = 5;
export const longestQuery = 100;
export const shortestWord = 2;
export const searchOff = { error: "Searching everything (SEARCH) is switched off" };
export const searchGuest = { error: "Searching everything is never done in guest mode" };
export const searchWrong = { error: `Send q, 2 to ${longestQuery} characters of plain words` };
export const titleLongest = 120;

export function queryWords(query: string): string[] | null {
  const trimmed = query.trim();
  if (trimmed.length < shortestWord || trimmed.length > longestQuery || /[\u0000-\u001f\u007f-\u009f]/.test(trimmed)) return null;
  const words = [...new Set(trimmed.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter((word) => word.length >= shortestWord))];
  return words.length === 0 || words.length > 8 ? null : words;
}

function score(words: readonly string[], text: string): number {
  const lower = text.toLowerCase();
  if (!words.every((word) => lower.includes(word))) return 0;
  return words.reduce((sum, word) => sum + lower.split(word).length - 1, 0);
}

export function searchTitle(text: string): string {
  const flat = text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim();
  return [...flat].length > titleLongest ? `${[...flat].slice(0, titleLongest - 1).join("").trim()}…` : flat;
}

export async function searchEverything(readers: SearchReaders, query: string, at: Date): Promise<SearchAnswer | null> {
  const words = queryWords(query);
  if (words === null) return null;
  const sources: SearchAnswer["sources"] = {};
  const scored: { found: Found; score: number }[] = [];
  const last = (one: { found: Found }) => (one.found.source === "settings" ? 1 : 0);
  await Promise.all(
    searchSources.map(async (source) => {
      const read = readers[source];
      if (read === undefined) return;
      try {
        const items = await read(at);
        sources[source] = "ok";
        for (const item of items) {
          const points = score(words, `${item.title} ${item.words}`);
          if (points > 0) scored.push({ found: { source, id: item.id, title: searchTitle(item.title), when: item.when }, score: points });
        }
      } catch {
        sources[source] = "failed";
      }
    }),
  );
  scored.sort((one, other) => last(one) - last(other) || other.score - one.score || searchSources.indexOf(one.found.source) - searchSources.indexOf(other.found.source) || (other.found.when ?? "").localeCompare(one.found.when ?? ""));
  const firstSetting = scored.findIndex((one) => last(one) === 1);
  const shown = scored.filter((one, at) => last(one) === 0 || at < firstSetting + mostSettings).slice(0, mostResults);
  return { query: query.trim(), sources, results: shown.map((one) => one.found), more: scored.length - shown.length };
}

export function settingItems(general: readonly { id: string; name: string; about: string }[]): SearchItem[] {
  const category = new Map(settingCategories.map((one) => [one.id, one.name]));
  return [
    ...general.map((one) => ({ id: `general:${one.id}`, title: one.name, when: null, words: one.about })),
    ...hubSettings.map((one) => ({ id: one.key, title: one.name, when: null, words: `${one.key} ${one.key.replaceAll("_", " ")} ${category.get(one.category) ?? ""}` })),
  ];
}

export const search: FastifyPluginAsync<{ on: boolean; readers: SearchReaders; guest: () => boolean; now?: () => Date }> = async (app, options) => {
  app.get<{ Querystring: { q?: string } }>("/", { logLevel: "warn" }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(searchOff);
    if (options.guest()) return reply.code(403).send(searchGuest);
    const query = typeof request.query.q === "string" ? request.query.q : "";
    const answer = await searchEverything(options.readers, query, (options.now ?? (() => new Date()))());
    if (answer === null) return reply.code(400).send(searchWrong);
    app.log.info({ search: { words: queryWords(query)?.length ?? 0, results: answer.results.length, more: answer.more, failed: Object.values(answer.sources).filter((state) => state === "failed").length } }, "searched everything");
    return reply.header("cache-control", "no-store").send(answer);
  });
};
