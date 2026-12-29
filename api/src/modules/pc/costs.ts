import { kindNames, pounds, type Build, type Have, type Kind, type Part } from "./model.js";

export type WatchedSearch = { id: string; name: string; group: string | null; on: boolean; source: string; query: string };
export type PriceRow = { id: string; matches: number | null; best: number | null; snoozed: boolean; problem: boolean };
export type DrawerDeal = { words: string; most: number | null };
export type DrawerEntry = { id: string; name: string; count: number; want: number | null; deal: DrawerDeal | null; missing: boolean };
export type Live = { searches: readonly WatchedSearch[]; rows: readonly PriceRow[]; drawer: readonly DrawerEntry[] };
export type Prices = { live: Live } | { off: string };

export type How = "drawer" | "words" | "group";
export type Match = { search: WatchedSearch; how: How; why: string; row: PriceRow | null; price: number | null; status: string };
export type LineState = "paid" | "unpaid" | "priced" | "guess" | "empty" | "unwatched" | "off";
export type CostLine = { id: string; name: string; kind: Kind; have: Have; paid: number | null; state: LineState; best: number | null; from: Match | null; matches: Match[]; entry: DrawerEntry | null; words: string; why: string[] };
export type Totals = { spent: number; paidParts: number; unpaidParts: number; toBuy: number; priced: number; unpriced: number; guessed: number; budget: number | null; left: number | null; words: string[] };

export const groupsOf: Readonly<Record<Kind, readonly string[]>> = {
  cpu: ["cpu"],
  cooler: ["cooling"],
  board: ["motherboard"],
  memory: ["ram"],
  gpu: ["graphics"],
  storage: ["storage"],
  psu: ["power supply"],
  case: ["case"],
  fan: ["cooling"],
};

export const typeWords: Readonly<Record<string, readonly string[]>> = {
  cpu: ["cpu", "processor"],
  motherboard: ["motherboard", "mobo"],
  ram: ["ram", "memory", "desktop"],
  storage: ["drive", "hard"],
  graphics: ["graphics", "card", "gpu"],
  "power supply": ["psu", "power", "supply"],
  case: ["case"],
  cooling: ["cooler", "cpu", "fan", "fans"],
};

export const neverPcGroups: readonly string[] = ["electronics"];
export const drawerNameMost = 40;
export const dealWordsMost = 100;
export const mostPounds = 100_000;
export const drawerSearchPrefix = "part-";

const drawerNamePattern = /^[A-Za-z0-9][A-Za-z0-9 .,:+&()'/_-]*$/;
const dealWordsPattern = /^[A-Za-z0-9][A-Za-z0-9 .+/-]*$/;

function plain(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/(\d)\s*x\s*(\d)/g, "$1x$2")
    .replace(/(\d)\s+(gb|tb|mb|mhz|ghz|w)\b/g, "$1$2");
}

export function tokensOf(text: string): string[] {
  return plain(text).match(/[a-z0-9]+(?:\.[a-z0-9]+)*/g) ?? [];
}

export type QueryWords = { all: string[]; anyOf: string[][]; not: string[] };

export function queryWords(query: string): QueryWords {
  const anyOf: string[][] = [];
  const rest = query.replace(/\(([^()]*)\)/g, (_whole, inside: string) => {
    const options = inside.split(",").map((one) => tokensOf(one).join(" ")).filter((one) => one !== "");
    if (options.length > 0) anyOf.push(options);
    return " ";
  });
  const all: string[] = [];
  const not: string[] = [];
  for (const word of rest.split(/\s+/)) {
    if (word === "") continue;
    if (word.startsWith("-")) not.push(...tokensOf(word.slice(1)));
    else all.push(...tokensOf(word));
  }
  return { all, anyOf, not };
}

function hasPhrase(tokens: readonly string[], phrase: string): boolean {
  const words = phrase.split(" ");
  return tokens.some((_one, at) => words.every((word, step) => tokens[at + step] === word));
}

function quoted(words: readonly string[]): string {
  return `'${words.join(" ")}'`;
}

export function wordsMatch(search: WatchedSearch, name: string): { words: string[]; skipped: string[] } | null {
  const tokens = tokensOf(name);
  const asked = queryWords(search.query);
  const ignorable = search.group === null ? [] : (typeWords[search.group] ?? []);
  const words: string[] = [];
  const skipped: string[] = [];
  for (const word of asked.all) {
    if (tokens.includes(word)) words.push(word);
    else if (ignorable.includes(word)) skipped.push(word);
    else return null;
  }
  for (const options of asked.anyOf) {
    const found = options.find((option) => hasPhrase(tokens, option));
    if (found === undefined) return null;
    words.push(found);
  }
  if (asked.not.some((word) => tokens.includes(word))) return null;
  return words.length === 0 ? null : { words, skipped };
}

function fitsGroup(part: Part, search: WatchedSearch): boolean {
  return search.group !== null && groupsOf[part.kind].includes(search.group);
}

function cleanName(name: string): string {
  return name.normalize("NFKC").replace(/×/g, "x").replace(/[^A-Za-z0-9 .,:+&()'/_-]/g, " ").replace(/\s+/g, " ").trim().replace(/^[^A-Za-z0-9]+/, "");
}

export function drawerName(name: string): string {
  const cleaned = cleanName(name);
  if (cleaned.length <= drawerNameMost) return cleaned;
  const own = ` (${markOf(cleaned)})`;
  return `${cutAt(cleaned, drawerNameMost - own.length)}${own}`;
}

function cutAt(text: string, most: number): string {
  const cut = text.slice(0, most + 1);
  const space = cut.lastIndexOf(" ");
  return (space > 10 ? cut.slice(0, space) : text.slice(0, most)).trim();
}

function markOf(text: string): string {
  let mark = 0;
  for (const letter of tokensOf(text).join(" ")) mark = (Math.imul(mark, 31) + letter.charCodeAt(0)) >>> 0;
  return (mark % 36 ** 4).toString(36).padStart(4, "0");
}

function cutBefore(part: Part, entry: DrawerEntry): boolean {
  return part.name.length > drawerNameMost && entry.deal?.words === dealWordsOf(part.name) && sameName(entry.name, cutAt(cleanName(part.name), drawerNameMost));
}

export function dealWordsOf(name: string): string {
  const words = tokensOf(name).join(" ");
  if (words.length <= dealWordsMost) return words;
  const cut = words.slice(0, dealWordsMost + 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).trim();
}

function sameName(a: string, b: string): boolean {
  return tokensOf(a).join(" ") === tokensOf(b).join(" ");
}

export function drawerEntryFor(part: Part, drawer: readonly DrawerEntry[]): DrawerEntry | null {
  const name = drawerName(part.name);
  return drawer.find((entry) => sameName(entry.name, name)) ?? drawer.find((entry) => cutBefore(part, entry)) ?? null;
}

export function rowStatus(search: WatchedSearch, row: PriceRow | null): string {
  if (!search.on || row === null) return `the search '${search.name}' is switched off, so it has no price`;
  if (row.problem) return `the search '${search.name}' has a problem on its last check`;
  if (row.matches === null) return `the search '${search.name}' hasn't been checked in the last six hours`;
  if (row.matches === 0) return `'${search.name}' has no matches right now`;
  if (row.best === null) return `'${search.name}' only has auctions or listings with options right now, so no price to count`;
  return `${pounds(row.best)} now on '${search.name}'${row.snoozed ? " (snoozed)" : ""}`;
}

function matchOf(search: WatchedSearch, how: How, why: string, rows: ReadonlyMap<string, PriceRow>): Match {
  const row = search.on ? (rows.get(search.id) ?? null) : null;
  const price = row !== null && !row.problem && row.matches !== null && row.matches > 0 ? row.best : null;
  return { search, how, why, row, price, status: rowStatus(search, row) };
}

export function matchesFor(part: Part, live: Live): Match[] {
  const rows = new Map(live.rows.map((row) => [row.id, row]));
  const searches = live.searches.filter((one) => one.group === null || !neverPcGroups.includes(one.group));
  const entry = drawerEntryFor(part, live.drawer);
  const found: Match[] = [];
  const taken = new Set<string>();
  if (entry !== null) {
    const search = searches.find((one) => one.id === `${drawerSearchPrefix}${entry.id}`);
    if (search !== undefined) {
      found.push(matchOf(search, "drawer", `Matched by the parts drawer's '${entry.name}', whose deal words make the search '${search.id}'.`, rows));
      taken.add(search.id);
    }
  }
  for (const search of searches) {
    if (taken.has(search.id) || search.id.startsWith(drawerSearchPrefix)) continue;
    if (search.group !== null && !fitsGroup(part, search)) continue;
    const words = wordsMatch(search, part.name);
    if (words === null) continue;
    const by = search.group === null ? "Matched by the words" : `Matched by the search's group '${search.group}' and the words`;
    const skipped = words.skipped.length === 0 ? "" : ` (${quoted(words.skipped)} only names the part type)`;
    const none = search.group === null ? " (the search has no part type)" : "";
    found.push(matchOf(search, "words", `${by} ${quoted(words.words)} in its name${skipped}${none}: '${search.name}'.`, rows));
    taken.add(search.id);
  }
  for (const search of searches) {
    if (taken.has(search.id) || !fitsGroup(part, search)) continue;
    const asked = queryWords(search.query);
    found.push(matchOf(search, "group", `A guess: '${search.name}' is the same part type ('${search.group}'), but its words ${quoted([...asked.all, ...asked.anyOf.map((options) => `(${options.join(", ")})`)])} aren't all in this part's name.`, rows));
  }
  return found;
}

function cheapest(matches: readonly Match[]): Match | null {
  return matches.reduce<Match | null>((low, one) => (one.price !== null && (low === null || low.price === null || one.price < low.price) ? one : low), null);
}

function drawerWhy(entry: DrawerEntry | null, matches: readonly Match[]): string[] {
  if (entry === null || entry.deal === null) return [];
  const search = matches.find((one) => one.how === "drawer");
  if (search === undefined) return [`The parts drawer has '${entry.name}' with deal words, but the deal watcher has no search for it: PARTS_DEALS may be off, or parts-wanted.json isn't in the more list of deals/searches.json.`];
  if (!search.search.on) return [`The parts drawer's search for '${entry.name}' is switched off: add { "file": "parts-wanted.json", "switch": "on" } to more in deals/searches.json to watch it.`];
  return [];
}

export function costLine(part: Part, prices: Prices): CostLine {
  const base = { id: part.id, name: part.name, kind: part.kind, have: part.have, paid: part.paid };
  if (part.have !== "need") {
    const word = part.have === "owned" ? "Owned" : "Bought";
    const words = part.paid === null ? `${word}, nothing paid noted` : `${word}, paid ${pounds(part.paid)}`;
    return { ...base, state: part.paid === null ? "unpaid" : "paid", best: null, from: null, matches: [], entry: null, words, why: [] };
  }
  if ("off" in prices) return { ...base, state: "off", best: null, from: null, matches: [], entry: null, words: `No price: ${prices.off}`, why: [] };
  const matches = matchesFor(part, prices.live);
  const entry = drawerEntryFor(part, prices.live.drawer);
  const sure = matches.filter((one) => one.how !== "group");
  const guesses = matches.filter((one) => one.how === "group");
  const why = [...sure.map((one) => `${one.why} ${capital(one.status)}.`), ...drawerWhy(entry, matches)];
  const best = cheapest(sure);
  if (best !== null && best.price !== null) return { ...base, state: "priced", best: best.price, from: best, matches, entry, words: `${pounds(best.price)} now, the cheapest the deal watcher has`, why };
  if (sure.length > 0) return { ...base, state: "empty", best: null, from: null, matches, entry, words: `No matches right now: ${(sure.find((one) => one.search.on) ?? sure[0] as Match).status}`, why };
  const guess = cheapest(guesses);
  const guessWhy = guesses.length === 0 ? [] : [`${guesses.length === 1 ? "1 search is" : `${guesses.length} searches are`} only the same part type, so ${guesses.length === 1 ? "it's" : "they're"} a guess and not counted.`];
  if (guess !== null && guess.price !== null) return { ...base, state: "guess", best: guess.price, from: guess, matches, entry, words: `No deal watched for this by name. A guess: ${pounds(guess.price)} on '${guess.search.name}', not counted`, why: [...why, guess.why, ...guessWhy] };
  return { ...base, state: "unwatched", best: null, from: null, matches, entry, words: "No deal watched for this", why: [...why, ...guessWhy] };
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function costLines(build: Build, prices: Prices): CostLine[] {
  return build.parts.map((part) => costLine(part, prices));
}

function partsWord(count: number): string {
  return count === 1 ? "1 part" : `${count} parts`;
}

export function totalsOf(build: Build, lines: readonly CostLine[], prices: Prices): Totals {
  const had = lines.filter((line) => line.have !== "need");
  const paid = had.filter((line) => line.paid !== null);
  const spent = paid.reduce((sum, line) => sum + (line.paid as number), 0);
  const needed = lines.filter((line) => line.have === "need");
  const priced = needed.filter((line) => line.state === "priced");
  const toBuy = priced.reduce((sum, line) => sum + (line.best as number), 0);
  const guessed = needed.filter((line) => line.state === "guess").length;
  const unpriced = needed.length - priced.length;
  const budget = build.budget;
  const left = budget === null ? null : budget - spent - toBuy;
  const words = [`Spent so far: ${pounds(spent)}${paid.length === 0 ? "" : ` on ${partsWord(paid.length)}`}${had.length > paid.length ? ` (${partsWord(had.length - paid.length)} with nothing paid noted)` : ""}.`];
  if ("off" in prices && needed.length > 0) words.push(`Still to buy: ${partsWord(needed.length)}, with no prices: ${prices.off}`);
  else if (needed.length > 0) words.push(`Still to buy at today's best prices: ${pounds(toBuy)}${priced.length === 0 ? "" : ` for ${partsWord(priced.length)}`}.`);
  else if (build.parts.length > 0) words.push("Nothing left to buy.");
  if (!("off" in prices) && unpriced > 0) words.push(`No price for ${partsWord(unpriced)}${guessed > 0 ? ` (${guessed} only with a guess, not counted)` : ""}.`);
  if (budget === null) words.push("No budget set.");
  else if ((left as number) >= 0) words.push(`Budget ${pounds(budget)}: ${pounds(left as number)} left${unpriced > 0 ? `, before the ${partsWord(unpriced)} with no price` : ""}.`);
  else words.push(`Budget ${pounds(budget)}: ${pounds(-(left as number))} over.`);
  return { spent, paidParts: paid.length, unpaidParts: had.length - paid.length, toBuy, priced: priced.length, unpriced, guessed, budget, left, words };
}

export function readPounds(text: string): { pence: number } | { problem: string } {
  const typed = text.trim().replace(/^£\s*/, "").replace(/,/g, "");
  if (typed === "") return { problem: "Type an amount in pounds, like 120 or 119.99." };
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(typed)) return { problem: "That isn't an amount in pounds, like 120 or 119.99." };
  const pence = Math.round(Number(typed) * 100);
  if (pence > mostPounds * 100) return { problem: `Up to ${pounds(mostPounds * 100)}.` };
  return { pence };
}

export function budgetOps(text: string): { ops: [{ op: "budget"; pence: number | null }] } | { problem: string } {
  if (text.trim() === "") return { ops: [{ op: "budget", pence: null }] };
  const read = readPounds(text);
  return "problem" in read ? read : { ops: [{ op: "budget", pence: read.pence }] };
}

export function haveOps(part: Part, have: Have, paidText: string): { ops: [{ op: "have"; id: string; have: Have; paid: number | null }] } | { problem: string } {
  if (have === "need" || paidText.trim() === "") return { ops: [{ op: "have", id: part.id, have, paid: null }] };
  const read = readPounds(paidText);
  return "problem" in read ? read : { ops: [{ op: "have", id: part.id, have, paid: read.pence }] };
}

export type WatchBody = { name?: string; count?: number; want: number; deal: { words: string; most: number | null } };
export type WatchRequest = { method: "POST" | "PATCH"; path: string; body: WatchBody; words: string };

export function watchRequest(part: Part, drawer: readonly DrawerEntry[], wordsText: string, topText: string): WatchRequest | { problem: string } {
  if (part.have !== "need") return { problem: "Only a part still needed can be watched for deals." };
  const words = wordsText.trim().replace(/\s+/g, " ").toLowerCase();
  if (words === "" || words.length > dealWordsMost || !dealWordsPattern.test(words)) return { problem: `Deal words can be 1 to ${dealWordsMost} letters, digits, spaces and . + / - only.` };
  let most: number | null = null;
  if (topText.trim() !== "") {
    const read = readPounds(topText);
    if ("problem" in read) return { problem: `Top price: ${read.problem}` };
    if (read.pence === 0) return { problem: "Top price has to be more than £0." };
    most = read.pence / 100;
  }
  const deal = { words, most };
  const entry = drawerEntryFor(part, drawer);
  const top = most === null ? "no top price" : `a top price of ${pounds(Math.round(most * 100))}`;
  if (entry !== null) {
    const want = entry.missing && entry.want !== null ? entry.want : entry.count + 1;
    return { method: "PATCH", path: `/${entry.id}`, body: { want, deal }, words: `Gives the drawer's '${entry.name}' the deal words '${words}' and ${top}${entry.missing ? "" : `, and sets keep at least to ${want} so it counts as missing`}.` };
  }
  const name = drawerName(part.name);
  if (name === "" || !drawerNamePattern.test(name)) return { problem: "This part's name has nothing the parts drawer can use as a name." };
  return { method: "POST", path: "", body: { name, count: 0, want: 1, deal }, words: `Adds '${name}' to the parts drawer as missing, with the deal words '${words}' and ${top}.` };
}

export function partsDealsWords(features: Readonly<Record<string, unknown>> | null, searches: readonly WatchedSearch[] | null): string | null {
  if (features !== null && features.partsDeals === true) return null;
  if (searches !== null && searches.some((one) => one.id.startsWith(drawerSearchPrefix))) return null;
  return "PARTS_DEALS looks switched off (or parts-wanted.json isn't in the more list of deals/searches.json), so deal words saved in the drawer won't become a search until it's on.";
}

export function kindWord(kind: Kind): string {
  return kindNames[kind];
}
