import { partNames, sizeOf, unmeasured, type Gadget, type PartId } from "./format.js";
import { programsFor } from "./layout.js";
import type { Lead } from "./made.js";
import { guessedOf } from "./ready.js";

export type Note = { id: string; say: string };

export const isRobot = (gadget: Pick<Gadget, "parts">): boolean => gadget.parts.includes("wheels");

export type Facts = { does: string; sits: string; needs: string };

export const tileNames: Readonly<Record<PartId, string>> = { ...partNames, wheels: "Wheels and motors", phone: "Phone" };

const underLid = "Four leads, and a dab of hot glue to hold it.";
const hole = (mm: number): string => `${/^(?:8|11)(?:\.|$)/.test(String(mm)) ? "an" : "a"} ${mm} mm hole`;
const dialHole = (gadget: Pick<Gadget, "sizes">, id: PartId): string => `Four leads and ${hole(sizeOf(gadget, id, "hole"))}. Its own nut holds it.`;

export function partFacts(gadget: Pick<Gadget, "sizes">, id: PartId): Facts {
  if (id === "keypad") return { does: "Sixteen keys on one flat sheet.", sits: "Stuck on top of the lid by its own backing.", needs: "Eight leads, and a slot in the lid for its ribbon." };
  if (id === "oled") return { does: "Shows a few words at a time.", sits: "Under the lid, behind a window.", needs: underLid };
  if (id === "dial") return { does: "Turn it, press it or hold it down.", sits: "Under the lid, with its shaft up through a round hole.", needs: dialHole(gadget, id) };
  if (id === "dialtwo") return { does: "A second one to turn, press or hold.", sits: "Under the lid, with its shaft up through a round hole.", needs: `${dialHole(gadget, id)} The first of its little switches has to be on.` };
  if (id === "air") return { does: "Tells how warm and how damp the air is.", sits: "Under the lid, behind a row of slots.", needs: underLid };
  if (id === "light") return { does: "Tells how bright the room is.", sits: "Under the lid, behind a round hole.", needs: underLid };
  if (id === "door") return { does: "Knows whether a door is open.", sits: "On the door itself. Only its two wires come in, through the side of the case.", needs: `Two wires, and ${hole(sizeOf(gadget, id, "cable"))} in the side.` };
  if (id === "wheels") return { does: "Drives it along and powers it.", sits: "The motors go in the sides, the two battery boxes inside.", needs: "Two small screws for each motor, and one for each wheel." };
  return { does: "The robot's eyes.", sits: "On its side in a holder on the lid, its back camera facing forwards.", needs: "Four M3 screws for the holder, and two cable ties or elastic bands." };
}

export function boardFacts(gadget: Pick<Gadget, "parts">): Facts {
  return {
    does: "The Pico runs the program and talks to the hub over Wi-Fi. The breadboard holds the wires with nothing soldered, so it can all be pulled apart again.",
    sits: isRobot(gadget) ? "In the middle of the body, with the Pico's USB socket to the robot's right." : "In the bottom, between the stops, with the Pico's USB socket at the gap.",
    needs: isRobot(gadget) ? "Nothing to hold it. Its lead comes out in a loop you can pull." : "Nothing to hold it. The gap in the side takes its USB lead.",
  };
}

const padParts = ["keypad", "dial", "dialtwo", "oled"];

export function kindFor(parts: readonly PartId[]): string {
  const programs = programsFor(parts);
  if (programs.includes("wheels")) return "Robot";
  if (programs.length > 0 && programs.every((one) => padParts.includes(one))) return "Shortcut pad";
  if (programs.length === 1 && programs[0] === "sensors") return "Room box";
  if (programs.length === 1 && programs[0] === "door") return "Door board";
  return "Test board";
}

export function fittedFor(parts: readonly PartId[]): string[] {
  const names: Readonly<Record<string, string>> = { sensors: "Room sensors" };
  return [...new Set(parts.filter((id) => id !== "phone").map((id) => (id === "wheels" ? "Wheels" : id === "air" || id === "light" ? (names.sensors as string) : partNames[id])))];
}

export function listed(words: readonly string[]): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function guessWords(gadget: Pick<Gadget, "parts" | "sizes">): string | null {
  const which = unmeasured(gadget);
  if (which.length === 0) return null;
  const count = which.reduce((sum, id) => sum + guessedOf(gadget, id), 0);
  return `${count} ${count === 1 ? "size is" : "sizes are"} still a guess: ${listed(which.map((id) => partNames[id].toLowerCase()))}. ${isRobot(gadget) ? "Motors, battery boxes and phones that look alike" : "Boards that look alike"} differ by a few millimetres, so measure yours before you print.`;
}

export type LeadNeed = { count: number; words: string };

export function leadNeeds(leads: readonly Pick<Lead, "part">[]): LeadNeed[] {
  const boards = leads.filter((one) => one.part !== "keypad" && one.part !== "door" && one.part !== "wheels");
  const ribbon = leads.filter((one) => one.part === "keypad");
  const names = [...new Set(boards.map((one) => partNames[one.part].toLowerCase()))];
  return [
    ...(boards.length === 0 ? [] : [{ count: boards.length, words: `leads with a socket at one end and a pin at the other, for the ${listed(names)}` }]),
    ...(ribbon.length === 0 ? [] : [{ count: ribbon.length, words: "leads with a pin at both ends, for the keypad's ribbon" }]),
  ];
}

export function robotNeeds(gadget: Pick<Gadget, "parts">): LeadNeed[] {
  if (!isRobot(gadget)) return [];
  return [
    { count: 1, words: "Pico with its pins on (a WH)" },
    { count: 1, words: "half-size breadboard" },
    { count: 2, words: "FS90R turning motors, each with its wheel and small screws" },
    { count: 1, words: "box for four AA cells with bare leads, for the motors only" },
    { count: 1, words: "box for three AA cells with a USB lead, for the Pico only" },
    { count: 7, words: "AA cells" },
    { count: 2, words: "lever connectors, one for each bare lead" },
    { count: 9, words: "jumper leads with a pin at both ends" },
    { count: gadget.parts.includes("phone") ? 6 : 2, words: "M3 screws, 10 mm long and no other length" },
    { count: 1, words: "small crosshead screwdriver" },
    { count: 1, words: "micro-USB lead that carries data, for putting the program on" },
    ...(gadget.parts.includes("phone") ? [{ count: 1, words: "spare phone, for its eyes" }, { count: 2, words: "cable ties or elastic bands, to hold the phone in" }] : []),
  ];
}

const robotOff = "the cells out of the motors' box and the lead out of the Pico";
const plusCheck = "Follow every wire on the plus rail with a finger: it reaches the red lead of the four-cell box and both motors' red leads, and nothing else. With a meter on its beep setting, the plus rail must not beep to the minus rail, or to the Pico's pins 36, 39 or 40.";

const robotWiring: readonly Note[] = [
  { id: "power", say: `Before any wire moves, power off. For this robot that always means ${robotOff}.` },
  { id: "motors", say: "The motors run from the box of four cells and never from the Pico. Nothing goes from the plus rail to the Pico. Only the minus side is shared, or the motors can't make sense of what the Pico says." },
  { id: "sides", say: "Left and right are the robot's own, looking the way it drives. The servo step whose orange lead goes in b1 is the left motor. The one that goes in b2 is the right motor. Put a bit of tape on the left one now." },
  { id: "drawn", say: "The drawing shows each motor as a small blue servo. Yours is an FS90R: its three leads go to the same places." },
  { id: "battery", say: "Do the step called Battery in with no cells in the box, whatever it says about power. Each bare lead goes in a lever connector with a jumper lead, and the jumper goes in the rail." },
  { id: "first", say: `Then stop, before the step called Plug it in. ${plusCheck}` },
];

export function programWords(gadget: Pick<Gadget, "parts">): string | null {
  return isRobot(gadget) ? "Untick Sweeping distance sensor, because this body has no place for one. With no sensor it can't see walls, so stopping is up to you." : null;
}

export function assemblyWords(gadget: Pick<Gadget, "parts">): string {
  if (!isRobot(gadget)) return "The breadboard sits between the stops in the bottom, with the Pico's USB socket at the gap. The lid presses on and clicks. A thumbnail in the notch on the right opens it again.";
  return `Power off first: ${robotOff}. Go down this list in order, and leave the lid${gadget.parts.includes("phone") ? " and the phone" : ""} off until it has passed its stop check.`;
}

export type LastStep = { title: string; notes: Note[] };

export function finalSteps(gadget: Pick<Gadget, "parts">): LastStep[] {
  if (!isRobot(gadget)) return [];
  const phone = gadget.parts.includes("phone");
  return [
    {
      title: "First go, with its wheels in the air",
      notes: [
        { id: "switch", say: "Once only: drive mode has to be on at the hub. That's DRIVE_MODE=on in api/.env, then docker compose up -d --wait api from ~/docker on the server. After that it's on your phone under Workshop, Drive mode." },
        { id: "prop", say: "Stand it on something so neither wheel touches anything. Then put the cells in both boxes, plug the small box's lead into the Pico and wait half a minute." },
        { id: "pull", say: "If anything goes wrong, now or later, pull the loop of the Pico's lead on the robot's right side." },
        { id: "ways", say: "Open Drive mode, tap Start and push up. The tops of both wheels should roll the way it drives. If both go backwards, power off and check that the two orange leads aren't swapped: left in b1, right in b2. If only one does, tap Menu, Two wheels, that wheel, then Turn it round." },
        { id: "turn", say: "Push right: the left wheel goes forwards and the right one goes back. If it's the other way about, the orange leads are swapped. Power off and swap them back before you turn any wheel round on the phone, and undo any you already have." },
        { id: "still", say: "Let go. If a wheel creeps, tap Menu, Two wheels, that wheel, then Nudge up or Nudge down until it stands still." },
        { id: "stops", say: "Now the check that matters. Hold the stick up and pull the loop, so the lead comes out of the Pico: both wheels must stop while you're still pushing. Put it back, wait half a minute, hold W and Space on a laptop's drive page and turn its Wi-Fi off: they must stop in under a second. If either fails, it doesn't go on the floor." },
      ],
    },
    {
      title: "Close it up",
      notes: [
        { id: "off", say: `Power off again: ${robotOff}.` },
        ...(phone ? [{ id: "holder", say: "Thread a cable tie or elastic band through each of the two slots in the phone's holder first, while you can reach under it. Then screw the holder on top of the lid with four M3 screws, its one low lip at the front and its two tall posts behind." }] : []),
        { id: "lid", say: "Put its wheels back in the air. Put the motors' cells in, plug the Pico's lead back in, and lay that lead in its two slots so a loop hangs outside. Then click the lid on, with the thumb notch in the wall on the robot's left." },
        ...(phone ? [
          { id: "camera", say: "Set the phone's camera up before it goes in, with the five steps in docs/drive-cameras.md: they end with Robot, then Get it ready, on the hub's camera page." },
          { id: "phone", say: "The phone goes in last, on its side with its back camera facing the way it drives, and the ties or bands hold it. It runs from its own battery, never from the robot's." },
        ] : []),
        { id: "again", say: "Before it goes down, hold the stick up and pull the loop with the lid on. Both wheels must stop." },
      ],
    },
    {
      title: "On the floor",
      notes: [
        { id: "slow", say: "Clear a metre all round, and keep it off tables and away from stairs. Tap Menu, then Slower until its top speed says 20%." },
        { id: "done", say: "When you've finished, tap Menu, Leave drive mode. Then pull the loop, lift the lid and take the motors' cells out. Closing the page isn't enough: drive mode stays on for a while." },
      ],
    },
  ];
}

export function printWords(gadget: Pick<Gadget, "parts">, plateNames: readonly string[]): { title: string; about: string; untried: string } {
  const several = plateNames.length > 1;
  if (isRobot(gadget)) return { title: "The body", about: `${several ? `${plateNames.length} prints: ${plateNames.join(", ")}.` : "One print."} The size is the body alone, without its wheels.`, untried: "These are sums. No robot body from here has been printed yet, and there's no small test piece, so count the first print as the test: try the motors, battery boxes and wheels in it before you wire anything into it. The tiny screw holes are meant to be tight, because the screws cut their own thread." };
  return { title: "The case", about: `A bottom and a lid that clicks on, ${several ? "each its own print, because they don't fit the bed together" : "side by side in one print"}. No screws and no supports.`, untried: "These are sums. No case from here has been printed yet, so try the lid's click with a first print before you trust it." };
}

export function wiringNotes(gadget: Pick<Gadget, "parts" | "first">): Note[] {
  if (isRobot(gadget)) return [...robotWiring];
  const onLid = gadget.parts.filter((id) => id !== "door").map((id) => partNames[id].toLowerCase());
  const [first, other] = gadget.first === "vcc" ? ["VCC", "GND"] : ["GND", "VCC"];
  return [
    ...(gadget.parts.includes("oled") ? [{ id: "first", say: `This is wired for a small screen whose first pin says ${first}. Read the letters on yours before any power goes in. If ${other} comes first, change it on the Build tab, under Small screen, or the power goes in backwards.` }] : []),
    ...(onLid.length === 0 ? [] : [{ id: "leads", say: `The steps show the ${listed(onLid)} pushed straight into the breadboard, but here the lid holds ${onLid.length === 1 ? "it" : "them"}. Run a lead from each pin to the hole shown instead.` }]),
    { id: "power", say: "The steps end with power. Stop before that one and do step 2 first, which puts the program on." },
  ];
}

export function notesFor(gadget: Pick<Gadget, "parts">): Note[] {
  const has = (id: PartId) => gadget.parts.includes(id);
  const notes: Note[] = [];
  if (isRobot(gadget)) {
    notes.push({ id: "skid", say: "The skid goes on before anything else goes in. Hold it under the back with its flat end up, and put two M3 screws down through the floor into it." });
    notes.push({ id: "motors", say: "Then one motor at a time, so their leads can't get mixed up. Pull its plug off its three leads, post the plug in through the hole in that side, and push the motor in from outside with its shaft at the end nearest the front, until its ears are flat on the wall. Two of its own small screws hold it." });
    notes.push({ id: "wheels", say: "Push each wheel on to its shaft and put the small screw in." });
    notes.push({ id: "boxes", say: "The four-cell box goes at the front by the motors, the breadboard in the middle with the Pico's USB socket to the robot's right, and the three-cell box at the back." });
    notes.push({ id: "join", say: "Join each motor's leads up as they were: brown to the minus rail, red to the plus rail, and orange to b1 for the left motor or b2 for the right." });
    notes.push({ id: "check", say: `You've moved wires, so check again before any power. ${plusCheck}` });
    notes.push({ id: "loop", say: "The Pico's lead goes out through one slot in the right side and back in through the other, so a loop of it hangs outside. Pulling that loop unplugs the Pico, and that's how you stop the robot in a hurry." });
    notes.push({ id: "clear", say: "Keep every wire clear of the wheels and their shafts, the loop too." });
    return notes;
  }
  const loose = (["oled", "air", "light"] as const).filter(has).map((id) => partNames[id].toLowerCase());
  if (loose.length > 0) notes.push({ id: "glue", say: `A dab of hot glue at the edge keeps the ${listed(loose)} in place. Keep it off the pins.` });
  if (has("keypad")) notes.push({ id: "keypad", say: "The keypad sticks to the top of the lid by its own backing. Feed its ribbon through the slot first." });
  if (has("dial")) notes.push({ id: "dial", say: "A dial is held by its own nut, on top of the lid." });
  if (has("dialtwo")) notes.push({ id: "dialtwo", say: "The second dial needs the first of its little switches on, so it answers at 0x31. Two at 0x30 would talk over each other." });
  if (has("air")) notes.push({ id: "air", say: "The Pico is warm and shares this box with the air sensor, so it may read a little high. The Room box's own case keeps them apart." });
  if (has("air") || has("light")) notes.push({ id: "motion", say: "Its program also reports movement, and with no motion sensor fitted it always says there's none." });
  return notes;
}
