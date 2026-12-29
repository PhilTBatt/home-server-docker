import { createHash, X509Certificate } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { boardShared, gadgetBoot, gadgetProgram, gadgetRun, gadgetUpdate } from "../circuits/board-files.js";
import { dataDir } from "../modes/setup.js";
import type { BoardRole } from "../sensors/boards.js";
import { gadgetIdPattern, mostGadgets, type Gadget, type GadgetKind } from "./gadgets.js";

export const picoKinds = ["controller", "shortcuts", "roombox", "filamentbox", "doorboard", "windowboard", "test", "robot", "nunchuk", "camera", "handheld", "face", "littlescreen", "clipon", "oldphone"] as const;
export type PicoKind = (typeof picoKinds)[number];
export type GadgetPart = { id: string; name: string; files: readonly string[]; kinds: readonly PicoKind[]; presses?: true; reads?: true };

export const gadgetParts: readonly GadgetPart[] = [
  { id: "screen", name: "Screen", files: ["st7789.py", "part_screen.py", "screen_says.py", "gadget_cable.py"], kinds: ["controller"], presses: true },
  { id: "keypad", name: "Keypad", files: ["part_keypad.py"], kinds: ["shortcuts", "test"], presses: true },
  { id: "dial", name: "Dial", files: ["part_dial.py"], kinds: ["shortcuts", "test"], presses: true },
  { id: "dialtwo", name: "Second dial", files: ["part_dialtwo.py", "part_dial.py"], kinds: ["shortcuts", "test"], presses: true },
  { id: "oled", name: "Small screen", files: ["part_oled.py"], kinds: ["shortcuts", "test"] },
  { id: "buzz", name: "Buzz motor", files: ["part_buzz.py"], kinds: ["shortcuts", "test"] },
  { id: "sensors", name: "Room sensors", files: ["part_sensors.py", "room_sensors.py", "bme280.py", "veml7700.py", "sht40.py", "bh1750.py"], kinds: ["roombox", "test"], reads: true },
  { id: "filament", name: "Filament box sensor", files: ["part_filament.py", "part_sensors.py", "filament_box.py", "room_sensors.py", "bme280.py", "sht40.py"], kinds: ["filamentbox", "test"], reads: true },
  { id: "door", name: "Door contact", files: ["part_door.py", "part_sensors.py", "door.py"], kinds: ["doorboard", "test"], reads: true },
  { id: "window", name: "Window contact", files: ["part_window.py", "part_sensors.py", "window.py"], kinds: ["windowboard", "test"], reads: true },
  { id: "light", name: "Light", files: ["part_light.py"], kinds: ["roombox", "test"] },
  { id: "tags", name: "Tag reader", files: ["part_tags.py", "mfrc522.py"], kinds: ["roombox", "shortcuts", "test"], presses: true },
  { id: "run", name: "Run from the studio", files: ["part_run.py"], kinds: ["test"] },
  { id: "wheels", name: "Wheels", files: ["part_wheels.py", "drive_mix.py"], kinds: ["robot", "test"] },
  { id: "sweep", name: "Sweeping distance sensor", files: ["part_sweep.py"], kinds: ["robot", "test"] },
  { id: "trolley", name: "Trolley on a thread", files: ["part_trolley.py", "part_wheels.py", "drive_mix.py"], kinds: ["robot"] },
  { id: "nunchuk", name: "Nunchuk", files: ["part_nunchuk.py", "nunchuk.py", "nunchuk_usb.py", "drive_mix.py"], kinds: ["nunchuk", "test"] },
  { id: "face", name: "Light grid", files: ["part_face.py", "dots.py"], kinds: ["face"] },
  { id: "wire", name: "The controller's buttons", files: ["part_wire.py"], kinds: ["clipon"], presses: true },
  { id: "follow", name: "Screen that follows the wall", files: ["part_oled.py", "part_follow.py"], kinds: ["littlescreen", "clipon"] },
  { id: "page", name: "Its page", files: [], kinds: ["oldphone"], presses: true },
];

export const kindNames: Readonly<Record<PicoKind, string>> = { controller: "Controller", shortcuts: "Shortcut pad", roombox: "Room box", filamentbox: "Filament box", doorboard: "Door board", windowboard: "Window board", test: "Test board", robot: "Robot", nunchuk: "Nunchuk", camera: "Camera board", handheld: "Handheld", face: "Jarvis's face", littlescreen: "Little screen", clipon: "Controller clip-on", oldphone: "Old phone or tablet" };
export const kindParts: Readonly<Record<PicoKind, readonly string[]>> = { controller: ["screen"], shortcuts: ["keypad", "dial", "oled", "buzz"], roombox: ["sensors"], filamentbox: ["filament"], doorboard: ["door"], windowboard: ["window"], test: ["run"], robot: ["wheels", "sweep"], nunchuk: ["nunchuk"], camera: [], handheld: [], face: ["face"], littlescreen: ["follow"], clipon: ["wire", "follow"], oldphone: ["page"] };
export const kindRoles: Readonly<Record<PicoKind, BoardRole>> = { controller: "other", shortcuts: "other", roombox: "room", filamentbox: "filament", doorboard: "door", windowboard: "window", test: "other", robot: "other", nunchuk: "other", camera: "other", handheld: "other", face: "other", littlescreen: "other", clipon: "other", oldphone: "other" };
export const kindSays: Readonly<Record<PicoKind, string>> = {
  controller: "The 1.3 inch screen board on a Pico: a joystick, four buttons and a screen.",
  shortcuts: "The 16-key keypad, a dial or two, a small screen and a buzz.",
  roombox: "Your room's sensors, the wooden lamp and the tag reader.",
  filamentbox: "How warm and how damp the filament box is, once a minute.",
  doorboard: "A magnet switch that says your room's door is open or shut. It only watches, and moves nothing.",
  windowboard: "A magnet switch that says your window is open or shut, the moment it changes.",
  test: "A bare Pico, for whatever you're trying out.",
  robot: "A Pico on wheels, driven from drive mode. It stops by itself if it can't hear the hub.",
  nunchuk: "A Wii Nunchuk on a Pico, held to drive the robot.",
  camera: "A small camera board on the Wi-Fi, for drive mode.",
  handheld: "A games console running the hub's app: it drives, and shows what the robot sees.",
  face: "The kit's 8 by 8 light grid: two eyes that blink, look about and show what Jarvis is doing.",
  littlescreen: "A 0.96 inch screen on a Pico that says which page is on the wall and what's highlighted.",
  clipon: "The little screen on top of an Xbox controller, whose buttons a second Pico reads over its cable.",
  oldphone: "An old phone or tablet as a small screen: the time, what's on and six big buttons you choose.",
};
export const baseFiles: readonly { name: string; as: string }[] = [{ name: "gadget_link.py", as: "gadget_link.py" }, { name: "gadget_main.py", as: "gadget_main.py" }, { name: "gadget_update.py", as: "gadget_update.py" }];
export const bootFile = { name: "gadget_boot.py", as: "main.py" } as const;
export const programTexts: Readonly<Record<string, string>> = { ...boardShared, "gadget_main.py": gadgetProgram, "gadget_update.py": gadgetUpdate, "gadget_boot.py": gadgetBoot, "part_run.py": gadgetRun };
export const partsFile = join(dataDir, "gadget-parts.json");
export const rootFile = join(dataDir, "hub-root.crt");
export const mostRootBytes = 4096;
export const hubName = "hub.home";

export type ManifestFile = { name: string; as: string; size: number; sha256: string };
export type Manifest = { version: string; files: ManifestFile[] };

export function isPicoKind(value: unknown): value is PicoKind {
  return typeof value === "string" && (picoKinds as readonly string[]).includes(value);
}

export function readingParts(parts: readonly string[]): string[] {
  return gadgetParts.filter((part) => part.reads === true && parts.includes(part.id)).map((part) => part.id);
}

export function readParts(value: unknown, kind: GadgetKind): string[] | null {
  if (!isPicoKind(kind) || !Array.isArray(value) || value.length > gadgetParts.length) return null;
  const fits = (id: unknown): id is string => typeof id === "string" && gadgetParts.some((part) => part.id === id && part.kinds.includes(kind));
  if (!value.every(fits) || new Set(value).size !== value.length || readingParts(value).length > 1 || pinShared(value) !== null) return null;
  return gadgetParts.map((part) => part.id).filter((id) => value.includes(id));
}

export const samePin: readonly { parts: readonly [string, string]; error: string }[] = [
  { parts: ["buzz", "light"], error: "The light and the buzz motor use the same pin, GP22: fit one at a time" },
  { parts: ["wheels", "trolley"], error: "The wheels and the trolley use the same pin, GP2: fit one at a time" },
  { parts: ["sweep", "trolley"], error: "The sweeping sensor and the trolley use the same pin, GP3: fit one at a time" },
];

export function pinShared(parts: unknown): { error: string } | null {
  const found = Array.isArray(parts) ? samePin.find((one) => one.parts.every((id) => parts.includes(id))) : undefined;
  return found === undefined ? null : { error: found.error };
}

const made = new Map<string, Manifest>();

export function manifestOf(parts: readonly string[], texts: Readonly<Record<string, string>> = programTexts): Manifest {
  const key = parts.join(",");
  const kept = texts === programTexts ? made.get(key) : undefined;
  if (kept !== undefined) return { version: kept.version, files: kept.files.map((file) => ({ ...file })) };
  const wanted = [...baseFiles];
  for (const id of parts) for (const name of gadgetParts.find((part) => part.id === id)?.files ?? []) if (!wanted.some((one) => one.name === name)) wanted.push({ name, as: name });
  const files = wanted.filter((one) => texts[one.name] !== undefined).map((one) => {
    const bytes = Buffer.from(texts[one.name] as string, "utf8");
    return { name: one.name, as: one.as, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
  const version = createHash("sha256").update(files.map((file) => `${file.as}:${file.sha256}\n`).join("")).digest("hex").slice(0, 12);
  if (texts === programTexts && made.size < 64) made.set(key, { version, files: files.map((file) => ({ ...file })) });
  return { version, files };
}

export function rootOf(pem: string): string | null {
  try {
    const root = new X509Certificate(pem);
    if (!root.ca || !root.checkIssued(root) || !root.verify(root.publicKey) || Date.parse(root.validTo) < Date.now()) return null;
    return root.raw.toString("base64");
  } catch {
    return null;
  }
}

export async function readRoot(file: string = rootFile): Promise<string | null> {
  try {
    const text = await readFile(file, "utf8");
    return text.length > mostRootBytes ? null : rootOf(text);
  } catch {
    return null;
  }
}

export type SavedParts = {
  load(): Promise<void>;
  of(gadget: Pick<Gadget, "id" | "kind">): string[];
  set(id: string, parts: readonly string[]): Promise<boolean>;
  clear(id: string): Promise<boolean>;
};

export function readSaved(text: string): Record<string, string[]> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const file = parsed as Record<string, unknown>;
  if (Object.keys(file).sort().join(",") !== "parts,v" || file.v !== 1 || typeof file.parts !== "object" || file.parts === null || Array.isArray(file.parts)) return null;
  const all = Object.entries(file.parts as Record<string, unknown>);
  if (all.length > mostGadgets) return null;
  for (const [id, parts] of all) if (!gadgetIdPattern.test(id) || !Array.isArray(parts) || parts.length > gadgetParts.length || !parts.every((part) => gadgetParts.some((one) => one.id === part))) return null;
  return Object.fromEntries(all) as Record<string, string[]>;
}

export function createSavedParts(options: { file?: string; save?: Save; read?: (file: string) => Promise<string>; note?: (line: string) => void } = {}): SavedParts {
  const file = options.file ?? partsFile;
  const save = options.save ?? saveAtomically;
  const read = options.read ?? ((path: string) => readFile(path, "utf8"));
  let held: Record<string, string[]> = {};
  let damaged = false;
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };
  const keep = async (next: Record<string, string[]>): Promise<boolean> => {
    if (damaged) return false;
    try {
      await save(file, `${JSON.stringify({ v: 1, parts: next })}\n`);
    } catch {
      options.note?.("what's fitted to each gadget couldn't be saved, so nothing was changed");
      return false;
    }
    held = next;
    return true;
  };
  const without = async (id: string): Promise<boolean> => held[id] === undefined || keep(Object.fromEntries(Object.entries(held).filter(([one]) => one !== id)));
  return {
    async load() {
      let text: string;
      try {
        text = await read(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        text = "";
      }
      const parts = readSaved(text);
      if (parts === null) {
        damaged = true;
        options.note?.("the file of what's fitted to each gadget couldn't be read, so each gadget has its kind's usual parts and none can be changed until it's mended or removed");
        return;
      }
      held = parts;
    },
    of: (gadget) => (isPicoKind(gadget.kind) ? [...(held[gadget.id] ?? kindParts[gadget.kind])] : []),
    set: (id, parts) => inTurn(() => (parts.includes("page") ? without(id) : keep({ ...held, [id]: [...parts] }))),
    clear: (id) => inTurn(() => without(id)),
  };
}
