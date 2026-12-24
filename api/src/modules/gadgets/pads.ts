import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { buttonsFile, isChanged, mostChanged, type Changed } from "./buttons.js";
import type { ButtonSet } from "./defaults.js";
import { gadgetIdPattern, mostGadgets } from "./gadgets.js";

export const padsFileName = "gadget-pads.json";
export const padsFile = join(dirname(buttonsFile), padsFileName);
export const padIdPattern = /^[0-9a-f]{8}$/;
export const mostPads = 12;
export const mostTold = 8;
export const mostPadChars = 60;
export const mostPadSeen = 64;
export const believeMs = 45_000;
export const padsUnread = "the controllers' own buttons couldn't be read, so each controller does what Game pad does and none can be changed on its own until the file is mended or removed";
export const padsUnsaved = "a controller's own buttons couldn't be saved, so they weren't changed";
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type Pad = { id: string; name: string; addedAt: string; buttons: Changed };
export type Told = { from: string; name: string };
export type PadShown = { id: string; name: string; connected: number; heardAt: string | null; seen: string[]; changed: string[] };
export type PadsShown = { told: boolean | null; plugged: number; plain: boolean; pads: PadShown[]; padsFull: boolean };
type Kept = Record<string, Pad[]>;
export type Pads = {
  load(): Promise<void>;
  told(gadget: string, list: readonly Told[], meets: boolean): void;
  pressed(gadget: string, from: string | null, button: string, meets: boolean): string | null;
  of(gadget: string, pad: string): Changed | null;
  shown(gadget: string): PadsShown;
  set(gadget: string, pad: string, button: string, set: ButtonSet): Promise<"saved" | "full" | "not saved">;
  clear(gadget: string, pad: string, button?: string): Promise<"cleared" | "not saved">;
  forget(gadget: string, pad: string): Promise<"forgotten" | "unknown" | "connected" | "not saved">;
  drop(gadget: string): Promise<void>;
};

function isPad(value: unknown): value is Pad {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = value as Record<string, unknown>;
  if (Object.keys(one).sort().join(",") !== "addedAt,buttons,id,name" || typeof one.id !== "string" || !padIdPattern.test(one.id)) return false;
  if (typeof one.name !== "string" || one.name === "" || one.name.length > mostPadChars || typeof one.addedAt !== "string" || !stamp.test(one.addedAt)) return false;
  return isChanged(one.buttons);
}

export function readPads(text: string): Kept | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "pads,v" || file.v !== 1 || typeof file.pads !== "object" || file.pads === null || Array.isArray(file.pads)) return null;
  const all = Object.entries(file.pads);
  if (all.length > mostGadgets) return null;
  for (const [gadget, pads] of all) {
    if (!gadgetIdPattern.test(gadget) || !Array.isArray(pads) || pads.length > mostPads || !pads.every(isPad)) return null;
    if (new Set(pads.map((pad) => pad.id)).size !== pads.length || new Set(pads.map((pad) => pad.name)).size !== pads.length) return null;
  }
  return Object.fromEntries(all) as Kept;
}

export function createPads(options: { start: (gadget: string) => Changed | null; file?: string; save?: Save; read?: (file: string) => Promise<string>; newId?: () => string; now?: () => number; note?: (line: string) => void }): Pads {
  const file = options.file ?? padsFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const newId = options.newId ?? (() => randomBytes(4).toString("hex"));
  const now = options.now ?? (() => Date.now());
  const news = new Map<string, { at: number; list: readonly Told[] }>();
  const heard = new Map<string, { at: number; seen: string[] }>();
  const plain = new Set<string>();
  let held: Kept = {};
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();
  const change = (how: (kept: Kept) => Kept): Promise<boolean> => {
    const work = async (): Promise<boolean> => {
      if (damaged) return false;
      try {
        await save(file, `${JSON.stringify({ v: 1, pads: how(held) })}\n`);
      } catch {
        options.note?.(padsUnsaved);
        return false;
      }
      held = how(held);
      return true;
    };
    const next = turn.then(work, work);
    turn = next;
    return next;
  };
  const mine = (gadget: string): readonly Pad[] => held[gadget] ?? [];
  const without = (kept: Kept, gadget: string, left: Pad[]): Kept => Object.fromEntries(Object.entries(kept).filter(([one]) => one !== gadget).concat(left.length === 0 ? [] : [[gadget, left]]));
  const changed = (gadget: string, pad: string, how: (buttons: Changed) => Changed) => (kept: Kept): Kept => ({ ...kept, [gadget]: (kept[gadget] ?? []).map((one) => (one.id === pad ? { ...one, buttons: how(one.buttons) } : one)) });
  const meet = (gadget: string, name: string): Pad | null => {
    const known = mine(gadget).find((pad) => pad.name === name);
    if (known !== undefined) return known;
    if (name === "") return null;
    const start = damaged || mine(gadget).length >= mostPads ? null : options.start(gadget);
    if (start === null) return null;
    const pad: Pad = { id: newId(), name, addedAt: new Date(now()).toISOString(), buttons: { ...start } };
    held = { ...held, [gadget]: [...mine(gadget), pad] };
    void change((kept) => kept);
    return pad;
  };
  const nameOf = (gadget: string, from: string): string => {
    const told = news.get(gadget)?.list.find((one) => one.from === from);
    if (told !== undefined) return told.name;
    const numbered = /^(.+) [2-8]$/.exec(from)?.[1];
    const has = (name: string) => mine(gadget).some((pad) => pad.name === name);
    return numbered !== undefined && !has(from) && has(numbered) ? numbered : from;
  };
  const believed = (gadget: string): readonly Told[] | null => {
    const last = news.get(gadget);
    return last !== undefined && now() - last.at < believeMs ? last.list : null;
  };
  const inNow = (gadget: string, name: string): number => (believed(gadget) ?? []).filter((one) => one.name === name).length;

  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        text = "";
      }
      const found = readPads(text);
      if (found === null) {
        damaged = true;
        options.note?.(padsUnread);
        return;
      }
      held = found;
    },
    told(gadget, list, meets) {
      news.set(gadget, { at: now(), list });
      if (meets) for (const one of list) meet(gadget, one.name);
    },
    pressed(gadget, from, button, meets) {
      const name = from === null ? "" : nameOf(gadget, from);
      const pad = meets ? meet(gadget, name) : (mine(gadget).find((one) => one.name === name) ?? null);
      if (pad === null) {
        plain.add(gadget);
        return null;
      }
      const seen = heard.get(pad.id)?.seen ?? [];
      heard.set(pad.id, { at: now(), seen: seen.includes(button) || seen.length >= mostPadSeen ? seen : [...seen, button] });
      return pad.id;
    },
    of: (gadget, pad) => mine(gadget).find((one) => one.id === pad)?.buttons ?? null,
    shown(gadget) {
      const said = believed(gadget);
      return {
        told: said !== null ? true : news.has(gadget) ? false : null,
        plugged: said?.length ?? 0,
        plain: plain.has(gadget) || (said ?? []).some((one) => !mine(gadget).some((pad) => pad.name === one.name)),
        pads: mine(gadget).map((pad) => {
          const last = heard.get(pad.id);
          return { id: pad.id, name: pad.name, connected: inNow(gadget, pad.name), heardAt: last === undefined ? null : new Date(last.at).toISOString(), seen: [...(last?.seen ?? [])], changed: Object.keys(pad.buttons) };
        }),
        padsFull: mine(gadget).length >= mostPads,
      };
    },
    async set(gadget, pad, button, set) {
      const buttons = this.of(gadget, pad) ?? {};
      if (!(button in buttons) && Object.keys(buttons).length >= mostChanged) return "full";
      return (await change(changed(gadget, pad, (kept) => ({ ...kept, [button]: set })))) ? "saved" : "not saved";
    },
    async clear(gadget, pad, button) {
      const rest = (buttons: Changed): Changed => Object.fromEntries(Object.entries(buttons).filter(([name]) => button !== undefined && name !== button));
      return (await change(changed(gadget, pad, rest))) ? "cleared" : "not saved";
    },
    async forget(gadget, pad) {
      const known = mine(gadget).find((one) => one.id === pad);
      if (known === undefined) return "unknown";
      if (inNow(gadget, known.name) > 0) return "connected";
      if (!(await change((kept) => without(kept, gadget, (kept[gadget] ?? []).filter((one) => one.id !== pad))))) return "not saved";
      heard.delete(pad);
      return "forgotten";
    },
    async drop(gadget) {
      news.delete(gadget);
      plain.delete(gadget);
      for (const pad of mine(gadget)) heard.delete(pad.id);
      if (mine(gadget).length > 0) await change((kept) => without(kept, gadget, []));
    },
  };
}
