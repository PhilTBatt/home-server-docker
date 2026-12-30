export const handSets = ["robot", "menus", "music", "lights", "game", "turn", "pointer", "app"] as const;
export type HandSet = (typeof handSets)[number];
export const pins = ["auto", "menus", "music", "lights", "pointer"] as const;
export type Pin = (typeof pins)[number];
export const steers = ["tilt", "stick"] as const;
export type Steer = (typeof steers)[number];
export type Choice = { pin: Pin; steer: Steer };
export type Does = { on: string; does: string };

export const usualChoice: Readonly<Choice> = { pin: "auto", steer: "tilt" };
export const setTitles: Readonly<Record<HandSet, string>> = { robot: "Robot", menus: "Menus", music: "Music", lights: "Lights", game: "The game", turn: "Turn it", pointer: "Pointer", app: "The hub app" };
export const pinTitles: Readonly<Record<Pin, string>> = { auto: "Follow the screen", menus: "Menus", music: "Music", lights: "Lights", pointer: "Pointer" };

export function isPin(value: unknown): value is Pin {
  return (pins as readonly unknown[]).includes(value);
}

export function readChoice(value: unknown): Choice | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "pin,steer") return null;
  const { pin, steer } = value as { pin: unknown; steer: unknown };
  return isPin(pin) && (steers as readonly unknown[]).includes(steer) ? { pin, steer: steer as Steer } : null;
}

const robot: Readonly<Record<Steer, readonly Does[]>> = {
  tilt: [{ on: "Hold Z", does: "Go. Let go and it stops" }, { on: "Push it, pull it", does: "Forwards and back" }, { on: "Lean it", does: "Slide, or steer on two wheels" }, { on: "Stick left, right", does: "Turn" }],
  stick: [{ on: "Hold Z", does: "Go. Let go and it stops" }, { on: "Stick", does: "Forwards, back and turn" }],
};
const robotToo: readonly Does[] = [{ on: "Tap C", does: "Next view" }, { on: "Hold C, stick up, down", does: "Faster, slower" }, { on: "Hold C", does: "The menu" }];
const driveMenu: readonly Does[] = [{ on: "Stick up, down", does: "Move the highlight" }, { on: "Z", does: "Pick" }, { on: "Tap C", does: "Next view" }, { on: "Hold C", does: "Shut the menu" }];
const others: Readonly<Record<Exclude<HandSet, "robot">, readonly Does[]>> = {
  app: [{ on: "Stick", does: "Move the highlight" }, { on: "Tap Z", does: "Open what's lit" }, { on: "Hold Z, lean left, right", does: "Previous tab, next tab" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "More" }],
  menus: [{ on: "Stick", does: "Move the highlight" }, { on: "Tap Z", does: "Pick" }, { on: "Hold Z, lean left, right", does: "Previous page, next page" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "The menu" }],
  music: [{ on: "Tap Z", does: "Play or pause" }, { on: "Stick left, right", does: "Previous song, next song" }, { on: "Stick up, down", does: "Volume" }, { on: "Hold Z, roll it like a knob", does: "Volume" }, { on: "Tap C", does: "Like this song" }, { on: "Hold C", does: "The menu" }],
  lights: [{ on: "Tap Z", does: "On or off" }, { on: "Stick left, right", does: "Previous light, next light" }, { on: "Stick up, down", does: "Brighter, dimmer" }, { on: "Hold Z, roll it like a knob", does: "Brighter, dimmer" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "The menu" }],
  game: [{ on: "Tilt it, or the stick", does: "Roll the marble" }, { on: "Tap Z", does: "Start, or start again" }, { on: "Tap C", does: "Leave the game" }, { on: "Hold C", does: "The menu" }],
  turn: [{ on: "Hold Z, tilt it", does: "Turn it in your hand" }, { on: "Stick up, down", does: "Nearer, further" }, { on: "Stick left, right", does: "Previous tab, next tab" }, { on: "Tap Z", does: "Back to how it started" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "The menu" }],
  pointer: [{ on: "Stick", does: "Move the pointer" }, { on: "Tap Z", does: "Click" }, { on: "Hold Z, tilt it", does: "Aim" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "The menu" }],
};

const alongTop: Readonly<Record<"menus" | "music" | "lights" | "turn", readonly Does[]>> = {
  menus: others.menus.map((one) => (one.does === "Previous page, next page" ? { ...one, does: "The place before, the next place" } : one)),
  music: [...others.music.slice(0, -1), { on: "Hold C, then tap C", does: "Back to the places" }, ...others.music.slice(-1)],
  lights: [...others.lights.slice(0, -1), { on: "Hold C, then tap C", does: "Back to the places" }, ...others.lights.slice(-1)],
  turn: [...others.turn.slice(0, -1), { on: "Hold C, then tap C", does: "Back to the places" }, ...others.turn.slice(-1)],
};

export function doesOf(set: HandSet, steer: Steer, menuUp: boolean, places = false): readonly Does[] {
  if (places && (set === "menus" || set === "music" || set === "lights" || set === "turn")) return alongTop[set];
  if (set !== "robot") return others[set];
  return menuUp ? driveMenu : [...robot[steer], ...robotToo];
}

export const extraDoes = ["none", "next-set", "stop", "home", "menu", "play-pause", "lights"] as const;
export type ExtraDo = (typeof extraDoes)[number];
export const extraTitles: Readonly<Record<ExtraDo, string>> = { none: "Nothing yet", "next-set": "Change control set", stop: "Stop everything", home: "Go home", menu: "The menu", "play-pause": "Play or pause", lights: "Lights on or off" };
export const mostExtras = 4;
export const extraMost = 2 ** mostExtras - 1;
export const extraGpios = [9, 10, 13, 14] as const;
export type ExtraSeen = { gpio: number; does: ExtraDo; pressedMs: number | null };
export const noExtras: readonly ExtraDo[] = extraGpios.map(() => "none" as const);

export function readExtras(value: unknown): ExtraDo[] | null {
  return Array.isArray(value) && value.length === mostExtras && value.every((one) => (extraDoes as readonly unknown[]).includes(one)) ? [...(value as ExtraDo[])] : null;
}

export function readPut(value: unknown): { choice: Choice } | { extras: ExtraDo[] } | null {
  const choice = readChoice(value);
  if (choice !== null) return { choice };
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).join(",") !== "extras") return null;
  const extras = readExtras((value as { extras: unknown }).extras);
  return extras === null ? null : { extras };
}

export function doesOfExtras(extras: readonly ExtraDo[]): Does[] {
  return extras.flatMap((what, index) => (what === "none" ? [] : [{ on: `Extra button ${String(index + 1)}`, does: extraTitles[what] }]));
}

export function nextPin(pin: Pin, has: { music: boolean; lights: boolean; pointer: boolean }): Pin {
  const there = pins.filter((one) => one === "auto" || one === "menus" || has[one]);
  return there[(there.indexOf(pin) + 1) % there.length] ?? "auto";
}
