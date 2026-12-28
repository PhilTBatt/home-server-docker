import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { clausesOf, coreOf, flat } from "./loose-words.js";

export type Stopped = { robot: "stopped" | "none" | "failed"; door: "stopped" | "still" | "none" | "failed"; note: string | null };
export type StopMoving = (signal: AbortSignal) => Promise<Stopped>;

const doorStoppedSay = "I've stopped the door.";
const doorStillSay = "The door isn't moving.";
const doorNotStoppedSay = "I couldn't stop the door from here. Keep clear of it and use its own button.";
const doorNoneSay = "There's no door for me to stop.";
const robotStoppedSay = "The robot's stopped.";
const robotNotStoppedSay = "I couldn't tell the robot to stop. Keep clear of it.";
const robotNoneSay = "There's no robot for me to stop.";
const neitherStoppedSay = "I couldn't get through to the robot or the door. If one's moving, keep clear and use its own button.";
export const stopRoutes = { robot: "/drive/stop", door: "/door/stop" } as const;
const haltWaitMs = 4_000;

const robots = "robot|car|rover|buggy|motors?|wheels?";
const moving = "moving|closing|opening|shutting|driving|turning|going|coming|spinning|rolling|reversing|running";
const leads = "(?:(?:no|yes|oh|and|then|so|well|right|okay|ok|alright|look|hey|actually|just|now|quick|quickly|everything|everyone|somebody|someone|can somebody|can someone|will somebody|will someone|emergency|please|wait|whoa|woah|the|[a-z]+ing|for [a-z]+ sake|i said|can you|could you|will you|would you|you can|you have to|you have got to|you must|you need to|i need you to|i want you to|i told you to|i am telling you to) )*";
const movers = `(?:doors?|${robots}|thing|bot|machine|engine|gate|lot)`;
const things = "(?:the|that|this|those|these|my|your|our|all|any|every)";
const halt = new RegExp(`^${leads}(?:stop|halt|freeze)(?! (?!(?:${moving})\\b)[a-z]+ing\\b)(?! (?:at|by|in|off|with|on|over|what|people|us|me)\\b)(?! ${things} (?!(?:[a-z]+ ){0,3}${movers}\\b|(?:right )?now\\b|please\\b|there\\b|instant\\b|second\\b|minute\\b|(?:from )?(?:${moving})\\b))(?: |$)`);
const makeStop = new RegExp(`^(?:(?:right|okay|oh|no|just|please|quick|can you|will you|could you) )*(?:(?:make|get|have|tell|ask|i need|i want|need) (?:it|him|her|that|this|${things} ${movers}) (?:to )?stop(?: now)?|(?:${things} )?${movers} (?:just )?stop(?: (?:now|there|it))?|(?:it|that|this|${things} ${movers}) (?:needs|has|has got) to stop(?: now)?|(?:why )?(?:${things} |it )?(?:${movers} )?(?:will not|is not|can not|does not|will) (?:${things} ${movers} )?(?:stop|stopping)|(?:turn|shut|kill|cut) ${things} (?:${robots})(?: (?:off|down))?|(?:turn|shut) (?:off|down) ${things} (?:${robots})|(?:that is )?enough(?: now)?)$`);
const endsInStop = /^(?!(?:he|she|they|we|i|you|it|the bus|the train|this|that)\b).+ (?<!\b(?:to|not|never|bus|next|full|a|an|the|first|last|one|1|2|non|pit|tram|coach|truck|train|door|his|her|my|your|that|did|it|they|he|she|i|we|you|will|does|do|can|would|and|or|this|every|each|request|quick|short|tea|toilet|service|get off|whistle) )stop$/;
const otherWords = /^(?:(?:no|oh|wait|right|okay|just|please) )*(?:cut it out|pack it in|knock it off|give it a rest|leave it out|enough already|enough is enough|(?:that is )?enough of that|hold it(?: right)? there|keep it(?: right)? there|leave it(?: there| like that)?|that will do there|do not (?:close|open|move) it(?: yet)?|whoa|woah|abort|e stop|estop|hold it|brakes?|(?:kill|cut) (?:the )?(?:motors?|power|engine))(?: (?:whoa|woah|abort|hold it|brakes?|now))*$/;
const longest = 24;

const stopsIn = (words: string): boolean => (words.split(" ").length <= longest ? halt.test(words) || makeStop.test(words) || endsInStop.test(words) : /^(?:stop|halt)\b(?! (?:the|that|this|my) (?:music|song|film|print|timer))/.test(words));
const told = /^(?:he|she|they|it|i|we|you|there|when|if|what|who|how|never|do not|not)\b/;

export function haltIn(said: string): boolean {
  if (said.length < 60 && clausesOf(said).clauses.some((clause) => otherWords.test(clause.words))) return true;
  return /\b(?:stop|halt|freeze|enough|robot|rover|buggy|motors?)/i.test(said) && clausesOf(said).clauses.some((clause) => stopsIn(clause.words) || (!told.test(clause.words) && / (?:and|then) /.test(clause.words) && clause.words.split(/ (?:and|then) /).some(stopsIn)));
}

const bare = new RegExp(`^${leads}(?:stop|halt|freeze)(?: (?:it|him|her|(?:the|that|this) (?:thing|bot|machine|engine|gate|lot)|that|there|now|then|stop|right|moving|everything|please|immediately|at|once|for (?:now|a (?:bit|minute|second|moment|sec|while))|a (?:minute|second|moment|sec)|where you are|you(?: [a-z]+)? (?:thing|idiot|muppet|sod|plonker|wally)))*$|^(?:(?:right|okay|oh|no|just|please) )*make (?:it|that|this) stop(?: now)?$`);
const nothingMore = /^(?:no|yes|oh|right|okay|alright|please|wait|now|hey|quick|whoa|woah|enough|that is enough|shut up|be quiet)$/;

export function bareHalt(said: string): boolean {
  if (!/\b(?:stop|halt|freeze)/i.test(said)) return false;
  const { clauses, question } = clausesOf(said);
  const pieces = clauses.flatMap((clause) => clause.words.split(/ and /));
  return pieces.length > 0 && (!question || /\b(?:can|could|will|would) you\b/i.test(said)) && pieces.every((words) => words.split(" ").length <= longest && (bare.test(words) || nothingMore.test(words))) && pieces.some((words) => bare.test(words));
}

export const onlyStoppedSay = "That's all I've done.";
const wantsMore = /^(?:(?:please|can you|could you|will you|just|also|now) )*(?:turn|put|show|play|pause|resume|skip|switch|open|close|shut|set|dim|brighten|find|ring|call|add|tell|read|make|go|get|start|lock|bring|send|remind|cancel|note|quiz|what|where|when|how|lights?|bedtime|gaming|coding|normal|next|stop)\b/;

export function besidesStop(said: string): string | null {
  const pieces = flat(said).split(/[,.!?;]+\s*(?:(?:and|then) )*|\s+(?:and then|and|then)\s+/i).map((piece) => piece.trim()).filter((piece) => piece !== "");
  const more = pieces.filter((piece) => {
    const words = coreOf(piece);
    return words.includes(" ") && wantsMore.test(words) && !stopsIn(words);
  });
  if (more.length === 0) return null;
  return more.some((piece) => /\b(?:it|that|them|him|her)\b/i.test(piece)) ? "it" : more.join(" and ");
}

export const doorStopWords = ["stop the door", "stop the door now", "stop that door"];

const named = (said: string, thing: RegExp): boolean => {
  const clauses = clausesOf(said).clauses.flatMap((clause) => clause.words.split(/ (?:and|then) /));
  const stops = clauses.filter(stopsIn);
  return (stops.some((words) => thing.test(words)) || (stops.length > 0 && clauses.some((words) => new RegExp(`^(?:(?:the|that|my) )?(?:${thing.source})$`).test(words)))) && (!/\?\s*$/.test(said) || /\b(?:can|could|will|would) (?:you|we)\b/i.test(said));
};

export function doorStopIn(said: string): boolean {
  return /\bdoors?\b/i.test(said) && haltIn(said) && named(said, /\bdoors?\b/);
}

export function stopsRobot(said: string): boolean {
  return haltIn(said) && named(said, new RegExp(`\\b(?:${robots})\\b`));
}

export function doorSays(door: Stopped["door"]): string {
  return { stopped: doorStoppedSay, still: doorStillSay, failed: doorNotStoppedSay, none: doorNoneSay }[door];
}

export function robotSays(robot: Stopped["robot"]): string {
  return { stopped: robotStoppedSay, failed: robotNotStoppedSay, none: robotNoneSay }[robot];
}

export function bareSays({ robot, door }: Stopped): string | null {
  if (door === "stopped") return doorStoppedSay;
  return door === "failed" || robot === "failed" ? neitherStoppedSay : null;
}

export async function stoppedSoon(halting: Promise<Stopped>, ms = haltWaitMs): Promise<Stopped> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Stopped>((resolve) => (timer = setTimeout(() => resolve({ robot: "failed", door: "failed", note: "the hub hasn't answered the stop yet" }), ms)));
  try {
    return await Promise.race([halting, late]);
  } finally {
    clearTimeout(timer);
  }
}

export function createStopMoving(token: string | null, url = hubApiUrl): StopMoving | undefined {
  if (token === null) return undefined;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  const post = async (path: string, signal: AbortSignal): Promise<{ status: number; why: string | null }> => {
    try {
      const { status, fields } = await hubAsk(path, { method: "POST", headers, body: "{}" }, signal, url);
      return { status, why: status === 200 || status === 404 || status === 409 ? null : errorOf(fields, status) };
    } catch (error) {
      return { status: 0, why: reasonOf(error) };
    }
  };
  return async (signal) => {
    const [robot, door] = await Promise.all([post(stopRoutes.robot, signal), post(stopRoutes.door, signal)]);
    const why = [robot.why === null ? "" : `the robot: ${robot.why}`, door.why === null ? "" : `the door: ${door.why}`].filter((one) => one !== "").join("; ");
    return {
      robot: robot.status === 200 ? "stopped" : robot.status === 404 ? "none" : "failed",
      door: door.status === 200 ? "stopped" : door.status === 409 ? "still" : door.status === 404 ? "none" : "failed",
      note: why === "" ? null : `couldn't be sure it stopped ${why}`,
    };
  };
}
