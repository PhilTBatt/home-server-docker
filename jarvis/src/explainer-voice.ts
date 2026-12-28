import { hubApiUrl } from "./hub-tools.js";
import { wavOf } from "./phone.js";
import { createSentences } from "./sentences.js";
import { unlessCalledOff, type SpeechEngine } from "./speech.js";
import { pause } from "./wake.js";

export const lineTimes = {
  next: 30_000,
  send: 20_000,
  make: 45_000,
  calm: 3_000,
  calmLook: 250,
  look: 100,
  lineWait: 10_000,
  tell: 45_000,
  check: 5 * 60_000,
  checkAgain: 45_000,
  shut: 15_000,
  off: 5 * 60_000,
  retry: 15_000,
  shortest: 1_000,
} as const;
export const mostLineChars = 280;
export const mostLineBytes = 6 * 1024 * 1024;
export const filmLineIdPattern = /^[0-9a-f]{16}$/;
export const filmTokenNote = "explainers: the hub wants Jarvis's own token (JARVIS_API_TOKEN in api/.env, the same value as API_TOKEN in jarvis/.env), so he can't read the films out";
export const filmHubNote = "explainers: couldn't ask the hub, so trying again shortly";
export const filmFullNote = "explainers: the hub has no room for more clips, so it let the rest go";

export type LineTimes = { [Name in keyof typeof lineTimes]: number };
export type LineFailure = "busy" | "no-speech" | "failed";
export type FilmLine = { id: string; text: string };
export type LineDesk = {
  tell(voice: boolean, signal: AbortSignal): Promise<number>;
  next(signal: AbortSignal): Promise<{ status: number; line: FilmLine | null; id?: string }>;
  send(id: string, wav: Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<number>;
  fail(id: string, why: LineFailure, signal: AbortSignal): Promise<number>;
};

const hidden = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}\u2800]/u;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readFilmLine(value: unknown): FilmLine | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "id,text") return null;
  if (typeof value.id !== "string" || !filmLineIdPattern.test(value.id) || typeof value.text !== "string") return null;
  return value.text.trim() === "" || value.text.length > mostLineChars || hidden.test(value.text) ? null : { id: value.id, text: value.text };
}

export function lineDesk(token: string, url = hubApiUrl, times: Pick<LineTimes, "next" | "send"> = lineTimes): LineDesk {
  const auth = { Authorization: `Bearer ${token}` };
  const post = async (path: string, type: string, body: string | Uint8Array<ArrayBuffer>, signal: AbortSignal): Promise<number> => {
    const response = await fetch(`${url}/explainer/voice/${path}`, { method: "POST", headers: { ...auth, "content-type": type }, body, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(times.send)]) });
    await response.body?.cancel().catch(() => {});
    return response.status;
  };
  return {
    tell: (voice, signal) => post("told", "application/json", JSON.stringify({ voice }), signal),
    async next(signal) {
      const response = await fetch(`${url}/explainer/voice/next`, { headers: auth, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(times.next)]) });
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => {});
        return { status: response.status, line: null };
      }
      const parsed: unknown = await response.json().catch(() => null);
      const line = readFilmLine(parsed);
      return { status: 200, line, ...(line === null && isObject(parsed) && typeof parsed.id === "string" && filmLineIdPattern.test(parsed.id) ? { id: parsed.id } : {}) };
    },
    send: (id, wav, signal) => post(`${id}/sound`, "audio/wav", wav, signal),
    fail: (id, why, signal) => post(`${id}/done`, "application/json", JSON.stringify({ failed: why }), signal),
  };
}

async function* listed(pieces: readonly string[]): AsyncGenerator<string> {
  yield* pieces;
}

export async function lineSound(engine: SpeechEngine, text: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const sentences = createSentences({ start: "sentence", skipCode: true });
  const pieces = [...sentences.push(text), ...sentences.end()];
  const sounds: Uint8Array[] = [];
  for await (const sound of engine.speak(listed(pieces), signal)) {
    signal.throwIfAborted();
    sounds.push(sound);
  }
  const whole = new Uint8Array(sounds.reduce((sum, one) => sum + one.length, 0));
  let at = 0;
  for (const sound of sounds) {
    whole.set(sound, at);
    at += sound.length;
  }
  if (whole.length === 0 || whole.length + 44 > mostLineBytes) throw new Error("that isn't a line's worth of sound");
  return wavOf(whole, engine.sampleRate);
}

export type FilmLineDeps = {
  desk: LineDesk;
  engine: SpeechEngine | null;
  quiet: () => boolean;
  note: (line: string) => void;
  signal: AbortSignal;
  shut?: () => "guest" | "locked" | null;
  now?: () => number;
  wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  times?: Partial<LineTimes>;
};

export function watchFilmLines(deps: FilmLineDeps): Promise<void> {
  const { desk, engine, signal } = deps;
  const times: LineTimes = { ...lineTimes, ...deps.times };
  const now = deps.now ?? (() => performance.now());
  const wait = deps.wait ?? pause;
  const rest = (ms: number) => wait(ms, signal).catch(() => {});
  const shut = () => (deps.shut?.() ?? null) !== null;
  let voiced = false;
  let checkDue = Number.NEGATIVE_INFINITY;
  let quietSince: number | null = null;
  let lookedAt = Number.NEGATIVE_INFINITY;
  let failing: string | null = null;
  let full = false;
  let made = { lines: 0, given: 0, soundMs: 0, workMs: 0 };

  const once = (line: string) => {
    if (failing !== line) deps.note(line);
    failing = line;
  };
  const look = (): boolean => {
    const at = now();
    if (shut() || !deps.quiet()) quietSince = null;
    else if (quietSince === null || at - lookedAt > times.calmLook * 8) quietSince = at;
    lookedAt = at;
    return quietSince !== null;
  };
  const calm = async (ms: number): Promise<boolean> => {
    const until = now() + ms;
    while (!signal.aborted) {
      if (look() && quietSince !== null && now() - quietSince >= times.calm) return true;
      if (now() >= until || shut()) return false;
      await rest(times.calmLook);
    }
    return false;
  };
  const able = async (): Promise<boolean> => {
    voiced = engine !== null && (await engine.check(signal).then(() => true, () => false));
    checkDue = now() + (voiced ? times.check : times.checkAgain);
    return voiced;
  };
  const make = async (line: FilmLine): Promise<Uint8Array<ArrayBuffer> | LineFailure> => {
    if (engine === null) return "no-speech";
    if (!look()) return "busy";
    const cut = new AbortController();
    const looking = setInterval(() => {
      if (!look()) cut.abort();
    }, times.look);
    const within = AbortSignal.any([signal, cut.signal, AbortSignal.timeout(times.make)]);
    try {
      return await unlessCalledOff(lineSound(engine, line.text, within), within);
    } catch {
      if (cut.signal.aborted) return "busy";
      return signal.aborted || (await able()) ? "failed" : "no-speech";
    } finally {
      clearInterval(looking);
    }
  };
  const answer = async (line: FilmLine): Promise<void> => {
    const began = now();
    const done = (await calm(times.lineWait)) ? await make(line) : "busy";
    if (signal.aborted) return;
    if (typeof done === "string") {
      if (done === "failed") made.given += 1;
      await desk.fail(line.id, done, signal);
      return;
    }
    const status = await desk.send(line.id, done, signal);
    if (status === 409 && !full) deps.note(filmFullNote);
    full = status === 409;
    if (status !== 200) return;
    made = { ...made, lines: made.lines + 1, soundMs: made.soundMs + (done.length - 44) / 2 / ((engine?.sampleRate ?? 1) / 1000), workMs: made.workMs + now() - began };
  };
  const tellMade = () => {
    if (made.lines + made.given > 0) deps.note(`explainers: ${made.lines} line${made.lines === 1 ? "" : "s"} read out for a film, ${Math.round(made.soundMs / 1000)} s of sound in ${Math.round(made.workMs / 1000)} s${made.given === 0 ? "" : `, and ${made.given} go${made.given === 1 ? "" : "es"} that didn't work`}`);
    made = { lines: 0, given: 0, soundMs: 0, workMs: 0 };
  };

  const taken = async (status: number): Promise<boolean> => {
    if (status === 200 || status === 204) return true;
    checkDue = Number.NEGATIVE_INFINITY;
    if (status !== 403 && status !== 404 && status !== 423) throw new Error(`the hub answered ${status}`);
    if (status === 403) once(filmTokenNote);
    await rest(status === 423 ? times.shut : times.off);
    return false;
  };
  const turn = async (): Promise<void> => {
    if (shut()) {
      checkDue = Number.NEGATIVE_INFINITY;
      return rest(times.shut);
    }
    if (now() >= checkDue && !(await taken(await desk.tell(await able(), signal)))) return;
    if (!voiced) return rest(times.checkAgain);
    if (!(await calm(times.tell))) {
      if (!signal.aborted && !shut()) await taken(await desk.tell(true, signal));
      return;
    }
    const reply = await desk.next(signal);
    if (!(await taken(reply.status))) return;
    failing = null;
    if (reply.line !== null) await answer(reply.line);
    else if (reply.id !== undefined) await desk.fail(reply.id, "failed", signal);
    else tellMade();
  };

  return (async () => {
    while (!signal.aborted) {
      const started = now();
      try {
        await turn();
      } catch {
        if (signal.aborted) return;
        checkDue = Number.NEGATIVE_INFINITY;
        once(filmHubNote);
        await rest(times.retry);
      }
      const left = times.shortest - (now() - started);
      if (left > 0 && !signal.aborted) await rest(left);
    }
  })();
}
