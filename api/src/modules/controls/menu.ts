import type { LookTone } from "../look/types.js";
import { pins, pinTitles, type Pin } from "../nunchuk/sets.js";
import type { MenuOrder, SectionId } from "./order.js";
import { sectionTitles } from "./order.js";

export type MenuDo = { open: string } | { home: true } | { run: string; with?: string | number };
export type MenuItem = { id: string; title: string; do: MenuDo; group?: string; tone?: LookTone; star?: true };
export type MenuSection = { id: SectionId; title: string; tone: LookTone; items: MenuItem[] };
export type Menu = { sections: MenuSection[] };

export type MenuPageGroup = { name: string; tone: LookTone; pages: readonly { id: string; title: string }[] };
export type MenuParts = {
  order: () => MenuOrder;
  guest: () => boolean;
  pages: (guest: boolean) => Promise<readonly MenuPageGroup[]> | readonly MenuPageGroup[];
  favourites: () => readonly { id: string; title: string }[];
  music: () => boolean;
  lights: () => boolean;
  scenes: () => Promise<readonly { id: string; name: string }[]>;
  timer: () => boolean;
  nunchuk?: () => { pin: Pin; music: boolean; lights: boolean; pointer: boolean } | null;
  jarvis: () => { muted: boolean | null } | null;
};

export const homeItem = "home";
export const timerMinutes = [5, 10, 20, 30, 60] as const;
export const lightLevels = [["Low", 20], ["Half", 50], ["Full", 100]] as const;
export const mostItems = 60;
export const mostTitle = 40;
const tones: Readonly<Record<SectionId, LookTone>> = { favourites: "next", pages: "civic", music: "media", lights: "next", scenes: "watch", timer: "field", nunchuk: "watch", jarvis: "jarvis" };
const idPart = /^[a-z0-9-]{1,34}$/;

function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function itemsOf(id: SectionId, parts: MenuParts, guest: boolean): Promise<MenuItem[]> {
  if (id === "favourites") return parts.favourites().map((page) => ({ id: `fav-${page.id}`, title: page.title, do: { open: page.id }, star: true as const }));
  if (id === "pages") {
    const starred = new Set(parts.favourites().map((page) => page.id));
    return (await parts.pages(guest)).flatMap((group) => group.pages.map((page): MenuItem => ({ id: `page-${page.id}`, title: page.title, do: page.id === homeItem ? { home: true } : { open: page.id }, group: group.name, tone: group.tone, ...(starred.has(page.id) ? { star: true as const } : {}) })));
  }
  if (id === "lights") return parts.lights() ? [{ id: "lights-on", title: "On", do: { run: "lights-on" } }, { id: "lights-off", title: "Off", do: { run: "lights-off" } }, ...lightLevels.map(([title, percent]): MenuItem => ({ id: `lights-${percent}`, title, do: { run: "lights-dim", with: percent } }))] : [];
  if (guest) return [];
  if (id === "music") return parts.music() ? [{ id: "music-play-pause", title: "Play or pause", do: { run: "music-play-pause" } }, { id: "music-next", title: "Next song", do: { run: "music-next" } }, { id: "music-previous", title: "Previous song", do: { run: "music-previous" } }] : [];
  if (id === "scenes") return parts.lights() ? (await parts.scenes()).filter((scene) => idPart.test(scene.id)).map((scene): MenuItem => ({ id: `scene-${scene.id}`, title: capital(scene.name), do: { run: "scene", with: scene.id } })) : [];
  if (id === "timer") return parts.timer() ? timerMinutes.map((minutes): MenuItem => ({ id: `timer-${minutes}`, title: `${minutes} minutes`, do: { run: "timer", with: minutes } })) : [];
  if (id === "nunchuk") {
    const held = parts.nunchuk?.() ?? null;
    if (held === null) return [];
    return pins.filter((pin) => (pin !== "music" || held.music) && (pin !== "lights" || held.lights) && (pin !== "pointer" || held.pointer)).map((pin): MenuItem => ({ id: `nunchuk-${pin}`, title: pin === held.pin ? `${pinTitles[pin]} (now)` : pinTitles[pin], do: { run: "nunchuk-set", with: pin } }));
  }
  const jarvis = parts.jarvis();
  if (jarvis === null) return [];
  return [
    { id: "jarvis-quieter", title: "Quieter", do: { run: "quieter" } },
    { id: "jarvis-louder", title: "Louder", do: { run: "louder" } },
    { id: "jarvis-stop", title: "Stop him talking", do: { run: "stop-talking" } },
    ...(jarvis.muted === true ? [] : [{ id: "jarvis-mute", title: "Mute (unmute on the server)", do: { run: "mute" } }]),
  ];
}

export async function menuOf(parts: MenuParts): Promise<Menu> {
  const { order, off } = parts.order();
  const guest = parts.guest();
  const sections: MenuSection[] = [];
  for (const id of order) {
    if (off.includes(id)) continue;
    const items = await itemsOf(id, parts, guest).catch((): MenuItem[] => []);
    if (items.length > 0) sections.push({ id, title: sectionTitles[id], tone: tones[id], items: items.slice(0, mostItems).map((item) => ({ ...item, title: [...item.title].slice(0, mostTitle).join("") })) });
  }
  return { sections };
}

export function quickIn(menu: Menu, run: string, amount: string | number | undefined): MenuItem | null {
  return menu.sections.flatMap((section) => section.items).find((item) => "run" in item.do && item.do.run === run && item.do.with === amount) ?? null;
}
