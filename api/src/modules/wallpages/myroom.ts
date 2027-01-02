import type { LightView } from "../lights/room.js";
import { sensorsWallPage, type OpenPart, type SensorsPage } from "../sensors/page.js";
import type { BoardView } from "../sensors/sensors.js";
import { allLights } from "../nunchuk/lights.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../look/parts.js";
import type { RoomPictureView } from "./room-picture.js";
import type { LookBody, LookReader, LookTone } from "../look/types.js";

export type MyRoomParts = { lights?: () => Promise<readonly LightView[]>; boards?: (now: Date) => readonly BoardView[]; picked?: () => string | null; picture?: () => Promise<RoomPictureView | null> };
export type RoomCard = [name: string, words: string, tone: LookTone];

export const cardsMost = 4;
const lampName = 14;

export function degrees(temp: number): string {
  return `${(Math.round(temp * 2) / 2).toString().replace("-", "−")}°`;
}

export function warmth(temp: number): string {
  return temp < 16 ? "Cold" : temp < 19 ? "A bit cool" : temp <= 24 ? "Warm enough" : "Warm";
}

function lightWords(light: LightView): string {
  if (!light.answering || light.on === null) return "No answer";
  return !light.on ? "Off" : light.brightness === null ? "On" : `${Math.round(light.brightness)}%`;
}

function openWords(part: OpenPart): string {
  return part.quiet || part.open === null ? "No answer" : part.open ? "Open" : "Shut";
}

const level = (light: LightView | undefined) => (light === undefined || light.on !== true ? 0 : Math.max(0.05, Math.min(1, (light.brightness ?? 100) / 100)));
const capital = (name: string) => `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
const shortName = (name: string) => (name.length <= lampName ? capital(name) : "Lamp");

function roomBody(lights: readonly LightView[], sensors: SensorsPage | null, picked?: string | null, picture: RoomPictureView | null = null): LookBody {
  const chosen = lights.find((light) => light.id === picked);
  const ceiling = chosen?.role === "ceiling" ? chosen : lights.find((light) => light.role === "ceiling");
  const lamp = chosen !== undefined && chosen.role !== "ceiling" ? chosen : lights.find((light) => light.role === "lamp") ?? lights.find((light) => light.role === "strip");
  const temp = sensors?.room?.temp ?? null;
  const window = sensors?.window ?? null;
  const door = sensors?.door ?? null;
  const lit = lights.filter((light) => light.on === true);
  const lampCard: RoomCard | null = lamp === undefined ? null : [lamp === chosen ? capital(lamp.name) : shortName(lamp.name), lightWords(lamp), lamp.on === true ? "next" : "soft"];
  const bigCard: RoomCard | null = ceiling === undefined ? null : [ceiling === chosen ? capital(ceiling.name) : "Big light", lightWords(ceiling), ceiling.on === true ? "next" : "soft"];
  const cards: RoomCard[] = [
    ...(temp === null ? [] : [[warmth(temp), degrees(temp), "next"] as RoomCard]),
    ...(window === null ? [] : [["Window", openWords(window), "field"] as RoomCard]),
    ...(lampCard === null ? [] : [lampCard]),
    ...(bigCard === null ? [] : [bigCard]),
    ...(door === null ? [] : [["Door", openWords(door), "media"] as RoomCard]),
  ];
  const said = [
    lights.length === 0 ? null : lit.length === 0 ? "The lights are off" : lit.length === 1 ? `${shortName(lit[0].name)}’s on` : `${lit.length} lights are on`,
    window === null || window.open === null || window.quiet ? null : `the window’s ${window.open ? "open" : "shut"}`,
  ].filter((part) => part !== null);
  const sub = said.length === 0 ? "" : `${said.join(" and ").replace(/^./, (letter) => letter.toUpperCase())}.`;
  const humidity = sensors?.room?.humidity ?? null;
  const ringed = (light: LightView | undefined, card: RoomCard | null) => (card === null || (picked !== allLights && light !== chosen) ? null : cards.indexOf(card));
  const draw = { kind: "room", lamp: level(lamp), big: level(ceiling), open: window?.open === true, cards: cards.slice(0, cardsMost), ...(picked === undefined || lights.length === 0 ? {} : { picked: picked === null ? null : { lamp: ringed(lamp, lampCard), big: ringed(ceiling, bigCard) } }), ...(picture === null ? {} : { picture }) };
  const rows: [string, string][] = [...(humidity === null ? [] : [["Damp in the air", `${Math.round(humidity)}%`] as [string, string]]), ...(door === null ? [] : [["Door", openWords(door)] as [string, string]]), ...(lights.length < 2 ? [] : [["Lights on", `${lit.length} of ${lights.length}`] as [string, string]])];
  if (cards.length === 0) return emptyBody({ kick: "Your room", big: "Nothing heard yet", sub: "A light or a sensor board shows here once it answers.", tone: "field", draw });
  return bodyOf({ kick: "Your room", big: temp !== null ? degrees(temp) : lit.length === 0 ? "Lights off" : lit.length === 1 ? "1 light on" : `${lit.length} lights on`, sub, rows, tone: "field", draw });
}

export function myroomLook(parts: MyRoomParts): LookReader | undefined {
  const { lights, boards, picked, picture } = parts;
  if (lights === undefined && boards === undefined) return undefined;
  return async (ask) => {
    const page = (tabs: Parameters<typeof pageOf>[0]["tabs"]) => pageOf({ id: "myroom", title: "Your room", under: "", now: ask.now, guest: ask.guest, tabs });
    if (ask.guest) return page([]);
    const [seen, sensors, own] = await Promise.all([within(lights?.()), within(boards === undefined ? undefined : Promise.resolve().then(() => sensorsWallPage(boards(ask.now)))), within(picture?.())]);
    if (seen === null && sensors === null) return page([{ id: "myroom", name: "Right now", body: failedBody("your room") }]);
    return page([{ id: "myroom", name: "Right now", body: roomBody(seen ?? [], sensors, picked?.(), own) }]);
  };
}
