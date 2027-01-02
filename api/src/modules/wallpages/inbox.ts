import { bodyOf, emptyBody, failedBody, pageOf, within } from "../look/parts.js";
import type { LookBody, LookHome, LookNote, LookReader } from "../look/types.js";
import type { NoteKind } from "../look/pages/home-notes.js";

export type InboxNotes = (now: Date) => Promise<readonly LookNote[]>;
export type InboxParts = { notes?: InboxNotes; there?: (id: string) => boolean };
export type InboxRow = { tone: LookNote["tone"]; name: string; line: string; act?: string; open?: string };

export const rowsMost = 6;
export const keptMs = 45_000;
export const forHim: readonly string[] = ["claude", "bins", "reminder", "jarvis", "patches"] satisfies NoteKind[];
export const noteOpens: Readonly<Partial<Record<string, { open: string; act: string }>>> = {
  server: { open: "server", act: "The server" },
  alerts: { open: "health", act: "Health" },
  backup: { open: "backup", act: "Backups" },
  print: { open: "printer", act: "The printer" },
  timer: { open: "reminder", act: "Reminders" },
  reminder: { open: "reminder", act: "Reminders" },
  train: { open: "train", act: "Your trains" },
  jarvis: { open: "how", act: "How he works" },
  patches: { open: "roadmap", act: "The build list" },
} satisfies Partial<Record<NoteKind, { open: string; act: string }>>;

export function needsHim(note: LookNote): boolean {
  return note.tone === "bad" || (note.tab !== undefined && forHim.includes(note.tab));
}

export function countWords(count: number): string {
  return count === 0 ? "All clear" : `${count} thing${count === 1 ? "" : "s"}`;
}

export function inboxRow(note: LookNote, there: (id: string) => boolean): InboxRow {
  const opens = noteOpens[note.tab ?? ""];
  return { tone: note.tone, name: note.what, line: note.since, ...(opens === undefined || !there(opens.open) ? {} : opens) };
}

function namesOf(notes: readonly LookNote[]): string {
  if (notes.length === 1) return `${notes[0].what}. ${notes[0].since}.`;
  const more = notes.length - 2;
  return `${notes[0].what}. ${notes[1].what}.${more > 0 ? ` Then ${more} more.` : ""}`;
}

function listBody(kick: string, notes: readonly LookNote[], there: (id: string) => boolean, none: string): LookBody {
  if (notes.length === 0) return emptyBody({ kick, big: "All clear", sub: none, tone: "field", draw: { kind: "inbox", rows: [] } });
  const more = notes.length - rowsMost;
  return bodyOf({
    kick,
    big: countWords(notes.length),
    sub: namesOf(notes),
    rows: [["Gone wrong", String(notes.filter((note) => note.tone === "bad").length || "nothing")], more > 0 && ["Not shown", String(more)]],
    tone: notes.some((note) => note.tone === "bad") ? "bad" : "field",
    draw: { kind: "inbox", rows: notes.slice(0, rowsMost).map((note) => inboxRow(note, there)) },
  });
}

export function inboxLook(parts: InboxParts): LookReader | undefined {
  const { notes, there = () => true } = parts;
  if (notes === undefined) return undefined;
  return async (ask) => {
    const page = (tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "inbox", title: "Inbox", under: "What needs you, then what's good to know", now: ask.now, guest: ask.guest, tabs });
    if (ask.guest) return page([]);
    const all = await within(notes(ask.now));
    if (all === null) return page([{ id: "inbox", name: "Needs you", body: failedBody("the hub") }]);
    return page([
      { id: "inbox", name: "Needs you", body: listBody("Needs you", all.filter(needsHim), there, "Nothing needs you just now.") },
      { id: "goodtoknow", name: "Good to know", body: listBody("Good to know", all.filter((note) => !needsHim(note)), there, "Trains you’re watching, parcels and countdowns turn up here.") },
    ]);
  };
}

export type KeptHome = { read: (ask: { guest: boolean; now: Date }) => Promise<LookHome>; heard: (guest: boolean, home: LookHome, at: number) => void; last: (guest: boolean, at: number) => LookHome | null; forget: () => void };

export function keepHome(read: (ask: { guest: boolean; now: Date }) => Promise<LookHome>): KeptHome {
  const kept = new Map<boolean, { home: LookHome; at: number }>();
  let round = 0;
  const last = (guest: boolean, at: number) => {
    const had = kept.get(guest);
    return had !== undefined && Math.abs(at - had.at) < keptMs ? had.home : null;
  };
  const heard = (guest: boolean, home: LookHome, at: number) => void kept.set(guest, { home, at });
  return {
    last,
    heard,
    async read({ guest, now }) {
      const had = last(guest, now.getTime());
      if (had !== null) return had;
      const started = round;
      const home = await read({ guest, now });
      if (started === round) heard(guest, home, now.getTime());
      return home;
    },
    forget() {
      round++;
      kept.clear();
    },
  };
}
