import { errorOf, hubAsk, reasonOf } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { clausesOf, coreOf, flat, type Split } from "./loose-words.js";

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

const robots = "robots?|cars?|rover|buggy|motors?|wheels?";
const moving = "moving|closing|opening|shutting|driving|turning|going|coming|spinning|rolling|reversing|running";
const leads = "(?:(?:no|yes|oh|and|then|so|well|right|okay|ok|alright|look|hey|actually|just|now|quick|quickly|everything|everyone|somebody|someone|can somebody|can someone|will somebody|will someone|emergency|please|wait|whoa|woah|the|[a-z]+ing|for [a-z]+ sake|i said|can you|could you|will you|would you|you can|you have to|you have got to|you must|you need to|i need you to|i want you to|i told you to|i am telling you to) )*";
const movers = `(?:doors?|${robots}|thing|bot|machine|engine|gate|lot)`;
const things = "(?:the|that|this|those|these|my|your|our|all|any|every)";
const halt = new RegExp(`^${leads}(?:stop|halt|freeze)(?! (?!(?:${moving})\\b)[a-z]+ing\\b)(?! (?:at|by|in|off|with|on|over|what|people|us|me)\\b)(?! ${things} (?!(?:[a-z]+ ){0,3}${movers}\\b|(?:right )?now\\b|please\\b|there\\b|instant\\b|second\\b|minute\\b|(?:from )?(?:${moving})\\b))(?: |$)`);
const makeStop = new RegExp(`^(?:(?:right|okay|oh|no|just|please|quick|can you|will you|could you) )*(?:(?:make|get|have|tell|ask|i need|i want|need) (?:it|him|her|that|this|${things} ${movers}) (?:to )?stop(?: now)?|(?:${things} )?${movers} (?:just )?stop(?: (?:now|there|it))?|(?:it|that|this|${things} ${movers}) (?:needs|has|has got) to stop(?: now)?|(?:why )?(?:${things} |it )?(?:${movers} )?(?:will not|is not|can not|does not|will) (?:${things} ${movers} )?(?:stop|stopping)|(?:turn|shut|kill|cut) ${things} (?:${robots})(?: (?:off|down))?|(?:turn|shut|switch) (?:off|down) ${things} (?:${robots})|switch ${things} (?:${robots}) off|(?:robot|rover|buggy) off|(?:that is )?enough(?: now)?)$`);
const endsInStop = /^(?!(?:he|she|they|we|i|you|it|the bus|the train|this|that)\b).+ (?<!\b(?:to|not|never|bus|next|full|a|an|the|first|last|one|1|2|non|pit|tram|coach|truck|train|door|his|her|my|your|that|did|it|they|he|she|i|we|you|will|does|do|can|would|and|or|this|every|each|request|quick|short|tea|toilet|service|get off|whistle) )stop$/;
const otherWords = /^(?:(?:no|oh|wait|right|okay|just|please) )*(?:cut it out|pack it in|knock it off|give it a rest|leave it out|enough already|enough is enough|(?:that is )?enough of that|hold it(?: right)? there|keep it(?: right)? there|leave it(?: there| like that)?|that will do there|do not (?:close|open|move) it(?: yet)?|whoa|woah|abort|e stop|estop|hold it|brakes?|(?:kill|cut) (?:the )?(?:motors?|power|engine))(?: (?:whoa|woah|abort|hold it|brakes?|now))*$/;
const longest = 24;

const stopsIn = (words: string): boolean => (words.split(" ").length <= longest ? halt.test(words) || makeStop.test(words) || endsInStop.test(words) : /^(?:stop|halt)\b(?! (?:the|that|this|my) (?:music|song|film|print|timer))/.test(words));
const told = /^(?:he|she|they|it|i|we|you|there|when|if|what|who|how|never|do not|not)\b/;

const gasps = "(?:(?:oh )?my god|omg|(?:oh )?for (?:fuck|god|christ|pete|goodness) ?s? sake|(?:what|who) the (?:hell|fuck|heck|devil)|bloody hell|(?:sod|fuck|damn|bugger|screw) (?:it|this|that)|oh (?:shit|fuck|god|crap|dear|no)|shit+|fuck(?:ing)?(?: hell)?|bollocks|bugger|crap|damn(?: it)?|dammit|christ|jesus(?: christ)?|god|hell|bloody|ow+|ouch|a+h+|a+r+gh*|arg+h*|eek|oi|hey|jarvis|please|quick|quickly|oh|no|right)";
const gasped = new RegExp(`^(?:${gasps} )+(?=.)`);
const slips = (said: string): string => said.replace(/\b(?:stop){2,}\b/gi, "stop").replace(/\bstop(?:it|et)\b/gi, "stop it").replace(/\b(?:stup|stopp|stahp|stawp|stob|shtop|staup)\b/gi, "stop").replace(/\b(stop (?:the|that) )(?:dore|dor|doar)\b/gi, "$1door");
const plainly = (said: string): string => flat(said).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/ {2,}/g, " ").trim();
const limbs = "(?:foot|feet|toes?|hands?|fingers?|thumb|arms?|legs?|knees?|ankle|head|hair|nose|face|paws?|tail|sleeve|coat)";
const hazards = `(?:${limbs}|dogs?|cats?|puppy|baby|kids?|child|cables?|leads?|wires?|cord|plug|charger|stairs|staircase|steps?|edge|walls?|glass|table|sofa|chair|desk|bed|rug|carpet|curtains?|skirting(?: board)?|drop|door|doors|doorway|fence|water)`;
const whose = "(?:the|that|this|my|your|his|her|our|their|a)";
const telling = "(?:it's|he's|she's|you're|you've|that's|that'll|i'm|they're|we're|there's|its|hes|shes|weve|youve|theres|youre|thats|im|theyre|the (?:doors?|robots?|car|dog|cat|baby)(?:'s| is| are)?|my [a-z]+(?:'s| is| are)?)";
const notAsks = "(?:to|not|never|don't|dont|can't|cant|won't|wont|didn't|doesn't|cannot|will|would|should|did|does|do|must|might|may|could|i|we|you|they|he|she|it|who|what|when|if|how|why|that|and|or|the|a|an|my|bus|next|full|let's|lets)";
const eager = [
  new RegExp(`^stop (?:(?:the|my|his|her|your|that) )?(?:${hazards}(?: (?:now|please|quick|there))?|${hazards}(?:'s| is| are| has| it| he| she| you| in| on| under| going| getting| coming)(?: (?!film|show|timer|reminder|music|song|slideshow|alarm|list|light|playlist|video|routine|page).+)?)$`),
  /^stop (?:that's|thats|it's|its|you're|youre|you've|he's|she's|they're|i'm|im|we're|there's|you'll|it'll|he'll|she'll) .+$/,
  /^(?:right )?that(?:'ll| will|'s|s) (?:do|enough|far enough|plenty|it)(?: now)? stop(?: (?:it|now|please))*$/,
  new RegExp(`^${telling} .*\\b(?:hit|hitting|into|under|crushing|squashing|trapping|crush|squash) ${whose} (?!(?:next|last|first|bus|train|tram|wrong|right|full) )[a-z]+ stop(?: (?:it|now|please))*$|^my (?:[a-z]+ )?${limbs}(?:'s)?(?: [a-z']+){0,4} stop(?: (?:it|now|please))*$`),
  /^stop what (?:are|the hell are|the fuck are|on earth are) you (?:doing|playing at)$/,
  new RegExp(`^(?:please )?stop (?:(?:chasing|hitting|bumping|banging|crashing|smashing|scraping|squashing|crushing|trapping|pushing|pulling|dragging|ramming|nudging|knocking|catching|running|driving|going|backing) (?:(?:in ?to|over|at|on|up|against|down|off) )?(?:${whose} ${hazards}|it|me|him|her|them|us|things|everything|stuff)|doing (?:that|this|it)|following (?:me|him|her|us|them|${whose} ${hazards})|(?:looking|driving|wandering|going) (?:a?round|about)|exploring|wandering|roaming|patrolling)(?: (?:now|please))?$`),
  new RegExp(`^stop (?:at|on|by|before|near|in front of) (?:the|that|those) (?:top of the |bottom of the |edge of the )?${hazards}(?: (?:now|please))?$`),
  /^stop (?:the |this )?(?:drive|drive mode|driving mode)(?: (?:now|please))?$/,
  new RegExp(`^(?!${notAsks} )[a-z]+ stop (?:it|that|this|him|(?:the|that|this) ${movers})(?: (?:now|please|quick))?$`),
  new RegExp(`^(?:can|could|will|would) (?:somebody|someone|anybody|anyone|one of you) (?:please |just |quickly )?stop (?:it|that|this|him|(?:the|that|this) ${movers})(?: (?:now|please|quick))?$`),
  new RegExp(`^(?:don't|dont) (?:close|shut|open|move|touch|go|drive|do|turn|let|hit|run|come|squash)\\b.* stop(?: it)?$|^(?:(?:don't|dont) ){2,}stop$`),
  new RegExp(`^(?:(?:switch|turn|shut|power) (?:off |down )?(?:the|that|this) (?:${robots}|bot|drive mode)(?: (?:off|down))?|(?:the )?(?:robot|rover|buggy|bot|drive mode|motors?) off|(?:the )?(?:robot|rover|buggy|bot) (?:whoa|woah|wait|no|stay|halt|freeze|don't|enough)|pause (?:the|that) (?:robot|rover|buggy|bot|door)|doors? (?:no|wait|whoa|woah))(?: (?:now|quick|please|no|stop))*$`),
  /^(?:(?:turn|switch|shut) (?:it|him|that) off(?: |$)){2,}$/,
  /^(?:no )*(?:whoa+|woah+)(?: (?:there|easy|hang on|hold on|wait|steady|now|mate|boy|robot|no|up|whoa+|woah+))*$/,
  /^(?:wait(?: |$)){2,}$|^(?:oh )*(?:no(?: |$)){3,}$|^(?:no ){2,}(?:wait|don't|dont|robot|door|the robot|the door)$/,
  /^(?:don't move|dont move|(?:stay|stop|keep|stand|hold) (?:where you are|right there|still)|(?:don't|dont) let (?:it|him|the door|the robot|that) (?:close|shut|move|go (?:in|into|down|over|off|near|under)|hit|fall|run|squash|crush|trap)\b.*|get (?:it|him|this|that|this thing|that thing|the robot|the door) off (?:me|him|her|them|my (?:foot|feet|toes?|hands?|fingers?|arms?|legs?|coat|sleeve)|the dog|the cat|the baby)|kill it|emergency)(?: (?:now|quick|please))*$/,
  new RegExp(`^why (?:won't|wont|aren't|arent|haven't) you (?:just )?(?:stop|stopping|stopped)$|^how (?:do|can) (?:i|we|you) stop (?:it|him|this thing|that thing|(?:the|that|this) (?:door|${robots}|bot))$`),
];
const stopLast = new RegExp(`^${telling} .+ stop(?: (?:it|now|please))*$`);
const notLast = new RegExp(`\\b(?:to|not|never|don't|dont|can't|cant|won't|wont|didn't|doesn't|cannot|will|would|should|did|does|do|must|might|may|could|i|we|you|they|he|she|and|or|every|each|next|last|first|only|one|two|three|more|another|bus|tram|train|coach|tube|metro|pit|full|rest|whistle|make|makes|made|making|let|have|had|non|door|${whose}|(?:the|a|an|my|your|his|her|our|their|wrong|right)(?: (?!${hazards} )[a-z']+){1,2}) stop(?: (?:it|now|please))*$`);
const eagerMost = 14;

function eagerly(piece: string): boolean {
  const words = plainly(piece).replace(/^(?:jarvis|robot) (?=(?:stop|stand|stay|keep|hold|don't) )/, "").replace(/\b(on|hit|hitting|trap|trapping|trapped|squash|squashing|crush|crushing|hurt|hurting|catching|caught) her (?=stop\b)/, "$1 him ");
  if (words === "" || words.split(" ").length > eagerMost) return false;
  const calm = words.replace(gasped, "");
  return [words, calm].some((one) => eager.some((pattern) => pattern.test(one)) || (stopLast.test(one) && !notLast.test(one))) || (calm !== words && /^(?:stop|halt|freeze)\b/.test(calm) && stopsIn(coreOf(calm)));
}

export function haltIn(heard: string): boolean {
  const said = slips(heard);
  return eagerly(said) || said.split(/[.?!;:,]+(?=\s|$)/).some(eagerly) || plainHaltIn(heard);
}

export function haltOnly(heard: string): boolean {
  const pieces = slips(heard).split(/[.?!;:,]+(?=\s|$)/).map((one) => one.trim()).filter((one) => one !== "");
  return plainHaltIn(heard) || eagerly(slips(heard)) || pieces.every((one) => eagerly(one) || nothingMore.test(plainly(one)));
}

const readings = (heard: string): Split[] => [clausesOf(slips(heard)), clausesOf(slips(heard), true), clausesOf(heard, true)];

export function plainHaltIn(heard: string): boolean {
  const said = slips(heard);
  const read = readings(heard);
  if (said.length < 60 && read.some(({ clauses }) => clauses.some((clause) => otherWords.test(clause.words)))) return true;
  return /\b(?:stop|halt|freeze|enough|robot|rover|buggy|motors?)/i.test(said) && read.some(({ clauses }) => clauses.some((clause) => stopsIn(clause.words) || (!told.test(clause.words) && / (?:and|then) /.test(clause.words) && clause.words.split(/ (?:and|then) /).some(stopsIn))));
}

const bare = new RegExp(`^${leads}(?:stop|halt|freeze)(?: (?:it|him|her|(?:the|that|this) (?:thing|bot|machine|engine|gate|lot)|that|there|now|then|stop|right|moving|everything|please|immediately|at|once|for (?:now|a (?:bit|minute|second|moment|sec|while))|a (?:minute|second|moment|sec)|where you are|you(?: [a-z]+)? (?:thing|idiot|muppet|sod|plonker|wally)))*$|^(?:(?:right|okay|oh|no|just|please) )*make (?:it|that|this) stop(?: now)?$`);
const nothingMore = /^(?:no|yes|oh|right|okay|alright|please|wait|now|hey|quick|whoa|woah|enough|that is enough|shut up|be quiet)$/;

export function bareHalt(heard: string): boolean {
  const said = slips(heard);
  if (!/\b(?:stop|halt|freeze)/i.test(said)) return false;
  return readings(heard).some(({ clauses, question }) => {
    const pieces = clauses.flatMap((clause) => clause.words.split(/ and /));
    return pieces.length > 0 && (!question || /\b(?:can|could|will|would) you\b/i.test(said)) && pieces.every((words) => words.split(" ").length <= longest && (bare.test(words) || nothingMore.test(words))) && pieces.some((words) => bare.test(words));
  });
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

const named = (heard: string, thing: RegExp): boolean => {
  const said = slips(heard);
  return readings(heard).some((read) => {
    const clauses = read.clauses.flatMap((clause) => clause.words.split(/ (?:and|then) /));
    const stops = clauses.filter(stopsIn);
    return (stops.some((words) => thing.test(words)) || (stops.length > 0 && clauses.some((words) => new RegExp(`^(?:(?:the|that|my) )?(?:${thing.source})$`).test(words)))) && (!/\?\s*$/.test(said) || /\b(?:can|could|will|would) (?:you|we)\b/i.test(said));
  });
};

export function doorStopIn(said: string): boolean {
  return /\bdoors?\b/i.test(slips(said)) && haltIn(said) && named(said, /\bdoors?\b/);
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
