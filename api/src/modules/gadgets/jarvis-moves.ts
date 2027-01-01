import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import { createJarvisDesk, deskIdPattern, jarvisOutcomes, lowestLevel, pickUpMs, pressWithinMs, type DeskAnswer, type JarvisDesk, type JarvisOutcome, type JarvisWhat } from "./jarvis-desk.js";
import { barredFor, barredSaid, type RunDone, type Runner, type Why } from "./moves.js";

export const talkSwitch = "GADGETS_TALK_BUTTON";
export const talkOff = "Hold to talk is switched off";
export const jarvisOnly = { error: "Only Jarvis collects what a gadget's button asked of him, with his own token" };
export const doneShape = { error: `Send exactly { outcome } and level if there is one: outcome one of ${jarvisOutcomes.join(", ")}, level a whole number from ${lowestLevel} to 100` };
export const doneUnknown = { error: "Nothing is waiting on an answer under that id: it was dropped, or already answered" };
export const nextShape = { error: "mic is no, from a chat with no wake word that can't take the microphone's presses, or left out; says is 1, from a chat that takes an example to do, or left out" };
export const nextWaitMs = 25_000;
export const earsLongestS = 30;
export const muteNoChat = "No Jarvis chat is listening for the wake word, so there's nothing to mute";
export const pressLate = `Jarvis didn't get to that within ${pressWithinMs / 1000} seconds, so the press was dropped and nothing happened`;
export const muteLate = `Jarvis took the mute but didn't answer within ${pressWithinMs / 1000} seconds. Mute acts before it answers, so he may be muted all the same`;

const refusals: Record<Exclude<DeskAnswer["outcome"], "listening" | "sent" | "done" | "nothing" | "most" | "least" | "late" | "refused">, { why: Why; said: string }> = {
  "not there": { why: "nothing there", said: "Jarvis isn't running in the room, so nothing happened" },
  "not picked up": { why: "nothing there", said: `Jarvis didn't pick that up within ${pickUpMs / 1000} seconds, so it was dropped` },
  "no answer": { why: "failed", said: "Jarvis didn't answer in time, so the press was dropped and nothing is listening" },
  full: { why: "failed", said: "Jarvis has too many presses waiting, so that one was dropped" },
  shut: { why: "locked", said: "The hub is locked down, so buttons wait until that's undone" },
  already: { why: "nothing there", said: "He's already listening, so just speak" },
  muted: { why: "nothing there", said: "Jarvis is muted, so nothing is listening. A button never unmutes him: that's done on the server" },
  "wake off": { why: "switched off", said: "The wake word is switched off in ears, so the room's talk button isn't there" },
  "no chat": { why: "nothing there", said: "No Jarvis chat is waiting for the wake word, so nothing would take what you say" },
  speaking: { why: "nothing there", said: "Jarvis is still speaking. Press again when he's finished" },
  busy: { why: "nothing there", said: "Ears is busy with the last recording. Press again in a moment" },
  "not ready": { why: "nothing there", said: "Ears hasn't heard the room yet. Press again in a moment" },
  guest: { why: "guest", said: "The hub's in guest mode, so his volume stays as it is" },
  failed: { why: "failed", said: "Jarvis couldn't do that just now" },
};

const worked: Record<JarvisWhat, Partial<Record<JarvisOutcome, string>>> = {
  talk: { listening: "Listening: let go to send", sent: "Sent" },
  tap: { listening: "Listening: it sends when you stop talking", sent: "Sent" },
  "stop-talking": { done: "Stopped him talking", nothing: "He wasn't talking" },
  mute: { done: "Jarvis is muted. Unmuting him is done on the server" },
  louder: { done: "Jarvis louder", most: "That's as loud as he goes" },
  quieter: { done: "Jarvis quieter", least: "That's as quiet as he goes" },
  looking: { done: "Asked Jarvis what's on the wall" },
  yes: {},
  no: {},
  say: { done: "Asked him" },
};

export const lookingRefusals: Partial<Record<DeskAnswer["outcome"], string>> = {
  muted: "Jarvis is muted, so he wasn't asked what's on the wall. A button never unmutes him: that's done on the server",
  busy: "Jarvis is in the middle of something, so he wasn't asked what's on the wall. Press again in a moment",
  "no answer": "Jarvis didn't answer in time, so the press was dropped and he won't say what's on the wall",
};

export const sayRefusals: Partial<Record<DeskAnswer["outcome"], string>> = {
  muted: "Jarvis is muted, so he wasn't asked. A button never unmutes him: that's done on the server",
  busy: "Jarvis is in the middle of something, so he wasn't asked. Try it again when he's done",
  "not picked up": "Jarvis is busy, or needs starting again to take these, so he wasn't asked",
  "no answer": "Jarvis didn't answer in time, so he wasn't asked. Try it again in a moment",
};

export const jarvisRefusals: readonly string[] = [talkOff, muteNoChat, pressLate, muteLate, ...Object.values(refusals).map((one) => one.said), ...Object.values(lookingRefusals)];

export const letGoSaid: Record<string, string> = { sent: "Sent", nothing: "Nothing was heard, so nothing was sent", "no answer": `Let go, but Jarvis didn't say it had ended. If he's gone, ears stops by itself on silence or after ${earsLongestS} seconds`, ended: "It had already ended" };

function saidOf(what: JarvisWhat, answer: DeskAnswer, within = false): RunDone {
  const said = worked[what][answer.outcome as JarvisOutcome];
  if (said !== undefined) return { ok: true, said: answer.level === null || (what !== "louder" && what !== "quieter") ? said : `${said}: ${answer.level}`, ...(what === "talk" && answer.outcome === "listening" ? { holding: true as const } : {}) };
  if (what === "say" && sayRefusals[answer.outcome] !== undefined) return { ok: false, why: "nothing there", said: sayRefusals[answer.outcome] as string };
  const refusal = refusals[answer.outcome as keyof typeof refusals] ?? refusals.failed;
  const late = within && (answer.outcome === "not picked up" || answer.outcome === "no answer") ? (what === "mute" && answer.outcome === "no answer" ? muteLate : pressLate) : undefined;
  return { ok: false, why: refusal.why, said: late ?? (what === "looking" ? lookingRefusals[answer.outcome] : what === "mute" && answer.outcome === "no chat" ? muteNoChat : undefined) ?? refusal.said };
}

export type JarvisMovesOptions = { desk: JarvisDesk; talkOn: () => boolean; guest: () => boolean; locked: () => boolean; still: (gadgetId: string) => boolean };

export function jarvisRunner(options: JarvisMovesOptions): Runner {
  const { desk } = options;
  return async (run) => {
    const id = run.move.id;
    if (run.how === "let-go" || run.how === "lost") return { ok: true, said: "" };
    if (barredFor(run.gadget.kind, id, run.button)) return { ok: false, why: "never", said: barredSaid(run.gadget.kind, id) };
    if (options.locked()) return { ok: false, why: "locked", said: refusals.shut.said };
    const within = run.how === "hold" ? undefined : pressWithinMs;
    const asked = async (what: JarvisWhat) => saidOf(what, await desk.ask(what, undefined, within), within !== undefined);
    if (id === "talk") {
      if (!options.talkOn()) return { ok: false, why: "switched off", said: talkOff };
      if (run.how === "again") return { ok: true, said: "" };
      const gadget = run.gadget.id;
      const what = run.how === "hold" ? "talk" : "tap";
      const answer = await desk.ask(what, () => options.still(gadget), within);
      const done = saidOf(what, answer, within !== undefined);
      const talk = answer.talk;
      if (!done.ok || done.holding !== true || talk === null) return done;
      return { ...done, live: () => desk.live() === talk, end: async () => ({ ok: true, said: letGoSaid[await desk.end(talk)] ?? letGoSaid["no answer"] }) };
    }
    if (id === "louder" || id === "quieter") {
      if (options.guest()) return { ok: false, why: "guest", said: refusals.guest.said };
      return asked(id);
    }
    if (id === "tell-me-more") return run.how === "again" ? { ok: true, said: "" } : asked("looking");
    if (id === "stop-talking" || id === "mute") return run.how === "again" ? { ok: true, said: "" } : asked(id);
    return { ok: false, why: "nothing there", said: `${run.move.name} isn't here yet` };
  };
}

export function readDone(body: unknown): { outcome: JarvisOutcome; level: number | null } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const one = body as Record<string, unknown>;
  if (Object.keys(one).some((key) => key !== "outcome" && key !== "level")) return null;
  const outcome = jarvisOutcomes.find((name) => name === one.outcome);
  if (outcome === undefined) return null;
  if (one.level !== undefined && (!Number.isInteger(one.level) || (one.level as number) < lowestLevel || (one.level as number) > 100)) return null;
  return { outcome, level: one.level === undefined ? null : (one.level as number) };
}

export const jarvisDeskRoutes: FastifyPluginAsync<{ desk: JarvisDesk; talkOn: () => boolean; waitMs?: number }> = async (app, options) => {
  app.get<{ Querystring: { mic?: string; says?: string } }>("/jarvis/next", { logLevel: "warn" }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisOnly);
    if (request.query.mic !== undefined && request.query.mic !== "no") return reply.code(400).send(nextShape);
    if (request.query.says !== undefined && request.query.says !== "1") return reply.code(400).send(nextShape);
    const gone = new AbortController();
    reply.raw.once("close", () => gone.abort());
    const handed = await options.desk.next(options.waitMs ?? nextWaitMs, { mic: request.query.mic === undefined, says: request.query.says === "1", gone: gone.signal });
    if (gone.signal.aborted && handed.ask !== null) options.desk.back(handed.ask.id);
    return reply.header("cache-control", "no-store").send({ ...handed, talkOn: options.talkOn() });
  });

  app.post<{ Params: { id: string } }>("/jarvis/:id/done", { bodyLimit: 256, logLevel: "warn" }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(jarvisOnly);
    const done = readDone(request.body);
    if (done === null) return reply.code(400).send(doneShape);
    if (!deskIdPattern.test(request.params.id) || !options.desk.done(request.params.id, done.outcome, done.level)) return reply.code(404).send(doneUnknown);
    return reply.header("cache-control", "no-store").send({ ok: true });
  });
};

export type JarvisMovesWiring = { prefix: string; talkOn: boolean; guest: () => boolean; locked: () => boolean; still: (gadgetId: string) => boolean; parts?: { waitMs?: number; later?: (ms: number, work: () => void) => () => void; now?: () => Date } };

export type JarvisMoves = Runner & { tell: (answer: "yes" | "no", question: string) => Promise<DeskAnswer["outcome"]>; say: (words: string) => Promise<RunDone> };

export function setUpJarvisMoves(app: FastifyInstance, wiring: JarvisMovesWiring): JarvisMoves {
  const clock = wiring.parts?.now;
  const desk = createJarvisDesk({ shut: wiring.locked, later: wiring.parts?.later, now: clock === undefined ? undefined : () => clock().getTime() });
  app.register(jarvisDeskRoutes, { prefix: wiring.prefix, desk, talkOn: () => wiring.talkOn, waitMs: wiring.parts?.waitMs });
  const runner = jarvisRunner({ desk, talkOn: () => wiring.talkOn, guest: wiring.guest, locked: wiring.locked, still: wiring.still });
  return Object.assign(runner, { tell: async (answer: "yes" | "no", question: string) => (await desk.ask(answer, undefined, pressWithinMs, question)).outcome, say: async (words: string) => saidOf("say", await desk.ask("say", undefined, undefined, undefined, words)) });
}
