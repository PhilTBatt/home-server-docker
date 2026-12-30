import { mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { saveAtomically, type Save } from "../auth/sessions.js";
import { steady } from "../drive/shared.js";
import { moveOf, readRef, type MoveRef, type RunDone } from "../gadgets/moves.js";
import { dataDir } from "../modes/setup.js";
import { tidyName } from "../sensors/boards.js";
import { evenly, isStill, learn, trimmed, type Felt, type Learnt, type Reading } from "./learn.js";

export const airMovesFile = join(dataDir, "air-moves.json");
export const froms = ["nunchuk", "glove", "hand"] as const;
export type From = (typeof froms)[number];
export const needs = 5;
export const mostTakes = 12;
export const mostMoves = 12;
export const mostName = 24;
export const leastReadings = 8;
export const mostReadings = 200;
export const lessonMs = 120_000;
export const shapePoints = 24;
export const answerMs = 600;
const mostBytes = 2_000_000;
const largest = 127;
const idPattern = /^m[1-9]\d{0,5}$/;
const notDone: readonly string[] = ["talk"];

export type Drawn = { boot: string; n: number; from: From; every: number; felt: Felt };
export type Take = { from: From; felt: Felt };
export type AirMove = { id: string; name: string; does: MoveRef | null; takes: Take[] };
export type Did = "ran" | "failed" | "taught" | "unsure" | "short" | "refused";
export type Answer = { did: Did; ok: boolean; said: string; move: string | null };
export type Change = "done" | "unknown" | "full" | "name taken" | "not saved";
export type AirView = {
  moves: { id: string; name: string; does: MoveRef | null; words: string; takes: Partial<Record<From, number>>; ready: boolean; shape: number[][] | null }[];
  needs: number;
  mostTakes: number;
  mostMoves: number;
  lesson: { id: string; taken: number; needs: number; endsInMs: number; said: string } | null;
  alike: [string, string][];
  last: (Answer & { agoMs: number; felt: Felt }) | null;
  damaged: boolean;
};
export type AirMoves = {
  load(): Promise<void>;
  view(): AirView;
  drawn(who: { who: string; id: string; name: string }, move: Drawn): Promise<Answer>;
  add(name: string, does: MoveRef | null): Promise<Change>;
  change(id: string, to: { name?: string; does?: MoveRef | null }): Promise<Change>;
  remove(id: string): Promise<Change>;
  lesson(id: string, on: boolean): Change;
  forget(id: string, what: "last" | "all"): Promise<Change>;
};
export type AirDoes = {
  run: (ref: MoveRef, from: { id: string; name: string }, name: string) => Promise<RunDone>;
  tell: (words: string) => void;
  driving: () => boolean;
  title: (page: string) => string | undefined;
  file?: string;
  save?: Save;
  note?: (line: string) => void;
  now?: () => number;
};

export const drivingSaid = "Moves wait while you're driving";
export const unsureSaid = "That didn't look like any of your moves";
export const noneSaid = "There are no moves to look for yet: teach one first";
export const shortSaid = "That was too short to tell. Draw it a bit bigger";
export const notKeptSaid = "The hub couldn't save that one, so draw it again";
export const failedSaid = "The hub couldn't do that just now";
export const enoughSaid = "Got it. That's enough";
export const fullSaid = `It has all ${String(mostTakes)} it can keep. Forget one first`;
export const doesNothing = "Does nothing yet";

const isReading = (value: unknown): value is Reading => Array.isArray(value) && value.length === 3 && value.every((one) => Number.isInteger(one) && Math.abs(one as number) <= largest);

export function readDrawn(value: unknown): Drawn | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "boot,every,felt,from,n,v") return null;
  const { v, boot, n, from, every, felt } = value as Record<string, unknown>;
  if (v !== 1 || typeof boot !== "string" || !/^[0-9a-f]{8}$/.test(boot) || !Number.isInteger(n) || (n as number) < 0 || (n as number) > 2 ** 31 - 1) return null;
  if (!(froms as readonly unknown[]).includes(from) || !Number.isInteger(every) || (every as number) < 10 || (every as number) > 50) return null;
  if (!Array.isArray(felt) || felt.length > mostReadings || !felt.every(isReading)) return null;
  return { boot, n: n as number, from: from as From, every: every as number, felt: felt.map(([x, y, z]: Reading): Reading => [x, y, z]) };
}

export function readName(value: unknown): string | null {
  const name = tidyName(value);
  return name === null || [...name].length > mostName ? null : name;
}

export function readDoes(value: unknown): MoveRef | null | undefined {
  if (value === null) return null;
  const ref = readRef(value, "press");
  return ref === null || notDone.includes(ref.move) ? undefined : ref;
}

function readTake(value: unknown): Take | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "felt,from") return null;
  const { felt, from } = value as { felt: unknown; from: unknown };
  if (!(froms as readonly unknown[]).includes(from) || !Array.isArray(felt) || felt.length < leastReadings || felt.length > mostReadings || !felt.every(isReading)) return null;
  return { from: from as From, felt: felt as Felt };
}

function readMove(value: unknown): AirMove | null {
  if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).sort().join(",") !== "does,id,name,takes") return null;
  const { id, name, does, takes } = value as Record<string, unknown>;
  if (typeof id !== "string" || !idPattern.test(id) || readName(name) !== name || !Array.isArray(takes) || takes.length > mostTakes * froms.length) return null;
  const kept = takes.map(readTake);
  if (kept.includes(null)) return null;
  return { id, name: name as string, does: readDoes(does) ?? null, takes: kept as Take[] };
}

export function readFileOf(text: string): AirMove[] | null {
  let whole: unknown;
  try {
    whole = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof whole !== "object" || whole === null || Array.isArray(whole) || Object.keys(whole).sort().join(",") !== "moves,v") return null;
  const { v, moves } = whole as { v: unknown; moves: unknown };
  if (v !== 1 || !Array.isArray(moves) || moves.length > mostMoves) return null;
  const kept = moves.map(readMove);
  return kept.includes(null) || new Set(kept.map((one) => one?.id)).size !== kept.length ? null : (kept as AirMove[]);
}

export function wordsOf(does: MoveRef | null, title: (page: string) => string | undefined): string {
  const move = does === null ? null : moveOf(does.move);
  if (does === null || move === null) return doesNothing;
  if (does.with === undefined || move.takes === "playlist" || move.takes === "set") return move.name;
  if (move.takes === "percent") return `${move.name} ${String(does.with)}%`;
  if (move.takes === "minutes") return `${move.name}: ${String(does.with)} ${does.with === 1 ? "minute" : "minutes"}`;
  return `${move.name}: ${move.takes === "page" ? (title(String(does.with)) ?? String(does.with)) : String(does.with).replaceAll("-", " ")}`;
}

export function createAirMoves(does: AirDoes): AirMoves {
  const file = does.file ?? airMovesFile;
  const save = does.save ?? saveAtomically;
  const now = does.now ?? steady;
  let moves: AirMove[] = [];
  let damaged = false;
  let lesson: { id: string; until: number; from: From | null; said: string } | null = null;
  let last: (Answer & { at: number; felt: Felt; boot: string; n: number }) | null = null;
  let learnt = new Map<From, Learnt>();
  const answered = new Map<string, { boot: string; n: number; answer: Promise<Answer> }>();
  let turn: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = turn.then(work, work);
    turn = next.catch(() => undefined);
    return next;
  };

  const count = (move: AirMove, from: From): number => move.takes.filter((take) => take.from === from).length;
  const mostFelt = (move: AirMove): From => froms.reduce((best, from) => (count(move, from) > count(move, best) ? from : best));
  const knowing = (from: From): Learnt => {
    const kept = learnt.get(from) ?? learn(moves.filter((move) => count(move, from) >= needs).map((move) => ({ id: move.id, takes: move.takes.filter((take) => take.from === from).map((take) => take.felt) })));
    learnt.set(from, kept);
    return kept;
  };
  const lessonNow = (): typeof lesson => {
    if (lesson !== null && (now() >= lesson.until || !moves.some((move) => move.id === lesson?.id))) lesson = null;
    return lesson;
  };
  const keep = async (next: AirMove[]): Promise<Change> => {
    if (damaged) return "not saved";
    try {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await save(file, `${JSON.stringify({ v: 1, moves: next })}\n`);
    } catch {
      does.note?.("the moves in the air couldn't be saved, so nothing was changed");
      return "not saved";
    }
    moves = next;
    learnt = new Map();
    return "done";
  };
  const change = (id: string, to: (move: AirMove) => AirMove): Promise<Change> => (moves.some((move) => move.id === id) ? keep(moves.map((move) => (move.id === id ? to(move) : move))) : Promise.resolve("unknown"));

  const teach = async (id: string, { from, felt }: Drawn): Promise<Answer> => {
    const move = moves.find((one) => one.id === id);
    if (move === undefined) return { did: "refused", ok: false, said: failedSaid, move: null };
    if (count(move, from) >= mostTakes) return { did: "refused", ok: false, said: fullSaid, move: id };
    if ((await change(id, (one) => ({ ...one, takes: [...one.takes, { from, felt }] }))) !== "done") return { did: "failed", ok: false, said: notKeptSaid, move: id };
    const taken = count(move, from) + 1;
    const said = taken < needs ? `Got it. ${String(needs - taken)} more` : enoughSaid;
    if (lesson?.id === id) lesson = taken >= mostTakes ? null : { ...lesson, from, said, until: now() + lessonMs };
    return { did: "taught", ok: true, said, move: id };
  };

  const act = async (who: { id: string; name: string }, drawn: Drawn): Promise<Answer> => {
    const learning = lessonNow();
    const short = drawn.felt.length < leastReadings || isStill(drawn.felt);
    if (learning !== null) {
      if (!short) return inTurn(() => teach(learning.id, drawn));
      if (lesson !== null) lesson = { ...lesson, said: shortSaid, until: now() + lessonMs };
      return { did: "short", ok: false, said: shortSaid, move: null };
    }
    if (does.driving()) return { did: "refused", ok: false, said: drivingSaid, move: null };
    if (short) return { did: "short", ok: false, said: shortSaid, move: null };
    if (!moves.some((move) => count(move, drawn.from) >= needs)) return { did: "unsure", ok: false, said: noneSaid, move: null };
    const { is } = knowing(drawn.from).guess(drawn.felt);
    const move = moves.find((one) => one.id === is);
    if (move === undefined) return { did: "unsure", ok: false, said: unsureSaid, move: null };
    if (move.does === null) {
      const said = `${move.name}: ${doesNothing.toLowerCase()}`;
      does.tell(said);
      return { did: "ran", ok: true, said, move: move.id };
    }
    const words = `${move.name}: ${wordsOf(move.does, does.title)}`;
    const running = does.run(move.does, who, move.name).catch((): RunDone => ({ ok: false, why: "failed", said: failedSaid })).then((done): Answer => ({ did: done.ok ? "ran" : "failed", ok: done.ok, said: done.said === "" ? words : `${move.name}: ${done.said}`, move: move.id }));
    let timer: NodeJS.Timeout | undefined;
    const soon = new Promise<null>((then) => (timer = setTimeout(then, answerMs, null)));
    const done = await Promise.race([running, soon]);
    clearTimeout(timer);
    if (done !== null) return done;
    void running.then((late) => {
      if (last !== null && last.boot === drawn.boot && last.n === drawn.n) last = { ...last, ...late };
    });
    return { did: "ran", ok: true, said: words, move: move.id };
  };

  return {
    async load() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        text = "";
      }
      const kept = Buffer.byteLength(text) > mostBytes ? null : readFileOf(text);
      if (kept !== null) {
        moves = kept;
        return;
      }
      damaged = true;
      does.note?.("the moves in the air couldn't be read, so there are none and none can be changed until the file is mended or removed");
    },
    view() {
      const learning = lessonNow();
      const taught = moves.find((move) => move.id === learning?.id);
      const alike = new Map(froms.flatMap((from) => knowing(from).alike).map((pair) => [pair.join(), pair]));
      return {
        moves: moves.map((move) => {
          const from = mostFelt(move);
          const newest = move.takes.findLast((take) => take.from === from);
          return { id: move.id, name: move.name, does: move.does, words: wordsOf(move.does, does.title), takes: Object.fromEntries(froms.map((one) => [one, count(move, one)]).filter(([, many]) => many !== 0)), ready: count(move, from) >= needs, shape: newest === undefined ? null : evenly(trimmed(newest.felt), shapePoints).map((one) => one.map(Math.round)) };
        }),
        needs,
        mostTakes,
        mostMoves,
        lesson: learning === null || taught === undefined ? null : { id: learning.id, taken: count(taught, learning.from ?? mostFelt(taught)), needs, endsInMs: learning.until - now(), said: learning.said },
        alike: [...alike.values()],
        last: last === null ? null : { agoMs: now() - last.at, did: last.did, ok: last.ok, said: last.said, move: last.move, felt: last.felt },
        damaged,
      };
    },
    drawn({ who, ...from }, move) {
      const before = answered.get(who);
      if (before !== undefined && before.boot === move.boot && move.n <= before.n) return before.answer;
      const answer = act(from, move).then((done) => {
        last = { ...done, at: now(), felt: move.felt, boot: move.boot, n: move.n };
        if (done.did === "taught") does.tell(`${moves.find((one) => one.id === done.move)?.name ?? "A move"}: ${done.said}`);
        if (["unsure", "short", "refused"].includes(done.did)) does.tell(done.said);
        return done;
      });
      answered.delete(who);
      answered.set(who, { boot: move.boot, n: move.n, answer });
      for (const oldest of [...answered.keys()].slice(0, -8)) answered.delete(oldest);
      return answer;
    },
    add: (name, ref) =>
      inTurn(async () => {
        if (moves.length >= mostMoves) return "full";
        if (moves.some((move) => move.name.toLowerCase() === name.toLowerCase())) return "name taken";
        const id = `m${String(1 + Math.max(0, ...moves.map((move) => Number(move.id.slice(1)))))}`;
        return keep([...moves, { id, name, does: ref, takes: [] }]);
      }),
    change: (id, to) =>
      inTurn(async () => {
        if (to.name !== undefined && moves.some((move) => move.id !== id && move.name.toLowerCase() === to.name?.toLowerCase())) return "name taken";
        return change(id, (move) => ({ ...move, ...(to.name === undefined ? {} : { name: to.name }), ...(to.does === undefined ? {} : { does: to.does }) }));
      }),
    remove: (id) => inTurn(async () => (moves.some((move) => move.id === id) ? keep(moves.filter((move) => move.id !== id)) : "unknown")),
    lesson(id, on) {
      const move = moves.find((one) => one.id === id);
      if (move === undefined) return "unknown";
      if (!on) {
        if (lesson?.id === id) lesson = null;
        return "done";
      }
      if (froms.every((from) => count(move, from) >= mostTakes)) return "full";
      const left = needs - count(move, mostFelt(move));
      lesson = { id, until: now() + lessonMs, from: null, said: left === needs ? "" : left > 0 ? `${String(left)} more` : "" };
      return "done";
    },
    forget: (id, what) => inTurn(() => change(id, (move) => ({ ...move, takes: what === "all" ? [] : move.takes.slice(0, -1) }))),
  };
}
