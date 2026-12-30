import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { FastifyPluginAsync } from "fastify";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { gadgetIdPattern, mostGadgets, type Gadget, type Gadgets } from "./gadgets.js";
import { isPicoKind, partsFile, type SavedParts } from "./pico.js";
import { gadgetNotSaved, gadgetUnknown, refusedTap, type GadgetsOptions } from "./routes.js";

export type GadgetOption = { id: string; name: string; part: string; start: boolean };
export type OptionSet = Record<string, boolean>;

export const gadgetOptions: readonly GadgetOption[] = [
  { id: "buzz", name: "Buzz once when a press worked and twice when it was refused", part: "buzz", start: true },
  { id: "shifted", name: "The small screen's picture sits two dots to one side (an SH1106 screen)", part: "oled", start: false },
  { id: "tilt", name: "Tilting the Nunchuk drives (off: its thumb stick does it all)", part: "nunchuk", start: true },
  { id: "hubonly", name: "Plugged in, the Nunchuk works only the hub (off: a phone's home screen and other apps too)", part: "nunchuk", start: true },
  { id: "rowslow", name: "Its kit check lit the dots on the rows low pass, not rows high", part: "face", start: false },
  { id: "shifted", name: "The small screen's picture sits two dots to one side (an SH1106 screen)", part: "follow", start: false },
  { id: "playing", name: "Show what's playing on Spotify, not the wall's page", part: "follow", start: false },
  { id: "jarvis", name: "Show what Jarvis is doing, not the wall's page (with both on, the music shows while he's quiet)", part: "follow", start: false },
  { id: "playing", name: "Show what's playing on Spotify, not the wall's page", part: "page", start: true },
  { id: "jarvis", name: "Show what Jarvis is doing, not the wall's page (with both on, the music shows while he's quiet)", part: "page", start: false },
];

export const optionsFileName = "gadget-options.json";
export const optionsFile = join(dirname(partsFile), optionsFileName);
export const optionsOff = { error: "Pico gadgets are switched off: set PICO_GADGETS to on in api/.env" };
export const optionsShape = { error: "Send { option: true or false } for one or more of this gadget's own options, as GET /gadgets lists them" };
export const optionsNone = { error: "That gadget isn't a Pico gadget, so it has no options" };

export type SavedOptions = {
  load(): Promise<void>;
  of(id: string): OptionSet;
  set(id: string, changes: OptionSet): Promise<boolean>;
  clear(id: string): Promise<boolean>;
};

export function optionsFor(parts: readonly string[], changed: OptionSet): OptionSet {
  return Object.fromEntries(gadgetOptions.filter((option) => parts.includes(option.part)).map((option) => [option.id, changed[option.id] ?? option.start]));
}

export function readOptions(text: string): Record<string, OptionSet> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "options,v" || file.v !== 1 || typeof file.options !== "object" || file.options === null || Array.isArray(file.options)) return null;
  const all = Object.entries(file.options as Record<string, unknown>);
  if (all.length > mostGadgets) return null;
  for (const [id, set] of all) {
    if (!gadgetIdPattern.test(id) || typeof set !== "object" || set === null || Array.isArray(set)) return null;
    if (!Object.entries(set).every(([name, on]) => gadgetOptions.some((option) => option.id === name) && typeof on === "boolean")) return null;
  }
  return Object.fromEntries(all) as Record<string, OptionSet>;
}

export function createSavedOptions(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; note?: (line: string) => void } = {}): SavedOptions {
  const file = options.file ?? optionsFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: Record<string, OptionSet> = {};
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const keep = async (next: Record<string, OptionSet>): Promise<boolean> => {
    if (damaged) return false;
    try {
      await save(file, `${JSON.stringify({ v: 1, options: next })}\n`);
    } catch {
      options.note?.("a gadget's options couldn't be saved, so nothing was changed");
      return false;
    }
    held = next;
    return true;
  };
  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        text = "";
      }
      const found = readOptions(text);
      if (found === null) {
        damaged = true;
        options.note?.("the file of the gadgets' options couldn't be read, so each option is as it starts and none can be changed until it's mended or removed");
        return;
      }
      held = found;
    },
    of: (id) => ({ ...held[id] }),
    set: (id, changes) => inTurn(() => keep({ ...held, [id]: { ...held[id], ...changes } })),
    clear: (id) => inTurn(async () => (held[id] === undefined ? true : keep(Object.fromEntries(Object.entries(held).filter(([one]) => one !== id))))),
  };
}

export function readChanges(body: unknown, allowed: OptionSet): OptionSet | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const all = Object.entries(body);
  if (all.length === 0 || !all.every(([name, on]) => Object.hasOwn(allowed, name) && typeof on === "boolean")) return null;
  return Object.fromEntries(all) as OptionSet;
}

export type OptionRoutes = Pick<GadgetsOptions, "origins" | "guest" | "locked"> & { gadgets: Gadgets; on: boolean; parts: SavedParts; saved: SavedOptions };

export function optionsOf(parts: SavedParts, saved: SavedOptions) {
  return (gadget: Gadget): OptionSet => optionsFor(parts.of(gadget), saved.of(gadget.id));
}

export const optionRoutes: FastifyPluginAsync<OptionRoutes> = async (app, options) => {
  const now = optionsOf(options.parts, options.saved);

  app.put<{ Params: { id: string } }>("/:id/options", { bodyLimit: 1024 }, async (request, reply) => {
    if (!options.on) return reply.code(404).send(optionsOff);
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const gadget = gadgetIdPattern.test(request.params.id) ? options.gadgets.find(request.params.id) : null;
    if (gadget === null) return reply.code(404).send(gadgetUnknown);
    if (!isPicoKind(gadget.kind)) return reply.code(409).send(optionsNone);
    const changes = readChanges(request.body, now(gadget));
    if (changes === null) return reply.code(400).send(optionsShape);
    if (!(await options.saved.set(gadget.id, changes))) return reply.code(500).send(gadgetNotSaved);
    return reply.header("cache-control", "no-store").send({ id: gadget.id, options: now(gadget) });
  });
};
