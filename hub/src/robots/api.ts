import { readControls, type Controls } from "./controls.js";
import { fits, limits as runLimits, nodeId, readLanes, readNodes, readSettings, type Lane, type Settings, type TreeNode } from "./evolve.js";
import type { Frames, Outcome } from "./goals.js";
import { readRobot, type Robot } from "./model.js";
import { readDrawer } from "../circuits/owned.js";
import { damagedWords, savingInit } from "../studio/autosave.js";

export type Summary = { id: string; name: string; rev: number; changed: string; parts: number; motors: number; grams: number };
export type Listing = { robots: Summary[]; open: string | null; most: number };
export type Saved = { id: string; name: string; rev: number; changed: string; robot: Robot };
export type Current = { id?: string; rev: number; name: string; robot: Robot };
export type Failure = { ok: false; why: "login" | "offline" | "refused" | "damaged" | "gone" | "stale" | "odd"; words: string; current?: Current };
export type Reply<T> = { ok: true; value: T } | Failure;
export type RunState = "running" | "done" | "stopped" | "failed";
export type RunSummary = { id: string; name: string; robot: string; robotName: string; parent: { run: string; node: string } | null; goal: Settings["goal"]; kind: Settings["kind"]; hidden: number; bodies: boolean; seed: number; size: number; state: RunState; why: string | null; gen: number; until: { gen: number; at: string | null }; best: number | null; bestNode: string | null; alive: number; nodes: number; started: string; changed: string; perMinute: number | null; memory: number | null };
export type RunView = RunSummary & { base: Robot; tree: TreeNode[]; branches: Lane[] };
export type Runs = { runs: RunSummary[]; going: string | null; paused: boolean; down: boolean; most: number };
export type TryRow = { id: string; challenge: string; who: "you" | "evolver"; name: string; score: number; facts: string; at: string };
export type Board = { id: string; name: string; rules: string[]; unit: string; better: "more" | "less"; mark: number | null; board: TryRow[] };
export type Tried = { scored: false; why: string; facts: string } | { scored: true; score: number; facts: string; place: number; board: TryRow[] };
export type DriveNow = { driving: { robot: string; name: string } | null; padSay: string; older?: true };
export type Replay = { robot: Robot; frames: Frames; outcome: Outcome };

const idPattern = /^[0-9a-f]{8}$/;
export const loginWords = "Log in on the hub's main page first, then come back.";
export const offlineWords = "the hub didn't answer";
export const oddWords = "the hub's answer wasn't what this page expects";
export const damaged = damagedWords("robots", "robots.json");

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clean(value: unknown, most: number): string | null {
  return typeof value === "string" ? [...value].filter((char) => char >= " " && char !== "\u007f").join("").slice(0, most) : null;
}

function whole(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

export function readSummary(value: unknown): Summary | null {
  if (!isObject(value)) return null;
  const name = clean(value.name, 40);
  const changed = clean(value.changed, 30);
  const rev = whole(value.rev);
  const parts = whole(value.parts);
  const motors = whole(value.motors);
  if (typeof value.id !== "string" || !idPattern.test(value.id) || name === null || name === "" || changed === null || rev === null || rev < 1 || parts === null || motors === null || typeof value.grams !== "number" || !Number.isFinite(value.grams)) return null;
  return { id: value.id, name, rev, changed, parts, motors, grams: value.grams };
}

export function readListing(value: unknown): Listing | null {
  if (!isObject(value) || !Array.isArray(value.robots)) return null;
  const robots: Summary[] = [];
  for (const raw of value.robots as unknown[]) {
    const summary = readSummary(raw);
    if (summary === null) return null;
    robots.push(summary);
  }
  const open = typeof value.open === "string" && robots.some((one) => one.id === value.open) ? value.open : null;
  return { robots, open, most: whole(value.most) ?? 30 };
}

export function readCurrent(value: unknown): Current | null {
  if (!isObject(value)) return null;
  const name = clean(value.name, 40);
  const rev = whole(value.rev);
  const read = readRobot(value.robot);
  if (name === null || name === "" || rev === null || rev < 1 || "problem" in read) return null;
  return { ...(typeof value.id === "string" && idPattern.test(value.id) ? { id: value.id } : {}), rev, name, robot: read.robot };
}

export function readSaved(value: unknown): Saved | null {
  const current = readCurrent(value);
  if (current === null || !isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id)) return null;
  return { ...current, id: value.id, changed: clean(value.changed, 30) ?? "" };
}

export function readDone(value: unknown): { robot: Summary; rev: number } | null {
  if (!isObject(value)) return null;
  const robot = readSummary(value.robot);
  const rev = whole(value.rev);
  return robot === null || rev === null || rev < 1 ? null : { robot, rev };
}

const states: readonly string[] = ["running", "done", "stopped", "failed"];

function numberOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function readParent(value: unknown): { ok: true; parent: RunSummary["parent"] } | null {
  if (value === null) return { ok: true, parent: null };
  if (!isObject(value) || typeof value.run !== "string" || !idPattern.test(value.run) || typeof value.node !== "string" || !nodeId.test(value.node)) return null;
  return { ok: true, parent: { run: value.run, node: value.node } };
}

export function readRunSummary(value: unknown): RunSummary | null {
  if (!isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id) || typeof value.robot !== "string" || !idPattern.test(value.robot) || typeof value.state !== "string" || !states.includes(value.state)) return null;
  const name = clean(value.name, 40);
  const robotName = clean(value.robotName, 40);
  const settings = readSettings({ goal: value.goal, seed: value.seed, size: value.size, kind: value.kind, hidden: value.hidden, bodies: value.bodies });
  const parent = readParent(value.parent);
  const until = value.until;
  const gen = whole(value.gen);
  const alive = whole(value.alive);
  const nodes = whole(value.nodes);
  const toGen = isObject(until) ? whole(until.gen) : null;
  const best = value.best;
  const bestNode = value.bestNode;
  if (name === null || name === "" || robotName === null || settings === null || parent === null || !isObject(until) || toGen === null || gen === null || gen > runLimits.generations || alive === null || nodes === null) return null;
  if (!numberOrNull(best) || (bestNode !== null && (typeof bestNode !== "string" || !nodeId.test(bestNode))) || (best === null) !== (bestNode === null) || !numberOrNull(value.perMinute) || !numberOrNull(value.memory)) return null;
  if ((value.why !== null && typeof value.why !== "string") || (until.at !== null && typeof until.at !== "string")) return null;
  return { id: value.id, name, robot: value.robot, robotName, parent: parent.parent, ...settings, state: value.state as RunState, why: clean(value.why, 200), gen, until: { gen: toGen, at: clean(until.at, 30) }, best, bestNode, alive, nodes, started: clean(value.started, 30) ?? "", changed: clean(value.changed, 30) ?? "", perMinute: value.perMinute, memory: value.memory };
}

export function readRuns(value: unknown): Runs | null {
  if (!isObject(value) || !Array.isArray(value.runs)) return null;
  const runs: RunSummary[] = [];
  for (const raw of value.runs as unknown[]) {
    const one = readRunSummary(raw);
    if (one === null) return null;
    runs.push(one);
  }
  return { runs, going: typeof value.going === "string" ? value.going : null, paused: value.paused === true, down: value.down === true, most: whole(value.most) ?? 24 };
}

export function readRunView(value: unknown): RunView | null {
  const summary = readRunSummary(value);
  if (summary === null || !isObject(value)) return null;
  const base = readRobot(value.base);
  const tree = readNodes(value.tree);
  if ("problem" in base || tree === null) return null;
  const branches = readLanes(value.branches, tree);
  const { goal, seed, size, kind, hidden, bodies } = summary;
  if (branches === null || !fits({ v: 1, settings: { goal, seed, size, kind, hidden, bodies }, gen: summary.gen, rand: 0, branches: [], nodes: tree }, base.robot)) return null;
  return { ...summary, base: base.robot, tree, branches };
}

function readTryRow(value: unknown): TryRow | null {
  if (!isObject(value) || typeof value.id !== "string" || typeof value.score !== "number" || (value.who !== "you" && value.who !== "evolver")) return null;
  return { id: value.id, challenge: String(value.challenge), who: value.who, name: clean(value.name, 40) ?? "", score: value.score, facts: clean(value.facts, 200) ?? "", at: clean(value.at, 30) ?? "" };
}

function readRows(value: unknown): TryRow[] | null {
  if (!Array.isArray(value)) return null;
  const rows: TryRow[] = [];
  for (const raw of value as unknown[]) {
    const row = readTryRow(raw);
    if (row === null) return null;
    rows.push(row);
  }
  return rows;
}

export function readBoards(value: unknown): Board[] | null {
  if (!isObject(value) || !Array.isArray(value.challenges)) return null;
  const boards: Board[] = [];
  for (const raw of value.challenges as unknown[]) {
    if (!isObject(raw) || typeof raw.id !== "string" || !Array.isArray(raw.rules)) return null;
    const rows = readRows(raw.board);
    if (rows === null) return null;
    boards.push({ id: raw.id, name: clean(raw.name, 60) ?? "", rules: raw.rules.map((rule) => clean(rule, 240) ?? ""), unit: clean(raw.unit, 12) ?? "", better: raw.better === "less" ? "less" : "more", mark: typeof raw.mark === "number" ? raw.mark : null, board: rows });
  }
  return boards;
}

export function readTried(value: unknown): Tried | null {
  if (!isObject(value)) return null;
  if (value.scored === false) return { scored: false, why: clean(value.why, 200) ?? "", facts: clean(value.facts, 200) ?? "" };
  const rows = readRows(value.board);
  if (value.scored !== true || typeof value.score !== "number" || rows === null) return null;
  return { scored: true, score: value.score, facts: clean(value.facts, 200) ?? "", place: typeof value.place === "number" ? value.place : -1, board: rows };
}

export function readDriveNow(value: unknown): DriveNow | null {
  if (!isObject(value)) return null;
  const padSay = clean(value.padSay, 300);
  if (padSay === null) return null;
  if (value.driving === null) return { driving: null, padSay };
  if (!isObject(value.driving) || typeof value.driving.robot !== "string" || !idPattern.test(value.driving.robot)) return null;
  return { driving: { robot: value.driving.robot, name: clean(value.driving.name, 40) ?? "" }, padSay, ...(value.older === true ? { older: true as const } : {}) };
}

export function readDriveOn(value: unknown): (DriveNow & { say: string }) | null {
  const now = readDriveNow(value);
  const say = isObject(value) ? clean(value.say, 400) : null;
  return now === null || say === null ? null : { ...now, say };
}

export function readKeptControls(value: unknown): { controls: Controls | null; aside?: string } | null {
  if (!isObject(value)) return null;
  const aside = typeof value.aside === "string" ? { aside: value.aside } : {};
  if (value.controls === null) return { controls: null, ...aside };
  const controls = readControls(value.controls);
  return controls === null ? null : { controls, ...aside };
}

export function readSaid(value: unknown): string | null {
  return isObject(value) ? clean(value.say, 200) : null;
}

export function sentence(words: string): string {
  const said = words.trim();
  return said === "" ? "" : `${said.charAt(0).toUpperCase()}${said.slice(1)}${/[.!?]$/.test(said) ? "" : "."}`;
}

function errorOf(json: unknown): string {
  const words = isObject(json) ? clean(json.error, 200) : null;
  return words === null || words === "" ? "the hub said no" : words;
}

export type Ask = (method: string, path: string, body?: unknown, saving?: { key?: string }) => Promise<{ status: number; json: unknown } | null>;

export const waitMs = { read: 10_000, big: 30_000, attempt: 80_000, file: 120_000 } as const;

export function waitFor(method: string, path: string): number {
  if (path.endsWith("/tries")) return waitMs.attempt;
  return method === "GET" && !/^\/api\/robots\/runs\/[0-9a-f]{8}$/.test(path) ? waitMs.read : waitMs.big;
}

export const askHub: Ask = async (method, path, body, saving) => {
  try {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const more = saving === undefined || text === undefined ? { headers: {} } : savingInit(text, saving.key);
    const response = await fetch(path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(waitFor(method, path)), ...more, headers: { ...more.headers, ...(text === undefined ? {} : { "content-type": "application/json" }) }, body: text });
    const json: unknown = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return null;
  }
};

async function asked<T>(ask: Ask, method: string, path: string, body: unknown, read: (json: unknown) => T | null, saving?: { key?: string }): Promise<Reply<T>> {
  const reply = await ask(method, path, body, saving);
  if (reply === null) return { ok: false, why: "offline", words: offlineWords };
  if (reply.status === 401) return { ok: false, why: "login", words: loginWords };
  if (reply.status === 404) return { ok: false, why: "gone", words: errorOf(reply.json) };
  if (reply.status === 409 && isObject(reply.json) && reply.json.damaged === true) return { ok: false, why: "damaged", words: damaged };
  if (reply.status === 409 && isObject(reply.json) && reply.json.current !== undefined) {
    const current = readCurrent(reply.json.current);
    return current === null ? { ok: false, why: "odd", words: oddWords } : { ok: false, why: "stale", words: errorOf(reply.json), current };
  }
  if (reply.status < 200 || reply.status > 299) return { ok: false, why: reply.status >= 500 && reply.status !== 503 ? "offline" : "refused", words: reply.status >= 500 && !isObject(reply.json) ? offlineWords : errorOf(reply.json) };
  const value = read(reply.json);
  return value === null ? { ok: false, why: "odd", words: oddWords } : { ok: true, value };
}

export type Hub = ReturnType<typeof createHub>;

export type Reach = "there" | "away" | "out";

export function reachOf(reply: { status: number; json: unknown } | null): Reach {
  if (reply === null || (reply.status >= 500 && !isObject(reply.json))) return "away";
  return reply.status === 401 ? "out" : "there";
}

function createReach() {
  const listeners = new Set<(reach: Reach) => void>();
  let now: Reach = "there";
  return {
    now: (): Reach => now,
    heard(next: Reach): void {
      if (next === now) return;
      now = next;
      for (const listener of listeners) listener(next);
    },
    listen(listener: (reach: Reach) => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export function createHub(given: Ask = askHub) {
  const reach = createReach();
  const ask: Ask = async (...sent) => {
    const reply = await given(...sent);
    reach.heard(reachOf(reply));
    return reply;
  };
  const run = (json: unknown): RunSummary | null => (isObject(json) ? readRunSummary(json.run) : null);
  return {
    reach: { now: reach.now, listen: reach.listen },
    list: () => asked(ask, "GET", "/api/robots", undefined, readListing),
    get: (id: string) => asked(ask, "GET", `/api/robots/${id}`, undefined, readSaved),
    add: (name: string, robot: Robot, key?: string) => asked(ask, "POST", "/api/robots", { name, robot }, readDone, { key }),
    save: (id: string, rev: number, fields: { name?: string; robot?: Robot }) => asked(ask, "PUT", `/api/robots/${id}`, { rev, ...fields }, readDone, {}),
    copy: (id: string) => asked(ask, "POST", `/api/robots/${id}/copy`, {}, readDone),
    remove: (id: string) => asked(ask, "DELETE", `/api/robots/${id}`, undefined, readListing),
    open: (id: string | null) => asked(ask, "PUT", "/api/robots/open", { id }, (json) => (isObject(json) ? true : null)),
    runs: () => asked(ask, "GET", "/api/robots/runs", undefined, readRuns),
    run: (id: string) => asked(ask, "GET", `/api/robots/runs/${id}`, undefined, readRunView),
    start: (robot: string, name: string, settings: Settings, generations: number, minutes: number | null) => asked(ask, "POST", "/api/robots/runs", { robot, name, settings, until: { generations, minutes } }, run),
    stop: (id: string) => asked(ask, "POST", `/api/robots/runs/${id}/stop`, {}, run),
    carryOn: (id: string, generations: number, minutes: number | null) => asked(ask, "POST", `/api/robots/runs/${id}/carry-on`, { generations, minutes }, run),
    stopBranch: (id: string, branch: number) => asked(ask, "POST", `/api/robots/runs/${id}/branches/${branch}/stop`, {}, readRunView),
    split: (id: string, node: string) => asked(ask, "POST", `/api/robots/runs/${id}/split`, { node }, readRunView),
    fork: (id: string, node: string, name: string, goal: string, generations: number) => asked(ask, "POST", `/api/robots/runs/${id}/fork`, { node, name, goal, generations }, run),
    keep: (id: string, node: string, name: string) => asked(ask, "POST", `/api/robots/runs/${id}/keep`, { node, name }, readDone),
    rename: (id: string, name: string) => asked(ask, "PUT", `/api/robots/runs/${id}`, { name }, run),
    removeRun: (id: string) => asked(ask, "DELETE", `/api/robots/runs/${id}`, undefined, (json) => (isObject(json) ? true : null)),
    onWall: async (run: string | null): Promise<Reply<string>> => {
      const got = await asked(ask, "POST", "/api/robots/wall", run === null ? {} : { run }, (json) => (isObject(json) ? { said: readSaid(json), shown: json.shown !== false } : null));
      if (!got.ok) return got;
      if (got.value.said === null) return { ok: false, why: "odd", words: oddWords };
      return got.value.shown ? { ok: true, value: got.value.said } : { ok: false, why: "refused", words: got.value.said };
    },
    driveNow: () => asked(ask, "GET", "/api/robots/drive", undefined, readDriveNow),
    driveOn: (robot: string) => asked(ask, "POST", "/api/robots/drive", { robot }, readDriveOn),
    driveStop: () => asked(ask, "POST", "/api/robots/drive/stop", {}, readDriveNow),
    controls: (id: string) => asked(ask, "GET", `/api/robots/${id}/controls`, undefined, readKeptControls),
    setControls: (id: string, controls: Controls | null) => asked(ask, "PUT", `/api/robots/${id}/controls`, { controls }, readKeptControls),
    drawer: () => asked(ask, "GET", "/api/parts", undefined, readDrawer),
    boards: () => asked(ask, "GET", "/api/robots/challenges", undefined, readBoards),
    attempt: (challenge: string, from: { saved: string } | { run: string; node: string }) => asked(ask, "POST", `/api/robots/challenges/${challenge}/tries`, from, readTried),
    tried: (id: string) => asked(ask, "GET", `/api/robots/challenges/tries/${id}`, undefined, (json) => (isObject(json) ? readCurrent({ rev: 1, name: json.name, robot: json.robot }) : null)),
    removeTry: (id: string) => asked(ask, "DELETE", `/api/robots/challenges/tries/${id}`, undefined, (json) => (isObject(json) ? true : null)),
    toPrintList: (text: string, note: string) => asked(ask, "POST", "/api/print-list", { text, note }, (json) => (isObject(json) && isObject(json.item) && typeof json.item.id === "string" ? { id: json.item.id } : null)),
    linkPrint: (item: string, model: string, title: string) => asked(ask, "PUT", `/api/print-list/${item}/model`, { id: model, title }, (json) => (isObject(json) ? true : null)),
    models: () => asked(ask, "GET", "/api/model-library", undefined, (json) => (isObject(json) && Array.isArray(json.models) ? (json.models as unknown[]).flatMap((one) => (isObject(one) && typeof one.id === "string" && /^[a-z0-9][a-z0-9-]{0,39}$/.test(one.id) && (one.type === "stl" || one.type === "3mf") ? [{ id: one.id, title: clean(one.title, 80) ?? one.id, type: one.type as "stl" | "3mf" }] : [])) : null)),
  };
}

export async function uploadModel(name: string, bytes: Uint8Array): Promise<Reply<{ id: string }>> {
  try {
    const response = await fetch("/api/model-library/upload", { method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(waitMs.file), headers: { "Content-Type": "application/octet-stream", "File-Name": encodeURIComponent(name) }, body: bytes as unknown as BodyInit });
    const json: unknown = await response.json().catch(() => null);
    if (response.status === 401) return { ok: false, why: "login", words: loginWords };
    if (response.status !== 201 || !isObject(json) || !isObject(json.model) || typeof json.model.id !== "string") return { ok: false, why: "refused", words: errorOf(json) };
    return { ok: true, value: { id: json.model.id } };
  } catch {
    return { ok: false, why: "offline", words: offlineWords };
  }
}

export async function modelBytes(id: string, type: "stl" | "3mf"): Promise<Uint8Array | null> {
  try {
    const response = await fetch(type === "stl" ? `/api/model-library/${id}/file` : `/api/model-library/${id}/mesh/first`, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(waitMs.file) });
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
