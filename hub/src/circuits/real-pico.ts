import type { Ask } from "./api.js";
import { cleaned } from "./owned.js";

export type RealState = "waiting" | "running" | "ended" | "crashed" | "stopped" | "cut" | "missed";
export type RealRun = { id: string; state: RealState; stopping: boolean; error: string | null; lines: { n: number; text: string }[]; last: number; dropped: number };
export type RealBoard = { id: string; name: string; awake: boolean; says: string | null };
export type RealView = { kind: "unknown" | "off" | "login" | "guest" | "locked" } | { kind: "offline"; running?: true } | { kind: "there"; board: RealBoard | null; run: RealRun | null };
export type RealTrouble = { line: number | null; message: string };
export type RealGo = { href: string; words: string };
export type RealWords = { button: "Run on my Pico" | "Stop my Pico"; live: boolean; says: string; more: string; differs: string; bad: boolean; go: RealGo | null };

export const realLinesMost = 400;
export const realLineMost = 200;
export const realIdleMs = 6000;
export const realLiveMs = 1000;
const states: readonly RealState[] = ["waiting", "running", "ended", "crashed", "stopped", "cut", "missed"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function line(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, "").slice(0, realLineMost) : "";
}

export function readRun(value: unknown): RealRun | null {
  if (!isObject(value) || typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !states.includes(value.state as RealState) || !Array.isArray(value.lines)) return null;
  const lines: { n: number; text: string }[] = [];
  for (const raw of (value.lines as unknown[]).slice(-realLinesMost)) {
    if (!isObject(raw) || typeof raw.n !== "number" || !Number.isSafeInteger(raw.n) || raw.n < 1) return null;
    lines.push({ n: raw.n, text: line(raw.text) });
  }
  const whole = (given: unknown) => (typeof given === "number" && Number.isSafeInteger(given) && given >= 0 ? given : 0);
  const error = typeof value.error === "string" ? value.error.split("\n").map(line).filter((one) => one.trim() !== "").slice(-8).join("\n") : null;
  return { id: value.id, state: value.state as RealState, stopping: value.stopping === true, error: error === "" ? null : error, lines, last: whole(value.last), dropped: whole(value.dropped) };
}

export function readReal(reply: { status: number; json: unknown } | null): RealView {
  if (reply === null) return { kind: "offline" };
  if (reply.status === 401) return { kind: "login" };
  if (reply.status === 404) return { kind: "off" };
  if (reply.status === 409) return { kind: "guest" };
  if (reply.status === 423) return { kind: "locked" };
  if (reply.status !== 200 || !isObject(reply.json)) return { kind: "offline" };
  const given = reply.json.board;
  const board: RealBoard | null = isObject(given) && typeof given.id === "string" && typeof given.name === "string" ? { id: cleaned(given.id).slice(0, 24), name: cleaned(given.name).slice(0, 40), awake: given.awake === true, says: typeof given.says === "string" && cleaned(given.says) !== "" ? cleaned(given.says).slice(0, 80) : null } : null;
  return { kind: "there", board, run: readRun(reply.json.run) };
}

export function live(view: RealView): boolean {
  return view.kind === "offline" ? view.running === true : view.kind === "there" && view.run !== null && (view.run.state === "waiting" || view.run.state === "running");
}

export function mergeLines(before: readonly { n: number; text: string }[], run: RealRun | null, id: string | null): { n: number; text: string }[] {
  if (run === null || run.id !== id) return run === null ? [...before] : run.lines.slice(-realLinesMost);
  const last = before.length === 0 ? 0 : (before[before.length - 1] as { n: number }).n;
  return [...before, ...run.lines.filter((one) => one.n > last)].slice(-realLinesMost);
}

export function errorLineOf(error: string | null): number | null {
  const found = error === null ? null : [...error.matchAll(/File "<string>", line (\d+)/g)].pop();
  return found === undefined || found === null ? null : Number(found[1]);
}

export function troubleOf(error: string | null): RealTrouble | null {
  if (error === null) return null;
  const lines = error.split("\n");
  const frames = lines.reduce((last, one, index) => (/^\s*File "|^Traceback /.test(one) ? index : last), -1);
  return { line: errorLineOf(error), message: lines.slice(frames + 1).join("\n").trim() };
}

export function boardDiffers(says: string | null, code: string): string {
  const two = says !== null && /RP2350|Pico 2/i.test(says);
  const plain = says !== null && /with RP2040/i.test(says) && !/Pico W/i.test(says);
  const words: string[] = [];
  if (two) words.push("Your test board is a Pico 2 W. This page simulates the original Pico, so speed, memory and tight timing can differ.");
  else if (!plain) words.push("This page simulates an original Pico with no Wi-Fi. Your test board has Wi-Fi, so a few things differ.");
  if (!plain && /\bPin\(\s*25\b/.test(code)) words.push('Its own light is `Pin("LED")`, not `Pin(25)`: change that and the same code blinks here and there.');
  if (/\binput\s*\(|\bstdin\b/.test(code)) words.push("Nothing can be typed to a program on the real board, so `input()` waits until the board restarts itself.");
  return words.join(" ");
}

export function blocked(view: RealView): boolean {
  return view.kind !== "there" || view.board === null || !view.board.awake;
}

const blinks = "Its light blinks while it joins your Wi-Fi.";
const shut: Record<"off" | "login" | "guest" | "locked" | "offline", { says: string; more: string; go: RealGo | null }> = {
  off: { says: "Pico gadgets are switched off.", more: "Set `PICO_GADGETS` to `on` in `api/.env` on the server, then run `docker compose up -d --wait api` in `~/docker`.", go: null },
  login: { says: "You're not logged in.", more: "Log in on the hub's main page first, then come back.", go: { href: "/#circuits", words: "Log in" } },
  guest: { says: "The hub is in guest mode.", more: "Nothing goes to your Pico while guests are here, and what it printed is hidden.", go: null },
  locked: { says: "The hub is locked down.", more: "Nothing goes to your Pico until the hub is unlocked.", go: null },
  offline: { says: "The hub didn't answer.", more: "This page keeps trying.", go: null },
};

export function realWords(view: RealView, code: string, asking: boolean): RealWords {
  const run = (says: string, more = "", bad = false, differs = "", go: RealGo | null = null): RealWords => ({ button: "Run on my Pico", live: false, says, more, differs, bad, go });
  const sending = "Sending to your Pico…";
  if (view.kind === "unknown") return run(asking ? sending : "");
  if (view.kind === "offline" && view.running === true) return { button: "Stop my Pico", live: true, says: "The hub didn't answer.", more: "Your code was still running on your Pico when the hub last answered. This page keeps trying.", differs: "", bad: true, go: null };
  if (view.kind !== "there") return run(shut[view.kind].says, shut[view.kind].more, true, "", shut[view.kind].go);
  const state = view.run?.state ?? null;
  const board = view.board;
  const differs = board === null ? "" : boardDiffers(board.says, code);
  if (view.run !== null && (state === "waiting" || state === "running")) {
    const quiet = state === "running" && board !== null && !board.awake;
    const says = view.run.stopping ? "Stopping…" : state === "waiting" ? sending : quiet ? "Your Pico's gone quiet." : "Running on your Pico.";
    const more = view.run.stopping ? "Code that never sleeps or prints can't hear Stop, so the board restarts itself instead: about ten seconds." : quiet ? "It's restarting itself, or it's unplugged, so your code may have stopped." : "";
    return { button: "Stop my Pico", live: true, says, more, differs, bad: false, go: null };
  }
  if (board === null) return run("No test board yet.", "On the Gadgets page tap the plus (Add a gadget), pick Test board, then set it up.", true, "", { href: "/#gadgets", words: "Open Gadgets" });
  if (asking) return run(sending, "", false, differs);
  if (state === "crashed") {
    const line = errorLineOf(view.run?.error ?? null);
    return run(line === null ? "Your code stopped on your Pico." : `Your code stopped at line ${line} on your Pico.`, "", true, differs);
  }
  if (!board.awake) {
    if (state === "stopped") return run("Stopped on your Pico.", `The board is starting clean and isn't back yet. ${blinks}`, false, differs);
    if (state === "cut") return run(`${board.name} isn't answering.`, `It went quiet while your code ran. Check it's plugged in, then give it half a minute. ${blinks}`, true);
    return run(`${board.name} isn't answering.`, `Plug it in and give it half a minute. ${blinks}`, true);
  }
  if (state === null) return run(`${board.name} is ready.`, "", false, differs);
  if (state === "ended") return run("Finished on your Pico.", "What it set stays set until the next run.", false, differs);
  if (state === "stopped") return run("Stopped on your Pico.", "The board started clean.", false, differs);
  if (state === "missed") return run("Not sent.", "Your test board didn't pick the program up in time. Tap Run on my Pico to try again.", true, differs);
  return run("Your Pico restarted itself.", "Your code went 8 seconds without a sleep or a print, or the board lost power. Put a `time.sleep(0.01)` in any loop that waits. Its last prints may be missing, and it wasn't run again.", true, differs);
}

export function realNote(words: RealWords, showing: boolean): string {
  const parts = showing ? [words.bad ? "" : words.more, words.differs] : [words.says, words.live ? words.more : "", words.differs];
  return parts.filter((one) => one !== "").join(" ");
}

export const lostRunWords = "The hub didn't answer, so your code may not have been sent. Tap Run on my Pico to try again.";

export function createRealPico(ask: Ask) {
  return {
    look: async (after: number) => readReal(await ask("GET", `/api/gadgets/code?after=${after}`)),
    run: async (code: string): Promise<{ ok: true } | { ok: false; words: string; lost?: true }> => {
      const reply = await ask("POST", "/api/gadgets/code", { code });
      if (reply !== null && reply.status === 201) return { ok: true };
      if (reply === null) return { ok: false, words: lostRunWords, lost: true };
      if (reply.status === 400) return { ok: false, words: "There's no code to send." };
      if (reply.status === 409) return { ok: false, words: "Not sent: your test board wasn't ready just then. Tap Run on my Pico again." };
      const said = isObject(reply.json) && typeof reply.json.error === "string" ? cleaned(reply.json.error).slice(0, 240) : "";
      return { ok: false, words: said === "" ? "The hub said no." : said };
    },
    stop: async () => (await ask("DELETE", "/api/gadgets/code"))?.status === 200,
  };
}

export type RealSnap = { view: RealView; lines: readonly { n: number; text: string }[]; showing: boolean; asking: boolean; refused: string | null; sent: string | null };
export type RealKeep = { get(key: string): string | null; set(key: string, value: string): void };
export type RealLink = { snapshot(): RealSnap; subscribe(listener: () => void): () => void; run(text: string): Promise<void>; stop(): Promise<void>; clear(): void; hide(): void };

const usedKey = "cs-real-used";
const shownKey = "cs-real-shown";

export function createRealLink(ask: Ask, keep: RealKeep, hidden: () => boolean = () => false): RealLink {
  const hub = createRealPico(ask);
  const listeners = new Set<() => void>();
  const none: { id: string | null; last: number } = { id: null, last: 0 };
  let seen: RealView = { kind: "unknown" };
  let lines: readonly { n: number; text: string }[] = [];
  let showing = keep.get(shownKey) === "1";
  let asking = false;
  let refused: string | null = null;
  let sent: string | null = null;
  let gone: string | null = null;
  let had = none;
  let turn = 0;
  let wasLive = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const view = (): RealView => (seen.kind === "there" && seen.run !== null && seen.run.id === gone && !live(seen) ? { ...seen, run: null } : seen);
  const make = (): RealSnap => ({ view: view(), lines, showing, asking, refused, sent });
  let snap = make();
  const tell = () => {
    snap = make();
    for (const listener of listeners) listener();
  };
  const wait = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const again = (ms: number) => {
    wait();
    if (listeners.size === 0) return;
    timer = setTimeout(() => {
      if (hidden()) again(realIdleMs);
      else void look();
    }, ms);
  };
  const look = async () => {
    wait();
    const mine = (turn += 1);
    const now = await hub.look(had.last);
    if (mine !== turn) return;
    seen = now.kind === "offline" && wasLive ? { kind: "offline", running: true } : now;
    if (now.kind === "there") {
      const run = now.run;
      if (run !== null && (run.id !== gone || live(now))) {
        lines = mergeLines(run.id === had.id ? lines : [], run, run.id);
        had = { id: run.id, last: run.last };
      }
      wasLive = live(now);
    } else if (now.kind !== "offline") {
      lines = [];
      had = none;
      wasLive = false;
    }
    if (now.kind !== "off") again(wasLive ? realLiveMs : realIdleMs);
    tell();
  };
  const show = (on: boolean) => {
    showing = on;
    keep.set(shownKey, on ? "1" : "0");
  };
  const forget = () => {
    if (seen.kind !== "there" || seen.run === null || live(seen)) return;
    gone = seen.run.id;
    lines = [];
  };
  const hide = () => {
    forget();
    show(false);
    refused = null;
    tell();
  };
  return {
    snapshot: () => snap,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1 && keep.get(usedKey) === "1") void look();
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) wait();
      };
    },
    async run(text) {
      if (asking) return;
      keep.set(usedKey, "1");
      wait();
      turn += 1;
      forget();
      show(true);
      asking = true;
      refused = null;
      sent = text;
      lines = [];
      had = none;
      tell();
      const known = seen.kind === "there" ? { run: seen.run?.id ?? null } : null;
      const done = await hub.run(text);
      await look();
      asking = false;
      const there = live(seen) || (known !== null && seen.kind === "there" && seen.run !== null && seen.run.id !== known.run);
      if (!done.ok && !(done.lost === true && there)) {
        forget();
        if (!blocked(seen)) refused = done.words;
      }
      tell();
    },
    async stop() {
      refused = null;
      show(true);
      tell();
      await hub.stop();
      await look();
    },
    clear() {
      if (!live(seen)) return hide();
      lines = [];
      tell();
    },
    hide,
  };
}
