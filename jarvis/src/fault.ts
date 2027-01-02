import { errorOf, hubAsk, reasonOf, requestIn, unaddressed, type CodeWordReply } from "./code-words.js";
import { filmChangeAsked } from "./film-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { failed, hubErrorWhy, hubSilentWhy, offInHubWhy } from "./manner.js";
import { cutTo } from "./recent.js";

export type FaultWord = { kind: "fault"; words: string; plain: boolean };
export type FaultWhere = "room" | "phone" | "typed";
export type FaultTurn = { where: FaultWhere; asked: string | null; said: string | null; missing: "outside" | "private" | null };

export const faultWordsMost = 200;
export const faultAskedMost = 300;
export const faultSaidMost = 500;
export const faultTimeoutMs = 5_000;
export const faultTurnsWaitMs = 2_000;
export const faultTurnsMost = 12;

export const faultSays = ["that's wrong", "that was wrong", "that's not right", "that isn't right", "that isn't working", "that's not working", "that didn't work", "that's broken", "something's broken", "something's gone wrong", "report a fault", "save a fault report", "save that as a fault"];

const before = /^(?:[\s,.!-]*\b(?:hey|ok|okay|oh|ah|argh|ugh|no|nope|hang on|wait|right|well|jarvis|please|can you|could you|will you)\b[\s,.!-]*)+/i;
const asked = /^(?:(?:report|log)\s+(?:(?:a|the|this|that)\s+)?(?:fault|bug)(?:\s+report)?|(?:save|record|file|make|write)\s+(?:(?:a|the|this|that)\s+)?(?:fault|bug)\s+report|(?:save|record|file|log|report)\s+(?:this|that|it)\s+as\s+a\s+(?:fault|bug)(?:\s+report)?)(?=\s*$|\s*[,.:;!?\u2026\u2014-]|\s+(?:that|about|with|saying|please|for me|now|thanks|thank you|jarvis)\b)(.*)$/is;
const broken = /^(?:something|that|this)(?:'s|\s+is|\s+has)\s+(?:broken|gone wrong)\b(.*)$/is;
const wrong = /^(?:that's|that\s+is|that\s+was|this\s+is)\s+(?:all\s+|just\s+|completely\s+)?(?:wrong|not\s+right|not\s+working|broken)\b(.*)$/is;
const not = /^(?:that|this)\s+(?:isn't|is\s+not|wasn't|didn't|did\s+not|doesn't|does\s+not)\s+(?:right|working|worked|work)\b(.*)$/is;
const joins = /^[\s,.:;!?\u2026\u2014-]+/;
const ordered = /^(?:and |then |now |so |please |can you |could you |would you |will you )*(?:show|open|put|turn|switch|run|get|set|play|pause|stop|start|find|tell|give|read|add|remind|make|take|go|move|close|what|what's|when|where|who|why|how|do you|did you|are you)\b/i;
const things = "(?:map|pages?|screen|wall|app|hub|tabs?|cards?|picture|camera|clock|board|tiles?|buttons?|menu|tv|telly|projector|printer|robot|lights?|lamp|sound|voice|music|list|calendar|weather|trains? page|wi-?fi|website|nunchuk|controller)";
const states = new RegExp(`\\b(?:stuck|frozen|froze|freezing|blank|broken|crash(?:ed|es|ing)?|laggy|lagging|glitch(?:y|ed|ing)?|flicker(?:s|ing)?|gone (?:wrong|blank|black|missing|off)|(?:really|very|too|so|dead|all) slow|wrong ${things})\\b`, "i");
const failing = "(?:missing|broke(?! (?:the|a|my|his|her|their))|(?:not|never|stopped|keeps?|won't|can't|isn't|hasn't|didn't|doesn't|wasn't|don't|aren't|did not|does not|is not|will not) (?:\\w+ ){0,2}?(?:work(?:ing|ed)?|load(?:ing|ed)?|mov(?:e|ing|ed)|show(?:ing|n|ed)?|updat(?:e|ing|ed)|open(?:ing|ed)?|chang(?:e|ing|ed)|respond(?:ing|ed)?|answer(?:ing|ed)?|clos(?:e|ing|ed)|restart(?:ing|ed)?|scroll(?:ing|ed)?|connect(?:ing|ed)?|play(?:ing|ed)?|stop(?:ping|ped)?(?! (?:there|at|in))|turn(?:ing|ed)? (?:on|off)|com(?:e|ing) (?:on|up|back)|go(?:ing)? (?:on|off|away|back)|there))";
const thingFails = new RegExp(`\\b(?:it|nothing|${things})\\b.*\\b${failing}\\b`, "i");
const thingWrong = new RegExp(`^(?:but |and |cos |because )?(?:the|my|this|that) (?:\\w+ ){0,2}?${things}(?:'s| is| are| was| has| have|'re| looks?)(?: \\w+){0,2}? (?:wrong|not right|off|late|old|empty|black|down|gone|cut off|too \\w+)\\b`, "i");
const thingNot = new RegExp(`^(?:but |and |cos |because )?(?:the|my|this|that) (?:\\w+ ){0,2}?${things} (?:isn't|won't|hasn't|didn't|doesn't|wasn't|can't|aren't|haven't|never|keeps?|froze|broke|vanished|disappeared)\\b`, "i");
const saidAloud = /\b(?:pronounced|pronounce|spelt|spelled|it's said)\b/i;

const words = (rest: string): string => rest.replace(joins, "").replace(/\s+/g, " ").trim();
const apart = (rest: string): boolean => rest.trim() === "" || /^\s*[,.:;!?\u2026\u2014-]/.test(rest);

function faulty(detail: string): boolean {
  return !saidAloud.test(detail) && !ordered.test(detail) && (states.test(detail) || thingFails.test(detail) || thingWrong.test(detail) || thingNot.test(detail));
}

export function faultWordIn(said: string): FaultWord | null {
  const text = unaddressed(said).replace(before, "").trim();
  if (text.endsWith("?") && !asked.test(text)) return null;
  const report = asked.exec(text);
  if (report !== null) {
    const detail = words(report[1]).replace(/^(?:that|about|with|saying|for|please|for me|now|thanks|thank you)\b[\s,.:]*/i, "").trim();
    return ordered.test(detail) ? null : { kind: "fault", words: /[a-z0-9]/i.test(detail) ? detail : "", plain: true };
  }
  if (faultSays.includes(requestIn(said).replace(/ jarvis$/, ""))) return { kind: "fault", words: "", plain: false };
  const found = broken.exec(text) ?? wrong.exec(text) ?? not.exec(text);
  if (found === null) return null;
  const detail = words(found[1]);
  if (!/[a-z0-9]/i.test(detail)) return { kind: "fault", words: "", plain: false };
  const whole = broken.test(text);
  if (filmChangeAsked(text, true)) return null;
  const on = whole && new RegExp(`^(?:with|on|in) (?:the|my) (?:\\w+ ){0,2}?${things}\\b`, "i").test(detail);
  if (!on && (!apart(found[1]) || ordered.test(detail) || saidAloud.test(detail))) return null;
  return on || whole || faulty(detail) ? { kind: "fault", words: detail, plain: false } : null;
}

export const faultDoes = "save a report of what just went wrong";
export const faultSavedSay = "Saved what just happened.";
export const faultSavedWordsSay = "Saved that, with what you said.";
export const faultFailedSay = "I couldn't save that.";
export const faultGuestWhy = "The hub's in guest mode.";
export const faultNotYoursSay = "Only Phil can save a fault report.";
export const faultLockedWhy = "The hub's locked down.";

export type FaultDesk = {
  act(word: FaultWord, where: FaultWhere, signal: AbortSignal): Promise<CodeWordReply>;
  turn(turn: FaultTurn): void;
  close(): void;
};

export function faultTurnOf(where: FaultWhere, asked: string | null, said: string | null, missing: FaultTurn["missing"] = null): FaultTurn | null {
  const clean = (text: string | null, most: number): string | null => {
    const cut = text === null ? "" : cutTo(text.replace(/\s+/g, " "), most);
    return cut === "" ? null : cut;
  };
  const turn = { where, asked: missing === "private" ? null : clean(asked, faultAskedMost), said: missing === null ? clean(said, faultSaidMost) : null, missing };
  return turn.asked === null && turn.said === null && turn.missing === null ? null : turn;
}

export function createFaultDesk(options: { token: string; on: () => boolean; note: (line: string) => void; url?: string; timeoutMs?: number; waitMs?: number }): FaultDesk {
  const url = options.url ?? hubApiUrl;
  const closing = new AbortController();
  const waiting: FaultTurn[] = [];
  let sending: Promise<void> | null = null;
  let failing: string | null = null;
  const post = (path: string, body: unknown, signal: AbortSignal) => hubAsk(path, { method: "POST", headers: { Authorization: `Bearer ${options.token}`, "content-type": "application/json" }, body: JSON.stringify(body) }, AbortSignal.any([closing.signal, signal]), url);
  const run = async (): Promise<void> => {
    while (waiting.length > 0 && !closing.signal.aborted) {
      const turn = waiting.shift() as FaultTurn;
      try {
        const { status, fields } = await post("/faults/turn", turn, AbortSignal.timeout(options.timeoutMs ?? faultTimeoutMs));
        if (status !== 204) throw new Error(`the hub said: ${errorOf(fields, status)}`);
        failing = null;
      } catch (error) {
        const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
        if (!closing.signal.aborted && why !== failing) options.note(`couldn't keep that for a fault report: ${why}`);
        failing = why;
      }
    }
  };
  return {
    turn(turn) {
      if (closing.signal.aborted || !options.on()) return;
      waiting.push(turn);
      if (waiting.length > faultTurnsMost) waiting.shift();
      sending ??= run().finally(() => (sending = null));
    },
    async act(word, where, signal) {
      if (sending !== null) {
        const timer = new AbortController();
        const late = new Promise<void>((resolve) => {
          const at = setTimeout(resolve, options.waitMs ?? faultTurnsWaitMs);
          timer.signal.addEventListener("abort", () => clearTimeout(at));
        });
        await Promise.race([sending, late]);
        timer.abort();
      }
      try {
        const { status, fields } = await post("/faults", { words: cutTo(word.words, faultWordsMost), from: where === "phone" ? "phone" : "room" }, signal);
        if (status === 201) return { say: word.words === "" ? faultSavedSay : faultSavedWordsSay };
        const note = `the hub said: ${errorOf(fields, status)}`;
        if (status === 404) return { say: failed(faultFailedSay, offInHubWhy), note };
        if (status === 403) return { say: failed(faultFailedSay, faultGuestWhy), note };
        if (status === 423) return { say: failed(faultFailedSay, faultLockedWhy), note };
        return { say: failed(faultFailedSay, hubErrorWhy), note };
      } catch (error) {
        return { say: failed(faultFailedSay, hubSilentWhy), note: `couldn't reach the hub: ${reasonOf(error)}` };
      }
    },
    close() {
      waiting.length = 0;
      closing.abort();
    },
  };
}
