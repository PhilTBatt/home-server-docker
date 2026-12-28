import { readFile, rename, writeFile } from "node:fs/promises";
import { maxSearches, type Search } from "./searches.js";

export type GuideStep = { pence: number; from: string };
export type Guides = Record<string, GuideStep[]>;

export type GuideBook = {
  note(searches: readonly Search[], now: Date): Promise<void>;
  read(): Promise<Guides>;
};

export type GuideLog = (facts: { event: "unreadable" | "unsaved"; searches?: number }, line: string) => void;

export const guideStepsKept = 12;
export const guideSearchesKept = maxSearches;
export const mostGuidePence = 10_000_000;

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const idPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

export function londonDayOf(at: Date): string {
  return londonDays.format(at);
}

function isStep(value: unknown): value is GuideStep {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const step = value as Record<string, unknown>;
  if (Object.keys(step).length !== 2) return false;
  return typeof step.pence === "number" && Number.isInteger(step.pence) && step.pence > 0 && step.pence <= mostGuidePence && typeof step.from === "string" && dayPattern.test(step.from);
}

export function readGuides(text: string): Guides | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (file.version !== 1 || typeof file.searches !== "object" || file.searches === null || Array.isArray(file.searches)) return null;
  const entries = Object.entries(file.searches as Record<string, unknown>);
  if (entries.length > guideSearchesKept) return null;
  const guides: Guides = {};
  for (const [id, steps] of entries) {
    if (id.length > 40 || !idPattern.test(id) || !Array.isArray(steps) || steps.length === 0 || steps.length > guideStepsKept || !steps.every(isStep)) return null;
    guides[id] = steps.map((step) => ({ pence: step.pence, from: step.from }));
  }
  return guides;
}

export function writeGuides(guides: Guides): string {
  return `${JSON.stringify({ version: 1, searches: guides }, null, 2)}\n`;
}

export function noteGuides(guides: Guides, searches: readonly Search[], now: Date): Guides | null {
  const today = londonDayOf(now);
  const listed = new Set(searches.map((search) => search.id));
  let changed = Object.keys(guides).some((id) => !listed.has(id));
  const next: Guides = {};
  for (const [id, steps] of Object.entries(guides)) if (listed.has(id)) next[id] = steps;
  for (const search of searches) {
    if (search.guidePrice === null) continue;
    const steps = next[search.id] ?? [];
    const last = steps.at(-1);
    if (last?.pence === search.guidePrice) continue;
    const said = search.guideDate !== null && dayPattern.test(search.guideDate) && search.guideDate <= today ? search.guideDate : today;
    const from = last !== undefined && said < last.from ? today : said;
    const kept = last !== undefined && last.from === from ? steps.slice(0, -1) : steps;
    next[search.id] = [...kept, { pence: search.guidePrice, from }].slice(-guideStepsKept);
    changed = true;
  }
  return changed ? next : null;
}

export function createGuideBook(file: string | null, log: GuideLog = () => {}): GuideBook {
  let guides: Guides | null = null;
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();

  async function load(): Promise<Guides> {
    if (guides !== null) return guides;
    if (file === null) return (guides = {});
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        damaged = true;
        log({ event: "unreadable" }, "the guide price history couldn't be read, so it's kept in memory only until the API restarts");
      }
      return (guides = {});
    }
    const read = readGuides(text);
    if (read === null) {
      damaged = true;
      log({ event: "unreadable" }, "the guide price history couldn't be read, so it's kept in memory only until the API restarts");
      return (guides = {});
    }
    return (guides = read);
  }

  async function save(next: Guides): Promise<void> {
    if (file === null || damaged) return;
    const temporary = `${file}.tmp`;
    try {
      await writeFile(temporary, writeGuides(next), { mode: 0o600 });
      await rename(temporary, file);
    } catch {
      log({ event: "unsaved", searches: Object.keys(next).length }, "the guide price history couldn't be saved");
    }
  }

  return {
    note(searches, now) {
      const run = turn.then(async () => {
        const next = noteGuides(await load(), searches, now);
        if (next === null) return;
        guides = next;
        await save(next);
      });
      turn = run.catch(() => undefined);
      return run;
    },
    async read() {
      await turn;
      return load();
    },
  };
}
