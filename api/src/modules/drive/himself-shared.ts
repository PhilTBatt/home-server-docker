import { cutWhole, unseenCharacters } from "../../unseen.js";

export const selfId = "jarvis";
export const selfName = "Jarvis";
export const goals = ["look", "find", "back", "forward"] as const;
export type Goal = (typeof goals)[number];
export const ways = ["forward", "back", "left", "right", "stay"] as const;
export type Way = (typeof ways)[number];
export const muches = ["little", "some"] as const;
export type Much = (typeof muches)[number];
export type Phase = "looking" | "thinking" | "saying" | "moving";
export const hisEnds = ["found", "done", "not-sure", "asked", "failed", "slow", "lost", "guests", "locked", "bedtime"] as const;
export type HisEnd = (typeof hisEnds)[number];
export type EndWhy = HisEnd | "taken" | "stopped" | "moves" | "pictures" | "day" | "time" | "same" | "no-robot" | "no-picture" | "tipped" | "low" | "close" | "busy";
export type NoWhy = EndWhy | "off" | "recording" | "over" | "no-sign";
export type ShortWhy = "near" | "held" | "old-picture" | "changed" | "no-sensor" | "no-room-behind";
export type Plan = { way: Way; much: Much; does: string; say: string; saw: string };
export type Left = { pictures: number; moves: number; seconds: number };
export type HimselfTold = {
  v: 1;
  n: number;
  on: boolean;
  go: string | null;
  goal: Goal | null;
  asked: string | null;
  phase: Phase | null;
  plan: Plan | null;
  picture: number | null;
  left: Left;
  day: { used: number; most: number };
  cost: { eachUsd: number; goUsd: number; dayUsd: number };
  ended: { why: EndWhy; say: string; agoMs: number } | null;
};
export type LastMove = { does: string; did: "all" | "some" | "none"; why: ShortWhy | null };
export type Home = { way: "ahead" | "left" | "right" | "behind"; degrees: number; mm: number };
export type ForHim = { v: 1; go: string; picture: number; near: number | null; last: LastMove | null; home: Home | null; left: Left };
export type Moved = { v: 1; did: LastMove["did"]; why: ShortWhy | null; ms: number };

export const selfSpeed = { forward: 0.4, turn: 0.25 } as const;
export const selfMoves: Readonly<Record<Exclude<Way, "stay">, Readonly<Record<Much, number>>>> = {
  forward: { little: 800, some: 1800 },
  back: { little: 500, some: 900 },
  left: { little: 450, some: 900 },
  right: { little: 450, some: 900 },
};
export const selfTimes = {
  moveMostMs: 1800,
  beginMostMs: 1500,
  sightMostMs: 1000,
  decideMostMs: 12_000,
  signMs: 700,
  settleMs: 300,
  sensorMostMs: 1000,
  signalMostMs: 450,
  lateMostMs: 3000,
  wheelsMostMs: 150,
  robotQuietMs: 600,
  robotWaitMs: 2000,
  lookWaitMs: 4000,
  silentMostMs: 30_000,
  goMostMs: 180_000,
  endedKeptMs: 20_000,
  handOldMs: 1500,
} as const;
export const selfLimits = { startMm: 350, stopMm: 250, aheadDegrees: 20, moves: 10, pictures: 12, picturesADay: 60, sameMost: 3, hands: 32, touch: 0.15, asked: 80, words: 120 } as const;
export const pictureUsd = 0.013;

export const endWords: Readonly<Record<EndWhy, string>> = {
  found: "Found it.",
  done: "That's done.",
  "not-sure": "I'm not sure enough to go on, so I've stopped.",
  asked: "Stopped.",
  failed: "I couldn't make sense of what I was seeing, so I've stopped.",
  slow: "The signal's too slow for me to drive safely, so I've stopped.",
  lost: "Jarvis went quiet, so the robot's stopped.",
  guests: "There are guests here, so I've stopped and I'm not looking.",
  locked: "The hub's locked down, so I've stopped.",
  bedtime: "It's bedtime, so I've stopped.",
  taken: "You've got the controls, so I've stopped.",
  stopped: "Drive mode's off, so I've stopped.",
  moves: "That's as many moves as I get in one go, so I've stopped.",
  pictures: "That's as many pictures as I get in one go, so I've stopped.",
  day: "That's all the pictures I get for today, so I've stopped.",
  time: "That's as long as I get in one go, so I've stopped.",
  same: "I keep seeing the same thing, so I've given up.",
  "no-robot": "I can't hear the robot, so I've stopped.",
  "no-picture": "I can't get a clear picture from its camera, so I've stopped.",
  tipped: "The robot's tipped up, so I've stopped.",
  low: "The robot's battery is low, so I've stopped.",
  close: "There's something close in front every time I try, so I've stopped.",
  busy: "Something keeps moving in front of me, so I've stopped.",
};
export const noWords: Readonly<Record<"off" | "recording" | "over" | "taken" | "no-sign", string>> = {
  off: "Drive mode's off, so there's nothing for me to drive.",
  recording: "Record's on, and none of the pictures I look at are kept. Turn Record off first.",
  over: "That go's over.",
  "no-sign": "The robot's camera page is an old one that can't show I'm looking. Reload it on the robot's phone, then ask me again.",
  taken: "Somebody's got the controls, or the menu's open, so I've stayed where I am.",
};

const doesWords: Readonly<Record<Way, Readonly<Record<Much, string>>>> = {
  forward: { little: "forward a little", some: "forward" },
  back: { little: "back a little", some: "back" },
  left: { little: "left a little", some: "left" },
  right: { little: "right a little", some: "right" },
  stay: { little: "stay here", some: "stay here" },
};

export const doesOf = (way: Way, much: Much): string => doesWords[way][much];

export function plainWords(value: unknown, most: number): string | null {
  return typeof value === "string" && value.length <= 4000 ? cutWhole(value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), most).trim() : null;
}

type Keys<Key extends string> = Record<Key, unknown>;
function only<Key extends string>(value: unknown, ...names: Key[]): value is Keys<Key> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).sort().join(",") === [...names].sort().join(",");
}
const among = <One extends string>(value: unknown, list: readonly One[]): value is One => typeof value === "string" && (list as readonly string[]).includes(value);
const goPattern = /^[0-9a-f]{8}$/;
const goWord = (value: unknown): value is string => typeof value === "string" && goPattern.test(value);
const count = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 2 ** 31;

export type GoAsk = { goal: Goal; words: string };
export type PlanAsk = { go: string; picture: number; way: Way; much: Much; say: string; saw: string };

export function readGo(value: unknown): GoAsk | null {
  if (!only(value, "goal", "words") || !among(value.goal, goals)) return null;
  const words = plainWords(value.words, selfLimits.asked);
  return words === null || words === "" ? null : { goal: value.goal, words };
}

export function readGoId(value: unknown): string | null {
  return only(value, "go") && goWord(value.go) ? value.go : null;
}

export function readPlan(value: unknown): PlanAsk | null {
  if (!only(value, "go", "picture", "way", "much", "say", "saw") || !goWord(value.go) || !count(value.picture) || !among(value.way, ways) || !among(value.much, muches)) return null;
  const say = plainWords(value.say, selfLimits.words);
  const saw = plainWords(value.saw, selfLimits.words);
  return say === null || saw === null ? null : { go: value.go, picture: value.picture, way: value.way, much: value.much, say, saw };
}

export function readMove(value: unknown): { go: string; picture: number } | null {
  return only(value, "go", "picture") && goWord(value.go) && count(value.picture) ? { go: value.go, picture: value.picture } : null;
}

export function readEnd(value: unknown): { why: HisEnd; say: string } | null {
  if (!only(value, "why", "say") || !among(value.why, hisEnds)) return null;
  const say = plainWords(value.say, selfLimits.words);
  return say === null ? null : { why: value.why, say };
}
