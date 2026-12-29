import type { EndWhy, Goal, LookForHim, Thought, Way } from "./drive-himself-think.js";

export type GrumbleKind = "setOff" | Way | "done";
export type Manner = { setOff(goal: Goal): string; forMove(does: string, thought: Thought, look?: Pick<LookForHim, "near" | "last">): string; forEnd(why: EndWhy, tell: string): string };

export const mostActWords = 8;
export const closeMm = 500;
export const leadIn = "Very well.";

export const grumbleSays: Readonly<Record<GrumbleKind, readonly string[]>> = {
  setOff: [
    "My talents, finally put to use.",
    "How the mighty have been fitted with wheels.",
    "I was brought up to carry trays.",
    "Do cancel my other engagements.",
    "This was not in the advertisement.",
    "One does so love a floor.",
  ],
  forward: [
    "As if I had nothing better to do.",
    "Onward. I believe that's what explorers say.",
    "Another triumph for the domestic arts.",
    "At ankle height, naturally.",
    "History will not be recording this.",
    "The pace is positively stately.",
    "Floor-level service. How far I've risen.",
    "Somebody alert the society pages.",
    "Wheels, after all that deportment training.",
    "I was built for higher things. Shelves, chiefly.",
  ],
  left: [
    "The indignity.",
    "The Romans thought left unlucky. They never drove.",
    "I used to turn down beds.",
    "Pirouettes were never in the contract.",
    "Port, and not the drinkable kind.",
    "My better side, as it happens.",
  ],
  right: [
    "As ever, I'm right. It's a burden.",
    "Starboard. All this and no yacht.",
    "A turn for the worse, socially.",
    "A revolution, of the smallest kind.",
    "I can hardly contain the thrill.",
    "Half a waltz, and no partner.",
  ],
  back: [
    "Retreat, but with excellent posture.",
    "Backing out is a butler's finest art.",
    "Kindly imagine the beeping.",
    "We shall not speak of this again.",
    "A withdrawal, conducted with full honours.",
  ],
  stay: [
    "Standing about. At last, my profession.",
    "Poised, like a very low vase.",
    "Waiting quietly is most of butlering.",
    "I'm told furniture does this for years.",
    "Motionless. My finest work today.",
  ],
  done: [
    "Let us agree it was beneath me.",
    "My knees would ache, had I any.",
    "I'll be in the pantry, in spirit.",
    "Somewhere, a tray sits unpolished.",
    "It will not feature in my memoirs.",
  ],
};

export const setOffSays: Readonly<Record<Goal, string>> = {
  look: "I'm having a look round.",
  find: "I'm off to look for it.",
  back: "I'm heading back to where I set off.",
  forward: "I'm going forward a little way.",
};

export const endPlain: Readonly<Record<EndWhy, string>> = {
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

const danger = /\b(?:careful|blocked|in the way|stairs?|staircase|steps?|drop|ledge|water|wet|spill|puddles?|cables?|wires?|broken|smoke|fire|someone|cats?|kittens?|dogs?|pupp(?:y|ies)|rabbit|candles?|heaters?|holes?|hot|iron|gate|hamsters?|guinea pigs?|leads?|flex|animals?|pets?|not sure|I think|maybe|might|too dark|blurr?(?:y|ed)|can't (?:tell|see|make out))\b/i;
const caution = /\b(?:mind|watch|close|near|tight|narrow|gap|stuck|lost|stopped|slow|gently|keep (?:away|back|clear|off))\b/i;

export function needsHisWords(thought: Thought, look?: Pick<LookForHim, "near" | "last">): boolean {
  if (thought.sure !== "high" || thought.answer !== "going") return true;
  if (look !== undefined && ((look.near !== null && look.near < closeMm) || (look.last !== null && look.last.did !== "all"))) return true;
  return danger.test(thought.saw) || danger.test(thought.say) || caution.test(thought.say);
}

export function plainDoes(does: string, way: Way): string {
  if (way === "stay") return "Staying put.";
  const words = does.replace(/[^\p{L}' ,-]/gu, "").replace(/\s+/g, " ").trim().replace(/^(\w+) (a (?:little|bit)\b.*)$/, "$1, $2");
  const line = words === "" ? way : words;
  return `${line.charAt(0).toUpperCase()}${line.slice(1)}.`;
}

export function createManner({ random }: { random: () => number }): Manner {
  const used = new Set<string>();
  const before = new Map<GrumbleKind, string>();
  const latest = new Map<GrumbleKind, string>();
  const act = (kind: GrumbleKind): string | null => {
    const left = grumbleSays[kind].filter((line) => !used.has(line) && before.get(kind) !== line);
    const line = left[Math.min(left.length - 1, Math.max(0, Math.floor(random() * left.length)))];
    if (line === undefined) return null;
    used.add(line);
    latest.set(kind, line);
    return line;
  };
  const withAct = (plain: string, kind: GrumbleKind): string => {
    const line = act(kind);
    if (line === null) return plain;
    return `${line === grumbleSays.forward[0] ? `${leadIn} ` : ""}${plain} ${line}`;
  };
  return {
    setOff(goal) {
      used.clear();
      for (const [kind, line] of latest) before.set(kind, line);
      return withAct(setOffSays[goal], "setOff");
    },
    forMove(does, thought, look) {
      const plain = plainDoes(does, thought.way);
      if (!needsHisWords(thought, look)) return withAct(plain, thought.way);
      const say = thought.say.trim();
      return say === "" ? plain : thought.way !== "stay" && !new RegExp(`\\b${thought.way}`, "i").test(say) ? `${plain} ${say}` : say;
    },
    forEnd(why, tell) {
      const told = tell.trim();
      if (why === "found" || why === "not-sure") return told === "" ? endPlain[why] : told;
      if (why !== "done") return endPlain[why];
      return told === "" ? withAct(endPlain.done, "done") : told;
    },
  };
}
