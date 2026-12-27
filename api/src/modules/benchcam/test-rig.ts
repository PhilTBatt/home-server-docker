import type { Circuit } from "../circuits/model.js";
import type { Guide } from "../guides/guides.js";
import { createWalk, type Walk } from "../guides/walk.js";
import { createCameraDesk, type CameraDesk } from "./desk.js";
import { createLookCount, type LookCount } from "./looks.js";
import type { LookAnswer, LookPiece, SeenPost, SeenReply, StepVerdict } from "./types.js";
import { createWalkLink } from "./walk-link.js";

export const benchCircuit: Circuit = {
  v: 1,
  board: "half",
  parts: [
    { id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 },
    { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 470 },
    { id: "led1", kind: "led", at: ["b9", "b12"], colour: "red" },
  ],
  wires: [
    { id: "w1", from: "tp5", to: "e5", colour: "red" },
    { id: "w2", from: "c12", to: "tn12", colour: "blue" },
    { id: "w3", from: "f20", to: "f24", colour: "green" },
  ],
  code: "print('kept to himself')",
};

export const benchGuide: Guide = {
  id: "circuit-0123abcd",
  title: "A bench build",
  names: [],
  starter: null,
  circuit: benchCircuit,
  steps: [
    { id: "r1", short: "Resistor", say: "The resistor goes in a5 and a9, either way round.", done: "Both legs are in.", part: "r1" },
    { id: "led1", short: "Red LED", say: "The red LED goes in b9 and b12, long leg in b9.", done: "Long leg by the resistor.", part: "led1" },
    { id: "w1", short: "Red: resistor", say: "Red wire from tp5 to e5.", done: "The resistor has plus.", wire: "w1" },
    { id: "w2", short: "Blue: LED", say: "Blue wire from c12 to tn12.", done: "The LED has minus.", wire: "w2" },
    { id: "w3", short: "Green: f20", say: "Green wire from f20 to f24.", done: "Both ends are in.", wire: "w3" },
    { id: "check", short: "Meter check", say: "Before any power, put the meter on its beep setting.", done: "No beep from plus to minus.", kind: "check" },
    { id: "look", short: "Look it over", say: "Still no power. Look over the whole board against the drawing.", done: "It matches the drawing.", kind: "look" },
    { id: "power", short: "Battery in", say: "Now clip the battery on.", done: "The LED's lit.", kind: "power" },
  ],
};

export const nothingWrong: LookAnswer = { sure: "high", board: "seen", verdict: "right", findings: [], danger: null, thing: null, piece: null };

export type Rig = {
  walk: Walk;
  desk: CameraDesk;
  count: LookCount;
  finished: string[];
  at(): number;
  pass(ms: number): void;
  open(owner?: string): string;
  see(more?: Partial<Omit<SeenPost, "session">>): SeenReply;
  judge(verdict: StepVerdict): SeenReply;
  tap(what: NonNullable<SeenPost["tapped"]>["what"]): SeenReply;
  heard(): string[];
  jarvisLooks(): void;
};

export function benchRig(options: { looksOn?: boolean; build?: boolean; most?: number; pieceSays?: (answer: LookAnswer, piece: LookPiece) => string } = {}): Rig {
  let time = Date.UTC(2027, 0, 5, 12);
  let session = "";
  let last = 0;
  const finished: string[] = [];
  const walk = createWalk({ now: () => time, finished: (guide) => void finished.push(guide.id) });
  const count = createLookCount(options.most);
  const desk = createCameraDesk({ link: createWalkLink(walk), looksOn: options.looksOn === true, count, now: () => time, pieceSays: options.pieceSays });
  if (options.build !== false) walk.beginGuide(benchGuide);
  const see: Rig["see"] = (more = {}) => {
    const reply = desk.seen({ session, camera: "on", trouble: null, board: "half", rails: null, verdict: null, tapped: null, answer: null, ...more }, time);
    if (reply === null) throw new Error("the session has ended");
    return reply;
  };
  const key = () => walk.open()?.key ?? 0;
  return {
    walk,
    desk,
    count,
    finished,
    at: () => time,
    pass(ms) {
      time += ms;
    },
    open(owner = "phone") {
      const started = desk.start("board", owner, false, time);
      if ("refused" in started) throw new Error("another phone has it");
      session = started.session;
      return session;
    },
    see,
    judge: (verdict) => see({ verdict: { key: key(), verdict } }),
    tap: (what) => see({ tapped: { key: key(), what } }),
    heard() {
      const { last: now, lines } = desk.lines(last, false, time);
      last = Math.max(last, now);
      return lines.map((line) => line.say);
    },
    jarvisLooks: () => void desk.takeLook(time),
  };
}
