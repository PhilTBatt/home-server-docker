import type { DrawerPart } from "../circuits/owned.js";
import { cleaned, matchWords, type Match } from "../circuits/owned.js";
import { gramsOf, isPrinted, motorJoints, parentJoint, type Joint, type Part, type PartKind, type Robot } from "./model.js";
import { jointName } from "./names.js";
import { fixed, motors, type FixedKind, type MotorId } from "./parts.js";
import { pinsOf } from "./pins.js";
import { partsList, wiringOf } from "./real.js";

export type PartGroup = { key: string; kind: PartKind; name: string; parts: Part[]; motor: null };
export type MotorGroup = { key: string; kind: MotorId; name: string; joints: Joint[]; motor: MotorId };
export type Group = PartGroup | MotorGroup;
export type Wire = { gp: number; what: string; note: string };
export type Buy = { count: number; what: string; note: string; group: Group | null; have: Have | null };
export type Have = { how: Match["how"]; words: string };
export type Drawer = readonly DrawerPart[] | null;

export const kindNames: Readonly<Record<PartKind, string>> = { plate: "Plate", beam: "Beam", foot: "Foot", wheel: "Wheel", ball: "Ball", weight: "Weight", model: "Library model", omni: "Omni wheel", pico: "Pico", battery: "Battery", tilt: "Tilt sensor", distance: "Distance sensor", touch: "Touch switch" };

type Bought = MotorId | FixedKind;
const wanted: Readonly<Record<Bought, { sure: RegExp; never?: RegExp; maybe?: RegExp; not?: RegExp }>> = {
  sg90: { sure: /\bsg-? ?90\b/, maybe: /\bservos?\b/, not: /\b(?:mg|fs)-? ?\d+/ },
  mg90s: { sure: /\bmg-? ?90s?\b/, maybe: /\bservos?\b/, not: /\b(?:sg|fs)-? ?\d+|\bmg-? ?9\d\d/ },
  fs90r: { sure: /\bfs-? ?90r\b/, maybe: /\bcontinuous\b.*\bservos?\b|\b360\b.*\bservos?\b|\bturning servos?\b/ },
  tt: { sure: /\btt\b.*\b(?:motors?|gearbox)\b/, never: /\bdrivers?\b/, maybe: /\bgear(?:ed|box)? ?motors?\b/ },
  pico: { sure: /\bpico\b/, never: /\b(?:case|holder|cover)s?\b|\bpico headers?\b|\bheader pins?\b/ },
  battery: { sure: /\b(?:4|four)\b.*\baa\b.*\b(?:holder|box|case|pack)\b/, maybe: /\baa\b|\bbattery (?:holder|box|pack)\b/, not: /\baaa\b/ },
  tilt: { sure: /\bmpu-? ?6050\b|\bgy-? ?521\b/, maybe: /\btilt sensors?\b|\baccelerometers?\b|\bgyro(?:scope)?s?\b/ },
  distance: { sure: /\bhc-? ?sr04\b/, maybe: /\bultra ?sonic\b|\bdistance sensors?\b/ },
  omni: { sure: /\bomni ?-?wheels?\b/, maybe: /\bmecanum\b/ },
  touch: { sure: /\b(?:micro|limit|touch) ?-?switch(?:es)?\b/, maybe: /\bswitch(?:es)?\b/ },
};

export const boughtName = (kind: Bought): string => (kind in motors ? motors[kind as MotorId].name : fixed[kind as FixedKind].name);

export function haveOf(kind: Bought, count: number, drawer: Drawer): Have | null {
  if (drawer === null) return null;
  const want = wanted[kind];
  const rank = { sure: 4, short: 3, guess: 2, out: 1, none: 0 };
  let best: Match = { how: "none" };
  for (const part of drawer) {
    const name = cleaned(part.name).toLowerCase();
    if (want.never?.test(name) === true) continue;
    const sure = want.sure.test(name);
    if (!sure && (want.maybe?.test(name) !== true || want.not?.test(name) === true)) continue;
    const how = sure ? (part.count <= 0 ? "out" : part.count < count ? "short" : "sure") : part.count <= 0 ? "none" : "guess";
    if (how !== "none" && rank[how] > rank[best.how]) best = { how, part };
  }
  return { how: best.how, words: best.how === "none" ? "Not in your parts drawer" : matchWords({ key: kind, kind: "servo", count, words: boughtName(kind) }, best) };
}

export const isBought = (group: Group): boolean => group.motor !== null || group.kind in fixed;
export const countOf = (group: Group): number => (group.motor === null ? group.parts.length : group.joints.length);
export const longest = (part: Part): number => Math.max(...part.size);

export function groupsIn(robot: Robot): Group[] {
  const made = new Map<string, PartGroup>();
  robot.parts.forEach((part, at) => {
    const motor = parentJoint(robot, part.id)?.motor ?? null;
    const key = at === 0 ? "body" : part.kind === "model" ? part.id : `${part.kind}:${[...part.size].sort((a, b) => b - a).join("x")}:${motor ?? ""}`;
    const known = made.get(key);
    if (known !== undefined) known.parts.push(part);
    else made.set(key, { key, kind: part.kind, name: at === 0 ? "Body" : kindNames[part.kind], parts: [part], motor: null });
  });
  const parts = [...made.values()].map((group) => {
    const alike = [...made.values()].filter((one) => one.name === group.name);
    const long = longest(group.parts[0] as Part);
    return alike.length < 2 || !isPrinted(group.kind) || alike.some((one) => one !== group && longest(one.parts[0] as Part) === long) ? group : { ...group, name: `${long} mm ${group.name.toLowerCase()}` };
  });
  const turning = new Map<MotorId, MotorGroup>();
  for (const joint of motorJoints(robot)) {
    const id = joint.motor as MotorId;
    const known = turning.get(id);
    if (known !== undefined) known.joints.push(joint);
    else turning.set(id, { key: `motor:${id}`, kind: id, name: id === "tt" ? "TT motor" : `${motors[id].name.split(" ")[0]} servo`, joints: [joint], motor: id });
  }
  return [...parts, ...turning.values()];
}

export const groupOf = (groups: readonly Group[], id: string): PartGroup | null => groups.find((one): one is PartGroup => one.motor === null && one.parts.some((part) => part.id === id)) ?? null;

export function pieces(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function toDo(robot: Robot, drawer: Drawer): { parts: number; print: number; get: number | null } {
  const groups = groupsIn(robot);
  const bought = groups.filter(isBought);
  const missing = bought.filter((group) => ["none", "out", "short"].includes(haveOf(group.kind as Bought, countOf(group), drawer)?.how ?? ""));
  return { parts: groups.length, print: groups.filter((group) => group.motor === null && isPrinted(group.kind)).length, get: drawer === null ? null : missing.length + (robot.parts.some((part) => part.kind === "pico") ? 0 : ["none", "out"].includes(haveOf("pico", 1, drawer)?.how ?? "") ? 1 : 0) };
}

const joined = (words: readonly (string | false | null)[]): string => words.filter(Boolean).join(", ");

export function buildWords(robot: Robot, drawer: Drawer): string {
  const { parts, print, get } = toDo(robot, drawer);
  return joined([pieces(parts, "part"), get !== null && get > 0 && `${get} to get`, print > 0 && `${print} to print`]);
}

export function realWords(robot: Robot, drawer: Drawer): string {
  const { print, get } = toDo(robot, drawer);
  return joined([print > 0 && `${print} to print`, get !== null && get > 0 && `${get} to get`]) || "What it takes to build";
}

export function useOf(robot: Robot, part: Part): string {
  if (robot.parts[0]?.id === part.id) return "Everything else hangs from it";
  if (part.kind === "pico") return "Runs its brain";
  if (part.kind === "battery") return "Powers the motors";
  if (part.kind === "tilt") return "Feels which way up it is";
  if (part.kind === "distance") return "Hears how far it is to whatever is ahead";
  if (part.kind === "touch") return "Feels whether it's touching the floor";
  const joint = parentJoint(robot, part.id);
  if (joint !== null && joint.motor !== null) return `${joint.kind === "servo" ? "Swings" : "Turns"} on a motor: ${jointName(robot, joint.id).toLowerCase()}`;
  if (joint?.kind === "rest") return "Rests on top";
  if (part.kind === "foot") return "Grips the floor";
  return joint?.kind === "hinge" ? "Hangs on a free hinge" : "Fixed on";
}

export function wiresOf(robot: Robot, id: string): { wires: Wire[]; short: string | null } {
  const plan = pinsOf(robot);
  const joint = robot.joints.find((one) => one.id === id && one.motor !== null) ?? parentJoint(robot, id);
  const motor = plan.motors.find((one) => one.joint.id === joint?.id);
  const sensor = plan.sensors.find((one) => one.part.id === id);
  if (motor === undefined && sensor === undefined) return { wires: [], short: null };
  const own = sensor === undefined ? `(${joint?.id}):` : `${id}:`;
  const plainOwn = `${joint?.id}:`;
  const wires = wiringOf(robot).pins.flatMap((pin) => (pin.what.includes(own) || pin.what.startsWith(plainOwn) ? [{ gp: pin.gp, what: pin.what.slice(pin.what.indexOf(": ") + 2), note: pin.note }] : []));
  return { wires, short: wires.length > 0 ? null : (plan.short.find((line) => new RegExp(`\\b${sensor === undefined ? joint?.id : id}\\b`).test(line)) ?? null) };
}

export const jointPin = (robot: Robot, id: string): string => (pinsOf(robot).motors.find((one) => one.joint.id === id)?.pins ?? []).map((gp) => `GP${gp}`).join(" and ") || "No pin left";

export const printedIn = (robot: Robot): PartGroup[] => groupsIn(robot).filter((group): group is PartGroup => group.motor === null && isPrinted(group.kind));

export const printWords = (group: PartGroup): string => {
  const part = group.parts[0] as Part;
  const grams = group.parts.map(gramsOf);
  const about = group.parts.some((one) => one.grams === null) ? "about " : "";
  const alike = grams.every((one) => one === grams[0]);
  return `${part.size.join(" × ")} mm, ${about}${alike ? grams[0] : Math.round(grams.reduce((sum, one) => sum + one, 0) * 10) / 10} g${group.parts.length === 1 ? "" : alike ? " each" : " in all"}`;
};

export function buysIn(robot: Robot, drawer: Drawer): Buy[] {
  const groups = groupsIn(robot);
  return partsList(robot).flatMap((line) => {
    if (line.what === "Printed parts") return [];
    const kind = (Object.keys(wanted) as Bought[]).find((one) => boughtName(one) === line.what) ?? null;
    const group = groups.find((one) => one.kind === kind) ?? null;
    return [{ ...line, note: kind !== null && kind in fixed && group !== null ? "" : line.note, group, have: kind === null ? null : haveOf(kind, line.count, drawer) }];
  });
}
