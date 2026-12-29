import { asideWords } from "../../load-line.js";
import { saidFirst } from "../../guide-said.js";
import { isHole, kinds, readCircuit, wireColours, type Board, type Circuit, type WireColour } from "../circuits/model.js";
import { cleaned } from "../circuits/owned.js";
import type { HandDrawing, HandMoved, HandPlaces, HandRead, HandSeen, HandTo, Lit } from "./by-hand.js";
import { loginWords, oddWords, switchedOffWords, unreachableWords } from "./page-words.js";
import type { Plan } from "./session.js";
import type { BenchAsk, BenchMode, Need, SeenPost, SeenReply, StepKind, StepMark, StepNow } from "./types.js";

export type Wanted = { circuit: string } | { starter: string } | { guide: string } | { model: string } | { resume: true | string };
export type Eye = { kind: "there" | "off" | "guest" | "cannot"; words: string };
export type Opening = { ok: true; plan: Plan | null; guide: string | null; board: Board | null; mode: BenchMode; builds: Kept[]; aside?: string; written: Written[]; talk: boolean; claude: boolean; eye: Eye } | { ok: false; words: string; login: boolean; why: string | null; claude?: boolean };
export type Kept = { id: string; title: string; step: number; of: number };
export type Written = { id: string; title: string; steps: number };
export type Started = { ok: true; session: string } | { ok: false; status: number; words: string; taken: boolean };
export type Posted = { ok: true; reply: SeenReply } | { ok: false; status: number; words: string; taken: boolean; ended: string | null };
export type Ask = (method: string, path: string, body?: unknown, ms?: number) => Promise<{ status: number; json: unknown } | null>;

const stepKinds: readonly StepKind[] = ["part", "wire", "check", "look", "power", "words", "piece"];
const asks: readonly BenchAsk[] = ["point", "step", "board", "part", "where", "why", "see", "piece"];
const needKinds: readonly string[] = [...kinds, "wire", "meter", "piece"];
const idWords = /^[a-z0-9][a-z0-9-]{0,59}$/;

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, most: number): string | null {
  return typeof value === "string" ? cleaned(value).slice(0, most) : null;
}

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function oneOf<T extends string>(words: readonly T[], value: unknown): T | null {
  return typeof value === "string" && (words as readonly string[]).includes(value) ? (value as T) : null;
}

function readBoard(value: unknown): Board | null {
  return value === "half" || value === "full" ? value : null;
}

function colours(value: unknown[]): string[] {
  return value.filter((one): one is string => typeof one === "string" && /^[a-z]{1,10}$/.test(one)).slice(0, 6);
}

export function readNeed(value: unknown): Need | null {
  if (!isObject(value) || oneOf(needKinds, value.kind) === null) return null;
  const name = text(value.name, 80);
  const look = text(value.look, 200);
  if (name === null || look === null) return null;
  const need: Need = { kind: value.kind as Need["kind"], name, look };
  if (typeof value.value === "number" && Number.isFinite(value.value)) need.value = value.value;
  if (typeof value.colour === "string" && /^[a-z]{1,10}$/.test(value.colour)) need.colour = value.colour as WireColour;
  if (Array.isArray(value.bands)) need.bands = colours(value.bands);
  if (Array.isArray(value.bands5)) need.bands5 = colours(value.bands5);
  const count = whole(value.count);
  if (count !== null && count > 0) need.count = Math.min(99, count);
  return need;
}

export function readMark(value: unknown): StepMark | null {
  if (!isObject(value) || !Array.isArray(value.holes)) return null;
  const hole = (one: unknown): one is string => typeof one === "string" && isHole("full", one);
  const holes = value.holes.filter(hole).slice(0, 80);
  const wire = value.wire;
  const colour = isObject(wire) ? oneOf(wireColours, wire.colour) : null;
  return { holes, wire: isObject(wire) && hole(wire.from) && hole(wire.to) && colour !== null ? { from: wire.from, to: wire.to, colour } : null, part: text(value.part, 12) };
}

export function readStep(value: unknown): StepNow | null {
  if (!isObject(value)) return null;
  const key = whole(value.key);
  const step = whole(value.step);
  const of = whole(value.of);
  const id = text(value.id, 60);
  const title = text(value.title, 80);
  const say = text(value.say, 400);
  const done = text(value.done, 200);
  const kind = oneOf(stepKinds, value.kind);
  if (key === null || step === null || of === null || step < 1 || step > of || id === null || title === null || say === null || done === null || kind === null) return null;
  return { key, id, step, of, title, say, done, kind, need: readNeed(value.need), mark: readMark(value.mark), board: readBoard(value.board) };
}

export function readReply(value: unknown): SeenReply | null {
  if (!isObject(value) || typeof value.session !== "string" || !isObject(value.looks) || !isObject(value.jarvis)) return null;
  const step = value.step === null ? null : readStep(value.step);
  if (value.step !== null && step === null) return null;
  const ask = isObject(value.ask) ? oneOf(asks, value.ask.ask) : null;
  const line = isObject(value.line) ? { n: whole(value.line.n), say: text(value.line.say, 400) } : null;
  return {
    session: value.session,
    step,
    waiting: value.waiting === true,
    ask: ask !== null && isObject(value.ask) && typeof value.ask.id === "string" ? { id: value.ask.id.slice(0, 40), ask } : null,
    looks: { on: value.looks.on === true, usedToday: whole(value.looks.usedToday) ?? 0, most: whole(value.looks.most) ?? 0, thisBuild: whole(value.looks.thisBuild) ?? 0 },
    line: line !== null && line.n !== null && line.say !== null && line.say !== "" ? { n: line.n, say: line.say } : null,
    jarvis: { here: value.jarvis.here === true, muted: typeof value.jarvis.muted === "boolean" ? value.jarvis.muted : null },
    wanted: value.wanted === true,
    circuit: typeof value.circuit === "string" ? value.circuit.slice(0, 120) : null,
  };
}

export function wantedIn(hash: string): Wanted | null {
  const words = hash.replace(/^#/, "");
  if (words === "resume") return { resume: true };
  const match = /^(circuit|starter|guide|model|resume)=([^&=]{1,60})$/.exec(words);
  if (match === null) return null;
  const id = match[2] as string;
  if (match[1] === "circuit") return /^[0-9a-f]{8}$/.test(id) ? { circuit: id } : null;
  if (!idWords.test(id)) return null;
  if (match[1] === "resume") return { resume: id };
  return match[1] === "starter" ? { starter: id } : match[1] === "guide" ? { guide: id } : { model: id };
}

export function isSame(wanted: Wanted, open: string | null): boolean {
  if (open === null) return false;
  if ("resume" in wanted) return wanted.resume === true || wanted.resume === open;
  if ("guide" in wanted) return open === wanted.guide;
  return "circuit" in wanted ? open === `circuit-${wanted.circuit}` : "starter" in wanted ? open === `starter-${wanted.starter}` : open === `model-${wanted.model}`;
}

export function modeOf(kind: unknown): BenchMode {
  return kind === "piece" ? "piece" : "board";
}

function planOf(view: unknown): { plan: Plan; guide: string; mode: BenchMode; board: Board | null } | null {
  if (!isObject(view)) return null;
  const title = text(view.title, 80);
  const step = whole(view.step);
  const of = whole(view.of);
  if (title === null || step === null || of === null || typeof view.guide !== "string") return null;
  return { plan: { title, step, of }, guide: view.guide.slice(0, 60), mode: modeOf(view.kind), board: readBoard(view.board) };
}

function readKept(value: unknown): Kept[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one: unknown) => {
    const seen = isObject(one) ? { id: text(one.id, 60), title: text(one.title, 80), step: whole(one.step), of: whole(one.of) } : null;
    return seen === null || seen.id === null || seen.title === null || seen.step === null || seen.of === null ? [] : [{ id: seen.id, title: seen.title, step: seen.step, of: seen.of }];
  }).slice(0, 5);
}

function readWritten(value: unknown): Written[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((one: unknown) => {
    const seen = isObject(one) ? { id: text(one.id, 60), title: text(one.title, 80), steps: whole(one.steps) } : null;
    return seen === null || seen.id === null || !idWords.test(seen.id) || seen.title === null || seen.steps === null ? [] : [{ id: seen.id, title: seen.title, steps: seen.steps }];
  }).slice(0, 20);
}

export const askMs = 8_000;
export const openMs = 45_000;
export const guestLookMs = 10_000;

export const askHub: Ask = async (method, path, body, ms = askMs) => {
  try {
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(ms), headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return null;
  }
};

function errorOf(reply: { status: number; json: unknown } | null): { status: number; words: string; taken: boolean } {
  if (reply === null) return { status: 0, words: unreachableWords, taken: false };
  if (reply.status === 401) return { status: 401, words: loginWords, taken: false };
  const said = isObject(reply.json) ? text(reply.json.error, 200) : null;
  const words = said === null || said === "" ? oddWords : /[.!?]$/.test(said) ? said : `${said}.`;
  return { status: reply.status, words, taken: isObject(reply.json) && reply.json.taken === true };
}

const good = (status: number): boolean => status >= 200 && status <= 299;

export const watching: Eye = { kind: "there", words: "" };

export const eyeOff: Eye = { kind: "off", words: switchedOffWords };

export function eyeOf(reply: { status: number; json: unknown } | null): Eye {
  if (reply?.status === 404) return eyeOff;
  return reply?.status === 409 ? { kind: "guest", words: errorOf(reply).words } : watching;
}

function readLit(value: unknown): Lit | null {
  if (!isObject(value)) return null;
  const what = oneOf(["wire", "part"] as const, value.what);
  const id = text(value.id, 24);
  return what === null || id === null || id === "" ? null : { what, id };
}

export function readWalk(value: unknown): HandSeen | null {
  if (value === null || value === undefined) return { guide: null, step: null, lit: null, shows: "" };
  const step = readStep(value);
  return step === null || !isObject(value) || typeof value.guide !== "string" ? null : { guide: value.guide.slice(0, 60), step, lit: readLit(value.flash), shows: isObject(value.show) ? `${text(value.show.kind, 10) ?? ""} ${text(value.show.name, 80) ?? ""}` : "" };
}

export function readDrawing(value: unknown): HandDrawing | null {
  const draw = isObject(value) && isObject(value.draw) ? value.draw : null;
  const by = oneOf(["circuit", "diagram"] as const, draw?.by);
  const read = by === null ? null : readCircuit(draw?.circuit);
  return by === null || read === null || "problem" in read ? null : { by, circuit: read.circuit };
}

export function createBenchHub(ask: Ask = askHub) {
  return {
    async open(wanted: Wanted | null): Promise<Opening> {
      const [features, listing] = await Promise.all([ask("GET", "/api/system/features"), ask("GET", "/api/guides")]);
      if (listing === null || !good(listing.status) || !isObject(listing.json)) {
        const { status, words } = errorOf(listing);
        return { ok: false, words, login: status === 401, why: null };
      }
      const switches = features !== null && good(features.status) && isObject(features.json) ? features.json : {};
      const talk = switches.talk === true;
      const claude = switches.circuitsPhotoCheck === true;
      const known = features !== null && good(features.status) && isObject(features.json);
      const eye = known && switches.benchCamera !== true ? eyeOff : eyeOf(await ask("GET", "/api/benchcam"));
      const builds = readKept(listing.json.builds);
      const aside = asideWords(listing.json, "how far you'd got in each build", "bench-builds.json", "any you'd begun before then start from the top");
      const written = readWritten(listing.json.guides);
      const seen = planOf(listing.json.open);
      const further = wanted !== null && "resume" in wanted && builds.some((one) => one.id === seen?.guide && one.step > seen.plan.step);
      if (wanted === null || (!further && isSame(wanted, seen?.guide ?? null))) return { ok: true, plan: seen?.plan ?? null, guide: seen?.guide ?? null, board: seen?.board ?? null, mode: seen?.mode ?? "board", builds, ...(aside === "" ? {} : { aside }), written, talk, claude, eye };
      const opened = await ask("POST", "/api/guides/open", wanted, openMs);
      if (opened === null || !good(opened.status) || !isObject(opened.json)) {
        const { status, words } = errorOf(opened);
        return { ok: false, words, login: status === 401, why: isObject(opened?.json) ? text(opened.json.why, 30) : null, claude };
      }
      const now = planOf(opened.json.open);
      return now === null ? { ok: false, words: oddWords, login: false, why: null } : { ok: true, plan: now.plan, guide: now.guide, board: now.board, mode: now.mode, builds, ...(aside === "" ? {} : { aside }), written, talk, claude, eye };
    },
    async builds(): Promise<Kept[] | null> {
      const listing = await ask("GET", "/api/guides");
      return listing !== null && good(listing.status) && isObject(listing.json) ? readKept(listing.json.builds) : null;
    },
    async again(guide: string | null, plan: Plan | null): Promise<void> {
      const listing = plan === null ? null : await ask("GET", "/api/guides");
      if (plan === null || listing === null || !good(listing.status) || !isObject(listing.json) || planOf(listing.json.open) !== null) return;
      const same = readKept(listing.json.builds).filter((one) => one.title === plan.title);
      const kept = same.find((one) => one.id === guide) ?? same.find((one) => one.of === plan.of);
      if (kept !== undefined) await ask("POST", "/api/guides/open", { resume: kept.id }, openMs);
    },
    async start(mode: BenchMode, take: boolean): Promise<Started> {
      const reply = await ask("POST", "/api/benchcam/start", take ? { mode, take: true } : { mode });
      if (reply === null || !good(reply.status) || !isObject(reply.json) || typeof reply.json.session !== "string") return { ok: false, ...errorOf(reply) };
      return { ok: true, session: reply.json.session };
    },
    async seen(post: SeenPost): Promise<Posted> {
      const reply = await ask("POST", "/api/benchcam/seen", post);
      if (reply === null || !good(reply.status)) return { ok: false, ...errorOf(reply), ended: isObject(reply?.json) ? text(reply.json.ended, 20) : null };
      const read = readReply(reply.json);
      return read === null ? { ok: false, status: 502, words: oddWords, taken: false, ended: null } : { ok: true, reply: read };
    },
    async circuit(): Promise<Circuit | null> {
      const reply = await ask("GET", "/api/benchcam/circuit");
      if (reply === null || !good(reply.status) || !isObject(reply.json)) return null;
      const read = readCircuit(reply.json.circuit);
      return "problem" in read ? null : read.circuit;
    },
    async stop(session: string): Promise<void> {
      await ask("POST", "/api/benchcam/stop", { session });
    },
    async walk(): Promise<HandRead> {
      const reply = await ask("GET", "/api/guides/open");
      if (reply === null || !good(reply.status) || !isObject(reply.json)) return { ok: false, ...errorOf(reply) };
      const read = readWalk(reply.json.open);
      return read === null ? { ok: false, status: 502, words: oddWords } : { ok: true, ...read, closed: reply.json.closed === true };
    },
    async move(to: HandTo, key: number): Promise<HandMoved> {
      const reply = await ask("POST", "/api/guides/open/move", to === "next" ? { to, key } : { to });
      if (reply === null || !good(reply.status) || !isObject(reply.json)) return { ok: false, ...errorOf(reply) };
      const read = readWalk(reply.json.open);
      return read === null ? { ok: false, status: 502, words: oddWords } : { ok: true, ...read, note: cleaned(saidFirst(reply.json)), held: reply.json.held === true };
    },
    async drawing(): Promise<HandDrawing | "missed" | null> {
      const reply = await ask("GET", "/api/bench");
      if (reply === null || reply.status >= 500) return "missed";
      return good(reply.status) ? readDrawing(reply.json) : null;
    },
    async places(guide: string): Promise<HandPlaces | "missed"> {
      if (!idWords.test(guide)) return [];
      const reply = await ask("GET", `/api/guides/${guide}`);
      if (reply === null || reply.status >= 500) return "missed";
      if (!good(reply.status) || !isObject(reply.json) || !Array.isArray(reply.json.steps)) return [];
      return reply.json.steps.slice(0, 240).flatMap((one: unknown) => (isObject(one) && typeof one.id === "string" ? [{ id: one.id.slice(0, 60), mark: readMark(one.mark) }] : []));
    },
    async reopen(guide: string): Promise<boolean> {
      const listing = await ask("GET", "/api/guides");
      if (listing === null || !good(listing.status) || !isObject(listing.json) || planOf(listing.json.open) !== null || !readKept(listing.json.builds).some((one) => one.id === guide)) return false;
      const opened = await ask("POST", "/api/guides/open", { resume: guide }, openMs);
      return opened !== null && good(opened.status);
    },
    async carryOn(): Promise<{ ok: boolean; words: string }> {
      const reply = await ask("POST", "/api/benchcam/wait", { on: false });
      if (reply?.status === 404) return { ok: true, words: "" };
      if (reply === null || !good(reply.status) || !isObject(reply.json)) return { ok: false, words: errorOf(reply).words };
      return reply.json.waiting === true ? { ok: false, words: text(reply.json.say, 300) ?? oddWords } : { ok: true, words: "" };
    },
    async finish(): Promise<{ ok: boolean; status: number; words: string }> {
      const reply = await ask("DELETE", "/api/guides/open");
      return reply !== null && good(reply.status) ? { ok: true, status: reply.status, words: "" } : { ok: false, ...errorOf(reply) };
    },
  };
}

export type BenchHub = ReturnType<typeof createBenchHub>;
