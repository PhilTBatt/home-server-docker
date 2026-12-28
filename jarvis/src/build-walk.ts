import { circuitNamed, starterNames } from "./guide-names.js";
import { errorOf, hubAsk, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { lessonDoes, lessonWordIn, type LessonWord } from "./lesson-words.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";

export const walkColours = ["red", "black", "blue", "green", "yellow", "orange", "white", "purple"] as const;
export type WalkColour = (typeof walkColours)[number];
export type WalkMove = "next" | "back" | "again" | "where" | "apart" | "together" | "later";
export type WalkWord = LessonWord | { kind: "start"; name: string; his?: true } | { kind: "mine" } | { kind: "resume" } | { kind: "move"; to: WalkMove } | { kind: "move"; to: "step"; step: number } | { kind: "show"; colour: WalkColour } | { kind: "pick"; colour: WalkColour; said: string } | { kind: "without"; said: string } | { kind: "stop" };

export const walkStartWords = ["walk me through the room board", "let's build the door sensor", "walk me through the doorway board", "take me through the filament box board", "help me build the window sensor", "walk me through the led strips", "walk me through the door opener", "walk me through the room board's case", "walk me through my pc", "let's build the one LED", "let's build the rainbow strip", "let's build the porch light circuit"];
export const walkMineWords = ["walk me through my circuit", "walk me through building my circuit", "walk me through this circuit", "walk me through the circuit on my phone", "help me build my circuit", "help me build this circuit", "help me build the circuit on my phone", "let's build my circuit", "let's build this circuit", "let's build the circuit on my phone", "let's build it for real", "build it for real"];
export const walkResumeWords = ["carry on with the build", "carry on with my build", "carry on the build", "carry on building", "let's carry on with the build", "let's carry on building", "pick up the build", "pick up the build where we left off", "back to the build", "continue the build", "continue with the build", "resume the build"];
export const walkNextWords = ["next step", "the next step", "what's the next step", "what is the next step", "on to the next step", "next step please", "that step's done", "that step is done"];
export const walkBackWords = ["go back", "go back a step", "back a step", "previous step", "the previous step", "the step before", "go back one step"];
export const walkStepWords = ["go to step five", "step twelve", "take me to step 3", "jump to step nine", "show me step 4"];
export const walkAgainWords = ["say that again", "say it again", "repeat that", "repeat the step", "say the step again", "read that step again"];
export const walkWhereWords = ["where am i", "where am i up to", "which step am i on", "what step am i on", "where are we"];
export const walkApartWords = ["take it apart", "take it to bits", "show me the parts", "lay the parts out", "lay it out"];
export const walkTogetherWords = ["put it back together", "put it together", "put it together again"];
export const walkLaterWords = ["that one's fiddly do another first", "this one's fiddly do another first", "it's fiddly do another first", "that's fiddly do another first", "that one's fiddly", "this one's fiddly", "do another first", "do another one first", "do a different one first", "can we do another first", "can we do another one first", "can we do a different one first", "let's do another first", "let's do another one first", "skip this one for now", "skip that one for now", "skip this one", "skip that one", "leave this one for now", "leave that one for now", "leave that one till later", "leave this one till later", "come back to this one", "come back to that one", "come back to this one later", "come back to that one later", "i'll do that one later", "i'll do this one later"];
export const walkWithoutWords = ["i haven't got a 220", "i haven't got a red led", "i don't have a 220 ohm resistor", "i haven't got any black wire", "i've run out of 470s", "i haven't got one of those"];
export const walkStopWords = ["stop the walk through", "stop the walkthrough", "end the walk through", "end the walkthrough", "close the walk through", "close the walkthrough", "finish the walk through", "that's the build done", "stop the lesson", "end the lesson", "close the lesson", "finish the lesson"];
export const walkShowWords = ["show me where the yellow wire goes", "where does the red wire go", "show me the green wire", "which is the white wire", "where's the black wire"];
export const walkAskMs = 120_000;
export const lessonFailedSay = "I couldn't find that lesson.";
export const lessonOnPhoneSay = "Tap Open it under my answer in the app, or say it again with on the wall to put it up there.";
export const walkFailedSay = "I couldn't reach the walk-through.";
export const walkGuestSay = "A walk-through starts from your phone while guests are here.";
export const walkMineNoneSay = "No circuit's open on your phone, so there's nothing to build. Open one in the circuit studio first.";
export const walkResumeNoneSay = "There's no build to pick up. Say walk me through and a board's name, or help me build my circuit.";
export const walkWatchSay = "Your phone's asking if I can watch.";
export const walkLastSay = "That was the last step.";
export const walkNoPcSay = "There's no PC build open. Open one in the PC studio on your phone.";
export const walkLockedSay = "The hub's locked down, so there's no walk-through.";

const starting = /^(?:walk me through|take me through|talk me through|guide me through|let's build|lets build|let us build|help me build|help me wire(?: up)?|let's wire(?: up)?|start the walk ?through for)(?: building| wiring(?: up)?)? (?:the |my |a |an |some |more )?((?:[a-z']+ ){0,3}(?:board|boards|sensor|sensors|strip|strips|opener|operator|beam|case|pad|controller|box))$/;
const startingPc = /^(?:walk|take|talk|guide) me through (?:building )?(?:my |the )(?:pc|computer)(?: build)?$/;
const startingRobot = /^(?:(?:walk|take|talk|guide) me through (?:building |wiring(?: up)? )?|(?:let's|lets|let us|help me) (?:build|wire(?: up)?) )(?:the |my )((?:little |printed )?(?:robot|rover))$/;
const startingClip = /^(?:(?:walk|take|talk|guide) me through (?:building |wiring(?: up)? )?|(?:let's|lets|let us|help me) (?:build|wire(?: up)?) )(?:the |my )(?:(?:xbox )?controller(?:'s)? )?clip[- ]?on(?: screen)?(?: for (?:the |my )?(?:xbox )?controller)?$/;
const puttingBack = /^(?:help me |let's |lets |let us )?put (?:the |my )?((?:[a-z']+ ){0,3}case|pc|computer) together$/;
const stepNumbers: readonly string[] = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "twenty one", "twenty two", "twenty three", "twenty four"];
const stepping = /^(?:(?:go|jump|skip|take me|move) (?:on |back |straight )?to |show me |put up )?step (?:number )?([a-z]+(?:[ -][a-z]+)?|[0-9]{1,2})$/;
const showing = new RegExp(`^(?:show me |point to |highlight |light up )?(?:where(?: does|'s| is| do)? |which(?: one)?(?: is|'s) |where )?the (${walkColours.join("|")}) (?:wire|one|lead|jumper)(?: goes| go| is| again| on the wall)?$`);

const missing = /^(?:i haven't got|i have not got|i've not got|i don't have|i do not have|i haven't any|i've got no|i have no|i've run out of|i'm out of|i've only got|there's no|there isn't) (?:(?:a|an|any|the|that|this|more) )?(.{2,60})$/;
const partish = /^(?:[a-z0-9.' ]+ )?(?:resistors?|leds?|capacitors?|buttons?|switch(?:es)?|diodes?|transistors?|mosfets?|motors?|buzzers?|pots?|potentiometers?|sensors?|picos?|batter(?:y|ies)|wires?|jumpers?|ohms?)$|^\d+(?:\.\d+)? ?(?:k|r|m|ohms?|uf|nf|pf|microfarads?|nanofarads?)?s?$|^one(?: of (?:those|them|these))?$|^(?:those|them)$/;
const leading = /^(?:right|yep|yeah|yup|yes|so|oops|hang on|hold on|wait) /;
const withoutMost = 120;
const laterRequests = walkLaterWords.map(requestIn);

export function walkStarts(word: WalkWord): boolean {
  return word.kind === "lesson" || word.kind === "start" || word.kind === "mine" || word.kind === "resume";
}

function putOff(request: string): WalkWord | null {
  for (let left = request; ; ) {
    if (laterRequests.includes(left)) return { kind: "move", to: "later" };
    const thing = missing.exec(left)?.[1];
    if (thing !== undefined && partish.test(thing)) return { kind: "without", said: left.slice(0, withoutMost) };
    const rest = left.replace(leading, "");
    if (rest === left) return null;
    left = rest;
  }
}

function stepOf(word: string | undefined): number | null {
  if (word === undefined) return null;
  const step = /^[0-9]+$/.test(word) ? Number(word) : stepNumbers.indexOf(word.replace("-", " ")) + 1;
  return step >= 1 && step <= 40 ? step : null;
}

export function walkWordIn(said: string): WalkWord | null {
  const lesson = lessonWordIn(said);
  if (lesson !== null) return lesson;
  const request = requestIn(said);
  const circuit = circuitNamed(request);
  if (circuit !== null) return { kind: "start", name: circuit, ...(starterNames.includes(circuit) ? {} : { his: true as const }) };
  const start = starting.exec(request);
  if (start !== null) return { kind: "start", name: (start[1] as string).replace(/^(?:the|my) /, "") };
  if (startingPc.test(request)) return { kind: "start", name: "pc" };
  const robot = startingRobot.exec(request)?.[1];
  if (robot !== undefined) return { kind: "start", name: robot };
  if (startingClip.test(request)) return { kind: "start", name: "clip on" };
  const back = puttingBack.exec(request)?.[1];
  if (back !== undefined) return { kind: "start", name: back === "computer" ? "pc" : back };
  if (walkMineWords.includes(request)) return { kind: "mine" };
  if (walkResumeWords.includes(request)) return { kind: "resume" };
  if (walkNextWords.includes(request)) return { kind: "move", to: "next" };
  if (walkBackWords.includes(request)) return { kind: "move", to: "back" };
  if (walkAgainWords.includes(request)) return { kind: "move", to: "again" };
  if (walkWhereWords.includes(request)) return { kind: "move", to: "where" };
  if (walkApartWords.includes(request)) return { kind: "move", to: "apart" };
  if (walkTogetherWords.includes(request)) return { kind: "move", to: "together" };
  if (walkStopWords.includes(request)) return { kind: "stop" };
  const step = stepOf(stepping.exec(request)?.[1]);
  if (step !== null) return { kind: "move", to: "step", step };
  const show = showing.exec(request);
  return show === null ? putOff(request) : { kind: "show", colour: show[1] as WalkColour };
}

function words(fields: Record<string, unknown>): string | null {
  return typeof fields.say === "string" && fields.say.length > 0 && fields.say.length <= 600 ? fields.say.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ") : null;
}

export function onBoard(open: unknown): boolean {
  const { guide, board } = (typeof open === "object" && open !== null ? open : {}) as { guide?: unknown; board?: unknown };
  return typeof guide === "string" && !/^(?:pc|case|model)-/.test(guide) && board !== null;
}

function isModel(open: unknown): boolean {
  const guide = typeof open === "object" && open !== null ? (open as { guide?: unknown }).guide : null;
  return typeof guide === "string" && guide.startsWith("model-");
}

function atHome(open: unknown, say: string): { home?: true } {
  const { guide, title } = (typeof open === "object" && open !== null ? open : {}) as { guide?: unknown; title?: unknown };
  if (typeof guide !== "string") return {};
  return guide.startsWith("model-") || (/^(?:circuit|drawn)-/.test(guide) && typeof title === "string" && title !== "" && say.toLowerCase().includes(title.toLowerCase())) ? { home: true } : {};
}

export function keyOf(open: unknown): { key?: number } {
  const key = typeof open === "object" && open !== null ? (open as { key?: unknown }).key : null;
  return typeof key === "number" && Number.isSafeInteger(key) && key >= 0 ? { key } : {};
}

function fromOutside(open: unknown): { outside?: true } {
  const guide = typeof open === "object" && open !== null ? (open as { guide?: unknown }).guide : null;
  return typeof guide === "string" && guide.startsWith("model-") ? { outside: true } : {};
}

export type WalkReply = CodeWordReply & { key?: number };
export type LessonReply = CodeWordReply & { opens?: { lesson: number; step: number } };
export type BuildWalk = {
  wordIn(said: string): WalkWord | null;
  known(): boolean;
  seeable?(): boolean;
  began?(): void;
  asking(): boolean;
  act(word: WalkWord, signal: AbortSignal, told?: number): Promise<WalkReply | null>;
  lesson?(word: LessonWord, signal: AbortSignal): Promise<LessonReply>;
  close(): void;
};

export function createBuildWalk(token: string, deps: { now?: () => number; url?: string; opened?: (signal: AbortSignal) => Promise<boolean> } = {}): BuildWalk {
  const now = deps.now ?? (() => Date.now());
  const url = deps.url ?? hubApiUrl;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  let open = false;
  let seeable = true;
  let asking: { colour: WalkColour; at: number } | null = null;

  async function send(path: string, method: "POST" | "DELETE", body: unknown, signal: AbortSignal): Promise<{ status: number; fields: Record<string, unknown> }> {
    const reply = await hubAsk(path, body === undefined ? { method, headers: { Authorization: headers.Authorization } } : { method, headers, body: JSON.stringify(body) }, signal, url);
    const at = reply.fields.open;
    if (typeof at === "object" && at !== null) seeable = onBoard(at) || isModel(at);
    return reply;
  }

  return {
    wordIn(said) {
      const word = walkWordIn(said);
      if (word !== null) return word;
      return asking !== null && now() - asking.at <= walkAskMs && /[a-z0-9]/i.test(said) ? { kind: "pick", colour: asking.colour, said: said.replace(/\s+/g, " ").trim().slice(0, 80) } : null;
    },
    known: () => open,
    seeable: () => seeable,
    began: () => void ([open, seeable] = [true, true]),
    asking: () => asking !== null,
    async act(word, signal, told) {
      asking = null;
      try {
        if (word.kind === "lesson" || word.kind === "start" || word.kind === "mine" || word.kind === "resume") {
          const { status, fields } = await send("/guides/open", "POST", word.kind === "lesson" ? { lesson: word.lesson, step: word.step } : word.kind === "start" ? { guide: word.name } : word.kind === "mine" ? { circuit: "open" } : { resume: true }, signal);
          const say = words(fields);
          if (status === 201 && say !== null) {
            open = true;
            const watch = deps.opened !== undefined && onBoard(fields.open) && (await deps.opened(signal).catch(() => false));
            return { say: watch ? `${say} ${walkWatchSay}` : say, ...keyOf(fields.open), ...atHome(fields.open, say), ...fromOutside(fields.open) };
          }
          if (status === 404 && word.kind === "lesson") return { say: `${errorOf(fields, status).replace(/[.\s]+$/, "")}.` };
          if (status === 404 && word.kind !== "start") return { say: word.kind === "mine" ? walkMineNoneSay : walkResumeNoneSay };
          if (status === 404 && word.kind === "start" && word.his === true) return null;
          if (status === 404 && word.kind === "start" && word.name === "pc") return { say: walkNoPcSay };
          if (status === 404) return { say: "I've no walk-through by that name. I have the room, filament box, door, window and doorway boards, the light strips, the door opener, the shortcut pad, the controller and the room box, and a case for each board." };
          if (status === 409 && !errorOf(fields, status).startsWith("Guest")) return { say: `${errorOf(fields, status).replace(/[.\s]+$/, "")}.` };
          if (status === 409) return { say: walkGuestSay };
          if (status === 423) return { say: walkLockedSay };
          return { say: failed(walkFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
        }
        const asked = word.kind === "stop" ? await send("/guides/open", "DELETE", undefined, signal) : word.kind === "without" ? await send("/guides/open/without", "POST", { said: word.said }, signal) : word.kind === "move" ? await send("/guides/open/move", "POST", word.to === "step" ? { to: "step", step: word.step } : { to: word.to, ...(word.to === "next" && told !== undefined ? { key: told } : {}) }, signal) : await send("/guides/open/show", "POST", { colour: word.colour, ...(word.kind === "pick" ? { pick: word.said } : {}) }, signal);
        if (asked.status === 404) {
          open = false;
          return null;
        }
        if (asked.status === 423) {
          open = false;
          return { say: walkLockedSay };
        }
        const say = words(asked.fields);
        if (asked.status !== 200 || say === null) return open ? { say: failed(walkFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(asked.fields, asked.status)}` } : null;
        open = word.kind !== "stop";
        const again = typeof asked.fields.ask === "object" && asked.fields.ask !== null;
        if (word.kind === "pick" && again) return null;
        if (word.kind === "show" && again) asking = { colour: word.colour, at: now() };
        return { say, ...(word.kind === "move" && word.to !== "where" ? keyOf(asked.fields.open) : {}), ...atHome(asked.fields.open, say), ...fromOutside(asked.fields.open) };
      } catch (error) {
        return open || walkStarts(word) ? { say: failed(walkFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` } : null;
      }
    },
    async lesson({ lesson, step }, signal) {
      try {
        const { status, fields } = await hubAsk(`/guides/lesson-${lesson}`, { headers: { Authorization: headers.Authorization } }, signal, url);
        if (status === 423) return { say: walkLockedSay };
        if (status === 404) return { say: `There's no lesson ${lesson}.` };
        const { title, steps } = fields;
        if (status !== 200 || typeof title !== "string" || !Array.isArray(steps)) return { say: failed(lessonFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
        if (step > steps.length) return { say: `Lesson ${lesson} has ${steps.length} steps, so there's no step ${step}.` };
        return { say: `${title}, step ${step} of ${steps.length}. ${lessonOnPhoneSay}`, opens: { lesson, step } };
      } catch (error) {
        return { say: failed(lessonFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
      }
    },
    close() {
      asking = null;
    },
  };
}

export function walkDoes(word: WalkWord, phone = false): string {
  if (word.kind === "lesson") return lessonDoes(word, phone);
  if (word.kind === "start") return `start walking you through the ${word.name}`;
  if (word.kind === "mine") return "start walking you through the circuit on your phone";
  if (word.kind === "resume") return "pick your last build up where you left it";
  if (word.kind === "without") return "say what else would do";
  if (word.kind === "stop") return "close the build walk-through";
  if (word.kind === "move" && word.to === "step") return `go to step ${word.step} of the walk-through`;
  if (word.kind === "move") return { next: "move the walk-through on a step", back: "take the walk-through back a step", again: "say the walk-through's step again", where: "say which step of the walk-through you're on", apart: "take what's on the workbench apart on the wall", together: "put what's on the workbench back together on the wall", later: "put this step off and do another first" }[word.to];
  return `show where the ${word.colour} wire goes`;
}
