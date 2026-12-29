import { PoliteBusy, type Polite } from "./polite.js";
import { licenceChip, licenceMeans, modelAboutMost, modelAmount, modelAuthorMost, modelCount, modelNumberId, modelText, modelTitle } from "./text.js";
import { askSource, cached, modelAgent, modelCacheMost, modelCacheMs, modelPicturesMost, modelResultsMost, ModelSourceFailed, picturePath, type ModelDetailsRead, type ModelRead } from "./types.js";

export const printablesUrl = "https://api.printables.com/graphql/";
export const printablesMediaHost = "media.printables.com";
export const printablesOdd = "Printables didn't answer in a way the hub understands";
export const printablesBlocked = "Printables asked for a bot check, which the hub never tries to get round";
export const printablesBusy = "Too many Printables questions are waiting, so this one wasn't asked";
export const printablesOften = "Printables said the hub is asking too often, so it's leaving it a while";
export const printablesTrouble = "Printables had trouble answering just now";
export const printablesBlockedMs = 60 * 60_000;

export type Rest = { start(why: ModelSourceFailed): void; why(): ModelSourceFailed | null };

export function createRest(ms: number, now: () => number = Date.now): Rest {
  let held: { at: number; why: ModelSourceFailed } | null = null;
  return {
    start(why) {
      held = { at: now(), why };
    },
    why() {
      if (held !== null && now() - held.at >= ms) held = null;
      return held === null ? null : held.why;
    },
  };
}

export function schemaError(errors: readonly unknown[]): boolean {
  return errors.some((one) => {
    if (!isObject(one)) return false;
    const code = isObject(one.extensions) && typeof one.extensions.code === "string" ? one.extensions.code : "";
    const message = typeof one.message === "string" ? one.message.slice(0, 400) : "";
    return /VALIDATION|PARSE_FAILED/i.test(code) || /cannot query field|no such field|unknown (field|argument|type|directive)|is not defined by type|must have a (sub)?selection|must not have a (sub)?selection|syntax error/i.test(message);
  });
}

const wide = "id name slug likesCount downloadCount user { publicUsername handle } image { filePath } license { id name abbreviation } printDuration weight";
const narrow = "id name slug likesCount downloadCount image { filePath }";
export const printablesSearches: readonly string[] = [
  `query SearchModels($query: String!, $limit: Int) { searchPrints2(query: $query, printType: print, limit: $limit, ordering: best_match) { items { ${wide} } } }`,
  `query SearchModels($query: String!, $limit: Int) { searchPrints2(query: $query, printType: print, limit: $limit) { items { ${narrow} user { publicUsername } } } }`,
  `query SearchModels($query: String!, $limit: Int) { searchPrints2(query: $query, printType: print, limit: $limit) { items { ${narrow} } } }`,
  `query SearchModels($query: String!, $limit: Int) { searchPrints2(query: $query, printType: print, limit: $limit) { ${narrow} } }`,
];
export const printablesDetails: readonly string[] = [
  `query PrintDetails($id: ID!) { print(id: $id) { ${wide} summary makesCount numPieces images { filePath } stls { id } } }`,
  `query PrintDetails($id: ID!) { print(id: $id) { ${narrow} user { publicUsername } license { name } summary images { filePath } } }`,
  `query PrintDetails($id: ID!) { print(id: $id) { ${narrow} } }`,
];

export type Printables = { search(query: string): Promise<ModelRead[]>; details(id: string): Promise<ModelDetailsRead>; forget(): void };
export type PrintablesOptions = { fetcher?: typeof fetch; polite: Polite; now?: () => number; rest?: Rest; log?: (facts: Record<string, string | number>) => void };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function printablesLink(id: string, slug: unknown): string {
  const tail = typeof slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+){0,30}$/.test(slug) && slug.length <= 120 ? `-${slug}` : "";
  return `https://www.printables.com/model/${id}${tail}`;
}

export function printablesModel(value: unknown): ModelRead | null {
  if (!isObject(value)) return null;
  const id = modelNumberId(value.id);
  const title = modelTitle(value.name);
  if (id === null || title === null) return null;
  const user = isObject(value.user) ? value.user : {};
  const licence = isObject(value.license) ? value.license : {};
  const hours = modelAmount(value.printDuration, 2_000);
  const grams = modelAmount(value.weight, 100_000);
  return {
    ref: `printables-${id}`,
    source: "printables",
    title,
    author: modelText(user.publicUsername, modelAuthorMost) ?? modelText(user.handle, modelAuthorMost),
    licence: licenceChip(licence.abbreviation, licence.name),
    likes: modelCount(value.likesCount),
    downloads: modelCount(value.downloadCount),
    minutes: hours === null ? null : Math.round(hours * 60),
    grams: grams === null ? null : Math.round(grams),
    image: isObject(value.image) ? picturePath(printablesMediaHost, value.image.filePath) : null,
    link: printablesLink(id, value.slug),
  };
}

export function printablesFound(data: unknown): ModelRead[] | null {
  if (!isObject(data)) return null;
  const held = data.searchPrints2;
  const items = Array.isArray(held) ? held : isObject(held) && Array.isArray(held.items) ? held.items : null;
  if (items === null) return null;
  const found: ModelRead[] = [];
  for (const one of items.slice(0, 60)) {
    const model = printablesModel(one);
    if (model !== null && !found.some((other) => other.ref === model.ref)) found.push(model);
    if (found.length >= modelResultsMost) break;
  }
  return items.length > 0 && found.length === 0 ? null : found;
}

export function printablesDetail(data: unknown, id: string): ModelDetailsRead | null {
  if (!isObject(data) || !isObject(data.print)) return null;
  const model = printablesModel(data.print);
  if (model === null || model.ref !== `printables-${id}`) return null;
  const print = data.print;
  const images = (Array.isArray(print.images) ? print.images : []).slice(0, 40).flatMap((one) => {
    const picture = isObject(one) ? picturePath(printablesMediaHost, one.filePath) : null;
    return picture === null ? [] : [picture];
  });
  const first = model.image === null ? images : [model.image, ...images.filter((one) => one.path !== model.image?.path)];
  return { ...model, about: modelText(print.summary, modelAboutMost), licenceMeans: licenceMeans(model.licence), makes: modelCount(print.makesCount), pieces: modelCount(print.numPieces), files: Array.isArray(print.stls) ? Math.min(print.stls.length, 999) : null, images: first.slice(0, modelPicturesMost) };
}

export function createPrintables(options: PrintablesOptions): Printables {
  const fetcher = options.fetcher ?? ((...sent: Parameters<typeof fetch>) => fetch(...sent));
  const now = options.now ?? Date.now;
  const searches = cached<ModelRead[]>(modelCacheMost, modelCacheMs, now);
  const detailed = cached<ModelDetailsRead>(modelCacheMost, modelCacheMs, now);
  const rest = options.rest ?? createRest(printablesBlockedMs, now);
  const works = { search: 0, details: 0 };
  const workedAt = { search: 0, details: 0 };
  let forgotten = 0;
  const stop = (why: ModelSourceFailed): ModelSourceFailed => {
    rest.start(why);
    options.log?.({ event: "resting", why: why.kind });
    return why;
  };
  const ask = async (operationName: string, query: string, variables: Record<string, string | number>): Promise<{ data: unknown; schema: boolean }> => {
    const reply = await askSource("Printables", fetcher, printablesUrl, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", "user-agent": modelAgent }, body: JSON.stringify({ operationName, query, variables }) });
    if (reply.challenged || ((reply.status === 403 || reply.status === 429 || reply.status === 503) && reply.type !== "application/json")) throw stop(new ModelSourceFailed("blocked", printablesBlocked));
    if (reply.status === 429) throw stop(new ModelSourceFailed("refused", printablesOften));
    if (reply.status >= 500) throw new ModelSourceFailed("failed", `Printables replied ${reply.status}`);
    let body: unknown;
    try {
      body = JSON.parse(reply.text);
    } catch {
      throw new ModelSourceFailed("odd", printablesOdd);
    }
    if (!isObject(body)) throw new ModelSourceFailed("odd", printablesOdd);
    if (Array.isArray(body.errors) && body.errors.length > 0) {
      if (schemaError(body.errors)) return { data: null, schema: true };
      throw new ModelSourceFailed("failed", printablesTrouble);
    }
    if (reply.status !== 200) throw new ModelSourceFailed("failed", `Printables replied ${reply.status}`);
    return { data: body.data, schema: false };
  };
  const through = async <T>(kind: "search" | "details", operationName: string, queries: readonly string[], variables: Record<string, string | number>, read: (data: unknown) => T | null): Promise<T> => {
    if (works[kind] !== 0 && now() - workedAt[kind] >= modelCacheMs) works[kind] = 0;
    for (let index = works[kind]; index < queries.length; index++) {
      let answer: { data: unknown; schema: boolean };
      const resting = rest.why();
      if (resting !== null) throw resting;
      try {
        answer = await options.polite.run(() => ask(operationName, queries[index], variables));
      } catch (error) {
        if (error instanceof PoliteBusy) throw new ModelSourceFailed("busy", printablesBusy);
        throw error;
      }
      if (answer.schema) {
        options.log?.({ event: "schema", kind, tried: index });
        continue;
      }
      const value = read(answer.data);
      if (value === null) throw new ModelSourceFailed("odd", printablesOdd);
      if (works[kind] !== index) workedAt[kind] = now();
      works[kind] = index;
      return value;
    }
    throw new ModelSourceFailed("odd", printablesOdd);
  };
  return {
    async search(query) {
      const key = query.toLowerCase();
      const held = searches.get(key);
      if (held !== null) return held;
      const before = forgotten;
      const found = await through("search", "SearchModels", printablesSearches, { query, limit: modelResultsMost }, printablesFound);
      if (before === forgotten) searches.set(key, found);
      options.log?.({ event: "searched", found: found.length });
      return found;
    },
    async details(id) {
      const held = detailed.get(id);
      if (held !== null) return held;
      const before = forgotten;
      const found = await through("details", "PrintDetails", printablesDetails, { id }, (data) => printablesDetail(data, id));
      if (before === forgotten) detailed.set(id, found);
      return found;
    },
    forget() {
      forgotten += 1;
      searches.clear();
      detailed.clear();
    },
  };
}
