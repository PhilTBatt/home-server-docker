import { readFile } from "node:fs/promises";
import { saveAtomically } from "../auth/sessions.js";
import { isColourName, type ColourName } from "../lights/palette.js";
import { dataDir } from "../modes/setup.js";

export type SceneLight = { target: string; on: boolean; brightness?: number; warmth?: number; colour?: ColourName };
export type SceneTv = { id: string; on: boolean };
export type SceneMusic = { play: string | null; device: string | null; volume: number | null };
export type SceneBody = { name: string; lights: SceneLight[]; tv: SceneTv | null; music: SceneMusic | null };
export type Scene = SceneBody & { id: string; builtIn: boolean; changed: boolean };
export type SceneStore = {
  list(): Promise<Scene[]>;
  find(id: string): Promise<Scene | null>;
  save(id: string | null, body: SceneBody): Promise<Scene | "full" | "taken" | "missing">;
  remove(id: string): Promise<"removed" | "reset" | "missing">;
  kept(): Promise<{ items: number; damaged?: true }>;
  forget(): Promise<void>;
};

export const scenesFile = `${dataDir}/scenes.json`;
export const mostScenes = 12;
export const mostSceneLights = 20;
export const mostNameChars = 24;
export const mostDeviceChars = 40;
export const sceneIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/;
const namePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,2}$/;
const targetPattern = /^[a-z0-9]+(?:[ -][a-z0-9]+){0,2}$/;
const musicUri = /^spotify:(playlist|album):([A-Za-z0-9]{22})$/;
const musicLink = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(playlist|album)\/([A-Za-z0-9]{22})(?:\?[A-Za-z0-9=&_.-]{0,200})?$/;
const devicePattern = /^[\p{L}\p{N}][\p{L}\p{N} '’_.-]{0,39}$/u;
export const takenSceneNames: readonly string[] = ["scene", "scenes", "mode", "room", "lights", "bedtime", "normal", "guest", "away", "coding", "all", "off", "on"];

export const builtIn: readonly SceneBody[] = [
  { name: "gaming", lights: [{ target: "ceiling", on: false }, { target: "lamps", on: true, brightness: 40, colour: "blue" }, { target: "strips", on: true, brightness: 80, colour: "purple" }], tv: null, music: null },
  { name: "film", lights: [{ target: "ceiling", on: false }, { target: "lamps", on: true, brightness: 15, warmth: 100 }, { target: "strips", on: true, brightness: 10, warmth: 100 }], tv: null, music: null },
  { name: "bed", lights: [{ target: "all", on: false }], tv: null, music: null },
];

export function sceneIdOf(name: string): string {
  return name.replace(/ /g, "-");
}

export function readMusicUri(value: string): string | null {
  const link = musicLink.exec(value.trim()) ?? musicUri.exec(value.trim());
  return link === null ? null : `spotify:${link[1]}:${link[2]}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function readSceneLight(value: unknown): SceneLight | null {
  if (!isObject(value) || !only(value, ["target", "on", "brightness", "warmth", "colour"]) || typeof value.target !== "string" || !targetPattern.test(value.target) || value.target.length > mostNameChars || typeof value.on !== "boolean") return null;
  if (!value.on) return only(value, ["target", "on"]) ? { target: value.target, on: false } : null;
  if (value.brightness !== undefined && !whole(value.brightness, 1, 100)) return null;
  if (value.warmth !== undefined && !whole(value.warmth, 0, 100)) return null;
  if (value.colour !== undefined && !isColourName(value.colour)) return null;
  if (value.warmth !== undefined && value.colour !== undefined) return null;
  return { target: value.target, on: true, ...(value.brightness === undefined ? {} : { brightness: value.brightness }), ...(value.warmth === undefined ? {} : { warmth: value.warmth }), ...(value.colour === undefined ? {} : { colour: value.colour }) };
}

const nameOf = (value: Record<string, unknown>) => (typeof value.name === "string" ? value.name.trim().toLowerCase().replace(/ {2,}/g, " ") : "");

export function isTakenName(value: unknown): boolean {
  return isObject(value) && takenSceneNames.includes(nameOf(value));
}

export function readSceneBody(value: unknown, links = false): SceneBody | null {
  if (!isObject(value) || !only(value, ["name", "lights", "tv", "music"])) return null;
  const name = nameOf(value);
  if (name.length > mostNameChars || !namePattern.test(name) || takenSceneNames.includes(name)) return null;
  if (!Array.isArray(value.lights) || value.lights.length > mostSceneLights) return null;
  const lights = value.lights.map(readSceneLight);
  if (lights.includes(null) || new Set(lights.map((light) => light?.target)).size !== lights.length) return null;
  let tv: SceneTv | null = null;
  if (value.tv !== null && value.tv !== undefined) {
    if (!isObject(value.tv) || !only(value.tv, ["id", "on"]) || typeof value.tv.id !== "string" || !sceneIdPattern.test(value.tv.id) || value.tv.id.length > mostNameChars + 8 || typeof value.tv.on !== "boolean") return null;
    tv = { id: value.tv.id, on: value.tv.on };
  }
  let music: SceneMusic | null = null;
  if (value.music !== null && value.music !== undefined) {
    const asked = value.music;
    if (!isObject(asked) || !only(asked, ["play", "device", "volume"])) return null;
    const play = asked.play === null || asked.play === undefined ? null : typeof asked.play === "string" ? (links ? readMusicUri(asked.play) : musicUri.test(asked.play) ? asked.play : null) : undefined;
    if (play === undefined || (play === null && asked.play !== null && asked.play !== undefined)) return null;
    const device = asked.device === null || asked.device === undefined || asked.device === "" ? null : typeof asked.device === "string" && devicePattern.test(asked.device.trim()) ? asked.device.trim() : undefined;
    if (device === undefined) return null;
    if (asked.volume !== null && asked.volume !== undefined && !whole(asked.volume, 0, 100)) return null;
    music = { play, device, volume: asked.volume === null || asked.volume === undefined ? null : asked.volume };
  }
  if (lights.length === 0 && tv === null && music === null) return null;
  return { name, lights: lights as SceneLight[], tv, music };
}

export function readScenesFile(text: string): SceneBody[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.v !== 1 || !only(parsed, ["v", "scenes"]) || !Array.isArray(parsed.scenes) || parsed.scenes.length > mostScenes + builtIn.length) return null;
  const scenes = parsed.scenes.map((one) => readSceneBody(one));
  if (scenes.includes(null) || new Set(scenes.map((scene) => scene?.name)).size !== scenes.length) return null;
  return scenes as SceneBody[];
}

export function createSceneStore(options: { file?: string; save?: (file: string, text: string) => Promise<void>; note?: (facts: Record<string, unknown>, line: string) => void } = {}): SceneStore {
  const file = options.file ?? scenesFile;
  const save = options.save ?? saveAtomically;
  let held: SceneBody[] | null = null;
  let broken = false;
  let turn: Promise<unknown> = Promise.resolve();

  const inTurn = <T>(run: () => Promise<T>): Promise<T> => {
    const mine = turn.then(run, run);
    turn = mine.catch(() => undefined);
    return mine;
  };

  async function load(): Promise<SceneBody[]> {
    if (held !== null) return held;
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return (held = []);
      broken = true;
      options.note?.({ event: "unreadable" }, "the scenes file couldn't be read, so only the built-in scenes are there and nothing is saved");
      return (held = []);
    }
    const read = readScenesFile(text);
    if (read === null) {
      broken = true;
      options.note?.({ event: "bad file" }, "the scenes file isn't as the hub wrote it, so only the built-in scenes are there and nothing is saved");
    }
    return (held = read ?? []);
  }

  async function keep(next: SceneBody[]): Promise<void> {
    if (broken) throw new Error("the scenes file is damaged");
    await save(file, JSON.stringify({ v: 1, scenes: next }));
    held = next;
  }

  const shown = (saved: SceneBody[]): Scene[] => [
    ...builtIn.map((scene) => {
      const mine = saved.find((one) => one.name === scene.name);
      return { ...(mine ?? scene), id: sceneIdOf(scene.name), builtIn: true, changed: mine !== undefined };
    }),
    ...saved.filter((one) => !builtIn.some((scene) => scene.name === one.name)).map((one) => ({ ...one, id: sceneIdOf(one.name), builtIn: false, changed: false })),
  ];

  return {
    list: () => inTurn(async () => shown(await load())),
    find: (id) => inTurn(async () => shown(await load()).find((scene) => scene.id === id) ?? null),
    save: (id, body) =>
      inTurn(async () => {
        const saved = await load();
        const all = shown(saved);
        const was = id === null ? null : (all.find((scene) => scene.id === id) ?? null);
        if (id !== null && was === null) return "missing";
        if (was?.builtIn === true && body.name !== was.name) return "taken";
        if (all.some((scene) => scene.id === sceneIdOf(body.name) && scene.id !== was?.id)) return "taken";
        if (was === null && all.filter((scene) => !scene.builtIn).length >= mostScenes) return "full";
        const rest = saved.filter((one) => one.name !== was?.name);
        const at = was === null ? rest.length : Math.max(0, saved.findIndex((one) => one.name === was.name));
        const next = was === null || !saved.some((one) => one.name === was.name) ? [...rest, body] : [...rest.slice(0, at), body, ...rest.slice(at)];
        await keep(next);
        return shown(next).find((scene) => scene.id === sceneIdOf(body.name)) as Scene;
      }),
    remove: (id) =>
      inTurn(async () => {
        const saved = await load();
        const was = shown(saved).find((scene) => scene.id === id);
        if (was === undefined || (was.builtIn && !was.changed)) return "missing";
        await keep(saved.filter((one) => one.name !== was.name));
        return was.builtIn ? "reset" : "removed";
      }),
    kept: () => inTurn(async () => {
        const items = (await load()).length;
        return broken ? { items, damaged: true } : { items };
      }),
    forget: () =>
      inTurn(async () => {
        broken = false;
        await save(file, JSON.stringify({ v: 1, scenes: [] }));
        held = [];
      }),
  };
}
