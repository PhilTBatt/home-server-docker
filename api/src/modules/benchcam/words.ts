import { holeAt, orderNames, pinOrder, pinOrders, pinsAlong, stripOf, type Circuit, type Hole, type Kind, type Part, type Wire } from "../circuits/model.js";
import type { BenchAsk, BenchLine, Danger, Ended, LookAnswer, LookFailure, LookFinding, Pointed, SeeTrouble, StepNow, StepVerdict } from "./types.js";

export type Told = { say: string; kind: BenchLine["kind"]; wrong: string | null };
export type LookedAt = { ask: Exclude<BenchAsk, "point">; step: Pick<StepNow, "kind" | "mark" | "need" | "step"> | null; circuit: Circuit | null; past?: boolean };
type Marked = Pick<StepNow, "mark" | "need">;
type Unsure = Extract<StepVerdict, { kind: "unsure" }>["why"];
type Wrong = Extract<StepVerdict, { kind: "wrong" }>;

export const cameraOn = "The camera's on, so I'm watching.";
export const cameraOnNoBuild = "The camera's on. What are we building?";
export const thatsIt = "That's it.";
export const sayNext = "Say next step when you're ready.";
export const tickedWaiting = `${thatsIt} ${sayNext}`;
export const matchesDrawing = "That matches the drawing, as far as I can see.";
export const partlyMatches = "What I can see matches the drawing, but I can't see all of it.";
export const meterFirst = "Do the meter check before you power it.";
export const cantTell = "I can't tell from here.";
export const lookOff = "I can't take a closer look, that's switched off.";
export const lookToo = "I'll have a look at it too.";
export const lookBusy = "I'm already having a look. Give me a moment.";
export const lookDayFull = "I've used up today's closer looks. Check it against the drawing yourself for now.";
export const lookingCloser = "I can't quite tell. I'll take a closer look.";
export const askReplaced = "You asked me something else, so I've left that one.";
export const noFinger = "I can't see your finger on a hole. Put the tip right on it.";
export const noPointer = "Your phone didn't say where your finger is. Is Build with Jarvis still open on it?";
export const noPicture = "Your phone didn't send me a picture. Is Build with Jarvis still open on it?";
export const notFoundYet = "I haven't found the board yet. Tap the corner holes your phone asks for.";
export const cameraNotOn = "The bench camera isn't on. Open Build with Jarvis on your phone and tap Start.";
export const waitingNow = "I'll wait for you.";
export const carryingOn = "Right, carrying on.";
export const finishedBuild = "That's the last step done. It's going in the workshop log.";
export const seeIt = "Yes, I can see the board.";
export const nothingNew = "I can't see anything new in those holes yet.";
export const noStepOpen = "There's no build open to check it against.";
export const noDrawing = "There's no drawing for this step, so I've nothing to check it against.";
export const jointsLook = "I can't see anything wrong with the joints from here.";
export const movedPast = "You've moved on since you asked, so ask me again if you want it checked.";
export const somethingOff = "Something doesn't match the drawing, but I can't say what. Go over it against the drawing.";
export const noBoardInPicture = "I can't see the board in that picture. Point the phone at it and ask me again.";
export const unknownThing = "I can't tell what that is. Hold it closer, with something plain behind it.";
export const notYet = "That's not quite there yet. Check it against the picture on the TV.";
export const comeToBench = "Open Build with Jarvis on your phone and tap Start, and I'll watch.";
export const holdOn = "Say carry on when it's sorted.";
export const pieceAsks: Readonly<Partial<Record<BenchAsk, string>>> = {
  point: "I can't follow a finger on a printed model. Hold the piece up on its own and ask: where does this go?",
  see: "The camera's on. I only look properly when you ask, so say is that right once the step's done.",
};
export const sortedNow = `Right. ${sayNext}`;
export const powerOff = "Stop, power off for now.";
export const tapNext = "Tap Done when you're ready.";
export const tapOn = "Tap Carry on when it's sorted.";
export const joinedUp = "That looks like it's in one of the holes joined to the right one, so that's fine.";

export const rails: Readonly<Record<string, string>> = { tp: "the bottom plus rail", tn: "the bottom minus rail", bp: "the top plus rail", bn: "the top minus rail" };
export const railPlaces: Readonly<Record<string, string>> = { tp: "the very bottom row", tn: "the second row from the bottom", bp: "the second row from the top", bn: "the very top row" };
const rowOrder: readonly string[] = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
const small: readonly string[] = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

export const troubles: Readonly<Record<SeeTrouble, string>> = {
  dark: "It's too dark for me to see. Put a light on, or the phone's torch.",
  glare: "There's a bright reflection on the board. Tilt the phone, or move the light.",
  blurred: "The picture's blurred. Give the phone a second to focus, or wipe its lens.",
  far: "I'm too far away to count the holes. Bring the phone closer.",
  near: "I'm too close to see the whole board. Lift the phone up a bit.",
  hand: "I can't see it, your hand's in the way. Move it and I'll look again.",
  moved: "The board's moved. Leave it still while I find it again.",
  "no-board": "I can't see the board. Point the phone at it, or tap the corner holes again.",
};

const unsures: Readonly<Record<Exclude<Unsure, SeeTrouble>, string>> = {
  crossing: "The wires cross there, so I can't follow which is which.",
  "same-colour": "There's another wire that colour beside it, so I can't tell them apart.",
  covered: "Something's covering those holes, so I can't see them.",
  rail: "I can't tell which rail that one's in.",
  faint: "I can barely make that one out.",
  joined: joinedUp,
  shifted: "Something that was already in looks like it's moved, so I won't tick this one. Check nothing's come out.",
};

const dangers: Readonly<Record<Danger, readonly [string, string]>> = {
  "power-backwards": ["Stop, take the power off. Plus and minus look swapped.", "Stop, take the power off. Plus and minus might be swapped."],
  short: ["Stop, take the power off. Something's joining plus straight to minus.", "Stop, take the power off. Something might be joining plus straight to minus."],
  mains: ["Stop, leave that alone. That looks like a mains part, and we never wire mains.", "Stop, leave that alone. That might be a mains part, and we never wire mains."],
  hot: ["Stop, take the power off and don't touch it. Something looks burnt or too hot.", "Stop, take the power off and don't touch it. Something might be too hot."],
};

export const failures: Readonly<Record<LookFailure, string>> = {
  "claude-failed": "I couldn't get a closer look just then. Ask me again.",
  "bad-answer": "I looked, but couldn't make sense of it. Ask me again.",
  "too-slow": "That look took too long, so I've dropped it. Ask me again.",
  "no-jarvis": "Jarvis isn't there to take a closer look.",
  guest: "I don't look through the camera while guests are here.",
  locked: "The hub's locked down, so I've stopped looking.",
};

export const endings: Readonly<Record<Ended, string>> = {
  stopped: "The camera's off.",
  idle: "Nothing's happened for twenty minutes, so the camera's off.",
  quiet: "I've lost your phone, so the camera's off.",
  taken: "Another phone has the bench now.",
  guest: "Guest mode's on, so the camera's off.",
  locked: "The hub's locked down, so the camera's off.",
  none: "The bench camera isn't on.",
};

export const nouns: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "5 volt supply",
  resistor: "resistor",
  pot: "potentiometer",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "slide switch",
  diode: "diode",
  npn: "transistor",
  nmos: "MOSFET",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "light-sensing resistor",
  pico: "Pico",
  strip: "LED strip",
  imu: "tilt sensor",
  sht: "temperature sensor",
  lux: "light sensor",
  pir: "motion sensor",
  joystick: "joystick",
  keypad: "keypad",
  lcd: "LCD screen",
  servo: "servo",
  sonar: "distance sensor",
  reed: "door contact",
  beam: "beam pair",
  bme: "air sensor",
  veml: "light sensor",
  oled: "small screen",
  dial: "dial",
};

export function counted(count: number): string {
  return small[count] ?? String(count);
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function rowOf(hole: Hole): string {
  return hole.replace(/[0-9]+$/, "");
}

function columnOf(hole: Hole): string {
  return hole.replace(/^[a-z]+/, "");
}

function isRail(hole: Hole): boolean {
  return Object.hasOwn(rails, rowOf(hole));
}

export function placeWords(hole: Hole): string {
  return isRail(hole) ? (rails[rowOf(hole)] as string) : hole;
}

function inARow(holes: readonly Hole[]): boolean {
  const [row, column] = [rowOf(holes[0] as Hole), Number(columnOf(holes[0] as Hole))];
  return [1, -1].some((step) => holes.every((hole, index) => hole === `${row}${column + step * index}`));
}

export function holesWords(holes: readonly Hole[]): string {
  if (holes.length === 0) return "";
  if (holes.length > 4) return holes.length === 40 || inARow(holes) ? `${placeWords(holes[0] as Hole)} to ${placeWords(holes[holes.length - 1] as Hole)}` : "the holes in the drawing";
  const places = holes.map(placeWords);
  return places.length === 1 ? (places[0] as string) : `${places.slice(0, -1).join(", ")} and ${places[places.length - 1]}`;
}

export function rowWords(row: string): string {
  if (Object.hasOwn(rails, row)) return rails[row] as string;
  return /^[a-j]$/.test(row) ? `row ${row}` : `column ${row}`;
}

function tidy(value: number): string {
  return String(Number(value.toPrecision(3)));
}

export function valueWords(kind: Kind, value: number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (kind === "resistor" || kind === "pot") return value >= 1e6 ? `${tidy(value / 1e6)} megohm` : value >= 1e3 ? `${tidy(value / 1e3)} kilohm` : `${tidy(value)} ohm`;
  if (kind === "capacitor") return value >= 1e-6 ? `${tidy(value * 1e6)} microfarad` : value >= 1e-9 ? `${tidy(value * 1e9)} nanofarad` : `${tidy(value * 1e12)} picofarad`;
  return kind === "battery" ? `${tidy(value)} volt` : "";
}

export function thingWords(thing: { kind: Kind; value?: number | null; colour?: string | null }): string {
  const value = valueWords(thing.kind, thing.value);
  const colour = thing.kind === "led" && thing.colour ? thing.colour : "";
  return [value, colour, nouns[thing.kind]].filter((word) => word !== "").join(" ");
}

export function an(words: string): string {
  return `${/^([aeio]|LED|8|11(\D|$)|18(\D|$))/.test(words) ? "an" : "a"} ${words}`;
}

export function partWords(circuit: Circuit | null, id: string): string {
  const part = circuit?.parts.find((one) => one.id === id);
  if (part === undefined) return "that part";
  const words = thingWords(part);
  const alike = (circuit as Circuit).parts.filter((one) => thingWords(one) === words).length;
  return alike > 1 ? `the ${words} at ${placeWords(pinsAlong(part)[0] as Hole)}` : `the ${words}`;
}

export function wireWords(circuit: Circuit | null, id: string): string {
  const wire = circuit?.wires.find((one) => one.id === id);
  if (wire === undefined) return "that wire";
  const alike = (circuit as Circuit).wires.filter((one) => one.colour === wire.colour).length;
  return alike > 1 ? `the ${wire.colour} wire from ${placeWords(wire.from)} to ${placeWords(wire.to)}` : `the ${wire.colour} wire`;
}

const eitherWay: readonly Kind[] = ["resistor", "button", "ldr", "reed", "pot", "switch"];
const firstLeads: Readonly<Partial<Record<Kind, string>>> = { pico: "Pin 1", keypad: "Its row 1 lead", lcd: "Its number 1 lead", strip: "Its 5 volt lead", beam: "The sender's red lead", servo: "Its brown lead", battery: "Its red lead", supply: "Its red lead", motor: "Its red lead" };

function facing(at: readonly Hole[]): string {
  return Number(columnOf(at[0] as Hole)) < Number(columnOf(at[1] as Hole)) ? "the bottom rails" : "the top rails";
}

export function wayRound(kind: Kind | null, at: readonly Hole[]): string {
  const first = at[0];
  const second = at[1];
  if (first === undefined || second === undefined) return "";
  if (kind === "led" || kind === "capacitor") return `The long leg goes in ${placeWords(first)}.`;
  if (kind === "diode") return `The end with the stripe goes in ${placeWords(second)}.`;
  if (kind === "buzzer") return `The leg marked plus goes in ${placeWords(first)}.`;
  if (kind === "npn") return `Its flat face goes towards ${facing(at)}.`;
  if (kind === "nmos") return `Its printed face goes towards ${facing(at)}.`;
  if (kind === null || eitherWay.includes(kind)) return "";
  const [names, holes] = [orderNames(kind, pinOrder({ kind, at })), pinsAlong({ kind, at })];
  if (pinOrders[kind] !== undefined) return `Read its four letters first: ${names[0]} goes in ${holes[0]} and ${names[1]} in ${holes[1]}.`;
  return `${firstLeads[kind] ?? `Its ${names[0]} pin`} goes in ${placeWords(first)}.`;
}

function holesOf(kind: Kind, at: readonly Hole[]): string {
  return holesWords(pinsAlong({ kind, at }));
}

export function briefStep(step: Pick<StepNow, "kind" | "mark" | "need" | "say">): string {
  const wire = step.mark?.wire ?? null;
  if (step.kind === "wire" && wire !== null) return `${capital(wire.colour)} wire: ${placeWords(wire.from)} to ${placeWords(wire.to)}.`;
  const holes = step.mark?.holes ?? [];
  if (step.kind !== "part" || step.need === null || holes.length === 0 || (holes.length > 4 && holes.length !== 40 && !inARow(holes))) return step.say;
  const kind = step.need.kind;
  if (kind === "npn" || kind === "nmos") return step.say;
  const known = Object.hasOwn(nouns, kind);
  const way = known ? wayRound(kind as Kind, holes) : "";
  return `${capital(step.need.name)}: ${known ? holesOf(kind as Kind, holes) : holesWords(holes)}.${way === "" ? "" : ` ${way}`}`;
}

export function openedWith(step: string): string {
  return `The camera's on. ${step}`;
}

export function tickedThen(step: string): string {
  return `${thatsIt} ${step}`;
}

export function stoppedAt(why: Ended, step: Pick<StepNow, "step" | "of"> | null): string {
  return step === null ? endings[why] : `${endings[why]} You're at step ${step.step} of ${step.of}: say carry on with the build when you want to.`;
}

export function wrongNote(step: number, wrong: string): string {
  return `Step ${step}: ${wrong.replace(/ Check it\.$/, "")}`;
}

export function outWords(name: string, hole: Hole | null, want: Hole | null): string {
  if (hole === null) return `${capital(name)} doesn't look like it's ${want === null ? "where the drawing has it" : `in ${placeWords(want)}, where the drawing has it`}. Check it.`;
  return `${capital(name)} looks like it's in ${placeWords(hole)}, and ${want === null ? "the drawing has it somewhere else" : `it wants ${placeWords(want)}`}. Check it.`;
}

function wayOf(step: Marked | null): string {
  const kind = step?.need !== null && step?.need !== undefined && Object.hasOwn(nouns, step.need.kind) ? (step.need.kind as Kind) : null;
  return step?.mark?.wire ? "" : wayRound(kind, step?.mark?.holes ?? []);
}

export function verdictWrong(verdict: Wrong, step: Marked | null): string {
  if (verdict.what === "way-round") {
    const way = wayOf(step);
    return `That looks the wrong way round.${way === "" ? " Turn it and try again." : ` ${way}`}`;
  }
  return outWords("that", verdict.hole, verdict.want);
}

export function stepThing(step: Marked | null): string {
  const wire = step?.mark?.wire ?? null;
  if (wire !== null) return `the ${wire.colour} wire`;
  return step?.need ? `the ${step.need.name.replace(/^the /i, "")}` : "that step";
}

export function stepMatches(step: Marked): string {
  return `${capital(stepThing(step))} matches the drawing, as far as I can see.`;
}

export function verdictLater(verdict: Wrong, step: Marked | null): string {
  const name = stepThing(step);
  return verdict.what === "way-round" ? `${capital(name)} looked the wrong way round.` : outWords(name, verdict.hole, verdict.want);
}

export function doItYourself(step: Marked | null): string {
  const wire = step?.mark?.wire ?? null;
  if (wire !== null) return `Check it goes from ${placeWords(wire.from)} to ${placeWords(wire.to)}, then say next step.`;
  const holes = step?.mark?.holes ?? [];
  return holes.length === 0 ? "Check it against the drawing, then say next step." : `Check it's in ${holesWords(holes)}, then say next step.`;
}

export function unsureWords(why: Unsure, step: Marked | null): string {
  if (why === "joined") return `${joinedUp} ${wayOf(step) === "" ? sayNext : "Check it's the right way round, then say next step."}`;
  return Object.hasOwn(troubles, why) ? troubles[why as SeeTrouble] : `${unsures[why as keyof typeof unsures]} ${doItYourself(step)}`;
}

export function cannotWords(text: string): string {
  if (Object.hasOwn(troubles, text)) return troubles[text as SeeTrouble];
  if (Object.hasOwn(unsures, text)) return unsures[text as keyof typeof unsures];
  return cantTell;
}

function otherEnd(hole: Hole, step: Marked): string {
  const wire = step.mark?.wire ?? null;
  if (wire === null) {
    const kind = step.need !== null && Object.hasOwn(nouns, step.need.kind) ? (step.need.kind as Kind) : null;
    const way = wayRound(kind, step.mark?.holes ?? []);
    return way === "" ? "" : ` ${way}`;
  }
  const end = stripOf(hole) === stripOf(wire.from) ? wire.to : wire.from;
  return ` The other end goes in ${placeWords(end)}.`;
}

function legHere(hole: Hole, step: Marked | null): string {
  const holes = step?.mark?.holes ?? [];
  if (step === null || step.mark?.wire || step.need === null || !Object.hasOwn(nouns, step.need.kind)) return "";
  const kind = step.need.kind as Kind;
  const way = wayRound(kind, holes);
  if (way === "" || (kind !== "led" && kind !== "capacitor")) return way === "" ? "" : ` ${way}`;
  return hole === holes[0] ? " The long leg goes there." : ` The short leg goes there, and the long leg goes in ${placeWords(holes[0] as Hole)}.`;
}

function sideways(from: Hole, to: Hole): string {
  const over = holeAt(to).x - holeAt(from).x;
  return over === 0 ? "" : `${counted(Math.abs(over))} to the ${over > 0 ? "right" : "left"}`;
}

function nearest(holes: readonly Hole[], to: Hole): Hole | null {
  const from = holeAt(to);
  const far = (hole: Hole) => Math.abs(holeAt(hole).x - from.x) + Math.abs(holeAt(hole).y - from.y);
  return holes.reduce<Hole | null>((best, hole) => (best === null || far(hole) < far(best) ? hole : best), null);
}

function towards(hole: Hole, want: Hole, is: string): string {
  if (isRail(want)) {
    const up = rowOrder.indexOf(rowOf(hole)) - rowOrder.indexOf(rowOf(want));
    const beside = isRail(hole) && Math.abs(up) === 1 ? `one ${up > 0 ? "up" : "down"}` : (railPlaces[rowOf(want)] as string);
    return `${is} ${isRail(hole) ? placeWords(hole) : `column ${columnOf(hole)}`}. You want ${placeWords(want)}, ${beside}.`;
  }
  const over = sideways(hole, want);
  if (isRail(hole)) return `${is} ${placeWords(hole)}. You want ${want}, in the main part of the board.`;
  const across = (rowOf(hole) <= "e") !== (rowOf(want) <= "e");
  if (across) return `${is} ${hole}, the wrong side of the middle gap. You want ${want}, across the gap${over === "" ? "" : ` and ${over}`}.`;
  return `${is} column ${columnOf(hole)}, you want column ${columnOf(want)}, ${over}.`;
}

export function pointedWords(pointed: Pointed, step: Marked | null): string {
  const wanted = step?.mark?.holes ?? [];
  const first = pointed.holes[0];
  const second = pointed.holes[1];
  if (first === undefined) return noFinger;
  const wants = (hole: Hole) => wanted.find((one) => stripOf(one) === stripOf(hole));
  if (second !== undefined) {
    if (stripOf(first) === stripOf(second) && wants(first) !== undefined) return `That's ${isRail(first) ? placeWords(first) : `column ${columnOf(first)}`}, and it's the one you want.${legHere(wants(first) as Hole, step)}`;
    return `It could be ${first} or ${second}: move your finger off a touch.`;
  }
  const is = pointed.sure ? "That's" : "I think that's";
  if (step === null || wanted.length === 0) return `${is} ${placeWords(first)}.`;
  if (wanted.includes(first)) return `${pointed.sure ? "Yes, that's" : "I think so, that looks like"} ${isRail(first) ? placeWords(first) : first}.${otherEnd(first, step)}`;
  const joined = wants(first);
  if (joined !== undefined) return isRail(first) ? `${pointed.sure ? "Yes, that's" : "I think so, that looks like"} ${placeWords(first)}, and any hole along it works.${legHere(joined, step)}` : `${is} the right column. The drawing uses ${joined}, and ${first} is joined to it, so either works.${legHere(joined, step)}`;
  return towards(first, nearest(wanted, first) as Hole, is);
}

function hedged(words: string, finding: Pick<LookFinding, "sure">): string {
  if (finding.sure !== "low") return words;
  return `I'm not sure, but ${/^I\b/.test(words) ? words : words.charAt(0).toLowerCase() + words.slice(1)}`;
}

function wireEnd(wire: Wire, hole: Hole): Hole {
  return nearest([wire.from, wire.to], hole) as Hole;
}

function partEnd(part: Part, hole: Hole): Hole {
  return nearest(part.at, hole) as Hole;
}

export function joinedAnyway(finding: LookFinding, circuit: Circuit | null): boolean {
  if (finding.kind !== "wrong-hole" || finding.hole === undefined || circuit === null) return false;
  const wire = circuit.wires.find((one) => one.id === finding.wire);
  const part = circuit.parts.find((one) => one.id === finding.part);
  const at = wire !== undefined ? [wire.from, wire.to] : (part?.at ?? []);
  return at.some((hole) => stripOf(hole) === stripOf(finding.hole as Hole));
}

export function findingWords(finding: LookFinding, circuit: Circuit | null): string {
  const wire = circuit?.wires.find((one) => one.id === finding.wire);
  const part = circuit?.parts.find((one) => one.id === finding.part);
  const at = finding.hole === undefined ? "" : placeWords(finding.hole);
  const name = finding.wire !== undefined ? wireWords(circuit, finding.wire) : finding.part !== undefined ? partWords(circuit, finding.part) : "that one";
  const words = {
    "missing-part": () => `I can't see ${name}.${part === undefined ? "" : ` It goes in ${holesOf(part.kind, part.at)}.`}`,
    "extra-part": () => `There's a part${at === "" ? "" : ` at ${at}`} that isn't in the drawing.`,
    "wrong-hole": () => outWords(name, finding.hole ?? null, finding.hole === undefined ? null : wire !== undefined ? wireEnd(wire, finding.hole) : part !== undefined ? partEnd(part, finding.hole) : null),
    "wrong-way-round": () => {
      const way = wayRound(part?.kind ?? null, part?.at ?? []);
      return `${capital(name)} looks the wrong way round.${way === "" ? "" : ` ${way}`}`;
    },
    "missing-wire": () => `I can't see ${wire === undefined ? name : `the ${wire.colour} wire from ${placeWords(wire.from)} to ${placeWords(wire.to)}`}.`,
    "extra-wire": () => `There's a wire${at === "" ? "" : ` at ${at}`} that isn't in the drawing.`,
    "wrong-value": () => `${capital(name)} doesn't look like the right one.${part?.value === undefined ? "" : ` It wants ${valueWords(part.kind, part.value)}: check it with the meter.`}`,
    "cant-see": () => `I can't see ${finding.row === undefined ? "all of it" : rowWords(finding.row)}, something's in the way.`,
    "dull-joint": () => `The joint at ${at === "" ? name : at} looks dull. Touch it again with the iron until it goes shiny.`,
    "bridged-joint": () => `The solder at ${at === "" ? name : at} has joined onto its neighbour. Draw it off with the iron before any power.`,
    "no-solder": () => `There's no solder on ${at === "" ? name : at} yet.`,
    "piece-missing": () => notYet,
    "piece-wrong": () => notYet,
    "piece-wrong-way": () => notYet,
    "piece-wrong-place": () => notYet,
    "piece-not-home": () => notYet,
  }[finding.kind]();
  return finding.kind === "cant-see" ? words : hedged(words, finding);
}

export function dangerWords(danger: Danger, sure: LookAnswer["sure"]): string {
  return dangers[danger][sure === "low" ? 1 : 0];
}

function knownThing(thing: LookAnswer["thing"]): thing is NonNullable<LookAnswer["thing"]> & { kind: Kind | "wire" } {
  return thing !== null && thing.kind !== "unknown";
}

function namedThing(thing: { kind: Kind | "wire"; value: number | null; colour: string | null }): string {
  if (thing.kind === "wire") return `${thing.colour === null ? "" : `${thing.colour} `}wire`;
  return thingWords({ ...thing, kind: thing.kind });
}

export function thingSeen(answer: LookAnswer): string {
  if (!knownThing(answer.thing)) return unknownThing;
  const words = namedThing(answer.thing);
  if (answer.sure === "low") return `It might be ${an(words)}, but I'm not sure.`;
  return `That looks like ${an(words)}.${answer.thing.kind === "resistor" ? " Check it with the meter, the stripes are easy to misread." : ""}`;
}

export function whereItGoes(answer: LookAnswer, circuit: Circuit | null, step: Marked | null): string {
  if (!knownThing(answer.thing)) return unknownThing;
  const thing = answer.thing;
  const looks = answer.sure === "low" ? `It might be ${an(namedThing(thing))}.` : `That looks like ${an(namedThing(thing))}.`;
  if (circuit === null) return `${looks} ${noStepOpen}`;
  if (thing.kind === "wire") {
    const own = step?.mark?.wire ?? null;
    if (own !== null && (thing.colour === null || own.colour === thing.colour)) return `${looks} It goes from ${placeWords(own.from)} to ${placeWords(own.to)}.`;
    if (thing.colour === null) return `${looks} I can't tell its colour, but any colour works: go by the holes.`;
    const same = circuit.wires.filter((wire) => wire.colour === thing.colour);
    if (same.length === 0) return `${looks} This build has no wire that colour, but any colour works: go by the holes.`;
    return same.length === 1 ? `${looks} It goes from ${placeWords((same[0] as Wire).from)} to ${placeWords((same[0] as Wire).to)}.` : `${looks} This build has ${counted(same.length)} that colour, so go by the step you're on.`;
  }
  const alike = circuit.parts.filter((part) => part.kind === thing.kind);
  if (alike.length === 0) return `${looks} This build doesn't use one.`;
  const exact = alike.filter((part) => (thing.value === null || part.value === undefined || part.value === thing.value) && (thing.colour === null || part.colour === undefined || part.colour === thing.colour));
  if (exact.length === 0) return `${looks} This build wants ${an(thingWords(alike[0] as Part))} instead.`;
  const own = exact.find((part) => part.id === step?.mark?.part) ?? (exact.length === 1 ? exact[0] : undefined);
  if (own === undefined) return `${looks} This build has ${counted(exact.length)}, so go by the step you're on.`;
  const way = wayRound(own.kind, own.at);
  return `${looks} It goes in ${holesOf(own.kind, own.at)}.${way === "" ? "" : ` ${way}`}`;
}

export function wrongsIn(answer: LookAnswer, circuit: Circuit | null): LookFinding[] {
  return answer.findings.filter((finding) => finding.kind !== "cant-see" && !joinedAnyway(finding, circuit)).sort((left, right) => sureOrder[left.sure] - sureOrder[right.sure]);
}

function moreThings(left: number): string {
  return `There ${left === 1 ? "is one more thing" : `are ${counted(left)} more things`} after that`;
}

function firstFew(findings: readonly LookFinding[], circuit: Circuit | null): string {
  const said = findings.slice(0, 2).map((finding) => findingWords(finding, circuit)).join(" ");
  const left = findings.length - 2;
  return left > 0 ? `${said} ${moreThings(left)}, so ask me again once those are done.` : said;
}

export function hiddenWords(blind: readonly LookFinding[]): string {
  const places = [...new Set(blind.map((finding) => (finding.row === undefined ? "all of it" : rowWords(finding.row))))];
  const named = places.length > 3 ? [...places.slice(0, 2), `${counted(places.length - 2)} other places`] : places;
  return `I can't see ${named.length < 2 ? named[0] : `${named.slice(0, -1).join(", ")} or ${named[named.length - 1]}`}, something's in the way.`;
}

export function notPowerYet(mistakes: readonly string[]): string {
  const left = mistakes.length - 2;
  return `Not the power yet: I haven't seen ${mistakes.length === 1 ? "this" : "these"} put right. ${mistakes.slice(0, 2).join(" ")}${left > 0 ? ` ${moreThings(left)}.` : ""} ${holdOn}`;
}

const thenNext = "then say next step.";
const thenOn = "then say carry on.";
const byVoice: readonly (readonly [string, string])[] = [
  [sayNext, tapNext],
  [holdOn, tapOn],
  [thenNext, "then tap Done."],
  [thenOn, "then tap Carry on."],
];

export function stillHeld(say: string): string {
  return say.includes(thenNext) ? say.replace(thenNext, thenOn) : `${say} ${holdOn}`;
}

export function byTouch(say: string): string {
  return byVoice.reduce((words, [spoken, tapped]) => words.split(spoken).join(tapped), say);
}

const sureOrder: Readonly<Record<LookFinding["sure"], number>> = { high: 0, medium: 1, low: 2 };
const beforePower: readonly StepNow["kind"][] = ["check", "look", "power"];

export function lookedWords(answer: LookAnswer, at: LookedAt): Told {
  const wrongs = wrongsIn(answer, at.circuit);
  const blind = answer.findings.filter((finding) => finding.kind === "cant-see");
  if (answer.danger !== null) {
    const stop = dangerWords(answer.danger, answer.sure);
    return { say: wrongs[0] === undefined ? stop : `${stop} ${findingWords(wrongs[0], at.circuit)}`, kind: "danger", wrong: stop };
  }
  if (at.ask === "part") return { say: thingSeen(answer), kind: "step", wrong: null };
  if (at.ask === "where") return { say: whereItGoes(answer, at.circuit, at.step), kind: "step", wrong: null };
  const gone = at.past === true && at.ask === "step" ? at.step : null;
  const back = gone === null ? "" : `Back on step ${gone.step}. `;
  if (wrongs.length > 0) return { say: `${back}${firstFew(wrongs, at.circuit)}`, kind: "wrong", wrong: wrongs[0]?.sure === "low" ? null : findingWords(wrongs[0] as LookFinding, at.circuit) };
  if (answer.verdict === "wrong" && answer.board !== "not-seen") return { say: `${back}${somethingOff}`, kind: "unsure", wrong: null };
  const right = answer.verdict === "right" && answer.sure !== "low" && answer.board !== "not-seen";
  if (gone !== null) {
    if (!right || blind.length > 0) return { say: `${back}I couldn't tell about ${stepThing(gone)}, so check that one against the drawing.`, kind: "unsure", wrong: null };
    return { say: `${back}${answer.board === "partly" ? `What I can see of ${stepThing(gone)} matches the drawing, but I can't see all of it.` : stepMatches(gone)}`, kind: "step", wrong: null };
  }
  if (answer.board === "not-seen") return { say: noBoardInPicture, kind: "unsure", wrong: null };
  if (at.circuit === null && at.ask !== "joint" && answer.verdict === "right") return { say: noDrawing, kind: "unsure", wrong: null };
  if (blind.length > 0) return { say: `${hiddenWords(blind)}${right && at.ask !== "joint" ? " The rest matches the drawing, as far as I can see." : " Clear it and ask me again."}`, kind: "unsure", wrong: null };
  if (!right) return { say: `${cantTell} ${doItYourself(at.step)}`, kind: "unsure", wrong: null };
  if (at.ask === "joint") return { say: jointsLook, kind: "step", wrong: null };
  const matches = answer.board === "partly" ? partlyMatches : matchesDrawing;
  const meter = at.ask === "board" || (at.step !== null && beforePower.includes(at.step.kind));
  return { say: meter ? `${matches} ${meterFirst}` : matches, kind: "step", wrong: null };
}

export function notPowered(powerStep: number): string {
  return `There's no power on it yet, so it won't do anything. That comes at step ${powerStep}.`;
}

export function lightWords(names: readonly string[], found: "lit" | "button" | "code" | "never"): string {
  const name = names.length === 1 ? (names[0] as string) : "the lights";
  const be = names.length === 1 ? "is" : "are";
  if (found === "lit") return `Going by the drawing, ${name} should be lit.`;
  if (found === "button") return `Going by the drawing, ${name} only ${names.length === 1 ? "comes" : "come"} on while you hold the button.`;
  if (found === "code") return `The Pico's program switches ${name} on, so check that's running first.`;
  return `Going by the drawing, ${name} ${be} off, even with the power on.`;
}

export function tryFirst(circuit: Circuit): string {
  const led = circuit.parts.find((part) => part.kind === "led");
  return led === undefined ? "Check the power reaches the board first." : `Check which way round ${partWords(circuit, led.id)} is first. ${wayRound("led", led.at)}`;
}
