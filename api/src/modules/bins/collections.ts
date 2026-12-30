import { createHash } from "node:crypto";
import { chmod, mkdir, open, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { londonNow } from "../trains/alerts.js";
import { csvFields, fileLines } from "./lines.js";
import { plainWords, type BinsSettings } from "./settings.js";

export type Collection = { date: string; bin: string };
export type BinsFile = { version: 1; built: string; address: string; collections: Collection[]; rows: { premises: number; jobs: number } };
export type BinDay = { date: string; weekday: string; inDays: number; bins: string[] };
export type BinsView = { at: string; updated: string; stale: boolean; next: BinDay[]; tomorrow: string[] | null; note: string | null; credit: string; tried: string | null; failed: string | null } | { at: string; guest: true; next: []; tomorrow: null; note: null; credit: string };
export type BinsCard = { key: string; title: string; bins: string[]; line: string; note: string | null };
export type EveningView = { due: { key: string; line: string } | null; said: string | null; waiting: "no bin days" | "none tomorrow" | "before" | "said" | "quiet" | "unreadable" | null };
export type BinsLog = { info?: (facts: Record<string, number | string>, line: string) => void; warn?: (facts: Record<string, number | string>, line: string) => void };
export type Bins = { refresh(now?: Date): Promise<boolean>; view(guest: boolean, now?: Date): Promise<BinsView>; card(mode: string | null, now?: Date): Promise<BinsCard | null>; evening(mode: string | null, now?: Date): Promise<EveningView>; said(key: string, mode: string | null, now?: Date): Promise<boolean> };

export const binsFolder = "bins";
export const binsFile = "bins.json";
export const saidFile = "said.json";
export const premisesPart = "premises.csv.part";
export const jobsPart = "jobs.csv.part";
export const everyMs = 7 * 86_400_000;
export const christmasEveryMs = 86_400_000;
export const retryMs = 6 * 3_600_000;
export const staleMs = 15 * 86_400_000;
export const christmasStaleMs = 3 * 86_400_000;
export const downloadMs = 10 * 60_000;
export const mostPremisesBytes = 100_000_000;
export const mostJobsBytes = 500_000_000;
export const mostFileBytes = 200_000;
export const mostKept = 60;
export const daysShown = 6;
export const firstTryMs = 60_000;
export const checkMs = 3_600_000;
export const quietModes = ["guest", "bedtime", "away"];
export const bankHolidays = ["12-25", "12-26", "01-01"];

export const christmasCardNote = "Christmas: dates may move. Check leeds.gov.uk.";
export const credit = "Bin days: Leeds City Council's household waste collections, Open Government Licence v3.0";
export const notYet = "The bin days haven't been downloaded yet: the hub fetches Leeds City Council's files a minute after it starts and every week after that";

const binNames: Readonly<Record<string, string>> = { BLACK: "black bin", GREEN: "green bin", BROWN: "brown bin", FOOD: "food bin" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isBinsFile(value: unknown): value is BinsFile {
  if (!isObject(value) || value.version !== 1 || typeof value.built !== "string" || !Number.isFinite(Date.parse(value.built)) || typeof value.address !== "string" || !/^[0-9a-f]{64}$/.test(value.address)) return false;
  if (!isObject(value.rows) || !Number.isInteger(value.rows.premises) || !Number.isInteger(value.rows.jobs) || !Array.isArray(value.collections) || value.collections.length > mostKept) return false;
  return value.collections.every((one) => isObject(one) && typeof one.date === "string" && /^\d{4}-\d\d-\d\d$/.test(one.date) && typeof one.bin === "string" && /^[A-Z][A-Z ]{0,19}$/.test(one.bin));
}

export function addressKey(settings: Pick<BinsSettings, "house" | "street" | "postcode">): string {
  return createHash("sha256").update(`${plainWords(settings.house)}|${plainWords(settings.street)}|${settings.postcode}`).digest("hex");
}

export function premisesId(text: string): string | null {
  return /^\d{1,12}$/.test(text) ? text.replace(/^0+(?=\d)/, "") : null;
}

export function collectionDate(text: string): string | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text) ?? null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const [year, month, day] = match !== null ? [match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]), Number(match[2]), Number(match[1])] : iso !== null ? [Number(iso[1]), Number(iso[2]), Number(iso[3])] : [0, 0, 0];
  if (year < 2000 || month < 1 || month > 12 || day < 1) return null;
  const at = new Date(Date.UTC(year, month - 1, day));
  if (at.getUTCMonth() !== month - 1 || at.getUTCDate() !== day) return null;
  return at.toISOString().slice(0, 10);
}

export function binType(text: string): string {
  const plain = plainWords(text);
  return /^[A-Z][A-Z ]{0,19}$/.test(plain) ? plain : "OTHER";
}

export function binName(type: string): string {
  return binNames[type] ?? `${type.toLowerCase()} bin`;
}

export type PremisesFound = { rows: number; street: number; house: number; ids: string[] };

export async function findPremises(lines: AsyncIterable<string>, settings: Pick<BinsSettings, "house" | "street" | "postcode">): Promise<PremisesFound> {
  const street = plainWords(settings.street);
  const house = plainWords(settings.house);
  const found: PremisesFound = { rows: 0, street: 0, house: 0, ids: [] };
  for await (const line of lines) {
    const fields = csvFields(line);
    if (fields === null || fields.length < 4) continue;
    const id = premisesId(fields[0]);
    if (id === null) continue;
    found.rows++;
    if (plainWords(fields[3]) !== street) continue;
    found.street++;
    const names = [plainWords(fields[2]), plainWords(fields[1]), plainWords(`${fields[1]} ${fields[2]}`)];
    if (!names.includes(house)) continue;
    found.house++;
    const postcode = (fields[6] ?? "").toUpperCase().replace(/\s+/g, "");
    if (postcode !== "" && postcode !== settings.postcode) continue;
    if (!found.ids.includes(id)) found.ids.push(id);
  }
  return found;
}

export type JobsFound = { rows: number; mine: number; kept: Collection[] };

export async function findCollections(lines: AsyncIterable<string>, id: string, today: string, most = mostKept): Promise<JobsFound> {
  const found: JobsFound = { rows: 0, mine: 0, kept: [] };
  const seen = new Set<string>();
  for await (const line of lines) {
    const fields = csvFields(line);
    if (fields === null || fields.length < 3) continue;
    const rowId = premisesId(fields[0]);
    if (rowId === null) continue;
    found.rows++;
    if (rowId !== id) continue;
    found.mine++;
    const date = collectionDate(fields[2]);
    if (date === null || date < today) continue;
    const bin = binType(fields[1]);
    const key = `${date} ${bin}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.kept.push({ date, bin });
  }
  found.kept.sort((a, b) => a.date.localeCompare(b.date) || a.bin.localeCompare(b.bin));
  found.kept = found.kept.slice(0, most);
  return found;
}

export function matchProblem(found: PremisesFound): string | null {
  if (found.rows === 0) return "the council's premises file was empty";
  if (found.street === 0) return "no premises in the council's file are on BINS_STREET, so check its spelling against the council's (whole words, like Road not Rd)";
  if (found.house === 0) return `BINS_STREET matched ${found.street} premises but none with BINS_HOUSE, so check how the council writes the house number or name`;
  if (found.ids.length === 0) return `BINS_HOUSE and BINS_STREET matched ${found.house} premises but none with BINS_POSTCODE, so check the postcode`;
  if (found.ids.length > 1) return `BINS_HOUSE, BINS_STREET and BINS_POSTCODE matched ${found.ids.length} premises, so the hub can't tell which is yours`;
  return null;
}

function dayFrom(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}

export function christmasTime(day: string): boolean {
  const monthDay = day.slice(5);
  return monthDay >= "12-15" || monthDay <= "01-05";
}

export function refreshEveryMs(now: Date): number {
  return christmasTime(londonNow(now).day) ? christmasEveryMs : everyMs;
}

export function christmasNote(file: Pick<BinsFile, "built" | "collections">, now: Date): string | null {
  const { day } = londonNow(now);
  if (!christmasTime(day)) return null;
  const ahead = file.collections.filter((one) => one.date >= day && daysBetween(day, one.date) <= 21);
  if (ahead.some((one) => bankHolidays.includes(one.date.slice(5)))) return "Christmas: the council's file still has a collection on a bank holiday, so its Christmas changes may not be in it yet. Check leeds.gov.uk before putting the bins out.";
  if (now.getTime() - Date.parse(file.built) > christmasStaleMs) {
    const read = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(file.built));
    return `Christmas: Leeds moves some collections, and these dates are from the council's file read on ${read}. Check leeds.gov.uk if unsure.`;
  }
  return null;
}

export function binDays(collections: Collection[], today: string, most = daysShown): BinDay[] {
  const days: BinDay[] = [];
  for (const one of collections) {
    if (one.date < today) continue;
    const last = days.at(-1);
    if (last !== undefined && last.date === one.date) {
      if (!last.bins.includes(binName(one.bin))) last.bins.push(binName(one.bin));
      continue;
    }
    if (days.length >= most) break;
    const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short" }).format(new Date(`${one.date}T12:00:00Z`));
    days.push({ date: one.date, weekday, inDays: daysBetween(today, one.date), bins: [binName(one.bin)] });
  }
  return days;
}

export function listed(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function eveningLine(bins: string[]): string {
  const colours = bins.map((name) => name.replace(/ bin$/, ""));
  return bins.length === 1 ? `The ${bins[0]} goes out tonight for tomorrow's collection.` : `The ${listed(colours)} bins go out tonight for tomorrow's collection.`;
}

function upper(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^(the council|Leeds City Council|the download|no premises|BINS_)/.test(message) ? message : "the council's files couldn't be read";
}

export async function download(url: string, file: string, most: number, fetcher: typeof fetch = fetch, ms = downloadMs): Promise<number> {
  let response: Response;
  const signal = AbortSignal.timeout(ms);
  try {
    response = await fetcher(url, { headers: { accept: "text/csv" }, redirect: "error", signal });
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new Error("Leeds City Council's file address redirected somewhere else, so check BINS_PREMISES_URL and BINS_JOBS_URL");
    throw new Error(`Leeds City Council couldn't be reached (${error instanceof Error && error.name === "TimeoutError" ? `no answer within ${ms / 60_000} minutes` : "no connection"})`);
  }
  if (!response.ok || response.body === null) {
    await response.body?.cancel();
    throw new Error(response.status === 404 ? "Leeds City Council replied 404, so check BINS_PREMISES_URL and BINS_JOBS_URL" : `Leeds City Council replied ${response.status}`);
  }
  const length = Number(response.headers.get("content-length") ?? "0");
  if (length > most) {
    await response.body.cancel();
    throw new Error(`the download is over ${most / 1_000_000} MB`);
  }
  const handle = await open(file, "w", 0o600);
  let bytes = 0;
  try {
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > most) throw new Error(`the download is over ${most / 1_000_000} MB`);
      await handle.write(chunk);
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("the download")) throw error;
    throw new Error(`Leeds City Council couldn't be reached (${error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? `the download took over ${ms / 60_000} minutes` : "the download was cut off"})`);
  } finally {
    await handle.close();
  }
  return bytes;
}

export function createBins(options: { settings: BinsSettings; dir?: string; fetcher?: typeof fetch; log?: BinsLog; clock?: () => number }): Bins {
  const folder = join(options.dir ?? dataDir, binsFolder);
  const file = join(folder, binsFile);
  const saidPath = join(folder, saidFile);
  const premisesFile = join(folder, premisesPart);
  const jobsFile = join(folder, jobsPart);
  const clock = options.clock ?? Date.now;
  const address = addressKey(options.settings);
  let loaded: { at: number; file: BinsFile } | null = null;
  let tried: { at: number; failed: string | null } | null = null;
  let running: Promise<boolean> | null = null;
  let said: string | null | undefined;
  let saidUnreadable = false;
  const load = async (): Promise<BinsFile | null> => {
    let changed: number;
    try {
      const facts = await stat(file);
      if (facts.size > mostFileBytes) return null;
      changed = facts.mtimeMs;
    } catch {
      return null;
    }
    if (loaded !== null && loaded.at === changed) return loaded.file;
    let value: unknown;
    try {
      value = JSON.parse(await readFile(file, "utf8"));
    } catch {
      return null;
    }
    if (!isBinsFile(value) || value.address !== address) return null;
    loaded = { at: changed, file: value };
    return value;
  };
  const loadSaid = async () => {
    if (said !== undefined) return;
    try {
      const value: unknown = JSON.parse(await readFile(saidPath, "utf8"));
      if (!isObject(value) || typeof value.said !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value.said)) throw new Error("not a said file");
      said = value.said;
    } catch (error) {
      said = null;
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        saidUnreadable = true;
        options.log?.warn?.({ step: "said unreadable" }, "bin days said file unreadable");
      }
    }
  };
  const due = async (now: Date): Promise<boolean> => {
    if (tried !== null && tried.failed !== null && now.getTime() - tried.at < retryMs) return false;
    const kept = await load();
    return kept === null || now.getTime() - Date.parse(kept.built) >= refreshEveryMs(now);
  };
  const fetchNow = async (now: Date): Promise<boolean> => {
    const started = clock();
    await mkdir(folder, { recursive: true, mode: 0o700 });
    await chmod(folder, 0o700);
    let stage = "premises";
    try {
      const premisesBytes = await download(options.settings.premisesUrl, premisesFile, mostPremisesBytes, options.fetcher);
      const premises = await findPremises(fileLines(premisesFile), options.settings);
      await rm(premisesFile, { force: true });
      options.log?.info?.({ step: "premises", bytes: premisesBytes, rows: premises.rows, street: premises.street, house: premises.house, matched: premises.ids.length, ms: Math.round(clock() - started) }, "bin days premises read");
      stage = "match";
      const problem = matchProblem(premises);
      if (problem !== null) throw new Error(problem);
      stage = "jobs";
      const jobsBytes = await download(options.settings.jobsUrl, jobsFile, mostJobsBytes, options.fetcher);
      const jobs = await findCollections(fileLines(jobsFile), premises.ids[0], londonNow(now).day);
      options.log?.info?.({ step: "jobs", bytes: jobsBytes, rows: jobs.rows, mine: jobs.mine, kept: jobs.kept.length, ms: Math.round(clock() - started) }, "bin days collections read");
      stage = "empty";
      if (jobs.rows === 0) throw new Error("the council's collections file was empty, so the bin days already kept stay");
      if (jobs.kept.length === 0) throw new Error("the council's collections file had no coming collections for your address, so the bin days already kept stay");
      const kept: BinsFile = { version: 1, built: now.toISOString(), address, collections: jobs.kept, rows: { premises: premises.rows, jobs: jobs.rows } };
      await saveAtomically(file, `${JSON.stringify(kept)}\n`);
      tried = { at: now.getTime(), failed: null };
      options.log?.info?.({ step: "downloaded", kept: jobs.kept.length, ms: Math.round(clock() - started) }, "bin days downloaded");
      return true;
    } catch (error) {
      tried = { at: now.getTime(), failed: reasonOf(error) };
      options.log?.warn?.({ step: "failed", stage, ms: Math.round(clock() - started) }, "bin days download failed");
      return false;
    } finally {
      await rm(premisesFile, { force: true });
      await rm(jobsFile, { force: true });
    }
  };
  const needed = async (): Promise<BinsFile> => {
    const kept = await load();
    if (kept === null) throw new Error(tried === null || tried.failed === null ? notYet : `${notYet}. The last try failed: ${tried.failed}`);
    return kept;
  };
  const tomorrowOf = (kept: BinsFile, now: Date): { key: string; bins: string[] } | null => {
    const tomorrow = dayFrom(londonNow(now).day, 1);
    const bins = binDays(kept.collections, tomorrow, 1).find((one) => one.date === tomorrow)?.bins ?? [];
    return bins.length === 0 ? null : { key: tomorrow, bins };
  };
  const evening = (now: Date) => londonNow(now).minutes >= options.settings.evening;
  const eveningView = async (mode: string | null, now: Date): Promise<EveningView> => {
    await loadSaid();
    const shown = said ?? null;
    if (saidUnreadable) return { due: null, said: shown, waiting: "unreadable" };
    const kept = await load();
    if (kept === null) return { due: null, said: shown, waiting: "no bin days" };
    const tomorrow = tomorrowOf(kept, now);
    if (tomorrow === null) return { due: null, said: shown, waiting: "none tomorrow" };
    if (!evening(now)) return { due: null, said: shown, waiting: "before" };
    if (shown === tomorrow.key) return { due: null, said: shown, waiting: "said" };
    if (quietModes.includes(mode ?? "normal")) return { due: null, said: shown, waiting: "quiet" };
    return { due: { key: tomorrow.key, line: eveningLine(tomorrow.bins) }, said: shown, waiting: null };
  };
  return {
    async refresh(now = new Date()) {
      if (running !== null) return running;
      running = due(now)
        .then((go) => (go ? fetchNow(now) : false))
        .finally(() => {
          running = null;
        });
      return running;
    },
    async view(guest, now = new Date()) {
      if (guest) return { at: now.toISOString(), guest: true, next: [], tomorrow: null, note: null, credit };
      const kept = await needed();
      const today = londonNow(now).day;
      return { at: now.toISOString(), updated: kept.built, stale: now.getTime() - Date.parse(kept.built) > staleMs, next: binDays(kept.collections, today), tomorrow: tomorrowOf(kept, now)?.bins ?? null, note: christmasNote(kept, now), credit, tried: tried === null ? null : new Date(tried.at).toISOString(), failed: tried?.failed ?? null };
    },
    async card(mode, now = new Date()) {
      if (mode === "guest" || !evening(now)) return null;
      const kept = await load();
      if (kept === null) return null;
      const tomorrow = tomorrowOf(kept, now);
      if (tomorrow === null) return null;
      return { key: tomorrow.key, title: "Bins out tonight", bins: tomorrow.bins.map(upper), line: eveningLine(tomorrow.bins), note: christmasNote(kept, now) === null ? null : christmasCardNote };
    },
    async evening(mode, now = new Date()) {
      return eveningView(mode, now);
    },
    async said(key, mode, now = new Date()) {
      const view = await eveningView(mode, now);
      if (view.due === null || view.due.key !== key) return false;
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await chmod(folder, 0o700);
      await saveAtomically(saidPath, `${JSON.stringify({ said: key })}\n`);
      said = key;
      options.log?.info?.({ step: "said" }, "bin days evening line said");
      return true;
    },
  };
}
