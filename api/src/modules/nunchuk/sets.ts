export const handSets = ["robot", "menus", "music", "pointer", "app"] as const;
export type HandSet = (typeof handSets)[number];
export const pins = ["auto", "menus", "music", "pointer"] as const;
export type Pin = (typeof pins)[number];
export const steers = ["tilt", "stick"] as const;
export type Steer = (typeof steers)[number];
export type Choice = { pin: Pin; steer: Steer };
export type Does = { on: string; does: string };

export const usualChoice: Readonly<Choice> = { pin: "auto", steer: "tilt" };
export const setTitles: Readonly<Record<HandSet, string>> = { robot: "Robot", menus: "Menus", music: "Music", pointer: "Pointer", app: "The hub app" };
export const pinTitles: Readonly<Record<Pin, string>> = { auto: "Follow the screen", menus: "Menus", music: "Music", pointer: "Pointer" };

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
  pointer: [{ on: "Stick", does: "Move the pointer" }, { on: "Tap Z", does: "Click" }, { on: "Hold Z, tilt it", does: "Aim" }, { on: "Tap C", does: "Back" }, { on: "Hold C", does: "The menu" }],
};

const alongTop: Readonly<Record<"menus" | "music", readonly Does[]>> = {
  menus: others.menus.map((one) => (one.does === "Previous page, next page" ? { ...one, does: "The place before, the next place" } : one)),
  music: [...others.music.slice(0, -1), { on: "Hold C, then tap C", does: "Back to the places" }, ...others.music.slice(-1)],
};

export function doesOf(set: HandSet, steer: Steer, menuUp: boolean, places = false): readonly Does[] {
  if (places && (set === "menus" || set === "music")) return alongTop[set];
  if (set !== "robot") return others[set];
  return menuUp ? driveMenu : [...robot[steer], ...robotToo];
}
