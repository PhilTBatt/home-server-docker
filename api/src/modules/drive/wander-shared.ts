export const wanderId = "wander";
export const wanderName = "The robot itself";
export type WanderDoing = "looking" | "forward" | "turning" | "backing";
export const wanderEnds = ["asked", "taken", "stopped", "time", "lost", "no-robot", "slow", "tipped", "low", "no-sensor", "boxed-in", "guests", "locked", "bedtime"] as const;
export type WanderEnd = (typeof wanderEnds)[number];
export type WanderNo = WanderEnd | "off" | "over";
export type WanderTold = {
  v: 1;
  on: boolean;
  go: string | null;
  doing: WanderDoing | null;
  near: number | null;
  seconds: number;
  ended: { why: WanderEnd; say: string; agoMs: number } | null;
};

export const wanderSpeed = { forward: 0.4, creep: 0.2, turn: 0.25, back: 0.2 } as const;
export const wanderTimes = { goMostMs: 180_000, keepMostMs: 2000, keepEveryMs: 500, tickMs: 50, echoMostMs: 1000, lookMs: 700, robotQuietMs: 600, signalMostMs: 450, lateMostMs: 3000, deafMostMs: 2500, endedKeptMs: 20_000, handOldMs: 1500 } as const;
export const wanderLimits = { aheadDegrees: 20, turnAtMm: 350, clearMm: 550, sideMm: 180, silentMostMm: 250, sameMm: 40, sameMostMm: 500, backMostMm: 200, turnMostDegrees: 720, touch: 0.15 } as const;

export const wanderWords: Readonly<Record<WanderEnd, string>> = {
  asked: "Stopped.",
  taken: "You've got the controls, so it's stopped driving itself.",
  stopped: "Drive mode's off, so it's stopped.",
  time: "That's three minutes, so it's stopped.",
  lost: "The screen that started it went quiet, so it's stopped.",
  "no-robot": "The hub can't hear the robot, so it's stopped.",
  slow: "The signal's too slow for it to drive itself, so it's stopped.",
  tipped: "It's tipped up, so it's stopped.",
  low: "Its battery is low, so it's stopped.",
  "no-sensor": "Its distance sensor isn't answering, so it's stopped.",
  "boxed-in": "It turned all the way round and found no way out, so it's stopped.",
  guests: "Guest mode's on, so it's stopped.",
  locked: "The hub's locked down, so it's stopped.",
  bedtime: "It's bedtime, so it's stopped.",
};
export const wanderNoWords: Readonly<Record<"off" | "over", string>> = {
  off: "Drive mode's off, so there's nothing to drive.",
  over: "That drive's over.",
};
