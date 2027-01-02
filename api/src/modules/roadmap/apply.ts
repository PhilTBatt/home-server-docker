import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { ChoreResult, Chores } from "../chores/chores.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { patchesDir } from "./patches.js";
import type { PatchesJob } from "./apply-jobs.js";

export const phonePatchesFile = "phone-patches.json";
export const pairFile = "pair.json";
export const quietMs = 90_000;
export const tellMs = 15_000;
export const tellWithinMs = 5 * 60_000;
export const followMs = 110_000;
export const lookMs = 300;
export const mostFileBytes = 64 * 1024;
export const keyPattern = /^[A-Za-z0-9_-]{60,200}$/;
export const codePattern = /^[0-9a-f]{4} [0-9a-f]{4} [0-9a-f]{4}$/;
export const askKinds = ["test", "finish", "put in", "take out"] as const;
export const runKinds = ["test", "finish", "undo"] as const;
export const runStages = ["testing", "asking", "going"] as const;
export const runEnds = ["in", "in without jarvis", "out", "out without jarvis", "put back", "half", "nothing", "no", "late", "stopped"] as const;

export const applyWhys = {
  off: "Putting patches in from the phone needs dev chores: set CHORES to on in api/.env",
  old: "The server's runner is from before this. In ~/docker on the server: sudo install host/runner.sh /usr/local/bin/home-hub-runner",
  lost: "The server's runner never answered. On the server: systemctl status \"home-hub-runner@$USER.path\"",
  failed: "The server's runner couldn't do that",
  notSaved: "The phone's key couldn't be saved",
} as const;

export type ApplyAsk = { kind: (typeof askKinds)[number]; text: string; until: string; zips: string[]; sent: string[]; numbers: [number, number] | null; names: string[]; left: string[]; built: string[]; outside: string[]; data: number };
export type ApplyDoing = { what: (typeof runKinds)[number]; stage: (typeof runStages)[number]; line: string | null; since: string };
export type ApplyLast = { what: (typeof runKinds)[number]; how: (typeof runEnds)[number]; at: string; numbers: [number, number] | null; names: string[]; todo: string[]; said: string[] };
export type ApplyView = { able: boolean; paired: string | null; code: string | null; quiet: boolean; unfinished: boolean; ask: ApplyAsk | null; doing: ApplyDoing | null; last: ApplyLast | null };
export type ApplyAsked = ApplyView | { refused: string; status: 404 | 409 | 500 };
export type PhoneApply = { view(): Promise<ApplyView>; ask(job: PatchesJob): Promise<ApplyAsked>; prove(lines: readonly string[]): Promise<ApplyAsked>; pair(key: string): Promise<boolean>; start(): void; stop(): void; tell(): Promise<void> };

const atPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const textPattern = /^[ -~\n]{1,8000}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const isAt = (value: unknown): value is string => typeof value === "string" && atPattern.test(value);
const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined => list.find((one) => one === value);
const words = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one): one is string => typeof one === "string" && /^[ -~]{1,200}$/.test(one)).slice(0, 60) : []);
const counted = (value: unknown): number => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0);
const numbersOf = (about: Record<string, unknown>): [number, number] | null => (counted(about.first) > 0 && counted(about.last) > 0 ? [counted(about.first), counted(about.last)] : null);

function readAsk(value: unknown): ApplyAsk | null {
  if (!isObject(value)) return null;
  const kind = oneOf(askKinds, value.kind);
  if (kind === undefined || typeof value.text !== "string" || !textPattern.test(value.text) || !isAt(value.until)) return null;
  const about = isObject(value.about) ? value.about : {};
  return { kind, text: value.text, until: value.until, zips: words(about.zips), sent: words(about.sent), numbers: numbersOf(about), names: words(about.in), left: words(about.left), built: words(about.built), outside: words(about.outside), data: counted(about.data) };
}

function readDoing(value: unknown): ApplyDoing | null {
  if (!isObject(value)) return null;
  const what = oneOf(runKinds, value.what);
  const stage = oneOf(runStages, value.stage);
  return what === undefined || stage === undefined || !isAt(value.since) ? null : { what, stage, line: words([value.line])[0] ?? null, since: value.since };
}

function readLast(value: unknown): ApplyLast | null {
  if (!isObject(value)) return null;
  const what = oneOf(runKinds, value.what);
  const how = oneOf(runEnds, value.how);
  const about = isObject(value.about) ? value.about : {};
  return what === undefined || how === undefined || !isAt(value.at) ? null : { what, how, at: value.at, numbers: numbersOf(about), names: words(about.in), todo: words(value.todo), said: words(value.said) };
}

export function readApply(text: string, now: Date): ApplyView {
  const off: ApplyView = { able: true, paired: null, code: null, quiet: false, unfinished: false, ask: null, doing: null, last: null };
  let value: unknown;
  try {
    value = text.length > mostFileBytes ? null : JSON.parse(text);
  } catch {
    return off;
  }
  if (!isObject(value) || !isAt(value.at) || !isAt(value.paired) || typeof value.code !== "string" || !codePattern.test(value.code)) return off;
  const ask = readAsk(value.ask);
  const doing = readDoing(value.doing);
  return { able: true, paired: value.paired, code: value.code, quiet: doing !== null && now.getTime() - Date.parse(value.at) > quietMs, unfinished: value.unfinished === true, ask: ask !== null && Date.parse(ask.until) > now.getTime() ? ask : null, doing, last: readLast(value.last) };
}

const numbersSaid = (numbers: [number, number] | null) => (numbers === null ? "" : numbers[0] === numbers[1] ? ` as ${numbers[0]}` : ` as ${numbers[0]} to ${numbers[1]}`);

const endWords: Record<Exclude<ApplyLast["how"], "no" | "nothing">, readonly [string, string]> = {
  in: ["Patches are in", "They're in#, and running."],
  "in without jarvis": ["Patches are in", "They're in#, and running, but Jarvis didn't start again. The app's Inbox says more."],
  out: ["Patches taken out", "They're out, and the version before is running."],
  "out without jarvis": ["Patches taken out", "They're out, but Jarvis didn't start again. The app's Inbox says more."],
  "put back": ["Patches didn't go in", "The rebuild failed, so they were taken back out. The version before is running."],
  half: ["The run stopped part way", "It needs finishing. The app's Inbox can carry on from there."],
  late: ["Nothing changed", "Nobody said yes within the time."],
  stopped: ["Nothing changed", "It stopped before the end. The app's Inbox says why."],
};

export function buzzOf(before: ApplyView | null, view: ApplyView, now: Date): Notification | null {
  const click = appLinks.inbox;
  if (view.ask?.kind === "put in" && view.ask.text !== before?.ask?.text) return { title: "Ready to go in", message: "The tests passed. Your fingerprint puts them in, within the hour.", tags: "package", click };
  const last = view.last;
  if (last === null || last.at === before?.last?.at || last.how === "no" || last.how === "nothing" || now.getTime() - Date.parse(last.at) > tellWithinMs) return null;
  const [title, message] = endWords[last.how];
  const left = last.todo.length === 0 ? "" : " There's something to do on the server too.";
  return { title, message: `${message.replace("#", numbersSaid(last.numbers))}${left}`, tags: "package", click };
}

export function createPhoneApply(options: { dir: string; chores: Pick<Chores, "request" | "prove" | "result">; keep?: string; buzz?: (notification: Notification) => Promise<unknown>; now?: () => Date; wait?: (ms: number) => Promise<void>; log?: (facts: Record<string, string>, line: string) => void }): PhoneApply {
  const now = options.now ?? (() => new Date());
  const wait = options.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const keep = options.keep ?? patchesDir;
  const view = async () => readApply(await readFile(join(options.dir, "results", phonePatchesFile), "utf8").catch(() => ""), now());
  let seen: ApplyView | null = null;
  let timer: NodeJS.Timeout | undefined;

  const ended = async (id: string): Promise<ChoreResult | null> => {
    for (let waited = 0; waited < followMs; waited += lookMs) {
      const found = await options.chores.result(id, now());
      if (found !== null && found.state !== "waiting" && found.state !== "running") return found;
      await wait(lookMs);
    }
    return null;
  };

  const follow = async (asked: Awaited<ReturnType<Chores["request"]>>): Promise<ApplyAsked> => {
    if ("refused" in asked) return asked;
    const found = await ended(asked.id);
    options.log?.({ job: asked.job, state: found?.state ?? "never ended", exit: String(found?.exit ?? "") }, "the phone asked the runner about patches");
    if (found === null || found.state === "dropped") return { refused: applyWhys.lost, status: 409 };
    if (found.state === "refused") return { refused: found.why === "that job isn't on the runner's list" ? applyWhys.old : found.why ?? applyWhys.failed, status: 409 };
    if (found.exit !== 0) return { refused: found.exit === 65 || found.exit === 66 ? found.output.at(-1) ?? applyWhys.failed : applyWhys.failed, status: 409 };
    return view();
  };

  const tell = async () => {
    const read = await view();
    const note = read.paired === null ? null : buzzOf(seen, read, now());
    seen = read;
    if (note !== null) await options.buzz?.(note).catch(() => undefined);
  };

  return {
    view,
    tell,
    ask: async (job) => follow(await options.chores.request(job, now())),
    prove: async (lines) => follow(options.chores.prove === undefined ? { refused: applyWhys.failed, status: 409 } : await options.chores.prove(lines, now())),
    pair: async (key) => {
      try {
        await mkdir(dirname(join(keep, pairFile)), { recursive: true, mode: 0o755 });
        await saveAtomically(join(keep, pairFile), `${JSON.stringify({ key })}\n`);
        return true;
      } catch {
        return false;
      }
    },
    start: () => {
      if (options.buzz === undefined) return;
      timer = setInterval(() => void tell().catch(() => undefined), tellMs);
      timer.unref();
    },
    stop: () => clearInterval(timer),
  };
}
