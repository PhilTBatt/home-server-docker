import { entryMatches, searchWords, type NotebookEntry, type NotebookKind } from "../notebook/book.js";
import { londonClock } from "../notebook/brain.js";
import { cutWhole } from "../../unseen.js";
import type { Best } from "./best.js";
import { whatWorksBest } from "./best.js";
import { mostEntries, mostEntryPhotos, mostNotes, wrongChoices, type LogEntry, type Worked } from "./log.js";
import { settingsLine } from "./sliced-file.js";
import { askedWords, entryView, matches, type EntryView, type PrintFacts } from "./view.js";

export const logShows = ["boards", "prints", "simulations", "experiments"] as const;
export type LogShow = (typeof logShows)[number];
export type AllRow = { at: string; show: LogShow; worked: Worked | null; sentAt: string | null } & ({ book: "log"; entry: EntryView } | { book: "notebook"; entry: NotebookEntry });
export type AllView = { at: string; guest?: true; damaged: { log: boolean; notebook: boolean; marks: boolean }; count: number; counts: Record<LogShow, number>; rows: AllRow[]; more: number; best: Best; wrong: readonly string[]; most: { entries: number; photos: number; notes: number; handNotes: number }; brain: boolean; show: LogShow | null; asked: string | null };
export type AllAsked = { show: LogShow | null; words: readonly string[]; upto: number };
export type Books = { log: readonly LogEntry[]; notebook: readonly NotebookEntry[]; facts: ReadonlyMap<string, PrintFacts>; worked: (notebookId: string) => Worked | null; sentAt: (logId: string) => string | null; damaged: { log: boolean; notebook: boolean; marks: boolean }; brain: boolean; handNotes: number };

export const shownAtFirst = 60;
export const shownAtMost = mostEntries * 2;
const showOf: Readonly<Record<NotebookKind | LogEntry["kind"], LogShow>> = { build: "boards", board: "boards", print: "prints", simulation: "simulations", experiment: "experiments" };

export function isLogShow(value: unknown): value is LogShow {
  return typeof value === "string" && (logShows as readonly string[]).includes(value);
}

export function readAsked(value: { show?: unknown; q?: unknown; upto?: unknown }): AllAsked | null {
  const words = askedWords(value.q);
  const upto = value.upto === undefined ? shownAtFirst : Number(value.upto);
  if (words === null || !(value.show === undefined || isLogShow(value.show)) || !Number.isInteger(upto) || upto < 1 || upto > shownAtMost) return null;
  return { show: value.show ?? null, words, upto };
}

export function handBoards(notebook: readonly NotebookEntry[], worked: (id: string) => Worked | null): LogEntry[] {
  return notebook.filter((entry) => entry.kind === "board").map((entry) => ({ id: entry.id, kind: "build", at: entry.at, title: entry.title, own: true, print: null, guide: null, model: null, tag: null, notes: "", worked: worked(entry.id), wrong: [], photos: [] }));
}

export function allView(now: number, books: Books, asked: AllAsked): AllView {
  const rows: AllRow[] = [
    ...books.log.filter((entry) => asked.words.length === 0 || matches(entry, asked.words)).map((entry): AllRow => ({ book: "log", at: entry.at, show: showOf[entry.kind], worked: entry.worked, sentAt: books.sentAt(entry.id), entry: entryView(entry, entry.print === null ? undefined : books.facts.get(entry.print.id)) })),
    ...books.notebook.filter((entry) => asked.words.length === 0 || entryMatches(entry, searchWords(asked.words.join(" ")))).map((entry): AllRow => ({ book: "notebook", at: entry.at, show: showOf[entry.kind], worked: books.worked(entry.id), sentAt: entry.sentAt, entry })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const shown = asked.show === null ? rows : rows.filter((row) => row.show === asked.show);
  return {
    at: new Date(now).toISOString(),
    damaged: books.damaged,
    count: books.log.length + books.notebook.length,
    counts: Object.fromEntries(logShows.map((show) => [show, rows.filter((row) => row.show === show).length])) as Record<LogShow, number>,
    rows: shown.slice(0, asked.upto),
    more: Math.max(0, shown.length - asked.upto),
    best: whatWorksBest([...books.log, ...handBoards(books.notebook, books.worked)]),
    wrong: wrongChoices,
    most: { entries: mostEntries, photos: mostEntryPhotos, notes: mostNotes, handNotes: books.handNotes },
    brain: books.brain,
    show: asked.show,
    asked: asked.words.length === 0 ? null : asked.words.join(" "),
  };
}

export function guestAll(now: number): AllView {
  return { ...allView(now, { log: [], notebook: [], facts: new Map(), worked: () => null, sentAt: () => null, damaged: { log: false, notebook: false, marks: false }, brain: false, handNotes: 0 }, { show: null, words: [], upto: 1 }), guest: true };
}

const resultWords = { finished: "Finished", failed: "Failed", stopped: "Stopped", unknown: "Ended, not seen how" } as const;
const workedWords = { yes: "Worked", partly: "Partly worked", no: "Didn't work" } as const;

export function logNote(entry: LogEntry): { title: string; text: string } {
  const { print } = entry;
  const filament = print === null ? "" : [print.filament.colour, print.filament.type, print.filament.brand].filter((one) => one !== null).join(" ");
  const lines = [
    `# Workshop log: ${entry.title}`,
    "",
    `- Kind: ${print === null ? "Board" : "Print"}`,
    `- ${print === null ? "Logged" : "Ended"}: ${londonClock(new Date(entry.at))} (London)`,
    ...(print === null ? [] : [`- Result: ${resultWords[print.result]}${print.minutes === null ? "" : `, ${print.minutes} min`}`, `- Filament: ${filament === "" ? "not known" : filament}`, `- Settings: ${settingsLine(print.settings)}`]),
    ...(entry.worked === null ? [] : [`- ${workedWords[entry.worked]}${entry.wrong.length === 0 ? "" : `: ${entry.wrong.join(", ")}`}`]),
    `- Photos: ${entry.photos.length === 0 ? "none" : `${entry.photos.length}, kept on the hub (workshop log entry ${entry.id})`}`,
    "",
  ];
  if (entry.notes !== "") lines.push(entry.notes, "");
  return { title: cutWhole(`Workshop log ${entry.title}`, 80), text: lines.join("\n") };
}
