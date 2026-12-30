import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join as joinPath } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { dataDir } from "../modes/setup.js";
import { hashOf, tidyName, tokenBytes } from "../sensors/boards.js";

export const gadgetsFile = joinPath(dataDir, "gadgets.json");
export const oldPhonesFileName = "old-phones.json";
export const mostGadgets = 16;
export const gadgetIdPattern = /^[a-z0-9-]{1,24}$/;
export const gadgetKinds = ["pad", "controller", "shortcuts", "roombox", "filamentbox", "doorboard", "windowboard", "test", "robot", "nunchuk", "camera", "handheld", "face", "littlescreen", "clipon", "oldphone"] as const;
export type GadgetKind = (typeof gadgetKinds)[number];
const hashPattern = /^[0-9a-f]{64}$/;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export type Gadget = { id: string; name: string; kind: GadgetKind; addedAt: string; tokenAt: string };
type Kept = Gadget & { hash: string };
export type GadgetsNote = (facts: { event: "bad store" | "not saved" | "added" | "token" | "removed"; count: number }, line: string) => void;
export type GadgetAdded = { gadget: Gadget; token: string } | "full" | "not saved";
export type Gadgets = {
  load(): Promise<void>;
  readable?(): boolean;
  whole?(): boolean;
  list(): Gadget[];
  find(id: string): Gadget | null;
  add(ask: { name: string; kind: GadgetKind }, now: Date, taken?: (id: string) => boolean): Promise<GadgetAdded>;
  addAs(id: string, ask: { name: string; kind: GadgetKind }, now: Date): Promise<GadgetAdded | "taken">;
  reissue(id: string, now: Date): Promise<string | "unknown" | "not saved">;
  remove(id: string): Promise<"removed" | "unknown" | "not saved">;
  whose(token: string): Gadget | null;
  proves(id: string, words: string, proof: string): boolean;
  watch(listener: (id: string, gadget: Gadget) => void): void;
};

export function isGadgetKind(value: unknown): value is GadgetKind {
  return typeof value === "string" && (gadgetKinds as readonly string[]).includes(value);
}

const isOldPhone = (gadget: { kind: GadgetKind }): boolean => gadget.kind === "oldphone";

function isKept(value: unknown): value is Kept {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const one = value as Record<string, unknown>;
  if (Object.keys(one).sort().join(",") !== "addedAt,hash,id,kind,name,tokenAt") return false;
  if (typeof one.id !== "string" || !gadgetIdPattern.test(one.id) || tidyName(one.name) !== one.name || !isGadgetKind(one.kind)) return false;
  if (typeof one.hash !== "string" || !hashPattern.test(one.hash)) return false;
  return [one.addedAt, one.tokenAt].every((at) => typeof at === "string" && stamp.test(at) && Number.isFinite(Date.parse(at)));
}

export function readGadgets(text: string, oldPhones = false): Kept[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "gadgets,v" || file.v !== 1 || !Array.isArray(file.gadgets) || file.gadgets.length > mostGadgets) return null;
  if (!file.gadgets.every((one) => isKept(one) && isOldPhone(one) === oldPhones)) return null;
  const gadgets = file.gadgets as Kept[];
  if (new Set(gadgets.map((gadget) => gadget.id)).size !== gadgets.length || new Set(gadgets.map((gadget) => gadget.hash)).size !== gadgets.length) return null;
  return gadgets;
}

export function createGadgets(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; newToken?: () => string; note?: GadgetsNote } = {}): Gadgets {
  const file = options.file ?? gadgetsFile;
  const phonesFile = joinPath(dirname(file), oldPhonesFileName);
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  const newToken = options.newToken ?? (() => randomBytes(tokenBytes).toString("base64url"));
  const listeners: ((id: string, gadget: Gadget) => void)[] = [];
  const unread = "the gadgets file couldn't be read, so no gadget's token is taken and none can join until it's mended or removed";
  const phonesUnread = "the old phones file couldn't be read, so no old phone's token is taken and none can join until it's mended or removed; the other gadgets carry on";
  let held: Kept[] = [];
  let damaged = false;
  let phonesDamaged = false;
  let turn: Promise<unknown> = Promise.resolve();

  const shown = (gadget: Kept): Gadget => ({ id: gadget.id, name: gadget.name, kind: gadget.kind, addedAt: gadget.addedAt, tokenAt: gadget.tokenAt });
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const keep = async (next: Kept[], kind: GadgetKind): Promise<boolean> => {
    const phones = isOldPhone({ kind });
    if (damaged || (phones && phonesDamaged)) return false;
    try {
      await save(phones ? phonesFile : file, `${JSON.stringify({ v: 1, gadgets: next.filter((gadget) => isOldPhone(gadget) === phones) })}\n`);
    } catch {
      options.note?.({ event: "not saved", count: held.length }, "the gadgets couldn't be saved, so nothing was changed");
      return false;
    }
    held = next;
    return true;
  };
  const freeId = (kind: GadgetKind, taken: (id: string) => boolean): string => {
    for (let n = 1; ; n++) if (!held.some((gadget) => gadget.id === `${kind}-${n}`) && !taken(`${kind}-${n}`)) return `${kind}-${n}`;
  };
  const join = async (id: string, ask: { name: string; kind: GadgetKind }, now: Date): Promise<GadgetAdded> => {
    if (held.length >= mostGadgets) return "full";
    const token = newToken();
    const at = now.toISOString();
    const gadget: Kept = { id, name: ask.name, kind: ask.kind, addedAt: at, tokenAt: at, hash: hashOf(token) };
    if (!(await keep([...held, gadget], gadget.kind))) return "not saved";
    options.note?.({ event: "added", count: held.length }, "a gadget joined");
    return { gadget: shown(gadget), token };
  };

  const loadPhones = async (): Promise<void> => {
    let phones: Kept[] | null = null;
    try {
      phones = readGadgets(await read(phonesFile), true);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    }
    if (phones === null) {
      phonesDamaged = true;
      options.note?.({ event: "bad store", count: held.length }, phonesUnread);
      return;
    }
    held = [...held, ...phones.filter((phone) => !held.some((gadget) => gadget.id === phone.id))];
  };

  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return loadPhones();
        damaged = true;
        options.note?.({ event: "bad store", count: 0 }, unread);
        return;
      }
      const gadgets = readGadgets(text);
      if (gadgets === null) {
        damaged = true;
        options.note?.({ event: "bad store", count: 0 }, unread);
        return;
      }
      held = gadgets;
      await loadPhones();
    },
    readable: () => !damaged,
    whole: () => !damaged && !phonesDamaged,
    list: () => held.map(shown),
    find(id) {
      const gadget = held.find((one) => one.id === id);
      return gadget === undefined ? null : shown(gadget);
    },
    add: (ask, now, taken = () => false) => inTurn(async () => join(freeId(ask.kind, taken), ask, now)),
    addAs: (id, ask, now) => inTurn(async () => (held.some((gadget) => gadget.id === id) ? "taken" : join(id, ask, now))),
    reissue: (id, now) => inTurn(async () => {
      const known = held.find((gadget) => gadget.id === id);
      if (known === undefined) return "unknown";
      const token = newToken();
      if (!(await keep(held.map((gadget) => (gadget.id === id ? { ...gadget, hash: hashOf(token), tokenAt: now.toISOString() } : gadget)), known.kind))) return "not saved";
      options.note?.({ event: "token", count: held.length }, "a gadget was given a new token, and its old one stopped working");
      return token;
    }),
    remove: (id) => inTurn(async () => {
      const gone = held.find((gadget) => gadget.id === id);
      if (gone === undefined) return "unknown";
      if (!(await keep(held.filter((gadget) => gadget.id !== id), gone.kind))) return "not saved";
      options.note?.({ event: "removed", count: held.length }, "a gadget was removed, and its token stopped working");
      for (const listener of listeners) listener(id, shown(gone));
      return "removed";
    }),
    whose(token) {
      const given = createHash("sha256").update(token).digest();
      let found: Kept | null = null;
      for (const gadget of held) if (timingSafeEqual(given, Buffer.from(gadget.hash, "hex"))) found = gadget;
      return found === null ? null : shown(found);
    },
    proves(id, words, proof) {
      const gadget = held.find((one) => one.id === id);
      if (gadget === undefined || !hashPattern.test(proof)) return false;
      return timingSafeEqual(createHmac("sha256", Buffer.from(gadget.hash, "hex")).update(words).digest(), Buffer.from(proof, "hex"));
    },
    watch: (listener) => void listeners.push(listener),
  };
}
