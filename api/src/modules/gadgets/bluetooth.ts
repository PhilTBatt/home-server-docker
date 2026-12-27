import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ChoreLog, ChoreResult, Chores } from "../chores/chores.js";
import { cleanFrom } from "./presses.js";

export const bluetoothFile = "bluetooth.json";
export const bluetoothStepFile = "bluetooth-step.json";
export const bluetoothIdPattern = /^[0-9a-f]{12}$/;
export const bluetoothAsks = ["look", "on", "pair"] as const;
export const bluetoothNeeds = ["hardware", "hard", "switch", "bluez", "service", "refused", "quiet", "lines"] as const;
export const bluetoothSteps = ["looking", "pairing", "connecting", "ended"] as const;
export const bluetoothEnds = ["on", "off", "needs", "paired", "apart", "nothing", "forgotten", "refused", "gone", "stopped", "unanswered", "locked", "other", "loose", "away", "kept", "unknown"] as const;
export const bluetoothFails = ["old", "asleep", "lost", "slow", "failed"] as const;
export const mostPaired = 16;
export const mostNameChars = 40;
export const mostFileChars = 8_192;
export const stepLookMs = 1_000;
export const mostFollowMs = 8 * 60_000;
export const lastKeptMs = 15 * 60_000;
export const noNameSaid = "A controller with no name";

export const bluetoothWhys = {
  off: "Pairing a controller from the phone needs dev chores: set CHORES to on in api/.env",
  going: "The server is already busy with Bluetooth: wait for that to finish",
  busy: "The server's runner is busy with another job, and it does one at a time: try again in a few minutes",
  id: "There's no paired controller with that id: look at the list again",
} as const;

const hiddenAddress = /(?:[0-9a-f]{2}[^0-9a-z]{0,2}){5}[0-9a-f]{2}/i;
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

export type BluetoothAsk = (typeof bluetoothAsks)[number] | "forget";
export type BluetoothNeed = (typeof bluetoothNeeds)[number];
export type BluetoothStep = (typeof bluetoothSteps)[number];
export type BluetoothEnd = (typeof bluetoothEnds)[number] | (typeof bluetoothFails)[number];
export type PairedPad = { id: string; name: string; connected: boolean };
export type BluetoothRead = { at: string; on: boolean; needs: BluetoothNeed[]; pads: PairedPad[] };
export type StepRead = { step: BluetoothStep; said: (typeof bluetoothEnds)[number] | null; name: string | null; found: number; others: number; again: boolean };
export type PadHeard = { name: string | null; at: string | null; connected: boolean };
export type PadService = "none" | "quiet" | "on";
export type BluetoothView = {
  at: string | null;
  on: boolean | null;
  needs: BluetoothNeed[];
  pads: PairedPad[];
  service: PadService;
  doing: { what: BluetoothAsk; step: "asked" | BluetoothStep; seconds: number; others: number } | null;
  last: { what: BluetoothAsk; said: BluetoothEnd; name: string | null; found: number; others: number; again: boolean; at: string; heard: boolean } | null;
};
export type BluetoothRefused = { refused: string; status: 404 | 409 | 500 };
export type Bluetooth = {
  view(): Promise<BluetoothView>;
  ask(what: BluetoothAsk, id?: string): Promise<BluetoothView | BluetoothRefused>;
  settled(): Promise<void>;
};

export function isBluetoothJob(job: string): boolean {
  return bluetoothAsks.some((ask) => job === `bluetooth-${ask}`) || (job.startsWith("bluetooth-forget-") && bluetoothIdPattern.test(job.slice("bluetooth-forget-".length)));
}

function fieldsOf(text: string): Record<string, unknown> | null {
  if (text.length > mostFileChars) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function shownName(value: unknown): string {
  const name = cleanFrom(value)?.slice(0, mostNameChars).trim() ?? "";
  return name === "" || hiddenAddress.test(name) ? noNameSaid : name;
}

const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function readBluetooth(text: string): BluetoothRead | null {
  const file = fieldsOf(text);
  if (file === null || typeof file.at !== "string" || !stamp.test(file.at) || !Number.isFinite(Date.parse(file.at)) || typeof file.on !== "boolean" || !Array.isArray(file.needs) || !Array.isArray(file.pads)) return null;
  const pads: PairedPad[] = [];
  for (const one of (file.pads as unknown[]).slice(0, mostPaired)) {
    if (typeof one !== "object" || one === null) return null;
    const { id, name, connected } = one as Record<string, unknown>;
    if (typeof id !== "string" || !bluetoothIdPattern.test(id) || typeof connected !== "boolean" || pads.some((pad) => pad.id === id)) return null;
    pads.push({ id, name: shownName(name), connected });
  }
  return { at: file.at, on: file.on, needs: bluetoothNeeds.filter((need) => (file.needs as unknown[]).includes(need)), pads };
}

export function readStep(text: string, id: string): StepRead | null {
  const file = fieldsOf(text);
  const step = bluetoothSteps.find((one) => one === file?.step);
  if (file === null || file.id !== id || step === undefined || !isCount(file.found) || !isCount(file.others)) return null;
  return { step, said: bluetoothEnds.find((one) => one === file.said) ?? null, name: file.name === null || file.name === undefined ? null : shownName(file.name), found: file.found, others: file.others, again: file.again === true };
}

const plain = (name: string | null) => (name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function createBluetooth(options: {
  dir: string;
  chores: Chores;
  heard: () => readonly PadHeard[];
  service: () => PadService;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: ChoreLog;
}): Bluetooth {
  const clock = options.now ?? (() => new Date());
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => void setTimeout(done, ms).unref()));
  const results = join(options.dir, "results");
  let doing: { what: BluetoothAsk; step: "asked" | BluetoothStep; since: number; others: number } | null = null;
  let last: (Omit<NonNullable<BluetoothView["last"]>, "at" | "heard"> & { at: number; before: ReadonlySet<string> }) | null = null;
  let going: Promise<void> = Promise.resolve();

  const stepOf = async (id: string) => {
    const text = await readFile(join(results, bluetoothStepFile), "utf8").catch(() => null);
    return text === null ? null : readStep(text, id);
  };

  function endOf(result: ChoreResult | null, step: StepRead | null, what: BluetoothAsk): BluetoothEnd | null {
    if (result === null) return "lost";
    if (result.state === "waiting" || result.state === "running") return "slow";
    if (result.state === "dropped") return "asleep";
    if (result.state === "refused") return result.why === "that job isn't on the runner's list" ? "old" : "failed";
    if (what === "look") return result.exit === 0 ? null : "failed";
    return step?.step === "ended" && step.said !== null ? step.said : "failed";
  }

  async function follow(id: string, what: BluetoothAsk, before: ReadonlySet<string>): Promise<void> {
    let result: ChoreResult | null = null;
    for (let waited = 0; ; waited += stepLookMs) {
      result = await options.chores.result(id, clock());
      const step = await stepOf(id);
      if (doing !== null && step !== null) doing = { ...doing, step: step.step, others: step.others };
      if (result === null || (result.state !== "waiting" && result.state !== "running") || waited >= mostFollowMs) break;
      await sleep(stepLookMs);
    }
    const step = await stepOf(id);
    const said = endOf(result, step, what);
    options.log?.info?.({ what, said: said ?? "looked" }, "the server's Bluetooth was asked for something, and it ended");
    if (said !== null) last = { what, said, name: step?.name ?? null, found: step?.found ?? 0, others: step?.others ?? 0, again: step?.again === true, at: clock().getTime(), before };
    else if (last?.what === "look") last = null;
  }

  function heardSince(): boolean {
    if (last === null || (last.said !== "paired" && last.said !== "apart")) return false;
    const { at, name, before } = last;
    return options.heard().some((one) => one.at !== null && Date.parse(one.at) > at && (one.name === null || plain(one.name) === plain(name) || !before.has(plain(one.name))));
  }

  async function view(): Promise<BluetoothView> {
    const text = await readFile(join(results, bluetoothFile), "utf8").catch(() => null);
    const read = text === null ? null : readBluetooth(text);
    const now = clock().getTime();
    if (last !== null && now - last.at > lastKeptMs) last = null;
    return {
      at: read?.at ?? null,
      on: read?.on ?? null,
      needs: read?.needs ?? [],
      pads: read?.pads ?? [],
      service: options.service(),
      doing: doing === null ? null : { what: doing.what, step: doing.step, seconds: Math.max(0, Math.round((now - doing.since) / 1000)), others: doing.others },
      last: last === null ? null : { what: last.what, said: last.said, name: last.name, found: last.found, others: last.others, again: last.again, at: new Date(last.at).toISOString(), heard: heardSince() },
    };
  }

  return {
    view,
    async ask(what, id) {
      if (doing !== null) return what === "look" ? view() : { refused: bluetoothWhys.going, status: 409 };
      if (what === "forget" && (id === undefined || !bluetoothIdPattern.test(id))) return { refused: bluetoothWhys.id, status: 404 };
      doing = { what, step: "asked", since: clock().getTime(), others: 0 };
      const asked = await options.chores.request(what === "forget" ? `bluetooth-forget-${id}` : `bluetooth-${what}`, clock()).catch(() => null);
      if (asked === null || "refused" in asked) {
        doing = null;
        return asked?.status === 409 ? { refused: bluetoothWhys.busy, status: 409 } : { refused: asked?.refused ?? bluetoothWhys.busy, status: 500 };
      }
      const before = new Set(options.heard().filter((one) => one.connected).map((one) => plain(one.name)));
      if (what !== "look") last = null;
      going = follow(asked.id, what, before)
        .catch(() => undefined)
        .finally(() => {
          doing = null;
        });
      return view();
    },
    settled: () => going,
  };
}
