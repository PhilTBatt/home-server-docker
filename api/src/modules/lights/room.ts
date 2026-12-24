import { emptyChange, type LightChange, type LightKind, type LightRole, type RoomLight } from "./adapter.js";

export const groupNames = ["all", "lamps", "strips", "ceiling"] as const;
export type Group = (typeof groupNames)[number];
export type By = "hand" | "fade" | "scene";
export type LightView = { id: string; name: string; kind: LightKind; role: LightRole; answering: boolean; on: boolean | null; brightness: number | null; warmth: number | null; colour: string | null };
export type SetResult = { changed: string[]; silent: string[] };
export type Room = {
  lights(): readonly RoomLight[];
  groups(): Group[];
  list(): Promise<LightView[]>;
  find(words: string): RoomLight[] | null;
  set(lights: readonly RoomLight[], change: LightChange, by?: By): Promise<SetResult>;
  setEach(changes: readonly { light: RoomLight; change: LightChange }[], by?: By): Promise<SetResult>;
  watch(listener: (by: By, ids: readonly string[]) => void): void;
};

export const mostTargetChars = 60;

const groupWords: Readonly<Record<string, Group>> = {
  all: "all", everything: "all", light: "all", lights: "all", "every light": "all", "all lights": "all", room: "all", "room lights": "all", "bedroom lights": "all", "bedroom light": "all",
  lamp: "lamps", lamps: "lamps",
  strip: "strips", strips: "strips", led: "strips", leds: "strips", "led strip": "strips", "led strips": "strips", "light strip": "strips", "light strips": "strips",
  ceiling: "ceiling", "ceiling light": "ceiling", "ceiling lights": "ceiling", "big light": "ceiling", "main light": "ceiling",
};

const inGroup: Record<Group, (light: RoomLight) => boolean> = {
  all: () => true,
  lamps: (light) => light.role === "lamp",
  strips: (light) => light.role === "strip",
  ceiling: (light) => light.role === "ceiling",
};

export function tidyTarget(words: string): string {
  return words.toLowerCase().replace(/[^a-z0-9 -]+/g, " ").replace(/\s+/g, " ").trim().replace(/^(?:all (?:of )?)?(?:the|my) /, "");
}

export function createRoom(every: readonly RoomLight[]): Room {
  const listeners: ((by: By, ids: readonly string[]) => void)[] = [];
  const here = (): readonly RoomLight[] => (every.some((light) => light.there !== undefined) ? every.filter((light) => light.there === undefined || light.there()) : every);
  const named = (words: string) => here().find((light) => light.id === words || light.name === words || light.id === words.replace(/ /g, "-"));

  async function setEach(changes: readonly { light: RoomLight; change: LightChange }[], by: By = "hand"): Promise<SetResult> {
    const wanted = changes.filter((one) => !emptyChange(one.change));
    const sent = await Promise.all(wanted.map((one) => one.light.adapter.set(one.change).catch(() => false)));
    const changed = wanted.filter((_, i) => sent[i]).map((one) => one.light);
    if (changed.length > 0) for (const listener of listeners) listener(by, changed.map((light) => light.id));
    return { changed: changed.map((light) => light.name), silent: wanted.filter((_, i) => !sent[i]).map((one) => one.light.name) };
  }

  return {
    lights: () => here(),
    groups: () => groupNames.filter((group) => here().some(inGroup[group])),
    async list() {
      const all = here();
      const states = await Promise.all(all.map((light) => light.adapter.read().catch(() => null)));
      return all.map((light, i) => {
        const state = states[i];
        const about = { id: light.id, name: light.name, kind: light.adapter.kind, role: light.role };
        return state === null ? { ...about, answering: false, on: null, brightness: null, warmth: null, colour: null } : { ...about, answering: true, ...state };
      });
    },
    find(words) {
      const tidy = tidyTarget(words);
      if (tidy === "" || tidy.length > mostTargetChars) return null;
      const exact = named(tidy);
      if (exact !== undefined) return [exact];
      if (Object.hasOwn(groupWords, tidy)) return here().filter(inGroup[groupWords[tidy]]);
      const bare = named(tidy.replace(/ (?:light|lights|lamp|bulb|strip)$/, "")) ?? named(tidy.replace(/ lights?$/, " lamp"));
      return bare === undefined ? null : [bare];
    },
    set: (lights, change, by) => setEach(lights.map((light) => ({ light, change })), by),
    setEach,
    watch: (listener) => void listeners.push(listener),
  };
}
