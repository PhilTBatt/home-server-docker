import { earsQuickMs, earsStopMs, type EarsAnswer, type EarsCall } from "./ears-client.js";
import { createEvents } from "./events.js";
import type { ButtonYes } from "./button-yes.js";
import { hubApiUrl } from "./hub-tools.js";
import { volumeStep, type VolumeWord } from "./volumes.js";
import { pause } from "./wake.js";

export const buttonWhats = ["talk", "tap", "stop-talking", "mute", "louder", "quieter", "looking", "yes", "no", "say"] as const;
export type ButtonWhat = (typeof buttonWhats)[number];
export const buttonOutcomes = ["listening", "sent", "nothing", "already", "muted", "wake off", "no chat", "speaking", "busy", "not ready", "guest", "most", "least", "done", "failed", "late", "refused"] as const;
export type ButtonOutcome = (typeof buttonOutcomes)[number];
export type ButtonAsk = { id: string; what: ButtonWhat; talk: string | null; question?: string; words?: string };
export type ButtonWord = "stop-talking" | "louder" | "quieter" | "looking" | "say";
export type GadgetEvent = { kind: "gadget button"; id: string; what: ButtonWord; at: number; words?: string } | { kind: "gadget note"; line: string };
export type ButtonReply = { status: number; fields: Record<string, unknown> };
export type GadgetButtons = { events: AsyncIterable<GadgetEvent>; done(id: string, outcome: ButtonOutcome, level?: number | null): Promise<boolean>; holding(): string | null; closed: Promise<void> };
export type ButtonDeps = { ask: (signal: AbortSignal, ms: number) => Promise<ButtonReply>; tell: (id: string, outcome: ButtonOutcome, level: number | null, signal: AbortSignal) => Promise<number>; ears: EarsCall | null; yes?: Pick<ButtonYes, "press">; signal: AbortSignal; now?: () => number; wait?: (ms: number, signal: AbortSignal) => Promise<void>; retryMs?: number; oldHubMs?: number };

export const buttonNextMs = 30_000;
export const buttonLiveMs = 3_000;
export const buttonTellMs = 4_000;
export const buttonRetryMs = 5_000;
export const buttonOldHubMs = 60_000;
export const buttonFreshMs = 3_000;
export const buttonTalkMs = 5_000;
export const mostHoldMs = 35_000;
export const buttonIdPattern = /^[0-9a-f]{16}$/;
export const mostSayChars = 100;
export const lookingAsk = "What am I looking at?";

export const buttonsOldHubNote = "gadget buttons: this hub doesn't have them yet, so rebuild it with docker compose up --build --wait api, then start Jarvis again";
export const buttonsBackNote = "gadget buttons: the hub is answering again";
export const buttonsRefusedNote = "gadget buttons: the hub turned down Jarvis's token for them";
export const buttonsUnreadNote = "gadget buttons: the hub's answer couldn't be read";
export const buttonsOldEarsNote = "gadget buttons: this ears started a recording when asked to end one, so it was dropped. Start ears again with bash host/ears.sh start, which rebuilds it";

export function buttonsUnreachableNote(why: string): string {
  return `gadget buttons: couldn't ask the hub (${why}), so trying again every ${buttonRetryMs / 1000} seconds`;
}

function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").slice(0, 160);
}

export function readButtonReply(fields: Record<string, unknown>): { ask: ButtonAsk | null; live: string | null; talkOn: boolean } | null {
  const { ask, live } = fields;
  const talkOn = fields.talkOn === true;
  if (live !== null && (typeof live !== "string" || !buttonIdPattern.test(live))) return null;
  if (ask === null) return { ask: null, live, talkOn };
  if (typeof ask !== "object" || ask === undefined || Array.isArray(ask)) return null;
  const { id, what, talk, question, words } = ask as Record<string, unknown>;
  const known = buttonWhats.find((name) => name === what);
  if (typeof id !== "string" || !buttonIdPattern.test(id) || known === undefined) return null;
  if (talk !== null && talk !== id) return null;
  if ((known === "talk") !== (talk === id)) return null;
  if (known === "yes" || known === "no") return typeof question === "string" && buttonIdPattern.test(question) ? { ask: { id, what: known, talk: null, question }, live, talkOn } : null;
  if (known === "say") return typeof words === "string" && words.trim() !== "" && words.length <= mostSayChars && !/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(words) ? { ask: { id, what: known, talk: null, words }, live, talkOn } : null;
  return { ask: { id, what: known, talk: talk === null ? null : id }, live, talkOn };
}

export function outcomeOfPress(answer: EarsAnswer): ButtonOutcome {
  if (answer.status === 200) return answer.seconds !== null ? "sent" : "listening";
  const error = answer.error ?? "";
  if (/\bis muted\b/.test(error)) return "muted";
  if (/wake word off/.test(error)) return "wake off";
  if (answer.status === 404) return "wake off";
  if (/no Jarvis chat/.test(error)) return "no chat";
  if (/still speaking/.test(error)) return "speaking";
  if (/already listening/.test(error)) return "already";
  if (/still sending|already recording/.test(error)) return "busy";
  if (/hasn't heard the room/.test(error)) return "not ready";
  return "failed";
}

export function askHubForButtons(token: string, mic = true, url = hubApiUrl): ButtonDeps["ask"] {
  return async (signal, ms) => {
    const response = await fetch(`${url}/gadgets/jarvis/next?says=1${mic ? "" : "&mic=no"}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
    const parsed: unknown = await response.json().catch(() => null);
    return { status: response.status, fields: typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {} };
  };
}

export function tellHubButtonDone(token: string, url = hubApiUrl): ButtonDeps["tell"] {
  return async (id, outcome, level, signal) => {
    const response = await fetch(`${url}/gadgets/jarvis/${id}/done`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(level === null ? { outcome } : { outcome, level }), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(buttonTellMs)]) });
    await response.body?.cancel().catch(() => {});
    return response.status;
  };
}

export function watchGadgetButtons(deps: ButtonDeps): GadgetButtons {
  const now = deps.now ?? (() => Date.now());
  const wait = deps.wait ?? pause;
  const queue = createEvents<GadgetEvent>();
  type Held = { talk: string; ears: number | null; since: number };
  let mine: Held | null = null;
  const held = (): Held | null => mine;
  const ending = new Set<Promise<void>>();
  const tell = async (id: string, outcome: ButtonOutcome, level: number | null = null): Promise<number | null> => {
    try {
      return await deps.tell(id, outcome, level, deps.signal);
    } catch {
      return null;
    }
  };
  const endAtEars = async (id: number | null): Promise<ButtonOutcome> => {
    const ears = deps.ears;
    if (ears === null || id === null) return "nothing";
    try {
      const answer = await ears("POST", `/wake/talk?end=${id}`, earsStopMs);
      if (answer.status === 200 && typeof answer.id === "number" && answer.id !== id) {
        queue.push({ kind: "gadget note", line: buttonsOldEarsNote });
        await ears("POST", `/recording/cancel?id=${answer.id}`, earsQuickMs).catch(() => {});
        return "nothing";
      }
      return answer.status === 200 && answer.seconds !== null ? "sent" : "nothing";
    } catch {
      await ears("POST", `/recording/cancel?id=${id}`, earsQuickMs).catch(() => {});
      return "nothing";
    }
  };
  const endMine = (told: boolean): void => {
    const was = held();
    if (was === null) return;
    mine = null;
    const run = (async () => {
      const outcome = await endAtEars(was.ears);
      if (told) await tell(was.talk, outcome);
    })();
    ending.add(run);
    void run.finally(() => ending.delete(run));
  };
  const dropStarted = async (ears: EarsCall): Promise<void> => {
    const state = await ears("GET", "/state", earsQuickMs).catch(() => null);
    const current = state?.current ?? null;
    if (current !== null && current.by === "button") await ears("POST", `/recording/cancel?id=${current.id}`, earsQuickMs).catch(() => {});
  };
  const press = async (ask: ButtonAsk, live: string | null, talkOn: boolean): Promise<void> => {
    const ears = deps.ears;
    if (ask.what === "yes" || ask.what === "no") return deps.yes === undefined || ask.question === undefined ? void (await tell(ask.id, "late")) : deps.yes.press(ask.what, ask.question, async (outcome) => (await tell(ask.id, outcome)) === 200);
    if (ask.what === "looking" || ask.what === "say") {
      const state = ears === null ? null : await ears("GET", "/state", earsQuickMs).catch(() => null);
      if (state?.state === "muted") return void (await tell(ask.id, "muted"));
      return queue.push({ kind: "gadget button", id: ask.id, what: ask.what, at: now(), ...(ask.words === undefined ? {} : { words: ask.words }) });
    }
    if (ask.what === "stop-talking" || ask.what === "louder" || ask.what === "quieter") return queue.push({ kind: "gadget button", id: ask.id, what: ask.what, at: now() });
    if (ears === null) return void (await tell(ask.id, "no chat"));
    if (ask.what === "mute") {
      const muted = await ears("POST", "/mute?by=button", earsQuickMs).catch(() => null);
      return void (await tell(ask.id, muted?.status === 200 ? "done" : "failed"));
    }
    if (!talkOn) return void (await tell(ask.id, "failed"));
    if (ask.what === "talk" && (live !== ask.id || held() !== null)) return;
    if (ending.size > 0) return void (await tell(ask.id, "busy"));
    const answer = await ears("POST", "/wake/talk", buttonTalkMs).catch(() => null);
    if (answer === null) await dropStarted(ears);
    const outcome = answer === null ? "failed" : outcomeOfPress(answer);
    if (ask.what === "tap") {
      if ((await tell(ask.id, outcome)) !== 200 && outcome === "listening") await dropStarted(ears);
      return;
    }
    if (outcome !== "listening") return void (await tell(ask.id, outcome));
    mine = { talk: ask.id, ears: answer?.id ?? null, since: now() };
    if ((await tell(ask.id, "listening")) !== 200) endMine(false);
  };
  const closed = (async () => {
    let failing: string | null = null;
    const note = (line: string | null) => {
      if (line !== null && line !== failing) queue.push({ kind: "gadget note", line });
      if (line === null && failing !== null) queue.push({ kind: "gadget note", line: buttonsBackNote });
      failing = line;
    };
    while (!deps.signal.aborted) {
      let reply: ButtonReply | null = null;
      try {
        reply = await deps.ask(deps.signal, held() === null ? buttonNextMs : buttonLiveMs);
      } catch (error) {
        if (deps.signal.aborted) break;
        endMine(false);
        note(buttonsUnreachableNote(reason(error)));
        await wait(deps.retryMs ?? buttonRetryMs, deps.signal).catch(() => {});
        continue;
      }
      const read = reply.status === 200 ? readButtonReply(reply.fields) : null;
      if (read === null) {
        endMine(false);
        note(reply.status === 404 ? buttonsOldHubNote : reply.status === 401 || reply.status === 403 ? buttonsRefusedNote : buttonsUnreadNote);
        await wait(reply.status === 404 ? (deps.oldHubMs ?? buttonOldHubMs) : (deps.retryMs ?? buttonRetryMs), deps.signal).catch(() => {});
        continue;
      }
      note(null);
      const going = held();
      if (going !== null && (read.live !== going.talk || now() - going.since > mostHoldMs)) endMine(read.live !== going.talk);
      if (read.ask !== null) await press(read.ask, read.live, read.talkOn).catch(() => {});
    }
    endMine(false);
    await Promise.all([...ending]);
    queue.end();
  })();
  return {
    events: queue.events,
    async done(id, outcome, level = null) {
      return (await tell(id, outcome, level)) === 200;
    },
    holding: () => held()?.talk ?? null,
    closed,
  };
}

export type ButtonChat = { note(line: string): void; guest(): boolean; speaking(): boolean; hush(): Promise<void>; volume?: (word: VolumeWord) => Promise<string>; level(): number | null; levelAfter?: (word: Extract<VolumeWord, { kind: "step" }>) => number | null; say(say: string): Promise<void>; free?: () => boolean; look?: (asked: string) => Promise<void>; hear?: (words: string) => Promise<void>; now?: () => number };

export async function onGadgetButton(event: GadgetEvent, buttons: GadgetButtons | undefined, chat: ButtonChat): Promise<void> {
  if (event.kind === "gadget note") return chat.note(event.line);
  if (buttons === undefined || (chat.now?.() ?? Date.now()) - event.at > buttonFreshMs) return;
  if (event.what === "stop-talking") {
    const was = chat.speaking();
    if (await buttons.done(event.id, was ? "done" : "nothing")) await chat.hush();
    return;
  }
  if (event.what === "say") {
    if (event.words === undefined || chat.hear === undefined) return void (await buttons.done(event.id, "failed"));
    if (chat.free?.() !== true) return void (await buttons.done(event.id, "busy"));
    if (await buttons.done(event.id, "done")) await chat.hear(event.words);
    return;
  }
  if (event.what === "looking") {
    if (chat.look === undefined) return void (await buttons.done(event.id, "failed"));
    if (chat.free?.() !== true) return void (await buttons.done(event.id, "busy"));
    if (await buttons.done(event.id, "done")) await chat.look(lookingAsk);
    return;
  }
  if (chat.guest()) return void (await buttons.done(event.id, "guest"));
  if (chat.volume === undefined || chat.levelAfter === undefined) return void (await buttons.done(event.id, "failed"));
  const word: Extract<VolumeWord, { kind: "step" }> = { kind: "step", by: event.what === "louder" ? volumeStep : -volumeStep };
  const after = chat.levelAfter(word);
  if (!(await buttons.done(event.id, after === chat.level() ? (event.what === "louder" ? "most" : "least") : "done", after))) return;
  await chat.hush();
  await chat.say(await chat.volume(word));
}
