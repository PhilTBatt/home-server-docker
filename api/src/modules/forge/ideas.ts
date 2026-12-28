import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { dirname } from "node:path";
import { asideAt } from "../../aside.js";
import { saveAtomically } from "../auth/sessions.js";
import { londonDayOf } from "../rtt/clock.js";
import { applyOps, readDesign, readName, readOps, readWords, type Design, type Op } from "./model.js";

export const ideasWaitMs = 90_000;
export const ideasWorkMs = 420_000;
export const ideasKeptMs = 10 * 60_000;
export const jarvisSeenMs = 45_000;
export const defaultIdeasADay = 20;
export const mostIdeasADay = 200;
export const takesEach = 4;
export const mostNodes = 60;
export const mostRequest = 400;
export const mostThing = 80;
export const mostWhy = 200;
export const ideasFile = "/data/forge-ideas.json";
export const ideasFileMostBytes = 6 * 1024 * 1024;
export const workIdPattern = /^[0-9a-f]{16}$/;
export const nodeIdPattern = /^n[1-9][0-9]{0,2}$/;
export const workKinds = ["takes", "change", "thing", "photo"] as const;
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const;
export const failureWords = [...jarvisFailures, "no-jarvis"] as const;

export type WorkKind = (typeof workKinds)[number];
export type IdeasFailure = (typeof failureWords)[number];
export type Node = { id: string; parent: string | null; name: string; why: string; design: Design };
export type Tree = { request: string; changed: string; nodes: Node[] };
export type Photo = { bytes: Buffer; width: number; height: number };
export type Asking =
  | { kind: "takes"; request: string; from: string | null }
  | { kind: "change"; request: string; id: string; rev: number; design: Design }
  | { kind: "thing"; request: string }
  | { kind: "photo"; photo: Photo };
export type Taken = { id: string; kind: WorkKind; request: string; nudge: string; design: Design | null; photo: Photo | null };
export type Asked = { work: string } | { refused: "busy" | "day" | "no such take" | "tree full" };
export type Result =
  | { kind: "takes"; nodes: string[] }
  | { kind: "change"; design: string; rev: number; ops: Op[]; words: string[] }
  | { kind: "thing" | "photo"; name: string; design: Design };
export type Answered = { changed: "done"; result: Result } | { changed: "bad answer"; why: string } | { changed: "unknown" } | { changed: "wrong state" };
export type IdeasView = { jarvis: boolean; today: number; most: number; work: { id: string; kind: WorkKind; state: "waiting" | "working" } | null; done: ({ id: string } & Result) | null; failed: { kind: WorkKind; why: IdeasFailure; says: string } | null; tree: { request: string; nodes: number } | null };

export const failureSays: Readonly<Record<IdeasFailure, string>> = {
  "no-jarvis": "Jarvis isn't running, so nobody could ask Claude. Start him and ask again",
  "claude-failed": "Claude couldn't be reached. Try again shortly",
  "bad-answer": "Claude's answer wasn't a design the studio could read. Ask again, perhaps with other words",
  "too-slow": "It took too long, so it was stopped. Try again, or ask for something simpler",
  guest: "The hub went into guest mode, so the request was dropped unsent",
  locked: "The hub was locked down, so the request was dropped unsent",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysAre(value: Record<string, unknown>, keys: string): boolean {
  return Object.keys(value).sort().join(",") === keys;
}

export function forModel(design: Design): Design {
  return { ...design, note: "", parts: design.parts.map((part) => ({ ...part, does: "" })) };
}

function ownDesign(value: unknown): { design: Design } | { problem: string } {
  const read = readDesign(value);
  if ("problem" in read) return read;
  if (read.design.parts.length === 0) return { problem: "A design from Claude needs at least one part." };
  return read;
}

export function readTakes(value: unknown): { takes: { name: string; why: string; design: Design }[] } | { problem: string } {
  if (!isObject(value) || !keysAre(value, "takes") || !Array.isArray(value.takes) || value.takes.length !== takesEach) return { problem: `Send { takes }: exactly ${takesEach} of them.` };
  const takes: { name: string; why: string; design: Design }[] = [];
  for (const one of value.takes as unknown[]) {
    if (!isObject(one) || !keysAre(one, "design,name,why")) return { problem: "A take has name, why and design." };
    const name = readName(one.name);
    const why = readWords(one.why, mostWhy);
    if (name === null || why === null || why === "") return { problem: "A take's name and why are short plain words." };
    const read = ownDesign(one.design);
    if ("problem" in read) return { problem: `'${name}': ${read.problem}` };
    takes.push({ name, why, design: { ...read.design, note: "", sure: "mine" } });
  }
  return { takes };
}

export function readChange(value: unknown, design: Design): { ops: Op[]; words: string[] } | { problem: string } {
  if (!isObject(value) || !keysAre(value, "ops")) return { problem: "Send { ops }." };
  const read = readOps(value.ops);
  if ("problem" in read) return read;
  if (read.ops.some((op) => op.op === "does" || op.op === "note")) return { problem: "A change from Claude can't write a part's does or the design's note." };
  const done = applyOps(design, read.ops);
  if ("problem" in done) return done;
  return { ops: read.ops, words: done.words };
}

export function readThing(value: unknown): { name: string; design: Design } | { problem: string } {
  if (!isObject(value) || !keysAre(value, "design,name")) return { problem: "Send { name, design }." };
  const name = readName(value.name);
  if (name === null) return { problem: "The name is short plain words." };
  const read = ownDesign(value.design);
  if ("problem" in read) return read;
  if (read.design.sure === "mine") return { problem: "A model of a real thing says how sure it is: known or guess." };
  if (read.design.note === "") return { problem: "A model of a real thing says in its note what's simplified or left out." };
  return { name, design: read.design };
}

export function readTree(value: unknown): Tree | null {
  if (!isObject(value) || !keysAre(value, "changed,nodes,request,v") || value.v !== 1) return null;
  const request = readWords(value.request, mostRequest);
  if (request === null || typeof value.changed !== "string" || Number.isNaN(Date.parse(value.changed)) || !Array.isArray(value.nodes) || value.nodes.length > mostNodes) return null;
  const nodes: Node[] = [];
  for (const one of value.nodes as unknown[]) {
    if (!isObject(one) || !keysAre(one, "design,id,name,parent,why")) return null;
    const name = readName(one.name);
    const why = readWords(one.why, mostWhy);
    const read = readDesign(one.design);
    if (typeof one.id !== "string" || !nodeIdPattern.test(one.id) || nodes.some((other) => other.id === one.id) || name === null || why === null || "problem" in read) return null;
    if (one.parent !== null && !nodes.some((other) => other.id === one.parent)) return null;
    nodes.push({ id: one.id, parent: one.parent as string | null, name, why, design: read.design });
  }
  return { request, changed: new Date(value.changed).toISOString(), nodes };
}

function keptTree(value: unknown): Tree | null {
  const cleared = isObject(value) && value.v === 1 && value.request === "" && Array.isArray(value.nodes) && value.nodes.length === 0;
  return cleared ? { request: "", changed: new Date(0).toISOString(), nodes: [] } : readTree(value);
}

type Work = { id: string; asking: Asking; at: number; state: "waiting" | "taken" };

export type IdeasDesk = {
  ask(asking: Asking, at: number): Asked;
  take(at: number): Taken | null;
  polled(at: number): void;
  drop(why: "guest" | "locked", at: number): boolean;
  answer(id: string, answer: unknown, at: number): Promise<Answered>;
  fail(id: string, why: IdeasFailure, at: number): "done" | "unknown" | "wrong state";
  landed(id: string): boolean;
  view(at: number): Promise<IdeasView>;
  tree(): Promise<Tree | null>;
  clear(): Promise<void>;
  forget(): Promise<void>;
  aside(): Promise<string | null>;
  kept(): Promise<{ items: number; oldest: string | null }>;
  waitForWork(ms: number, signal: AbortSignal): Promise<void>;
  sweep(at: number): void;
  held(): { bytes: number };
};

export function createIdeasDesk(options: { most?: number; file?: string; save?: (file: string, text: string) => Promise<void>; note?: (line: string) => void } = {}): IdeasDesk {
  const most = options.most ?? defaultIdeasADay;
  const file = options.file ?? ideasFile;
  const save =
    options.save ??
    (async (path: string, text: string) => {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await saveAtomically(path, text);
    });
  let work: Work | null = null;
  let done: { id: string; result: Result; at: number } | null = null;
  let failed: { kind: WorkKind; why: IdeasFailure; says: string; at: number } | null = null;
  let day = { date: "", count: 0 };
  let seen = Number.NEGATIVE_INFINITY;
  let tree: Tree | null | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  const waiters = new Set<() => void>();

  const loaded = async (): Promise<Tree | null> => {
    if (tree !== undefined) return tree;
    let text: string | null = "";
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") text = null;
    }
    let read: Tree | null = null;
    if (text !== null) {
      try {
        read = text.length > ideasFileMostBytes ? null : keptTree(JSON.parse(text));
      } catch {
        read = null;
      }
      if (read === null) {
        options.note?.("the ideas tree's file couldn't be read, so it's kept as .bad and it starts empty");
        await rename(file, `${file}.bad`).catch(() => undefined);
      }
    }
    tree = read !== null && read.nodes.length === 0 ? null : read;
    return tree;
  };
  const inTurn = <T>(job: () => Promise<T>): Promise<T> => {
    const next = queue.then(job, job);
    queue = next.catch(() => undefined);
    return next;
  };
  const write = async (next: Tree | null): Promise<void> => {
    await save(file, `${JSON.stringify(next === null ? { v: 1, request: "", changed: new Date(0).toISOString(), nodes: [] } : { v: 1, ...next })}\n`);
    tree = next;
  };
  function letGo(one: Work): void {
    if (one.asking.kind === "photo") one.asking = { kind: "photo", photo: { bytes: Buffer.alloc(0), width: 0, height: 0 } };
  }
  function end(why: IdeasFailure, at: number, says = failureSays[why]): void {
    if (work === null) return;
    failed = { kind: work.asking.kind, why, says, at };
    work = null;
  }
  function sweep(at: number): void {
    if (failed !== null && (at - failed.at >= ideasKeptMs || at < failed.at)) failed = null;
    if (done !== null && (at - done.at >= ideasKeptMs || at < done.at)) done = null;
    if (work === null) return;
    const age = at - work.at;
    if (age < 0) {
      letGo(work);
      work = null;
    } else if (work.state === "waiting" && age >= ideasWaitMs) end("no-jarvis", at);
    else if (work.state === "taken" && age >= ideasWorkMs) end("too-slow", at);
  }

  return {
    ask(asking, at) {
      sweep(at);
      if (work !== null) return { refused: "busy" };
      if (asking.kind === "takes" && asking.from !== null) {
        const now = tree ?? null;
        if (now === null || !now.nodes.some((node) => node.id === asking.from)) return { refused: "no such take" };
        if (now.nodes.length + takesEach > mostNodes) return { refused: "tree full" };
      }
      if (day.date !== londonDayOf(at)) day = { date: londonDayOf(at), count: 0 };
      if (day.count >= most) return { refused: "day" };
      day.count += 1;
      failed = null;
      done = null;
      work = { id: randomBytes(8).toString("hex"), asking, at, state: "waiting" };
      for (const wake of [...waiters]) wake();
      return { work: work.id };
    },
    take(at) {
      sweep(at);
      seen = at;
      if (work === null || work.state !== "waiting") return null;
      work.state = "taken";
      work.at = at;
      const asking = work.asking;
      if (asking.kind === "photo") {
        const photo = asking.photo;
        letGo(work);
        return { id: work.id, kind: "photo", request: "", nudge: "", design: null, photo };
      }
      if (asking.kind === "change") return { id: work.id, kind: "change", request: asking.request, nudge: "", design: forModel(asking.design), photo: null };
      if (asking.kind === "thing") return { id: work.id, kind: "thing", request: asking.request, nudge: "", design: null, photo: null };
      const now = tree ?? null;
      const from = asking.from === null ? null : (now?.nodes.find((node) => node.id === asking.from) ?? null);
      return { id: work.id, kind: "takes", request: from === null || now === null ? asking.request : now.request, nudge: from === null ? "" : asking.request, design: from === null ? null : forModel(from.design), photo: null };
    },
    polled(at) {
      seen = at;
    },
    drop(why, at) {
      sweep(at);
      if (work === null || work.state !== "waiting") return false;
      end(why, at);
      return true;
    },
    answer(id, answer, at) {
      return inTurn(async (): Promise<Answered> => {
        sweep(at);
        if (work === null || work.id !== id) return { changed: "unknown" };
        if (work.state !== "taken") return { changed: "wrong state" };
        const mine = work;
        const asking = work.asking;
        const bad = (why: string): Answered => {
          end("bad-answer", at, /^(Send|A take) /.test(why) ? failureSays["bad-answer"] : `Claude's answer wasn't one the studio could use: ${why}`);
          return { changed: "bad answer", why };
        };
        let result: Result;
        if (asking.kind === "takes") {
          const read = readTakes(answer);
          if ("problem" in read) return bad(read.problem);
          const before = await loaded();
          if (work !== mine) return { changed: "unknown" };
          const grown = asking.from !== null && before !== null && before.nodes.some((node) => node.id === asking.from);
          if (asking.from !== null && !grown) return bad("the take it grew from is gone");
          const nodes = grown && before !== null ? [...before.nodes] : [];
          if (nodes.length + takesEach > mostNodes) return bad("the tree is full");
          let number = nodes.reduce((top, node) => Math.max(top, Number(node.id.slice(1))), 0);
          const added: string[] = [];
          for (const take of read.takes) {
            number += 1;
            nodes.push({ id: `n${number}`, parent: grown ? asking.from : null, name: take.name, why: take.why, design: take.design });
            added.push(`n${number}`);
          }
          try {
            await write({ request: grown && before !== null ? before.request : asking.request, changed: new Date(at).toISOString(), nodes });
          } catch {
            return bad("the ideas couldn't be saved on the hub");
          }
          if (work !== mine) return { changed: "unknown" };
          result = { kind: "takes", nodes: added };
        } else if (asking.kind === "change") {
          const read = readChange(answer, asking.design);
          if ("problem" in read) return bad(read.problem);
          result = { kind: "change", design: asking.id, rev: asking.rev, ops: read.ops, words: read.words };
        } else {
          const read = readThing(answer);
          if ("problem" in read) return bad(read.problem);
          result = { kind: asking.kind, name: read.name, design: asking.kind === "photo" ? { ...read.design, sure: "guess" } : read.design };
        }
        done = { id: mine.id, result, at };
        work = null;
        return { changed: "done", result };
      });
    },
    fail(id, why, at) {
      sweep(at);
      if (work === null || work.id !== id) return "unknown";
      if (work.state !== "taken") return "wrong state";
      end(why, at);
      return "done";
    },
    landed(id) {
      if (done === null || done.id !== id || done.result.kind === "takes") return false;
      done = null;
      return true;
    },
    async view(at) {
      sweep(at);
      const now = await loaded();
      return {
        jarvis: at - seen < jarvisSeenMs,
        today: day.date === londonDayOf(at) ? day.count : 0,
        most,
        work: work === null ? null : { id: work.id, kind: work.asking.kind, state: work.state === "waiting" ? "waiting" : "working" },
        done: done === null ? null : { id: done.id, ...done.result },
        failed: failed === null ? null : { kind: failed.kind, why: failed.why, says: failed.says },
        tree: now === null ? null : { request: now.request, nodes: now.nodes.length },
      };
    },
    tree: () => loaded(),
    clear() {
      return inTurn(async () => {
        await loaded();
        await write(null);
      });
    },
    forget() {
      if (work !== null) letGo(work);
      work = null;
      done = null;
      failed = null;
      return inTurn(async () => {
        await loaded();
        await write(null);
        await rm(`${file}.bad`, { force: true });
      });
    },
    async aside() {
      await loaded();
      return asideAt(file);
    },
    async kept() {
      const now = await loaded();
      return { items: now?.nodes.length ?? 0, oldest: now?.changed ?? null };
    },
    waitForWork(ms, signal) {
      if (work !== null && work.state === "waiting") return Promise.resolve();
      if (signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          waiters.delete(finish);
          signal.removeEventListener("abort", finish);
          resolve();
        };
        const timer = setTimeout(finish, ms);
        waiters.add(finish);
        signal.addEventListener("abort", finish, { once: true });
      });
    },
    sweep,
    held() {
      return { bytes: work !== null && work.asking.kind === "photo" ? work.asking.photo.bytes.length : 0 };
    },
  };
}
