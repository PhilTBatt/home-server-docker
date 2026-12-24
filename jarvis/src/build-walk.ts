import { errorOf, hubAsk, reasonOf, requestIn, type CodeWordReply } from "./code-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy } from "./manner.js";

export const walkColours = ["red", "black", "blue", "green", "yellow", "orange", "white", "purple"] as const;
export type WalkColour = (typeof walkColours)[number];
export type WalkMove = "next" | "back" | "again" | "where" | "apart" | "together";
export type WalkWord = { kind: "start"; name: string } | { kind: "move"; to: WalkMove } | { kind: "move"; to: "step"; step: number } | { kind: "show"; colour: WalkColour } | { kind: "pick"; colour: WalkColour; said: string } | { kind: "stop" };

export const walkStartWords = ["walk me through the room board", "let's build the door sensor", "walk me through the doorway board", "take me through the filament box board", "help me build the window sensor", "walk me through the led strips", "walk me through the door opener", "walk me through the room board's case", "walk me through my pc"];
export const walkNextWords = ["next step", "the next step", "what's the next step", "what is the next step", "on to the next step", "next step please", "that step's done", "that step is done"];
export const walkBackWords = ["go back", "go back a step", "back a step", "previous step", "the previous step", "the step before", "go back one step"];
export const walkStepWords = ["go to step five", "step twelve", "take me to step 3", "jump to step nine", "show me step 4"];
export const walkAgainWords = ["say that again", "say it again", "repeat that", "repeat the step", "say the step again", "read that step again"];
export const walkWhereWords = ["where am i", "where am i up to", "which step am i on", "what step am i on", "where are we"];
export const walkApartWords = ["take it apart", "take it to bits", "show me the parts", "lay the parts out", "lay it out"];
export const walkTogetherWords = ["put it back together", "put it together", "put it together again"];
export const walkStopWords = ["stop the walk through", "stop the walkthrough", "end the walk through", "end the walkthrough", "close the walk through", "close the walkthrough", "finish the walk through", "that's the build done"];
export const walkShowWords = ["show me where the yellow wire goes", "where does the red wire go", "show me the green wire", "which is the white wire", "where's the black wire"];
export const walkAskMs = 120_000;
export const walkFailedSay = "I couldn't reach the walk-through.";
export const walkGuestSay = "A walk-through starts from your phone while guests are here.";
export const walkNoPcSay = "There's no PC build open. Open one in the PC studio on your phone.";
export const walkLockedSay = "The house is locked down, so there's no walk-through.";

const starting = /^(?:walk me through|take me through|talk me through|guide me through|let's build|lets build|let us build|help me build|help me wire(?: up)?|let's wire(?: up)?|start the walk ?through for)(?: building| wiring(?: up)?)? (?:the |my |a |an |some |more )?((?:[a-z']+ ){0,3}(?:board|boards|sensor|sensors|strip|strips|opener|operator|beam|case|pad|controller|box))$/;
const startingPc = /^(?:walk|take|talk|guide) me through (?:building )?(?:my |the )(?:pc|computer)(?: build)?$/;
const stepNumbers: readonly string[] = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "twenty one", "twenty two", "twenty three", "twenty four"];
const stepping = /^(?:(?:go|jump|skip|take me|move) (?:on |back |straight )?to |show me |put up )?step (?:number )?([a-z]+(?:[ -][a-z]+)?|[0-9]{1,2})$/;
const showing = new RegExp(`^(?:show me |point to |highlight |light up )?(?:where(?: does|'s| is| do)? |which(?: one)?(?: is|'s) |where )?the (${walkColours.join("|")}) (?:wire|one|lead|jumper)(?: goes| go| is| again| on the wall)?$`);

function stepOf(word: string | undefined): number | null {
  if (word === undefined) return null;
  const step = /^[0-9]+$/.test(word) ? Number(word) : stepNumbers.indexOf(word.replace("-", " ")) + 1;
  return step >= 1 && step <= 40 ? step : null;
}

export function walkWordIn(said: string): WalkWord | null {
  const request = requestIn(said);
  const start = starting.exec(request);
  if (start !== null) return { kind: "start", name: (start[1] as string).replace(/^(?:the|my) /, "") };
  if (startingPc.test(request)) return { kind: "start", name: "pc" };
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
  return show === null ? null : { kind: "show", colour: show[1] as WalkColour };
}

function words(fields: Record<string, unknown>): string | null {
  return typeof fields.say === "string" && fields.say.length > 0 && fields.say.length <= 600 ? fields.say.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ") : null;
}

export type BuildWalk = {
  wordIn(said: string): WalkWord | null;
  known(): boolean;
  asking(): boolean;
  act(word: WalkWord, signal: AbortSignal): Promise<CodeWordReply | null>;
  close(): void;
};

export function createBuildWalk(token: string, deps: { now?: () => number; url?: string } = {}): BuildWalk {
  const now = deps.now ?? (() => Date.now());
  const url = deps.url ?? hubApiUrl;
  const headers = { Authorization: `Bearer ${token}`, "content-type": "application/json" };
  let open = false;
  let asking: { colour: WalkColour; at: number } | null = null;

  async function send(path: string, method: "POST" | "DELETE", body: unknown, signal: AbortSignal): Promise<{ status: number; fields: Record<string, unknown> }> {
    return hubAsk(path, body === undefined ? { method, headers: { Authorization: headers.Authorization } } : { method, headers, body: JSON.stringify(body) }, signal, url);
  }

  return {
    wordIn(said) {
      const word = walkWordIn(said);
      if (word !== null) return word;
      return asking !== null && now() - asking.at <= walkAskMs && /[a-z0-9]/i.test(said) ? { kind: "pick", colour: asking.colour, said: said.replace(/\s+/g, " ").trim().slice(0, 80) } : null;
    },
    known: () => open,
    asking: () => asking !== null,
    async act(word, signal) {
      asking = null;
      try {
        if (word.kind === "start") {
          const { status, fields } = await send("/guides/open", "POST", { guide: word.name }, signal);
          const say = words(fields);
          if (status === 201 && say !== null) {
            open = true;
            return { say };
          }
          if (status === 404 && word.name === "pc") return { say: walkNoPcSay };
          if (status === 404) return { say: "I've no walk-through by that name. I have the room, filament box, door, window and doorway boards, the light strips, the door opener, the shortcut pad, the controller and the room box, and a case for each board." };
          if (status === 409) return { say: walkGuestSay };
          if (status === 423) return { say: walkLockedSay };
          return { say: failed(walkFailedSay, hubErrorWhy), note: `the hub said: ${errorOf(fields, status)}` };
        }
        const asked = word.kind === "stop" ? await send("/guides/open", "DELETE", undefined, signal) : word.kind === "move" ? await send("/guides/open/move", "POST", word.to === "step" ? { to: "step", step: word.step } : { to: word.to }, signal) : await send("/guides/open/show", "POST", { colour: word.colour, ...(word.kind === "pick" ? { pick: word.said } : {}) }, signal);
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
        return { say };
      } catch (error) {
        return open || word.kind === "start" ? { say: failed(walkFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` } : null;
      }
    },
    close() {
      asking = null;
    },
  };
}

export function walkDoes(word: WalkWord): string {
  if (word.kind === "start") return `start walking you through the ${word.name}`;
  if (word.kind === "stop") return "close the build walk-through";
  if (word.kind === "move" && word.to === "step") return `go to step ${word.step} of the walk-through`;
  if (word.kind === "move") return { next: "move the walk-through on a step", back: "take the walk-through back a step", again: "say the walk-through's step again", where: "say which step of the walk-through you're on", apart: "take what's on the workbench apart on the wall", together: "put what's on the workbench back together on the wall" }[word.to];
  return `show where the ${word.colour} wire goes`;
}
