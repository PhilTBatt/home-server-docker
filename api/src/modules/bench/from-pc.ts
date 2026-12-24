import { guestTitle } from "../guides/routes.js";
import type { WalkSource, WalkStep } from "../guides/walk.js";
import { kindNames, type Build, type Kind, type Part, type PlugKind } from "../pc/model.js";
import { missingOf, partsOf, shapesOnly, type PcTotal } from "../wall/pc.js";
import type { Adapted } from "./from-walk.js";
import { capital, cut, valueMost, type BenchJoin, type Fact } from "./types.js";

export const plugNames: Readonly<Record<PlugKind, string>> = { atx24: "24-pin", eps: "CPU power", pcie: "graphics power", "sata-power": "drive power", "sata-data": "drive data", "cpu-fan": "CPU fan", fan: "case fan", "front-panel": "power button", monitor: "monitor" };
const plugColours: Readonly<Record<PlugKind, string>> = { atx24: "orange", eps: "yellow", pcie: "red", "sata-power": "purple", "sata-data": "red", "cpu-fan": "blue", fan: "blue", "front-panel": "green", monitor: "white" };

function ofKind(build: Build, kind: Kind): Part[] {
  return build.parts.filter((part) => part.kind === kind);
}

export function pcSteps(build: Build): WalkStep[] {
  const ids = (kind: Kind) => ofKind(build, kind).map((part) => part.id);
  const joins = (...kinds: PlugKind[]) => build.plugs.filter((plug) => kinds.includes(plug.kind)).map((plug) => plug.id);
  const cpu = build.parts.find((part): part is Extract<Part, { kind: "cpu" }> => part.kind === "cpu");
  const drives = build.parts.filter((part): part is Extract<Part, { kind: "storage" }> => part.kind === "storage");
  const m2 = drives.filter((part) => part.facts.form === "m2").map((part) => part.id);
  const others = drives.filter((part) => part.facts.form !== "m2").map((part) => part.id);
  const board = ids("board");
  const cooler = ids("cooler");
  const boxed = cooler.length === 0 && cpu?.facts.cooler === true;
  const card = ids("gpu");
  const steps: WalkStep[] = [];
  const add = (id: string, short: string, say: string, done: string, parts: string[] = [], cables: string[] = []) => void steps.push({ id, short, say, done, parts, joins: cables });

  add("table", "Clear a table", "Clear a table, off the carpet. Put the motherboard on its box. Touch bare metal or wear a wrist strap before you handle any part.", "Nothing is plugged in, and the board is on its box.", board);
  if (cpu !== undefined) add("cpu", "CPU", "Lift the socket's lever, line up the CPU's triangle with the socket's mark, lower it straight in and close the lever. Hold it by its edges and never force it.", "It dropped in without a push and sits flat.", [cpu.id]);
  if (cooler.length > 0 || boxed) add("cooler", "Cooler", `${boxed ? "The cooler in the CPU's box. " : ""}Add paste only if it has none on it. Tighten the screws a little at a time in a cross pattern, then plug its fan into CPU_FAN.`, "It doesn't move, and its fan is on CPU_FAN.", cooler, joins("cpu-fan"));
  if (ids("memory").length > 0) add("memory", "Memory", "Open the clips, line up the notch, and press each stick straight down until the clips close by themselves. The board's manual says which slots to use first.", "Every clip has closed.", ids("memory"));
  if (m2.length > 0) add("m2", "M.2 drive", "Slide the drive into its M.2 slot at an angle, press it flat and put its screw in. The manual says if that slot turns off a SATA port.", "It lies flat under its screw.", m2);
  if (ids("case").length > 0) add("case", "Case", "Put standoffs in the case only where the board has holes, and take out any that don't line up. Then the board's I/O shield, minding its sharp edges.", "One standoff for each hole in the board, and no more.", ids("case"));
  if (board.length > 0 && ids("case").length > 0) add("board", "Board in", "Lower the board on to the standoffs without dragging it across them, its sockets through the I/O shield, and screw it down.", "Every screw is in and none is forced.", board);
  if (ids("psu").length > 0) {
    add("psu", "Power supply", "Fit the power supply with its fan towards a vent. Never open one: it holds a charge after it's unplugged.", "It's screwed in, switched off and not plugged into the wall.", ids("psu"));
    add("power", "Power cables", "Plug in the 24-pin and the CPU power cable. Use only the cables that came with this power supply, even where another one fits.", "Both are clicked fully in.", [], joins("atx24", "eps"));
  }
  if (others.length > 0) add("drives", "Drives", "Put the drives in their bays. Each one takes a SATA data cable to the board and a SATA power plug from the power supply.", "Every drive has both of its cables.", others, joins("sata-data", "sata-power"));
  if (ids("fan").length > 0 || ids("case").length > 0) add("fans", "Fans and button", `${ids("fan").length > 0 ? "Case fans pull in at the front and push out at the back, each on a system fan header. " : ""}The case's power button lead goes on the pins the board's manual shows.`, "Every fan is on a header, and the button's lead is on its pins.", ids("fan"), joins("fan", "front-panel", ...(card.length === 0 ? (["monitor"] as const) : [])));
  if (card.length > 0) add("card", "Graphics card", "If it has been on, switch off at the wall and pull the cord first. Push the card straight down into the top slot until it clicks, screw it to the case, then plug in its power.", "The latch has locked, and the monitor goes into the card.", card, joins("pcie", "monitor"));
  const missing = missingOf(build);
  add("check", "Check it", "Before any power: the 24-pin and CPU power cables clicked in, the cooler's fan on CPU_FAN, the memory clips closed, and no loose screw in the case.", missing.length === 0 ? "You've looked at all four." : cut(`All four are right. Still missing: ${missing.join(", ")}.`, 140));
  if (missing.length === 0) add("on", "Switch on", "Never without the cooler fitted. Plug in the monitor and the cord, switch the power supply on, and press the button. The very first start can stay blank for some minutes.", "The BIOS shows the CPU, all the memory and every drive.");
  return steps;
}

export function pcSource(saved: { id: string; name: string; build: Build }): WalkSource {
  return { what: "pc", id: saved.id, title: saved.name, steps: pcSteps(saved.build) };
}

function haveWords(part: Part): string {
  return part.have === "need" ? "still to buy" : part.have === "bought" ? "yes, bought" : "yes, already yours";
}

function pounds(pence: number): string {
  return pence % 100 === 0 ? `£${pence / 100}` : `£${(pence / 100).toFixed(2)}`;
}

export function moneyFacts(total: PcTotal | null): Fact[] {
  if (total === null) return [];
  const facts: Fact[] = [];
  if (total.paidParts > 0) facts.push(["Spent", total.budget === null ? pounds(total.spent) : `${pounds(total.spent)} of ${pounds(total.budget)}`]);
  if (total.toBuy !== null && total.priced > 0) facts.push(["Left to buy", `${pounds(total.toBuy)}${total.unpriced > 0 ? `, ${total.unpriced} with no price` : ""}`]);
  return facts;
}

export function fromPc(saved: { id: string; name: string; build: Build }, at: number, guest: boolean, total: PcTotal | null = null): Adapted {
  const build = guest ? shapesOnly(saved.build) : saved.build;
  const counts = partsOf(saved.build);
  const missing = missingOf(saved.build);
  const nameOf = (id: string) => {
    const part = saved.build.parts.find((one) => one.id === (id.split(".")[0] ?? id));
    return part === undefined ? "the monitor" : `the ${kindNames[part.kind]}`;
  };
  const joins: BenchJoin[] = build.plugs.map((plug) => ({ id: plug.id, colour: plugColours[plug.kind], from: nameOf(plug.from), to: nameOf(plug.to), fromPin: null }));
  const steps = pcSteps(build);
  const notes: Fact[] = [...(missing.length > 0 ? [["Missing", cut(missing.join(", "), valueMost)] as Fact] : []), ...(guest ? [] : moneyFacts(total)), ...(!guest && counts.toBuy > 0 ? [["Still to buy", `${counts.toBuy} of ${counts.all}`] as Fact] : [])];
  return {
    what: "pc",
    id: saved.id,
    title: guest ? guestTitle : saved.name,
    draw: { by: "pc", build },
    parts: build.parts.map((part) => ({ id: part.id, name: capital(kindNames[part.kind]), facts: guest ? [] : [["It’s", cut(part.name, valueMost)], ["Got it", haveWords(part)]] })),
    joins,
    steps: steps.map((step, index) => {
      const lit = (step.parts ?? []).map((id) => build.parts.find((part) => part.id === id)).filter((part): part is Part => part !== undefined);
      const facts: Fact[] = guest ? [] : lit.slice(0, 1).flatMap((part): Fact[] => [["It’s", cut(part.name, valueMost)], ["Got it", haveWords(part)]]);
      const after = steps[index + 1];
      return { id: step.id, short: step.short, say: step.say, done: step.done, parts: [...(step.parts ?? [])], joins: [...(step.joins ?? [])], facts: after === undefined ? facts : [...facts, ["Next", after.short]] };
    }),
    at,
    flash: null,
    notes,
  };
}
