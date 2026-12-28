export const usingWords = {
  calendar: "Calendar",
  reminders: "Reminders",
  lists: "Lists",
  weather: "Weather",
  sky: "The sky",
  trains: "Trains",
  departures: "Departures",
  server: "The server",
  network: "The network",
  backup: "Backups",
  code: "The code",
  connections: "Connections",
  library: "Library",
  downloads: "Downloads",
  music: "Music",
  games: "Games",
  deals: "Deals",
  printer: "The printer",
  models: "Models",
  circuit: "Your circuit",
  pc: "Your PC build",
  robots: "Your robots",
  parts: "The parts drawer",
  day: "Your day",
  house: "The house",
  lights: "The lights",
  door: "The door",
  mail: "Your mail",
  notes: "Your notes",
  web: "The web",
  hub: "The hub",
} as const;
export type UsingId = keyof typeof usingWords;
export const usingStates = ["looking", "done", "failed"] as const;
export type UsingState = (typeof usingStates)[number];
export type Using = { id: UsingId; name: string; state: UsingState };
export const mostUsing = 4;
export const mostRowName = 18;
export const mostRowValue = 30;
export const mostRows = 3;

export type YesCounts = "voice" | "typed" | "phone";
export type YesAsked = { counts: YesCounts; from: "room" | "phone"; ms: number | null; id?: string; button?: boolean };
export type YesView = { say: string; counts: string; ms: number | null; ageMs: number; from: "room" | "phone" };
export const mostYesMs = 120_000;
export const takesFromJarvis = ["using", "yes", "button"] as const;
export const askIdPattern = /^[0-9a-f]{16}$/;

const buttonCounts: Record<YesCounts, string> = { voice: "in your voice or on a controller", typed: "typed or on a controller", phone: "only on your phone" };
const yesWords: Record<YesCounts, { say: string; counts: string }> = {
  voice: { say: "“yes, go ahead”", counts: "only in your voice" },
  typed: { say: "type yes where he runs", counts: "typed, not spoken" },
  phone: { say: "tap yes", counts: "only on your phone" },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(value: Record<string, unknown>, names: readonly string[]): boolean {
  return Object.keys(value).every((key) => names.includes(key));
}

export function usingNamed(id: string, state: UsingState): Using {
  const known: UsingId = Object.hasOwn(usingWords, id) ? (id as UsingId) : "hub";
  return { id: known, name: usingWords[known], state };
}

function busier(a: UsingState, b: UsingState): UsingState {
  return a === "looking" || b === "looking" ? "looking" : a === "failed" || b === "failed" ? "failed" : "done";
}

export function merged(rows: readonly Using[]): Using[] {
  const kept: Using[] = [];
  for (const row of rows) {
    const had = kept.findIndex((one) => one.id === row.id);
    if (had === -1) kept.push({ ...row });
    else kept[had] = { ...row, state: busier(kept[had].state, row.state) };
  }
  return kept;
}

export function readUsing(value: unknown): Using[] | { refused: string } {
  const refused = { refused: `using must be a list of at most ${mostUsing}, each with only an id in lower case and a state, one of ${usingStates.join(", ")}` };
  if (!Array.isArray(value) || value.length > mostUsing) return refused;
  const rows: Using[] = [];
  for (const one of value) {
    if (!isRecord(one) || !only(one, ["id", "state"]) || typeof one.id !== "string" || !/^[a-z]{1,16}$/.test(one.id)) return refused;
    const state = usingStates.find((each) => each === one.state);
    if (state === undefined) return refused;
    rows.push(usingNamed(one.id, state));
  }
  return merged(rows);
}

export function readYes(value: unknown): YesAsked | null | { refused: string } {
  const refused = { refused: `yes must be null or an object with counts (voice, typed or phone), from (room or phone) and ms, null or 1 to ${mostYesMs}, and for a question from the room id, 16 of 0 to 9 and a to f, with button, whether a button may say yes to it` };
  if (value === null) return null;
  if (!isRecord(value) || !only(value, ["counts", "from", "ms", "id", "button"])) return refused;
  const { counts, from, ms, id, button } = value;
  if ((counts !== "voice" && counts !== "typed" && counts !== "phone") || (from !== "room" && from !== "phone") || (counts === "phone") !== (from === "phone")) return refused;
  if (ms !== null && (typeof ms !== "number" || !Number.isInteger(ms) || ms < 1 || ms > mostYesMs)) return refused;
  if (id === undefined && button === undefined) return { counts, from, ms };
  if (from !== "room" || typeof id !== "string" || !askIdPattern.test(id) || typeof button !== "boolean") return refused;
  return { counts, from, ms, id, button };
}

export function yesView(yes: YesAsked, ageMs: number): YesView {
  return { say: yesWords[yes.counts].say, counts: yes.button === true ? buttonCounts[yes.counts] : yesWords[yes.counts].counts, ms: yes.ms, ageMs: Math.max(0, ageMs), from: yes.from };
}

export function sameUsing(a: readonly Using[] | undefined, b: readonly Using[] | undefined): boolean {
  return (a ?? []).map((one) => `${one.id}:${one.state}`).join("|") === (b ?? []).map((one) => `${one.id}:${one.state}`).join("|");
}

export function sameYes(a: YesAsked | null | undefined, b: YesAsked | null | undefined): boolean {
  return (a ?? null) === (b ?? null) || (a != null && b != null && a.counts === b.counts && a.from === b.from && a.ms === b.ms && a.id === b.id && a.button === b.button);
}

export function guestUsing(rows: readonly Using[]): Using[] {
  return merged(rows.map((row) => usingNamed("hub", row.state)));
}

export type AnswerPlace = { page: string; tab: string };
const places: Partial<Record<UsingId, AnswerPlace>> = {
  calendar: { page: "calendar", tab: "calendar" },
  reminders: { page: "calendar", tab: "reminder" },
  weather: { page: "weather", tab: "weather" },
  sky: { page: "sky", tab: "sky" },
  trains: { page: "train", tab: "train" },
  departures: { page: "departures", tab: "departures" },
  server: { page: "server", tab: "server" },
  network: { page: "server", tab: "network" },
  code: { page: "server", tab: "code" },
  backup: { page: "security", tab: "backup" },
  connections: { page: "settings", tab: "settings" },
  library: { page: "library", tab: "library" },
  downloads: { page: "library", tab: "downloads" },
  music: { page: "music", tab: "music" },
  games: { page: "games", tab: "games" },
  deals: { page: "dealwatch", tab: "dealwatch" },
  printer: { page: "printer", tab: "printer" },
  models: { page: "printer", tab: "models" },
  circuit: { page: "bench", tab: "bench" },
  pc: { page: "bench", tab: "bench" },
  robots: { page: "robots", tab: "robots" },
  day: { page: "daymap", tab: "today" },
};

export function answerPage(using: readonly Pick<Using, "id" | "state">[]): AnswerPlace | null {
  for (const one of using) {
    const place = one.state === "failed" ? undefined : places[one.id];
    if (place !== undefined) return { ...place };
  }
  return null;
}

export type Row = [string, string];
export type AnswerReaders = Partial<Record<UsingId, () => Promise<readonly Row[] | null> | readonly Row[] | null>>;

function fits(row: Row): boolean {
  return row[0] !== "" && row[1] !== "" && [...row[0]].length <= mostRowName && [...row[1]].length <= mostRowValue;
}

export async function answerRows(using: readonly Pick<Using, "id" | "state">[], readers: AnswerReaders, waitMs = 2_000): Promise<Row[]> {
  const asked = using.filter((one) => one.state !== "failed" && readers[one.id] !== undefined);
  const read = await Promise.all(
    asked.map(async (one) => {
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<null>((done) => {
        timer = setTimeout(() => done(null), waitMs);
      });
      try {
        return (await Promise.race([Promise.resolve().then(() => readers[one.id]?.() ?? null), late]))?.filter(fits) ?? [];
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    }),
  );
  const rows: Row[] = [];
  for (let at = 0; rows.length < mostRows && read.some((one) => at < one.length); at++) {
    for (const one of read) if (at < one.length && rows.length < mostRows && !rows.some((had) => had[0] === one[at][0])) rows.push([one[at][0], one[at][1]]);
  }
  return rows;
}

function cut(text: string, most: number): string {
  const points = [...text.replace(/\s+/g, " ").trim()];
  return points.length <= most ? points.join("") : `${points.slice(0, most - 1).join("").trimEnd()}…`;
}

export function serverRows(apps: { sees: string; running: number; meant: number } | null): Row[] | null {
  return apps === null || apps.sees !== "ok" ? null : [["Running", `${apps.running} of ${apps.meant}`]];
}

export function nextEventRow(event: { title: string; clock: string } | null): Row[] {
  if (event === null || event.title.trim() === "") return [];
  const room = mostRowValue - event.clock.length - 1;
  return [["Next", `${event.clock} ${cut(event.title, room)}`]];
}

export function nextTrainRow(train: { leaves: string; expected?: string | null; delayed?: boolean; bus?: boolean; platform: string | null; cancelled: boolean } | null): Row[] {
  if (train === null) return [];
  const now = train.cancelled ? "cancelled" : train.delayed === true ? "delayed" : train.expected != null && train.expected !== train.leaves ? `now ${train.expected}` : train.platform === null || train.bus === true ? null : `platform ${train.platform}`;
  return [["Your train", cut([train.leaves, train.bus === true ? "a bus" : null, now].filter((part) => part !== null).join(", "), mostRowValue)]];
}
