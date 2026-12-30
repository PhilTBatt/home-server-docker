import { newSaveKey } from "../../save-key.js";
import { againWords as againFor, binnedWords as binnedFor, fitsLeaving, readTrying, trying, wasSent, type Trying } from "../studio/autosave.js";
import type { Failure, Hub, Saved } from "./api.js";
import { readName, readRobot, type Robot } from "./model.js";
import { emptyRobot, starters } from "./starters.js";
import { initial, isDirty, markKept, outside, type State } from "./store.js";

export type Doc = { id: string | null; name: string; rev: number } & Trying;
export type Held = { state: State; doc: Doc; savedName: string; unsaved: boolean };
export type Kept = Doc & { robot: Robot; dirty: boolean; savedName: string };
export type Saving = { sending: boolean; failing: string | null; attempt: number; loggedOut: boolean; damaged: string | null };
export type Began = "shown" | "nothing" | "gone";
export type KeeperParts = { hub: Pick<Hub, "add" | "save" | "get" | "list" | "open">; read: () => Held; write: (held: Held) => void; show: (saving: Saving) => void; say: (words: string, untilSaved?: boolean) => void; changed: () => void };

export const keptKey = "rb-robot";
export const newName = "New robot";
export const idPattern = /^[0-9a-f]{8}$/;
export const lookEveryMs = 5000;
export const settleTurns = 4;
export const fileBad = "the hub's file of your robots is damaged";
export const goneWords = "The robot you asked for isn't there any more";
export const binnedWords = binnedFor("robot");
export const againWords = againFor("robot");

const asGiven: readonly { name: string; robot: string }[] = [{ name: newName, robot: emptyRobot() }, ...starters].map((one) => ({ name: one.name, robot: JSON.stringify(one.robot) }));

export function newDoc(name = newName): Doc {
  return { id: null, name, rev: 0 };
}

export function heldOf(robot: Robot, doc: Doc, unsaved: boolean): Held {
  return { state: initial(robot), doc, savedName: doc.name, unsaved };
}

export function dirtyOf(held: Held): boolean {
  return held.unsaved || held.doc.name !== held.savedName || isDirty(held.state);
}

export function isBlank(held: Held): boolean {
  if (held.doc.id !== null) return false;
  const robot = JSON.stringify(held.state.robot);
  return asGiven.some((one) => one.robot === robot && (held.doc.name === newName || held.doc.name === one.name));
}

export function toKeep(held: Held): Kept {
  return { ...held.doc, robot: held.state.robot, dirty: held.unsaved || isDirty(held.state), savedName: held.savedName };
}

export function fromKept(value: unknown): Held | null {
  if (typeof value !== "object" || value === null) return null;
  const fields = value as Record<string, unknown>;
  const name = readName(fields.name);
  const read = readRobot(fields.robot);
  if (name === null || "problem" in read || typeof fields.dirty !== "boolean" || typeof fields.rev !== "number" || !Number.isSafeInteger(fields.rev) || fields.rev < 0) return null;
  if (fields.id !== null && (typeof fields.id !== "string" || !idPattern.test(fields.id))) return null;
  return { ...heldOf(read.robot, { id: fields.id, name, rev: fields.rev, ...readTrying(fields) }, fields.dirty), savedName: readName(fields.savedName) ?? name };
}

export function createKeeper({ hub, read, write, show, say, changed }: KeeperParts) {
  let saving: Saving = { sending: false, failing: null, attempt: 0, loggedOut: false, damaged: null };
  let inFlight: { robot: Robot; name: string } | null = null;
  let flight: Promise<boolean> | null = null;
  let shown = 0;
  let asked = 0;
  let looking = false;
  let unlisted = false;
  const tell = (next: Partial<Saving>): void => {
    saving = { ...saving, ...next };
    show(saving);
  };
  const put = (held: Held): void => {
    shown += 1;
    write(held);
    tell({ failing: null, attempt: 0 });
    changed();
  };
  const answered = (failure: Failure | null): void => {
    const next = { loggedOut: failure?.why === "login", damaged: failure?.why === "damaged" ? failure.words : null };
    if (next.loggedOut !== saving.loggedOut || next.damaged !== saving.damaged) tell(next);
  };
  const take = (current: Pick<Saved, "rev" | "name" | "robot"> & { id?: string }, mine: boolean): void => {
    const now = read();
    const renamed = now.doc.name !== now.savedName;
    const ours = mine && wasSent(now.doc, current.robot);
    const state = ours ? markKept(now.state, current.robot) : outside(now.state, current.robot, mine);
    write({ state, doc: { id: current.id ?? now.doc.id, rev: current.rev, name: renamed ? now.doc.name : current.name }, savedName: current.name, unsaved: false });
    if (state.past !== now.state.past && state.said !== null) say(state.said);
  };

  const send = async (): Promise<boolean> => {
    const before = read();
    write({ ...before, doc: trying(before.doc, before.state.robot, newSaveKey) });
    const { state, doc } = read();
    const mine = shown;
    inFlight = { robot: state.robot, name: doc.name };
    tell({ sending: true });
    const got = await (doc.id === null ? hub.add(doc.name, state.robot, doc.key) : hub.save(doc.id, doc.rev, { name: doc.name, robot: state.robot }));
    flight = null;
    inFlight = null;
    tell({ sending: false });
    if (shown !== mine) return false;
    const now = read();
    if (got.ok) {
      write({ ...now, doc: { name: now.doc.name, id: got.value.robot.id, rev: got.value.rev }, savedName: doc.name, unsaved: false, state: markKept(now.state, state.robot) });
      tell({ failing: null, attempt: 0, loggedOut: false, damaged: null });
      return !dirtyOf(read());
    }
    if (got.why === "stale" && got.current !== undefined) {
      tell({ failing: null, attempt: 0, loggedOut: false, damaged: null });
      take(got.current, now.unsaved || isDirty(now.state));
      return !dirtyOf(read());
    }
    if (got.why === "gone" && doc.id !== null) {
      tell({ failing: null, attempt: 0, loggedOut: false, damaged: null });
      write({ ...now, doc: { name: now.doc.name, id: null, rev: 0 }, unsaved: true });
      say(againWords);
      return false;
    }
    tell(got.why === "login" ? { loggedOut: true } : { failing: got.words, attempt: saving.attempt + 1, loggedOut: false, damaged: got.why === "damaged" ? got.words : null });
    return false;
  };
  const saveNow = (): Promise<boolean> => {
    if (flight !== null) return flight;
    if (!dirtyOf(read())) return Promise.resolve(true);
    flight = send();
    return flight;
  };
  const settle = async (): Promise<boolean> => {
    for (let turn = 0; turn < settleTurns && (flight !== null || dirtyOf(read())) && !isBlank(read()); turn += 1) {
      await saveNow();
      if (saving.loggedOut || saving.failing !== null) break;
    }
    return !dirtyOf(read()) || isBlank(read());
  };
  const stays = (open: string): void => say(`${read().doc.name} hasn't saved yet: ${saving.loggedOut ? "you're not logged in" : saving.damaged !== null ? fileBad : (saving.failing ?? "it's still being changed")}. ${open}, so nothing's lost. Try again once it says Saved.`, true);

  const load = async (id: string): Promise<{ did: "opened" | "unsaved" | "gone" | "dropped" } | { did: "failed"; words: string }> => {
    asked += 1;
    const mine = asked;
    if (id === read().doc.id) {
      void hub.open(id);
      await look();
      return { did: "opened" };
    }
    if (!(await settle())) return { did: "unsaved" };
    const got = await hub.get(id);
    const settled = await settle();
    if (asked !== mine) return { did: "dropped" };
    if (!settled) return { did: "unsaved" };
    if (!got.ok) {
      if (got.why === "login" || got.why === "damaged") answered(got);
      return got.why === "gone" ? { did: "gone" } : { did: "failed", words: got.words };
    }
    put(heldOf(got.value.robot, { id: got.value.id, name: got.value.name, rev: got.value.rev }, false));
    void hub.open(got.value.id);
    return { did: "opened" };
  };

  const listAgain = async (): Promise<void> => {
    looking = true;
    const listed = await hub.list();
    looking = false;
    if (!listed.ok) {
      if (listed.why === "login" || listed.why === "damaged") answered(listed);
      return;
    }
    answered(null);
    if (unlisted) say("", true);
    unlisted = false;
    if (listed.value.open !== null && isBlank(read())) await load(listed.value.open);
  };
  const look = async (): Promise<void> => {
    const { doc } = read();
    if (doc.id === null && (saving.damaged !== null || unlisted) && !looking) return listAgain();
    if (doc.id === null || looking || flight !== null || dirtyOf(read())) return;
    const mine = shown;
    looking = true;
    const got = await hub.get(doc.id);
    looking = false;
    const now = read();
    if (shown !== mine || flight !== null || dirtyOf(now) || now.doc.rev !== doc.rev) return;
    if (got.ok) {
      answered(null);
      if (got.value.rev !== doc.rev) take(got.value, false);
    } else if (got.why === "gone") {
      answered(null);
      write({ ...now, doc: { name: now.doc.name, id: null, rev: 0 } });
      say(binnedWords);
    } else if (got.why === "login" || got.why === "damaged") answered(got);
  };

  return {
    saveNow,
    look,
    again: (): Promise<unknown> => (dirtyOf(read()) ? saveNow() : look()),
    async open(id: string): Promise<boolean> {
      const tried = await load(id);
      if (tried.did === "unsaved") stays("It's staying open");
      if (tried.did === "gone") say("That robot isn't there any more.");
      if (tried.did === "failed") say(`Couldn't open it: ${saving.damaged !== null ? fileBad : tried.words}.`);
      return tried.did === "opened";
    },
    async fresh(robot: Robot, name = newName): Promise<boolean> {
      asked += 1;
      if (!(await settle())) {
        stays("It's staying open");
        return false;
      }
      put(heldOf(robot, newDoc(name), true));
      return true;
    },
    leave(): void {
      if ((flight !== null || dirtyOf(read())) && !isBlank(read())) void saveNow().then((done) => (done || saving.failing !== null || saving.loggedOut ? undefined : saveNow()));
    },
    unsure(): boolean {
      const held = read();
      if ((flight === null && !dirtyOf(held)) || isBlank(held)) return false;
      return saving.failing !== null || saving.loggedOut || saving.damaged !== null || navigator.onLine === false || (flight !== null && (held.state.robot !== inFlight?.robot || held.doc.name !== inFlight.name)) || !fitsLeaving(JSON.stringify(held.state.robot));
    },
    binned: (instead: Robot): void => put(heldOf(instead, newDoc(), true)),
    async begin(wanted: string | null, restored: boolean): Promise<Began> {
      let lost: string | null = null;
      if (wanted !== null && wanted !== read().doc.id) {
        const tried = idPattern.test(wanted) ? await load(wanted) : { did: "gone" as const };
        if (tried.did === "opened" || tried.did === "dropped") return "shown";
        if (tried.did === "unsaved") {
          stays("It's open in place of the one you asked for");
          return "shown";
        }
        lost = tried.did === "failed" ? `Couldn't open the robot you asked for: ${tried.words}` : goneWords;
      } else if (wanted !== null) void hub.open(wanted);
      const instead = (): void => (lost === null ? undefined : say(`${lost}. This is ${read().doc.name}.`));
      if (restored && (read().doc.id !== null || dirtyOf(read()))) {
        instead();
        await look();
        return "shown";
      }
      const mine = asked;
      const listed = await hub.list();
      if (asked !== mine || dirtyOf(read()) || read().doc.id !== null) return "shown";
      if (!listed.ok) {
        if (listed.why === "login" || listed.why === "damaged") answered(listed);
        unlisted = listed.why !== "login" && listed.why !== "damaged";
        if (unlisted) say(`${lost === null ? "" : `${lost}. `}Couldn't read your saved robots: ${listed.words}.`);
        return "shown";
      }
      if (listed.value.open !== null) {
        const { did } = await load(listed.value.open);
        if (did === "opened") instead();
        if (did === "opened" || did === "unsaved" || did === "dropped") return "shown";
      }
      return lost === null ? "nothing" : "gone";
    },
  };
}

export type Keeper = ReturnType<typeof createKeeper>;
