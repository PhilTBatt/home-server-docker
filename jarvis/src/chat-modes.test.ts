import assert from "node:assert/strict";
import { faultNotYoursSay, type FaultTurn, type FaultWord } from "./fault.js";
import { walkStarts, walkWordIn, type WalkWord } from "./build-walk.js";
import { saidNotYoursSay, fullLengthNote, recentHeld, ringGoing, ringLine, routineNotYoursSay, routineNothingSay, routineUnjudgedSay } from "./chat.js";
import { stoppedNote } from "./interrupt.js";
import { notMeAlreadySay, notMeDroppedSay, notMeFollowNothingSay, notMeFollowSay, notMeGoneSay, notMeMarkedSay, notMeNote, notMeNothingSay, notMeWithinMs, wakeNothingSay, wakeUnjudgedSay, type Marked, type WakeNumbers, type WakeWhy } from "./wake-why.js";
import { freshNote, loneNoiseNote, misheardLine, misheardMineSay, misheardNothingSay, misheardNote, misheardSay, misheardUnjudgedSay, notForMeNote, wakeTailNote } from "./hearing.js";
import { pageModeEndIn, pageModeStartIn, type PageMode } from "./page-mode.js";
import { routineNote, type Routine } from "./routines.js";
import { startAskedMs } from "./routine-starts.js";
import { test } from "node:test";
import { noShowSay, pinWordIn, type PinWord } from "./pin-words.js";
import { thatWordIn, type ThatWord } from "./that.js";
import { listWordIn, type ListWord } from "./lists.js";
import type { PrintWord } from "./print-list.js";
import type { ThingSizeWord } from "./size-book.js";
import type { ModelWord } from "./model-words.js";
import type { PrinterWord } from "./printer-words.js";
import { reviewWordIn, type ReviewWord } from "./page-review.js";
import { beginLine, endLine } from "./brain-questions.js";
import { lockAskSay, lockCancelledSay, lockGuestNote, lockNoAnswerNote, lockNoAnswerSay, lockTypedNote } from "./lockdown.js";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import type { BuildWord } from "./build-list.js";
import type { FavouriteWord } from "./favourite-words.js";
import { cantDoReadFailedSay, cantDoUnreadNote, earsUntoldSay, nothingFiledReply, openQuestionMs, guestLeftUntoldNote, guestModesOffNote, guestModesOffSay, guestToldNote, guestUnheardNote, guestUnheardSay, unjudgedModeNote, unjudgedModeSay, strangerGuestNote, voiceNote, guestHeldNote, guestHeldSay, guestOffNote, guestOffSay, guestOnNote, guestTrainsNote, heardPrefix, modeFailedSay, modeNote, modeUsageNote, notInGuestSay, runChat, unsaidNote, type ChatDeps, type NewChat , phonePageNote } from "./chat.js";
import type { EarsAnswer, EarsVoice } from "./ears-client.js";
import { createSnoozes } from "./snooze.js";
import { createSaidWords } from "./said-words.js";
import { whichWordSay } from "./say-it.js";
import { noVolumes } from "./volumes.js";
import { researchWordIn } from "./research-words.js";
import type { RecentSaid } from "./recent.js";
import { awaySay, guestModeRefusedSay, guestOffByVoiceSay, modeSays, modesBackNote, modesOffNote, ModesOff, whenBackAsk, whenNotCaught, modeUnsavedNote, modeUnsavedSay, type Mode, type ModeEvent, type ModeHub, type ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";
import type { Sent, Talk } from "./talk.js";
import type { TrainEvent } from "./train-news.js";
import { workAskMs, workAskSay } from "./day-off.js";
import { isSetPhrase } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { cantDoSay, type CantDo } from "./cant-do.js";
import { leadingThisNote } from "./code-words.js";
import { alarmAskSay, alarmLeftSay } from "./morning.js";
import { answeredAllSay, guestRemindersNote, onlyLastReminderSay, reminderAnswerFailedSay, reminderAnswerMs, remindersHalfAnsweredSay, reminderSay, reminderSkippedSay, reminderStoppedSay, type DueReminder, type ReminderAnswer, type ReminderEvent } from "./reminders.js";
import { trainSay } from "./train-news.js";
import type { WakeEvent } from "./wake.js";
import type { OtherVoices } from "./config.js";
import type { SessionChange, SessionEvent } from "./session-news.js";
import { pagePrivateSay } from "./code-words.js";
import { everyBoundsSay, modeForBoundsSay, noSuchPageSay, pageForBoundsSay, secondsSaid, volumeBoundsSay, type PageSetPlug } from "./voice-more.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 30; round++) await tick();
}

function channel<T>() {
  const waiting: T[] = [];
  let over = false;
  let wake = () => {};
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (wake = resolve));
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  return {
    items: read(),
    push(item: T) {
      waiting.push(item);
      wake();
    },
    close() {
      over = true;
      wake();
    },
  };
}

const brainBlock = [beginLine, "question: Which garden centre is Alpha?", "files: people/alpha.md", "kind: gap", "wrong: Alpha is never explained.", "question: Is the boiler service in March or May?", "files: house/boiler.md", "kind: mistake", "wrong: The files disagree.", endLine].join("\n");

function fakeSession(label: string, asked: string[]): AgentSession & { closed: () => boolean } {
  let stopped: string | null = null;
  return {
    async ask(question: string, listener: AnswerListener = {}) {
      asked.push(`${label}: ${question.replace(/\n\n\[Time now: [^\]]*\]$/, "")}`);
      if (/the line is down/i.test(question)) throw new Error("the line went down");
      if (/stop it yourself/i.test(question)) {
        listener.tool?.("mcp__hub__stop_phone_ring", {});
        listener.toolDone?.("mcp__hub__stop_phone_ring", !/and fail/i.test(question));
      }
      if (/my calendar/i.test(question)) listener.tool?.("mcp__hub__get_calendar", {});
      const text = question.startsWith("This message comes from your own code, not from Phil") ? brainBlock : /pod bay doors/i.test(question) ? "I can't do that from here." : /ladies and gentlemen/i.test(question) ? "[not for me]" : /change the heating/i.test(question) ? "Someone set it to 21. Was that you?" : `${label} answer.`;
      if (/started again/i.test(question)) {
        listener.text?.("Sure, ");
        listener.restart?.();
      }
      if (/tried again/i.test(question)) {
        listener.text?.("Sure, ");
        listener.retry?.();
      }
      if (/in one piece/i.test(question)) return { text: "[not for me].", firstWordsMs: 400, totalMs: 900 };
      if (text.startsWith("[")) for (const piece of ["[not ", "for me]"]) listener.text?.(piece);
      else listener.text?.(text);
      return { text, firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0.01,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
    closed: () => stopped !== null,
  };
}

const done = Promise.resolve();

function fakeSpeech(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => done, report: () => report };
}

function fakeTalk(): Talk {
  return { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async (): Promise<Sent> => ({ ok: true, heard: { text: "unused", recordedMs: 1, textMs: 1 } }), drop: async () => null };
}

function earsDone(text: string, voice?: EarsVoice): EarsAnswer {
  return { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3.4, reason: "it went quiet for 1.5 seconds after you spoke", text, textProblem: null, ...(voice === undefined ? {} : { voice }) } };
}

function fakeHub(fail: Partial<Record<Mode, string>> = {}, off = { on: false }, unsaved = false) {
  const sets: Array<{ mode: Mode; until: string | null; by: string }> = [];
  const schedules: Array<{ mode: Mode; at: string }> = [];
  let at: Mode = "normal";
  const hub: ModeHub = {
    get: async () => Promise.reject(new Error("unused")),
    async set(mode, until, by) {
      if (off.on) throw new ModesOff(modesOffNote);
      if (fail[mode] !== undefined) throw new Error(fail[mode]);
      if (by === "voice" && at === "guest" && mode !== "guest") throw new Error("a voice can't end guest mode");
      at = mode;
      sets.push({ mode, until: until?.toISOString() ?? null, by });
      return { mode, until: until?.toISOString() ?? null, by, ...(unsaved ? { unsaved } : {}) };
    },
    async schedule(mode, at) {
      schedules.push({ mode, at: at.toISOString() });
    },
  };
  return { hub, sets, schedules, fail, off };
}

const now = new Date("2026-11-27T10:00:00Z");

function modeChat(options: { unsaved?: boolean; buildList?: boolean; favourites?: boolean; printList?: boolean; modelPage?: boolean; walk?: { open: boolean }; printer?: boolean; thisName?: boolean; cantDo?: CantDo[]; sets?: { running: boolean }; moves?: boolean; tabs?: { open: string | null }; built?: boolean; wandOff?: boolean; phoneFails?: boolean; himself?: boolean; pageFails?: boolean; pageGate?: Promise<void>; pages?: boolean | "private"; projector?: boolean; dogs?: boolean; office?: boolean; dayOff?: boolean; routines?: Routine[]; pageMode?: PageMode; hearing?: boolean; fresh?: { afterMs: number; longAt: number }; tvs?: boolean; pins?: boolean; that?: boolean; lists?: boolean; review?: boolean; more?: { music?: boolean; sets?: PageSetPlug }; lockdown?: boolean; lockYes?: { needed: boolean; ms?: number }; modes?: boolean; guest?: boolean; fail?: Partial<Record<Mode, string>>; off?: boolean; retryMs?: number; ears?: boolean; when?: Date | null; clock?: () => Date; follow?: boolean; voices?: OtherVoices; ring?: { seconds: number; going?: () => boolean }; stopWords?: boolean; ringTool?: boolean; noFollowAfterFull?: boolean; wakeWhy?: WakeWhy; aloud?: boolean; answerFails?: string[]; extra?: Partial<ChatDeps> } = {}) {
  const lines = channel<string>();
  const wake = channel<WakeEvent>();
  const modeEvents = channel<ModeEvent>();
  const trainEvents = channel<TrainEvent>();
  let trainsWaiting: string[] = [];
  const reminderEvents = channel<ReminderEvent>();
  let remindersWaiting: DueReminder[] = [];
  const answers: Array<[string, ReminderAnswer]> = [];
  const guestsThrough: boolean[] = [];
  const sessionEvents = channel<SessionEvent>();
  let sessionsWaiting: SessionChange[] = [];
  const asked: string[] = [];
  const spoken: string[] = [];
  const follows: string[] = [];
  const phone: string[] = [];
  const opened: string[] = [];
  const whens: string[] = [];
  const sessions: Array<AgentSession & { closed: () => boolean }> = [];
  let output = "";
  const hub = fakeHub(options.fail ?? {}, { on: options.off === true }, options.unsaved);
  let kept: string | null = null;
  const chatFor = (label: string): NewChat => {
    const session = fakeSession(label, asked);
    sessions.push(session);
    opened.push(label);
    return { session, record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], web: undefined };
  };
  const first = fakeSession("normal", asked);
  sessions.push(first);
  const deps: ChatDeps = {
    lines: lines.items,
    session: first,
    write: (text) => void (output += text),
    prompt: () => void (output += "You: "),
    questionTimeoutMs: 1000,
    speak: () => fakeSpeech(spoken),
    talk: fakeTalk(),
    wake: wake.items,
    clock: options.clock ?? (() => now),
    reminders: {
      news: {
        events: reminderEvents.items,
        take() {
          const taken = remindersWaiting;
          remindersWaiting = [];
          return taken;
        },
      },
      hub: {
        answer: async (id, answer) => {
          if (options.answerFails?.includes(id) === true) throw new Error("the hub said: it's restarting");
          answers.push([id, answer]);
        },
      },
    },
    ...(options.follow === false ? {} : { followUp: { seconds: 5, ask: () => void follows.push("follow"), gapMs: 0, ...(options.noFollowAfterFull === true ? { notAfterFull: true as const } : {}) } }),
    codeWords: { note: async () => ({ say: "Noted." }), phone: async () => (phone.push("rang"), options.phoneFails === true ? { say: "I couldn't reach your phone." } : { say: "Your phone's ringing for 30 seconds. Say found it when you have it.", rang: true as const, ...(options.ring === undefined ? {} : { ringSeconds: options.ring.seconds }) }), trains: async () => ({ say: "unused" }), found: async () => (phone.push("found"), options.ring?.going?.() === false ? { say: "Good. It wasn't ringing.", stopped: false } : { say: "Good, I've stopped it ringing.", ...(options.ring === undefined ? {} : { stopped: true }) }), ...(options.projector === true ? { projector: async (on: boolean) => (phone.push(on ? "projector on" : "projector off"), { say: on ? "Turning the projector on." : "Turning the projector off." }) } : {}), ...(options.dogs === true ? { dogs: async (what: "fed" | "walked", asked: boolean) => (phone.push(`dogs ${what}${asked ? "?" : ""}`), { say: asked ? `Yes, the dogs were ${what} at 08:00.` : `Noted, the dogs have been ${what}.` }) } : {}) },
    ...(options.pages === undefined || options.pages === false ? {} : { wallWords: { page: async (id: string, _signal: AbortSignal, by?: string) => (phone.push(`page ${id}${by === undefined || by === "words" ? "" : ` by ${by}`}`), await options.pageGate, options.pageFails === true ? { say: "I couldn't put that on the wall.", note: "the hub said: The wall is switched off" } : { say: "It's on the wall." }), back: async () => (phone.push("back"), { say: "Back to the main page." }), ...(options.tabs === undefined ? {} : { tab: async (move: string) => (phone.push(`tab ${move}`), { say: "Tonight." }), now: async () => (phone.push("what's open"), options.tabs?.open ?? null) }), pointed: async (guest: boolean) => (phone.push(`pointed ${guest ? "guest" : "normal"}`), options.wandOff === true ? ("wand off" as const) : { say: "It's on the wall." }), ...(options.built === true ? { keep: async () => (phone.push("keep"), { say: "Kept. It's on the map of maps now." }), forget: async (id: string) => (phone.push(`forget ${id}`), { say: "Forgotten." }) } : {}), ...(options.sets === undefined ? {} : { show: async (word: { sets: string[]; gapSeconds: number | null; shuffled: boolean }) => (phone.push(`show ${word.sets.join("+")} ${word.gapSeconds ?? "usual"}${word.shuffled ? " shuffled" : ""}`), { say: "Here's the Network set, 5 pages, 20 seconds apart." }), control: async (what: string) => (phone.push(`control ${what}`), options.sets?.running === true ? { say: `Show ${what}.` } : ("no show" as const)) }), ...(options.moves === true ? { move: async (move: string) => (phone.push(`move ${move}`), { say: move === "up" ? "Your day." : "The weather." }) } : {}), himself: options.himself === true } }),
    trains: {
      events: trainEvents.items,
      take() {
        const taken = trainsWaiting;
        trainsWaiting = [];
        return taken;
      },
    },
    newChat: async () => chatFor("normal"),
    sessions: {
      events: sessionEvents.items,
      take() {
        const taken = sessionsWaiting;
        sessionsWaiting = [];
        return taken;
      },
    },
    ...(options.voices === undefined ? {} : { voices: { other: options.voices } }),
    ...(options.stopWords === true ? { stopWords: true as const } : {}),
    ...(options.ringTool === true ? { ringTool: true as const } : {}),
    projectorWords: options.projector === true,
    dogWords: options.dogs === true,
    ...(options.tvs === true ? { tvs: async (word: { kind: string; id: string }) => (phone.push(`tv ${word.kind} ${word.id}`), { say: "Done." }) } : {}),
    ...(options.pins === true ? { pins: { wordIn: (said: string) => pinWordIn(said, [{ id: "weather", title: "The weather", say: ["show me the weather"], private: false }], true), act: async (word: PinWord) => (phone.push(`pin ${JSON.stringify(word)}`), { say: "Kept." }) } } : {}),
    ...(options.thisName === true ? { setPhrase: isSetPhrase } : {}),
    ...(options.cantDo === undefined ? {} : { cantDo: { add: async (entry: CantDo) => void options.cantDo?.push(entry), all: async () => [...(options.cantDo ?? [])], clear: async () => void options.cantDo?.splice(0) } }),
    ...(options.that === true ? { that: { keep: (text: string) => void (kept = text), forget: () => void (kept = null), wordIn: thatWordIn, act: async (word: ThatWord) => (phone.push(`that ${word} ${kept ?? "nothing"}`), { say: "Sent." }) } } : {}),
    ...(options.lists === true ? { lists: { wordIn: listWordIn, act: async (word: ListWord) => (phone.push(`list ${word.kind} ${word.list}`), { say: word.kind === "read" ? "On the shopping list: milk." : "Added." }) } } : {}),
    ...(options.review === true ? { pageReview: { wordIn: reviewWordIn, act: async (word: ReviewWord) => (phone.push(`review ${word}`), { say: `Review: ${word}.` }) } } : {}),
    ...(options.modelPage === undefined ? {} : { modelPage: async (word: ModelWord) => (phone.push(`model ${word.kind === "step" ? word.step : word.words}`), word.kind === "step" && options.modelPage !== true ? null : { say: "Model." }) }),
    ...(options.printer === true ? { printer: async (word: PrinterWord) => (phone.push(`printer ${word.kind}${word.kind === "light" ? ` ${word.on ? "on" : "off"}` : ""}`), { say: word.kind === "light" ? "The printer's light is on." : "The print of hook is 42 percent done." }) } : {}),
    ...(options.printList === true ? { printList: async (word: PrintWord) => (phone.push(`print ${word.kind}${word.kind === "read" ? "" : ` ${word.words}`}`), { say: word.kind === "read" ? "On the print list: a hook." : "Print list." }) } : {}),
    ...(options.walk === undefined ? {} : { buildWalk: { wordIn: walkWordIn, known: () => options.walk?.open === true, asking: () => false, close: () => {}, act: async (word: WalkWord) => (walkStarts(word) || options.walk?.open === true ? (phone.push(`walk ${word.kind === "move" ? word.to : word.kind}`), { say: "Walk-through." }) : null) } }),
    ...(options.buildList === true ? { buildList: async (word: BuildWord) => (phone.push(`build ${word.kind}${word.kind === "add" ? ` ${word.words}` : ""}`), { say: "Build list." }) } : {}),
    ...(options.favourites === true ? { favouritePages: async (word: FavouriteWord) => (phone.push(`favourite ${word.kind}`), { say: "Favourites." }) } : {}),
    ...(options.office === true ? { officeDays: async (word: { when: string; office: boolean }) => (phone.push(`${word.office ? "in" : "home"} ${word.when}`), { say: word.office ? "Got it, an office day." : "Got it, a home day." }) } : {}),
    ...(options.routines === undefined ? {} : { routines: { list: () => options.routines ?? [] } }),
    ...(options.pageMode === undefined ? {} : { pageMode: options.pageMode }),
    ...(options.hearing === true ? { carefulHearing: true as const } : {}),
    ...(options.wakeWhy === undefined ? {} : { wakeWhy: options.wakeWhy }),
    ...(options.aloud === true ? { aloud: true as const } : {}),
    ...(options.fresh === undefined ? {} : { freshChat: options.fresh }),
    ...(options.dayOff === true ? { dayOff: async (word: { when: string | null; off: boolean; home?: true; alarm?: true }) => (phone.push(`${word.alarm === true ? "alarm" : word.home === true ? "home" : word.off ? "off" : "back"} ${word.when ?? "next"}`), { say: word.off ? "Got it, a day off." : "Okay, not a day off." }) } : {}),
    ...(options.lockdown === true ? { lockdown: async (word: "lock" | "undo") => (phone.push(`lockdown ${word}`), { say: word === "lock" ? "Locked down. Only your phone can undo it." : "I can't undo a lockdown. Only your phone can, with a yes." }) } : {}),
    ...(options.lockYes === undefined ? {} : { lockdownYes: { needed: async () => (phone.push("lockdown asked?"), options.lockYes?.needed === true), ...(options.lockYes.ms === undefined ? {} : { ms: options.lockYes.ms }) } }),
    ...(options.pages === undefined || options.pages === false ? {} : { pageWords: () => [{ id: "server", title: "The server", say: ["show me the server"], private: options.pages === "private" }, ...(options.tabs === undefined ? [] : [{ id: "weather", title: "Weather", say: ["show me the weather"], private: false, tabs: [{ id: "tonight", title: "Tonight", say: ["tonight's weather"], private: false }] }, { id: "calendar", title: "Calendar", say: ["show me the calendar"], private: false, tabs: [{ id: "reminder", title: "Reminders", say: ["show me my reminders"], private: true }] }]), ...(options.built === true ? [{ id: "built", title: "The page Jarvis made", say: ["show me the page you made"], private: false }, { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"], private: false }] : [])] }),
    ...(options.more === undefined ? {} : { voiceMore: { options: () => ({ pages: deps.pageWords?.() ?? null, music: options.more?.music === true, ...(options.more?.sets === undefined ? {} : { sets: options.more.sets }) }), actions: { page: async (id: string, seconds: number) => (phone.push(`page ${id} for ${seconds}`), { say: `It's on the wall for ${secondsSaid(seconds)}.` }), ...(options.more.music === true ? { music: async (what: string) => (phone.push(`music ${what}`), { say: "Paused." }), volume: async (percent: number) => (phone.push(`volume ${percent}`), { say: `The music's at ${percent}%.` }) } : {}), ...(options.more.sets === undefined ? {} : { sets: options.more.sets }) } } }),
    ...(options.ears === false ? {} : { earsGuests: async (on: boolean) => void guestsThrough.push(on) }),
    ...(options.guest === false ? {} : { guest: { open: async () => chatFor("guest") } }),
    ...(options.modes === true ? { modes: { hub: hub.hub, events: modeEvents.items, ...(options.retryMs === undefined ? {} : { retryMs: options.retryMs }) }, when: async (said: string) => (whens.push(said), options.when === undefined ? new Date("2026-11-29T18:00:00Z") : options.when) } : {}),
    ...options.extra,
  };
  const running = runChat(deps);
  let id = 0;
  return {
    lines,
    hub,
    asked,
    spoken,
    follows,
    phone,
    opened,
    whens,
    sessions,
    running,
    output: () => output,
    guestsThrough,
    async session(...more: SessionChange[]) {
      sessionsWaiting.push(...more);
      sessionEvents.push({ kind: "sessions" });
      await settled();
    },
    async say(text: string, voice?: EarsVoice) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: earsDone(text, voice), textMs: 900 });
      await settled();
    },
    async sayFull(text: string) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      wake.push({ kind: "done", id, answer: { ...earsDone(text), last: { seconds: 30, reason: "it reached the 30-second limit", text, textProblem: null } }, textMs: 900 });
      await settled();
    },
    async sayFollow(text: string, voice?: EarsVoice) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await settled();
      id++;
      wake.push({ kind: "wake", id, follow: true });
      await settled();
      wake.push({ kind: "done", id, answer: earsDone(text, voice), textMs: 900 });
      await settled();
    },
    async sayAfter(text: string, ms: number) {
      id++;
      wake.push({ kind: "wake", id });
      await settled();
      await new Promise((resolve) => setTimeout(resolve, ms));
      wake.push({ kind: "done", id, answer: earsDone(text), textMs: 900 });
      await settled();
    },
    async unheardFollow() {
      id++;
      wake.push({ kind: "wake", id, follow: true });
      await settled();
      wake.push({ kind: "done", id, answer: { ...earsDone(""), last: { seconds: 3.4, reason: "it went quiet", text: null, textProblem: null } }, textMs: 900 });
      await settled();
    },
    async type(text: string) {
      lines.push(text);
      await settled();
    },
    async mode(state: ModeState) {
      modeEvents.push({ kind: "mode", state });
      await settled();
    },
    async modeNote(line: string) {
      modeEvents.push({ kind: "mode note", line });
      await settled();
    },
    async train(...more: string[]) {
      trainsWaiting.push(...more);
      trainEvents.push({ kind: "trains" });
      await settled();
    },
    answers,
    async remind(...more: DueReminder[]) {
      remindersWaiting.push(...more);
      reminderEvents.push({ kind: "reminders" });
      await settled();
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

test("typed /guest asks the hub for guest mode, then starts a fresh guest chat, closes the old one, and says so", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.type("/guest");
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "typed" }]);
  assert.deepEqual(chat.opened, ["guest"]);
  assert.equal(chat.sessions[0].closed(), true);
  assert.ok(chat.output().includes(`  (${guestOnNote})\nJarvis: ${modeSays.guest}`), chat.output());
  await chat.type("Who are you?");
  assert.deepEqual(chat.asked, ["guest: Who are you?"]);
  await chat.end();
});

test("in guest mode the hub's code words and brain questions are refused without reaching the hub, and new starts another guest chat", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.type("/guest");
  await chat.say("Find my phone.");
  assert.deepEqual(chat.phone, []);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.say("Brain questions.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.type("/questions");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.type("new");
  assert.deepEqual(chat.opened, ["guest", "guest"], "new stays in guest mode");
  await chat.type("Hello");
  assert.deepEqual(chat.asked, ["guest: Hello"]);
  await chat.end();
});

test("guest mode can't be left by voice, and no other mode can be set by voice while in it, so a guest can't talk him out of it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("Guest mode.");
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "voice" }]);
  for (const said of ["Guest mode off.", "Turn off guest mode please."]) {
    await chat.say(said);
    assert.equal(chat.spoken.at(-1), guestOffByVoiceSay, said);
  }
  for (const said of ["Normal mode.", "Bedtime.", "I'm not here.", "Coding mode."]) {
    await chat.say(said);
    assert.equal(chat.spoken.at(-1), guestModeRefusedSay, said);
  }
  assert.equal(chat.hub.sets.length, 1);
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.say("Guest mode.");
  assert.equal(chat.spoken.at(-1), "Guest mode is already on.");
  await chat.end();
});

test("typed /guest off asks the hub for normal and starts a fresh normal chat with the hub's code words back", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.type("/guest");
  await chat.type("/guest off");
  assert.deepEqual(chat.hub.sets.map((set) => [set.mode, set.by]), [["guest", "typed"], ["normal", "typed"]]);
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  assert.ok(chat.output().includes(`  (${guestOffNote})\nJarvis: Guest mode is off.`), chat.output());
  await chat.say("Find my phone.");
  assert.deepEqual(chat.phone, ["rang"]);
  await chat.type("/guest off");
  assert.equal(chat.spoken.at(-1), "Guest mode isn't on.");
  await chat.end();
});

test("if the hub won't change the mode, he says so and stays as he was", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { normal: "the hub said: no" } });
  await chat.type("/guest");
  await chat.type("/guest off");
  assert.equal(chat.spoken.at(-1), modeFailedSay);
  assert.ok(chat.output().includes("(couldn't change the mode: the hub said: no)"), chat.output());
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.type("Still here?");
  assert.deepEqual(chat.asked, ["guest: Still here?"]);
  await chat.end();
});

test("the hub's mode changing, as from the phone page, switches him into guest mode and back, and other changes are noted on screen", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.mode({ mode: "normal", until: null, by: "start" });
  assert.deepEqual(chat.opened, []);
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  assert.deepEqual(chat.opened, ["guest"]);
  assert.ok(chat.output().includes(`(${modeNote("guest", null, "phone")})`), chat.output());
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  await chat.mode({ mode: "bedtime", until: "2026-11-28T07:30:00.000Z", by: "schedule" });
  assert.ok(chat.output().includes(`(${modeNote("bedtime", "2026-11-28T07:30:00.000Z", "schedule")})`), chat.output());
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  assert.equal(chat.hub.sets.length, 0, "he never sets the mode back when the hub tells him");
  await chat.end();
});

test("without the hub's modes, guest mode still works in Jarvis alone", { timeout: 5_000 }, async () => {
  const chat = modeChat();
  await chat.type("/guest");
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.type("/guest off");
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  await chat.say("Bedtime.");
  assert.ok(chat.output().includes(`${heardPrefix}Bedtime.`), chat.output());
  assert.deepEqual(chat.asked, ["normal: Bedtime."], "with modes off, a mode word goes to Claude");
  await chat.end();
});

test("with guest mode off, /guest and guest mode aren't his: the spoken words go to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ guest: false });
  await chat.say("Guest mode.");
  assert.deepEqual(chat.asked, ["normal: Guest mode."]);
  await chat.end();
});

test("I'm not here sets away at once, asks when he's back, and sets the end from his answer, spoken or typed", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("I'm not here.");
  assert.deepEqual(chat.hub.sets, [{ mode: "away", until: null, by: "voice" }]);
  assert.equal(chat.spoken.at(-1), whenBackAsk);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(chat.follows, ["follow"]);
  await chat.say("Sunday evening.");
  assert.deepEqual(chat.whens, ["Sunday evening."]);
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "away", until: "2026-11-29T18:00:00.000Z", by: "voice" });
  assert.equal(chat.spoken.at(-1), awaySay(new Date("2026-11-29T18:00:00Z"), now));
  await chat.type("/mode away");
  assert.equal(chat.spoken.at(-1), whenBackAsk);
  await chat.type("Sunday at six");
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "away", until: "2026-11-29T18:00:00.000Z", by: "typed" });
  await chat.type("What's on?");
  assert.deepEqual(chat.asked, ["normal: What's on?"], "only the next thing he says is taken as when");
  await chat.end();
});

test("an answer about when he's back that can't be read keeps away on with no end, and away until a time is set in one go", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, when: null });
  await chat.say("I'm going away.");
  await chat.say("Not sure.");
  assert.equal(chat.spoken.at(-1), whenNotCaught);
  assert.equal(chat.hub.sets.length, 1);
  await chat.say("I'm away until next week.");
  assert.deepEqual(chat.whens, ["Not sure.", "next week"]);
  assert.equal(chat.spoken.at(-1), `${awaySay(null, now)} ${whenNotCaught}`);
  await chat.end();
});

test("bedtime, gaming, coding and normal are set by voice or typed, bedtime at a time is scheduled, and /mode shows the mode", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("Bedtime.");
  assert.equal(chat.spoken.at(-1), modeSays.bedtime);
  await chat.say("Good morning.");
  assert.equal(chat.spoken.at(-1), modeSays.normal);
  await chat.type("/mode gaming");
  assert.equal(chat.spoken.at(-1), modeSays.gaming);
  await chat.say("Coding mode.");
  await chat.type("/mode");
  assert.ok(chat.output().endsWith(`  (${modeNote("coding", null)})\nYou: `), chat.output());
  await chat.type("/mode party");
  assert.ok(chat.output().includes(`(${modeUsageNote})`));
  await chat.say("Bedtime at half twelve.");
  assert.deepEqual(chat.hub.schedules, [{ mode: "bedtime", at: "2026-11-29T18:00:00.000Z" }]);
  assert.deepEqual(chat.hub.sets.map((set) => [set.mode, set.by]), [["bedtime", "voice"], ["normal", "voice"], ["gaming", "typed"], ["coding", "voice"]]);
  assert.deepEqual(chat.asked, [], "none of it reaches Claude");
  await chat.end();
});

test("in a chat with modes but no guest chat to open, the hub going into guest mode holds him: no answers, code words, brain questions or look-ups until it's out of guest", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, guest: false });
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  assert.ok(chat.output().includes(`(${guestHeldNote})`), chat.output());
  assert.equal(chat.spoken.at(-1), guestHeldSay);
  await chat.type("What's in my notes?");
  await chat.say("What's on my calendar?");
  await chat.say("Find my phone.");
  await chat.say("Brain questions.");
  assert.deepEqual(chat.asked, [], "nothing reaches the owner's chat");
  assert.deepEqual(chat.phone, []);
  assert.deepEqual(chat.opened, [], "and no guest chat is opened, since there isn't one");
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.type("What's in my notes?");
  assert.deepEqual(chat.asked, ["normal: What's in my notes?"], "once the hub is out of guest mode he answers again");
  await chat.end();
});

test("train changes are said in normal and coding mode, shown but not said in bedtime, gaming and away, and only noted in guest mode", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.train("The 08:33 is 5 minutes late.");
  assert.equal(chat.spoken.at(-1), trainSay(["The 08:33 is 5 minutes late."]));
  for (const mode of ["bedtime", "gaming", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    const before = chat.spoken.length;
    await chat.train("The 08:33 is cancelled.");
    assert.equal(chat.spoken.length, before, mode);
    assert.ok(chat.output().includes(`(${unsaidNote(trainSay(["The 08:33 is cancelled."]), mode)})`), mode);
  }
  await chat.mode({ mode: "coding", until: null, by: "phone" });
  await chat.train("The 08:45 is on time.");
  assert.equal(chat.spoken.at(-1), trainSay(["The 08:45 is on time."]));
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.spoken.length;
  await chat.train("The 08:45 is late.");
  assert.equal(chat.spoken.length, before);
  assert.ok(chat.output().includes(`(${guestTrainsNote})`));
  assert.ok(!chat.output().includes("The 08:45 is late."), "a guest never sees his trains");
  await chat.end();
});

const bins: DueReminder = { id: "r1", text: "Take the bins out", at: "2026-11-27T10:00:00.000Z", late: false, urgent: false };

async function remindWhenQuiet(chat: ReturnType<typeof modeChat>, one: DueReminder): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
  await settled();
  const before = chat.spoken.length;
  await chat.remind(one);
  for (let tries = 0; tries < 50 && chat.spoken.length === before; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(chat.spoken.at(-1), reminderSay([one]));
}

test("once he's asked for something else, cancel that, cancel it, forget it and got it are no longer about the reminder, but its own words still are", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  for (const [index, bare] of ["Cancel that.", "Cancel it.", "Forget it.", "Got it.", "Cancel."].entries()) {
    await remindWhenQuiet(chat, { ...bins, id: `s${index}` });
    await chat.type("What's the weather like?");
    const before = chat.answers.length;
    await chat.type(bare);
    assert.equal(chat.answers.length, before, `${bare} reaches the hub`);
    assert.equal(chat.asked.at(-1), `normal: ${bare}`, bare);
  }

  await remindWhenQuiet(chat, { ...bins, id: "k1" });
  await chat.type("What's the weather like?");
  await chat.type("Cancel that reminder.");
  assert.deepEqual(chat.answers.at(-1), ["k1", { kind: "cancel" }]);
  await remindWhenQuiet(chat, { ...bins, id: "k2" });
  await chat.type("What's the weather like?");
  await chat.type("Snooze for five minutes.");
  assert.deepEqual(chat.answers.at(-1), ["k2", { kind: "snooze", minutes: 5 }]);
  await remindWhenQuiet(chat, { ...bins, id: "k3" });
  await chat.type("What's the weather like?");
  await chat.type("Done.");
  assert.deepEqual(chat.answers.at(-1), ["k3", { kind: "done" }]);
  await remindWhenQuiet(chat, { ...bins, id: "k4" });
  await chat.type("Cancel that.");
  assert.deepEqual(chat.answers.at(-1), ["k4", { kind: "cancel" }], "straight after, the bare words still count");
  await chat.end();
});

test("cancel it on a reminder that repeats skips just this one, and stop reminding me ends it for good", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await remindWhenQuiet(chat, { ...bins, id: "w1", repeats: true });
  await chat.type("Cancel it.");
  assert.deepEqual(chat.answers.at(-1), ["w1", { kind: "done" }]);
  assert.equal(chat.spoken.at(-1), reminderSkippedSay);
  await remindWhenQuiet(chat, { ...bins, id: "w2", repeats: true });
  await chat.type("Stop reminding me.");
  assert.deepEqual(chat.answers.at(-1), ["w2", { kind: "stop" }]);
  assert.equal(chat.spoken.at(-1), reminderStoppedSay);
  await remindWhenQuiet(chat, { ...bins, id: "w3" });
  await chat.type("Stop reminding me.");
  assert.deepEqual(chat.answers.at(-1), ["w3", { kind: "stop" }]);
  assert.equal(chat.spoken.at(-1), "Cancelled.");
  await chat.end();
});

test("a due reminder is said aloud with a follow-up window, and snooze, done or cancel straight after go to the hub, not to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.remind(bins);
  assert.equal(chat.spoken.at(-1), reminderSay([bins]));
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(chat.follows, ["follow"]);
  await chat.say("Snooze it for ten minutes.");
  assert.deepEqual(chat.answers, [["r1", { kind: "snooze", minutes: 10 }]]);
  assert.equal(chat.spoken.at(-1), "Snoozed for 10 minutes.");
  await chat.type("Done.");
  assert.deepEqual(chat.asked, ["normal: Done."], "only the first answer counts");
  await chat.remind({ ...bins, id: "r2" });
  await chat.type("done");
  assert.deepEqual(chat.answers.at(-1), ["r2", { kind: "done" }]);
  await chat.end();
});

test("a full-length recording stops only its own follow-up: a reminder he says by himself afterwards still opens its window", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, noFollowAfterFull: true });
  await chat.sayFull("What's the weather?");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(chat.asked, ["normal: What's the weather?"]);
  assert.deepEqual(chat.follows, []);
  await chat.remind(bins);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(chat.follows, ["follow"]);
  await chat.end();
});

test("a full-length recording that says he misheard opens no follow-up either, whichever of the three answers it gets, and a short one still does", { timeout: 5_000 }, async () => {
  for (const before of ["nothing", "mine", "claude"] as const) {
    for (const full of [true, false]) {
      const chat = modeChat({ modes: true, hearing: true, noFollowAfterFull: true });
      if (before === "mine") await chat.say("Find my phone.");
      if (before === "claude") await chat.say("What's the weather?");
      await new Promise((resolve) => setTimeout(resolve, 20));
      await settled();
      const opened = chat.follows.length;
      if (full) await chat.sayFull("You misheard me.");
      else await chat.say("You misheard me.");
      await new Promise((resolve) => setTimeout(resolve, 20));
      await settled();
      assert.equal(chat.spoken.at(-1), before === "nothing" ? misheardNothingSay : before === "mine" ? misheardMineSay : misheardSay, `${before} ${full}`);
      assert.equal(chat.follows.length - opened, full ? 0 : 1, `${before}, full length ${full}`);
      assert.equal(chat.output().includes(`  (${fullLengthNote})\n`), full, `${before} ${full}`);
      await chat.end();
    }
  }
  const voiced = modeChat({ modes: true, hearing: true, noFollowAfterFull: true, voices: "guest" });
  await voiced.sayFull("You misheard me.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.equal(voiced.spoken.at(-1), misheardUnjudgedSay);
  assert.deepEqual(voiced.follows, [], "nor when he couldn't tell whose voice it was");
  await voiced.end();
  const off = modeChat({ modes: true, hearing: true });
  await off.sayFull("You misheard me.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(off.follows, ["follow"], "with the setting off it opens as before");
  assert.ok(!off.output().includes(fullLengthNote));
  await off.end();
  const after = modeChat({ modes: true, hearing: true, noFollowAfterFull: true });
  await after.sayFull("You misheard me.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  await after.remind(bins);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(after.follows, ["follow"], "and a reminder said afterwards still opens its window");
  await after.end();
});

test("a reminder is said in normal, coding and gaming mode, only if urgent in bedtime, and not at all away or in guest mode", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, follow: false });
  for (const [mode, urgent, said] of [["gaming", false, true], ["coding", false, true], ["bedtime", false, false], ["bedtime", true, true], ["away", true, false]] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    const before = chat.spoken.length;
    const one = { ...bins, urgent };
    await chat.remind(one);
    assert.equal(chat.spoken.length > before, said, `${mode} ${urgent}`);
    if (!said) assert.ok(chat.output().includes(`(${unsaidNote(reminderSay([one]), mode)})`), mode);
  }
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.spoken.length;
  await chat.remind({ ...bins, urgent: true });
  assert.equal(chat.spoken.length, before);
  assert.ok(chat.output().includes(`(${guestRemindersNote})`));
  await chat.say("Cancel it.");
  assert.deepEqual(chat.answers, [], "a guest can't answer one");
  await chat.end();
});

test("more than five minutes after a reminder, snooze and done are ordinary words again", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ modes: true, clock: () => new Date(at) });
  await chat.remind(bins);
  at += 5 * 60_000 + 1;
  await chat.type("snooze");
  assert.deepEqual(chat.answers, []);
  assert.deepEqual(chat.asked, ["normal: snooze"]);
  await chat.end();
});

test("found it stops the ringing only for two minutes after he rang the phone, and is an ordinary question otherwise", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ clock: () => new Date(at) });
  await chat.say("Found it.");
  assert.deepEqual(chat.asked, ["normal: Found it."]);
  await chat.say("Find my phone.");
  at += 60_000;
  await chat.say("Got it, you can stop reading.");
  assert.deepEqual(chat.asked, ["normal: Found it.", "normal: Got it, you can stop reading."], "only the found words themselves count, or as the last sentence");
  await chat.say("Found my phone.");
  assert.deepEqual(chat.phone, ["rang", "found"]);
  assert.equal(chat.spoken.at(-1), "Good, I've stopped it ringing.");
  await chat.say("Found it.");
  assert.deepEqual(chat.phone, ["rang", "found"], "once it's stopped, found it goes to Claude again");
  await chat.say("Find my phone.");
  at += 2 * 60_000 + 1;
  await chat.say("I've found it.");
  assert.deepEqual(chat.phone, ["rang", "found", "rang"]);
  assert.equal(chat.asked.at(-1), "normal: I've found it.");
  await chat.end();
});

test("every way of saying stop the phone stops the ring inside the two minutes, and none of them does anything new with no ring started", { timeout: 5_000 }, async () => {
  const ways = ["Can you stop peeing my phone now?", "Stop pinging my phone.", "Cancel the ringing.", "End the ring.", "Turn off the beeping.", "Shut up the buzzing.", "Stop finding the phone.", "Got it, you can stop ringing.", "I've found it. Stop the phone.", "Turn the ringing off.", "Stop it ringing, I've found it.", "Never mind, I found it.", "Stop pinging on my phone.", "Stop ping in my phone.", "Stop pinging me.", "Stop ringing me.", "Stop the ping.", "Kill the ringing."];
  const quiet = modeChat({ ring: { seconds: 30 } });
  for (const said of ways) await quiet.say(said);
  assert.deepEqual(quiet.phone, [], "with no ring started nothing is stopped");
  assert.deepEqual(quiet.asked, ways.map((said) => `normal: ${said}`), "and each goes to Claude as before");
  await quiet.end();
  for (const said of ways.slice(1)) {
    let at = now.getTime();
    const chat = modeChat({ clock: () => new Date(at) });
    await chat.say("Find my phone.");
    at += 100_000;
    await chat.say(said);
    assert.deepEqual(chat.phone, ["rang", "found"], said);
    assert.deepEqual(chat.asked, [], said);
    assert.equal(chat.spoken.at(-1), "Good, I've stopped it ringing.", said);
    await chat.end();
  }
});

test("while the ring is going, a mishearing of pinging, got it and a bare stop each stop it; once its time is up they go where they went before", { timeout: 5_000 }, async () => {
  for (const said of ["Can you stop peeing my phone now?", "Stop bringing the phone.", "Stop wringing.", "Stop pinking it.", "Got it.", "I've got it, thanks.", "Make it stop.", "Turn it off.", "Stop.", "Shut up.", "Okay, stop it."]) {
    let at = now.getTime();
    const chat = modeChat({ clock: () => new Date(at), ring: { seconds: 30 } });
    await chat.say("Find my phone.");
    at += 29_000;
    await chat.say(said);
    assert.deepEqual(chat.phone, ["rang", "found"], said);
    assert.deepEqual(chat.asked, [], said);
    assert.equal(chat.spoken.at(-1), "Good, I've stopped it ringing.", said);
    await chat.say(said);
    assert.deepEqual(chat.phone, ["rang", "found"], `${said} a second time stops nothing`);
    assert.deepEqual(chat.asked, [`normal: ${said}`], `${said} a second time goes to Claude`);
    await chat.end();
    let later = now.getTime();
    const over = modeChat({ clock: () => new Date(later), ring: { seconds: 30 } });
    await over.say("Find my phone.");
    later += 30_001;
    await over.say(said);
    assert.deepEqual(over.phone, ["rang"], `${said} after its time`);
    assert.deepEqual(over.asked, [`normal: ${said}`], `${said} after its time`);
    await over.end();
  }
});

test("a stop word with the phone and no ring word, you can stop, and stop before I've found it, stop the ring only while it's going; inside the two minutes after it ended they go to Claude and nothing says it wasn't ringing", { timeout: 5_000 }, async () => {
  for (const said of ["Turn off my phone.", "Cancel my phone.", "End the phone.", "Turn the phone off.", "Switch my phone off.", "Shut my phone up.", "Silence my phone.", "Mute my phone.", "You can stop now.", "Okay, I've got it, you can stop now.", "Stop, I've found it."]) {
    let at = now.getTime();
    const chat = modeChat({ clock: () => new Date(at), ring: { seconds: 30 } });
    await chat.say("Find my phone.");
    at += 29_000;
    await chat.say(said);
    assert.deepEqual(chat.phone, ["rang", "found"], said);
    assert.deepEqual(chat.asked, [], said);
    assert.equal(chat.spoken.at(-1), "Good, I've stopped it ringing.", said);
    await chat.end();
    let later = now.getTime();
    const over = modeChat({ clock: () => new Date(later), ring: { seconds: 30 } });
    await over.say("Find my phone.");
    later += 60_000;
    await over.say(said);
    assert.deepEqual(over.phone, ["rang"], `${said} after the ring ended, inside the two minutes`);
    assert.deepEqual(over.asked, [`normal: ${said}`], `${said} after the ring ended`);
    assert.ok(!over.spoken.includes("Good. It wasn't ringing."), said);
    await over.end();
    const stale = modeChat({ ring: { seconds: 30, going: () => false } });
    await stale.say("Find my phone.");
    await stale.say(said);
    assert.deepEqual(stale.phone, ["rang", "found"], `${said}: the hub is asked`);
    assert.deepEqual(stale.asked, [`normal: ${said}`], `${said}: the hub stopped nothing, so it goes to Claude`);
    assert.ok(!stale.spoken.includes("Good. It wasn't ringing."), said);
    await stale.end();
    const once = modeChat();
    await once.say("Find my phone.");
    await once.say(said);
    assert.deepEqual(once.phone, ["rang"], `${said} with a ring sent once`);
    await once.end();
  }
});

test("a ring sent once, or one whose length the hub didn't give, never makes a bare stop or got it stop anything", { timeout: 5_000 }, async () => {
  const chat = modeChat();
  await chat.say("Find my phone.");
  for (const said of ["Stop.", "Got it.", "Stop peeing my phone."]) await chat.say(said);
  assert.deepEqual(chat.phone, ["rang"]);
  assert.deepEqual(chat.asked, ["normal: Stop.", "normal: Got it.", "normal: Stop peeing my phone."]);
  await chat.end();
});

test("while the ring is going, a bare stop the hub says stopped nothing does what stop did before: with JARVIS_INTERRUPT on it asks nothing, with it off it goes to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ ring: { seconds: 30, going: () => false }, stopWords: true });
  await chat.say("Find my phone.");
  await chat.say("Stop.");
  assert.deepEqual(chat.phone, ["rang", "found"], "the hub is asked once");
  assert.deepEqual(chat.asked, []);
  assert.ok(chat.output().includes(`(${stoppedNote})`), chat.output());
  assert.notEqual(chat.spoken.at(-1), "Good. It wasn't ringing.");
  await chat.say("Stop.");
  assert.deepEqual(chat.phone, ["rang", "found"], "and not again once it says nothing is ringing");
  await chat.end();
  const plain = modeChat({ ring: { seconds: 30, going: () => false } });
  await plain.say("Find my phone.");
  await plain.say("Stop.");
  assert.deepEqual(plain.asked, ["normal: Stop."]);
  await plain.end();
  const on = modeChat({ ring: { seconds: 30 }, stopWords: true });
  await on.say("Find my phone.");
  await on.say("Stop.");
  assert.deepEqual(on.phone, ["rang", "found"]);
  assert.equal(on.spoken.at(-1), "Good, I've stopped it ringing.");
  assert.ok(!on.output().includes(`(${stoppedNote})`), on.output());
  await on.say("Stop.");
  assert.ok(on.output().includes(`(${stoppedNote})`), "with the ring stopped, stop is the interrupt word again");
  await on.end();
});

test("with the ring going or not, words that only sound like it go wherever they went before, and other code words keep their meaning", { timeout: 5_000 }, async () => {
  const others = ["Stop the music.", "I found it interesting.", "Stop my phone from updating.", "Is my phone ringing?", "Stop reading.", "Got it wrong."];
  for (const ring of [undefined, { seconds: 30 }]) {
    const chat = modeChat({ ...(ring === undefined ? {} : { ring }), pages: true, sets: { running: true } });
    await chat.say("Find my phone.");
    for (const said of others) await chat.say(said);
    assert.deepEqual(chat.asked.map((question) => question.split("\n\n")[0]), others.map((said) => `normal: ${said}`), String(ring?.seconds));
    assert.equal(chat.asked.every((question) => question.includes("\n\n[From your own code: you set Phil's phone ringing")), ring !== undefined, "only a ring that's going adds its line");
    await chat.say("Stop the slideshow.");
    await chat.say("Stop the tour.");
    assert.deepEqual(chat.phone.filter((did) => did === "found"), [], String(ring?.seconds));
    assert.equal(chat.asked.length, others.length, "the slideshow's and the tour's stop words stay theirs");
    await chat.end();
  }
  const muted = modeChat({ ring: { seconds: 30 } });
  await muted.say("Find my phone.");
  await muted.say("Stop listening.");
  assert.deepEqual(muted.phone, ["rang"], "stop listening still mutes ears");
  await muted.end();
});

test("in guest mode nothing stops the ring by words, as before", { timeout: 5_000 }, async () => {
  const chat = modeChat({ ring: { seconds: 30 } });
  await chat.say("Find my phone.");
  await chat.type("/guest");
  await chat.say("Stop.");
  await chat.say("Stop pinging my phone.");
  assert.deepEqual(chat.phone, ["rang"]);
  assert.deepEqual(chat.asked.slice(-2), ["guest: Stop.", "guest: Stop pinging my phone."]);
  await chat.end();
});

test("a ring counts as going only with a length from the hub that isn't up, a way to stop it, and never in guest mode, even if the guest chat were left its code words", () => {
  const at = now.getTime();
  const deps = { clock: () => new Date(at), codeWords: { found: async () => ({ say: "unused" }) } } as unknown as Parameters<typeof ringGoing>[0];
  const state = (over: object) => ({ rangAt: at - 5_000, ringUntil: at + 25_000, guest: false, ...over }) as unknown as Parameters<typeof ringGoing>[1];
  assert.equal(ringGoing(deps, state({})), true);
  assert.equal(ringGoing(deps, state({ guest: true })), false, "guest mode");
  assert.equal(ringGoing(deps, state({ ringUntil: null })), false, "no length");
  assert.equal(ringGoing(deps, state({ rangAt: null })), false, "no ring");
  assert.equal(ringGoing(deps, state({ ringUntil: at - 1 })), false, "its time is up");
  assert.equal(ringGoing({ clock: () => new Date(at) } as unknown as Parameters<typeof ringGoing>[0], state({})), false, "no way to stop it");
  const kept = state({ guest: true });
  ringGoing(deps, kept);
  assert.equal((kept as unknown as { ringUntil: number | null }).ringUntil, at + 25_000, "guest mode doesn't forget the ring, so it can be stopped once the guests have gone");
});

test("in guest mode a bare stop, got it or a stop word with the phone leaves a ring that's still going alone, and Claude isn't told it's ringing", { timeout: 5_000 }, async () => {
  for (const said of ["Stop.", "Got it.", "Turn off my phone.", "Stop peeing my phone.", "You can stop now."]) {
    const chat = modeChat({ ring: { seconds: 30 }, stopWords: said !== "Stop." });
    await chat.say("Find my phone.");
    await chat.type("/guest");
    await chat.say(said);
    assert.deepEqual(chat.phone, ["rang"], `${said}: the hub isn't asked to stop anything`);
    assert.deepEqual(chat.asked, [`guest: ${said}`], said);
    assert.ok(!chat.spoken.includes("Good, I've stopped it ringing."), said);
    await chat.end();
  }
});

test("while the ring is going Claude is told so on each question, with the tool that stops it when he has it, and never once its time is up or with no ring", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ clock: () => new Date(at), ring: { seconds: 30 }, ringTool: true });
  await chat.say("What's the weather?");
  assert.equal(chat.asked.at(-1), "normal: What's the weather?");
  await chat.say("Find my phone.");
  at += 12_000;
  await chat.say("Why is my phone making that noise?");
  assert.equal(chat.asked.at(-1), `normal: Why is my phone making that noise?\n\n${ringLine(12, 18, true)}`);
  at += 18_001;
  await chat.say("And now?");
  assert.equal(chat.asked.at(-1), "normal: And now?");
  await chat.end();
  const bare = modeChat({ ring: { seconds: 30 } });
  await bare.say("Find my phone.");
  await bare.say("Why is my phone making that noise?");
  assert.equal(bare.asked.at(-1), `normal: Why is my phone making that noise?\n\n${ringLine(0, 30, false)}`);
  await bare.say("Found it.");
  await bare.say("Is it still going?");
  assert.equal(bare.asked.at(-1), "normal: Is it still going?", "once he stops it by words the line goes");
  await bare.end();
  const tool = modeChat({ ring: { seconds: 30 }, ringTool: true });
  await tool.say("Find my phone.");
  await tool.say("Please stop it yourself and fail.");
  await tool.say("Still going?");
  assert.ok(tool.asked.at(-1)?.includes(ringLine(0, 30, true)), "a stop_phone_ring that failed leaves the line");
  await tool.say("Please stop it yourself.");
  await tool.say("Still going?");
  assert.equal(tool.asked.at(-1), "normal: Still going?", "once Claude's stop_phone_ring worked the line goes");
  await tool.say("Stop.");
  assert.deepEqual(tool.phone, ["rang"], "and a bare stop no longer asks the hub");
  await tool.end();
  assert.match(ringLine(12, 18, true), /stop_phone_ring/);
  assert.match(ringLine(12, 18, true), /never say you can't/);
  assert.doesNotMatch(ringLine(12, 18, false), /stop_phone_ring/);
  assert.match(ringLine(12, 18, false), /say found it/);
});

const mine: EarsVoice = { who: "me", owner: true, score: 0.82 };
const friend: EarsVoice = { who: "visitor", owner: false, score: 0.71 };
const stranger: EarsVoice = { who: null, owner: false, score: 0.2 };

test("with voices on, the owner's voice can end guest mode and change modes in it, and anyone else's still can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "answer" });
  await chat.say("Guest mode.", friend);
  assert.ok(chat.output().includes(`(${voiceNote(friend)})`), chat.output());
  assert.deepEqual(chat.guestsThrough, [false, true], "ears's door is shut when he starts, and lets every voice through in guest mode");
  await chat.say("Guest mode off.", friend);
  assert.equal(chat.spoken.at(-1), guestOffByVoiceSay);
  await chat.say("Normal mode.", stranger);
  assert.equal(chat.spoken.at(-1), guestModeRefusedSay);
  await chat.say("Guest mode off.", mine);
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "normal", until: null, by: "owner" });
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  assert.deepEqual(chat.guestsThrough, [false, true, false]);
  await chat.say("Guest mode.", friend);
  await chat.say("Bedtime.", mine);
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "bedtime", until: null, by: "owner" }, "the hub lets only the owner's voice out of guest mode");
  assert.deepEqual(chat.spoken.slice(-2), [modeSays.bedtime, "Guest mode is off."]);
  assert.deepEqual(chat.opened, ["guest", "normal", "guest", "normal"], "his own voice can move him out of guest mode into another");
  await chat.end();
});

test("told how a word is pronounced he keeps it, says it back and can undo it, and only for Phil's own voice and never in a guest chat", { timeout: 5_000 }, async () => {
  const words = await createSaidWords({ load: async () => [], save: async () => {} });
  const codeWords = { trains: async () => ({ say: "The 18:12 to Testham is on time." }) } as unknown as ChatDeps["codeWords"];
  const chat = modeChat({ modes: true, voices: "answer", extra: { saidWords: words, codeWords, journal: true } });
  await chat.say("Testham is pronounced tess um.", stranger);
  assert.equal(chat.spoken.at(-1), saidNotYoursSay);
  await chat.say("It's pronounced tess um.", mine);
  assert.equal(chat.spoken.at(-1), whichWordSay, "nothing said yet for it to be in");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(chat.follows.length, 1, "and he listens for the word");
  await chat.say("Testham, tess um.", mine);
  assert.equal(chat.spoken.at(-1), "Testham it is, sir.", "and takes it the way it's said back");
  await chat.say("Forget how to say Testham.", mine);
  await chat.say("What time is it?", mine);
  await chat.say("It's pronounced tess um.", mine);
  assert.equal(chat.spoken.at(-1), whichWordSay);
  await chat.say("Testham.", stranger);
  assert.equal(chat.spoken.at(-1), saidNotYoursSay, "only Phil's voice can answer it");
  await chat.say("Train times.", mine);
  await chat.say("No, it's pronounced tess um.", mine);
  assert.equal(chat.spoken.at(-1), "Testham it is.", "the caption keeps the spelling");
  assert.deepEqual(words.own(), [{ word: "Testham", said: "tess um" }]);
  await chat.say("What did you just do?", mine);
  assert.match(chat.spoken.at(-1) ?? "", /learnt how you say Testham \(can be undone\)/);
  await chat.say("Undo that.", mine);
  assert.equal(chat.spoken.at(-1), "Back to how I said Testham before.");
  assert.deepEqual(words.own(), []);
  assert.deepEqual(chat.asked, [], "none of it went to Claude");
  await chat.say("How is Testham pronounced?", mine);
  assert.equal(chat.asked.length, 1, "a question does");
  await chat.say("Testham.", mine);
  assert.equal(chat.asked.length, 2, "and with nothing asked, so does the word by itself");
  await chat.say("It's pronounced tess um.", mine);
  assert.equal(chat.spoken.at(-1), whichWordSay);
  await chat.say("What time is it?", mine);
  await chat.say("Testham.", mine);
  assert.deepEqual([chat.asked.length, words.own()], [3, []], "once he's talked about something else, the word isn't an answer any more");
  await chat.say("Guest mode.", mine);
  await chat.say("Testham is pronounced tess um.", mine);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  assert.deepEqual(words.own(), []);
  await chat.end();
});

test("with voices on, ears's guest door is shut when he starts, and again when he ends in guest mode, so it can't stay open after him", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "answer" });
  await chat.say("Guest mode.", friend);
  assert.deepEqual(chat.guestsThrough, [false, true]);
  await chat.end();
  assert.deepEqual(chat.guestsThrough, [false, true, false]);
  const plain = modeChat({ modes: true, voices: "answer" });
  await plain.end();
  assert.deepEqual(plain.guestsThrough, [false], "ending outside guest mode leaves it shut without asking again");
});

test("JARVIS_OTHER_VOICES=guest moves a voice he doesn't know into guest mode before its mode words, reminder answers or found it can act", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "guest" });
  await chat.say("Bedtime.", stranger);
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "voice" }], "bedtime is never set for Phil by a stranger");
  assert.deepEqual(chat.opened, ["guest"]);
  assert.equal(chat.spoken.at(-1), guestModeRefusedSay, "and in guest mode the stranger's bedtime is refused");
  await chat.end();
});

test("JARVIS_OTHER_VOICES=name tells Claude who asked when it isn't Phil, and answer leaves the question as it was", { timeout: 5_000 }, async () => {
  const named = modeChat({ voices: "name" });
  await named.say("What's on telly?", friend);
  await named.say("What's the weather?", stranger);
  await named.say("And for me?", mine);
  assert.deepEqual(named.asked, ["normal: What's on telly?\n\n[Said by visitor, going by their voice, not Phil.]", "normal: What's the weather?\n\n[Said by someone whose voice your code doesn't know, not Phil.]", "normal: And for me?"]);
  await named.end();
  const plain = modeChat({ voices: "answer" });
  await plain.say("What's on telly?", friend);
  assert.deepEqual(plain.asked, ["normal: What's on telly?"]);
  await plain.end();
});

test("JARVIS_OTHER_VOICES=guest puts him in guest mode before answering a voice he doesn't know, and answers it there", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "guest" });
  await chat.say("What's on telly?", friend);
  assert.deepEqual(chat.asked, ["normal: What's on telly?"], "a voice he knows is answered as usual");
  await chat.say("Who are you?", stranger);
  assert.ok(chat.output().includes(`(${strangerGuestNote})`), chat.output());
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "voice" }]);
  assert.deepEqual(chat.opened, ["guest"]);
  assert.deepEqual(chat.asked, ["normal: What's on telly?", "guest: Who are you?"]);
  await chat.end();
});

test("without voices on, a voice in ears's answer changes nothing and isn't shown", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("Guest mode.");
  await chat.say("Guest mode off.", mine);
  assert.equal(chat.spoken.at(-1), guestOffByVoiceSay);
  assert.ok(!chat.output().includes("(voice:"));
  await chat.end();
});

test("a session waiting on him is said in coding mode, shown in the others, and not even shown in guest mode", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, follow: false });
  const waiting: SessionChange = { name: "docker", state: "waiting", was: "working", at: "2026-11-27T10:00:00.000Z" };
  await chat.session(waiting);
  assert.equal(chat.spoken.length, 0);
  assert.ok(chat.output().includes("(The docker session is waiting on you. (not said in normal mode))"), chat.output());
  await chat.mode({ mode: "coding", until: null, by: "phone" });
  await chat.session(waiting);
  assert.equal(chat.spoken.at(-1), "The docker session is waiting on you.");
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const shown = chat.output().length;
  await chat.session(waiting);
  assert.ok(!chat.output().slice(shown).includes("docker"), "a guest never sees his sessions");
  await chat.end();
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("with the hub down, asking for guest mode still starts a fresh guest chat, says the hub didn't hear, and opens ears to guests", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "couldn't reach the hub: fetch failed" }, retryMs: 60_000 });
  await chat.type("/guest");
  assert.deepEqual(chat.hub.sets, [], "the hub never heard it");
  assert.deepEqual(chat.opened, ["guest"], "privacy first: the guest gets a fresh chat");
  assert.equal(chat.sessions[0].closed(), true);
  assert.equal(chat.spoken.at(-1), guestUnheardSay);
  assert.ok(chat.output().includes(`(${guestUnheardNote("couldn't reach the hub: fetch failed")})`), chat.output());
  assert.ok(chat.output().includes(`(${guestOnNote})`), chat.output());
  assert.deepEqual(chat.guestsThrough, [false, true]);
  await chat.type("Who are you?");
  assert.deepEqual(chat.asked, ["guest: Who are you?"]);
  await chat.end();
});

test("a spoken guest mode with the hub down is the same, and the hub is told by voice once it answers", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "the hub replied 502" }, retryMs: 60_000 });
  await chat.say("Guest mode.");
  assert.deepEqual(chat.opened, ["guest"]);
  assert.equal(chat.spoken.at(-1), guestUnheardSay);
  delete chat.hub.fail.guest;
  await chat.modeNote(modesBackNote);
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "voice" }]);
  assert.ok(!chat.output().includes(`(${guestToldNote})`), "not counted as told until the hub says guest back");
  await chat.mode({ mode: "guest", until: null, by: "voice" });
  assert.ok(chat.output().includes(`(${guestToldNote})`), chat.output());
  assert.deepEqual(chat.opened, ["guest"], "still the same guest chat");
  await chat.end();
});

test("while the hub hasn't heard guest mode, its own mode never ends guest mode: Jarvis tells it guest instead", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed" }, retryMs: 60_000 });
  await chat.type("/guest");
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  assert.deepEqual(chat.opened, ["guest"], "the hub's normal didn't take the guest's chat away");
  await chat.type("Still a guest?");
  assert.deepEqual(chat.asked, ["guest: Still a guest?"]);
  delete chat.hub.fail.guest;
  await chat.mode({ mode: "bedtime", until: null, by: "typed" });
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "typed" }], "the next answer from the hub gets guest mode back to it");
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.mode({ mode: "guest", until: null, by: "typed" });
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  assert.deepEqual(chat.opened, ["guest", "normal"], "once the hub knows, its mode is followed again");
  await chat.end();
});

test("ears that didn't hear guest mode end are told again until they do, and he says so", { timeout: 5_000 }, async () => {
  let down = false;
  const told: boolean[] = [];
  const chat = modeChat({ modes: true, retryMs: 20, extra: { earsGuests: async (on: boolean) => (down ? Promise.reject(new Error("ears didn't answer")) : void told.push(on)) } });
  await chat.type("/guest");
  assert.deepEqual(told, [false, true]);
  down = true;
  await chat.type("/guest off");
  assert.equal(chat.spoken.at(-1), `${guestOffSay} ${earsUntoldSay}`);
  down = false;
  await wait(60);
  assert.deepEqual(told, [false, true, false], "once is enough");
  await chat.end();
});

test("a late telling that ears hear after guest mode has ended is put right", { timeout: 5_000 }, async () => {
  const heard: boolean[] = [];
  let down = false;
  let late: (() => void) | null = null;
  const chat = modeChat({ modes: true, retryMs: 20, extra: { earsGuests: async (on: boolean) => {
    if (down) throw new Error("ears didn't answer");
    if (on && late === null) await new Promise<void>((resolve) => (late = resolve));
    heard.push(on);
  } } });
  down = true;
  await chat.type("/guest");
  down = false;
  await wait(40);
  assert.ok(late !== null);
  await chat.type("/guest off");
  (late as () => void)();
  await wait(60);
  assert.equal(heard.at(-1), false, "the last thing ears hear is that guest mode is off");
  await chat.end();
});

test("the hub is told guest mode on a timer too, for when it was only a blip and no mode change comes", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed" }, retryMs: 20 });
  await chat.type("/guest");
  await wait(60);
  await settled();
  assert.deepEqual(chat.hub.sets, [], "still down, so nothing yet");
  delete chat.hub.fail.guest;
  await wait(60);
  await settled();
  const sets: Array<{ mode: Mode; by: string }> = chat.hub.sets;
  assert.ok(sets.length >= 1 && sets.every((set) => set.mode === "guest" && set.by === "typed"), JSON.stringify(sets));
  await chat.mode({ mode: "guest", until: null, by: "typed" });
  const told = chat.hub.sets.length;
  await wait(60);
  await settled();
  assert.equal(chat.hub.sets.length, told, "once the hub says guest back, the timer stops asking");
  await chat.end();
});

test("a guest mode the hub never heard can still be left by typing /guest off while the hub is down", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed", normal: "fetch failed" }, retryMs: 60_000 });
  await chat.type("/guest");
  await chat.type("/guest off");
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  assert.ok(chat.output().includes(`(${guestLeftUntoldNote})`), chat.output());
  assert.equal(chat.spoken.at(-1), "Guest mode is off.");
  assert.deepEqual(chat.guestsThrough, [false, true, false]);
  delete chat.hub.fail.guest;
  delete chat.hub.fail.normal;
  await chat.modeNote(modesBackNote);
  assert.deepEqual(chat.hub.sets, [], "nothing is owed to the hub once it's left");
  await chat.end();
});

test("once the hub says guest back, a guest mode that started while it was down needs the hub to end it, like any other", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed" }, retryMs: 60_000 });
  await chat.type("/guest");
  delete chat.hub.fail.guest;
  await chat.modeNote(modesBackNote);
  await chat.mode({ mode: "guest", until: null, by: "typed" });
  assert.ok(chat.output().includes(`(${guestToldNote})`), chat.output());
  chat.hub.fail.normal = "fetch failed";
  await chat.type("/guest off");
  assert.equal(chat.spoken.at(-1), modeFailedSay, "the hub has guest mode now, so it isn't left in Jarvis alone");
  assert.ok(!chat.output().includes(`(${guestLeftUntoldNote})`), chat.output());
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.end();
});

test("a guest mode the hub heard still can't be left while the hub is down, as before", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, retryMs: 60_000 });
  await chat.type("/guest");
  chat.hub.fail.normal = "fetch failed";
  await chat.type("/guest off");
  assert.equal(chat.spoken.at(-1), modeFailedSay);
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.end();
});

test("with modes off in the hub, guest mode still starts, says the phone won't show it, and never asks the hub again", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, off: true, retryMs: 20 });
  await chat.type("/guest");
  assert.deepEqual(chat.opened, ["guest"]);
  assert.equal(chat.spoken.at(-1), guestModesOffSay);
  assert.ok(chat.output().includes(`(${guestModesOffNote(modesOffNote)})`), chat.output());
  chat.hub.off.on = false;
  await wait(80);
  await settled();
  assert.deepEqual(chat.hub.sets, []);
  await chat.end();
});

test("ears's guest door opens in guest mode even with JARVIS_VOICES off, so guests can be heard with ears's voice ID on require", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.type("/guest");
  assert.deepEqual(chat.guestsThrough, [false, true]);
  await chat.type("/guest off");
  assert.deepEqual(chat.guestsThrough, [false, true, false]);
  await chat.end();
  const typed = modeChat({ guest: true });
  await typed.type("/guest");
  assert.deepEqual(typed.guestsThrough, [false, true], "the same without the hub's modes");
  await typed.end();
  assert.deepEqual(typed.guestsThrough, [false, true, false]);
  const deaf = modeChat({ modes: true, ears: false });
  await deaf.type("/guest");
  assert.deepEqual(deaf.opened, ["guest"], "without ears there's no door to open, and guest mode still works");
  await deaf.end();
});

test("with voices on, a recording ears gave no verdict on counts as not Phil: it's answered, but can't change the mode or end guest mode", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "answer" });
  await chat.say("Bedtime.");
  assert.deepEqual(chat.hub.sets, []);
  assert.equal(chat.spoken.at(-1), unjudgedModeSay);
  assert.ok(chat.output().includes(`(${unjudgedModeNote})`), chat.output());
  await chat.say("What's the weather like?");
  assert.deepEqual(chat.asked, ["normal: What's the weather like?"], "it's still answered");
  await chat.say("Bedtime.", mine);
  assert.deepEqual(chat.hub.sets, [{ mode: "bedtime", until: null, by: "voice" }], "his judged voice still changes the mode");
  await chat.type("/mode normal");
  await chat.type("/guest");
  await chat.say("Guest mode off.");
  assert.equal(chat.spoken.at(-1), unjudgedModeSay);
  assert.deepEqual(chat.opened, ["guest"], "it can't end guest mode");
  await chat.say("Guest mode off.", mine);
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  await chat.end();
});

test("with voices off, a recording with no verdict changes the mode as before, since no recording has one", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("Bedtime.");
  assert.deepEqual(chat.hub.sets, [{ mode: "bedtime", until: null, by: "voice" }]);
  assert.equal(chat.spoken.at(-1), modeSays.bedtime);
  await chat.end();
});

test("a stale normal from the same answer that says the hub is back can't end guest mode after Jarvis has told it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed" }, retryMs: 60_000 });
  await chat.type("/guest");
  delete chat.hub.fail.guest;
  await chat.modeNote(modesBackNote);
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  assert.deepEqual(chat.opened, ["guest"], "the guest keeps the guest chat");
  await chat.type("Still me?");
  assert.deepEqual(chat.asked, ["guest: Still me?"]);
  assert.ok(chat.hub.sets.length >= 1 && chat.hub.sets.every((set) => set.mode === "guest"));
  await chat.mode({ mode: "guest", until: null, by: "typed" });
  assert.deepEqual(chat.opened, ["guest"], "and the hub saying guest opens no other chat");
  await chat.end();
});

test("with modes off in the hub, a typed /guest off still leaves the guest mode that only Jarvis had", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, off: true, retryMs: 60_000 });
  await chat.type("/guest");
  await chat.type("/guest off");
  assert.deepEqual(chat.opened, ["guest", "normal"]);
  assert.ok(chat.output().includes(`(${guestLeftUntoldNote})`), chat.output());
  await chat.end();
});

test("leaving a guest mode the hub never heard puts back the mode from before it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed", normal: "fetch failed" }, retryMs: 60_000 });
  await chat.mode({ mode: "bedtime", until: null, by: "schedule" });
  await chat.type("/guest");
  await chat.type("/guest off");
  await chat.train("The 07:05 is cancelled.");
  assert.ok(chat.output().includes(unsaidNote(trainSay(["The 07:05 is cancelled."]), "bedtime")), "still bedtime, so the train change isn't said");
  await chat.end();
});

test("retries don't pile up while he's busy: one waits, however long the answer takes", { timeout: 5_000 }, async () => {
  let release = () => {};
  const chat = modeChat({ modes: true, fail: { guest: "fetch failed" }, retryMs: 10 });
  await chat.type("/guest");
  const slow = new Promise<void>((resolve) => (release = resolve));
  const hub = chat.hub.hub;
  let tries = 0;
  const set = hub.set.bind(hub);
  hub.set = async (...args) => {
    tries++;
    await slow;
    return set(...args);
  };
  await wait(120);
  await settled();
  const during = tries;
  release();
  await wait(30);
  await settled();
  assert.ok(during <= 1, `only one try while the first was waiting, got ${during}`);
  assert.ok(tries <= during + 6, `no burst afterwards, got ${tries} after ${during}`);
  await chat.end();
});

test("with voices on, a short guest mode with no verdict still starts it, since that only takes things away", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, voices: "answer" });
  await chat.say("Guest mode.");
  assert.deepEqual(chat.hub.sets, [{ mode: "guest", until: null, by: "voice" }]);
  assert.deepEqual(chat.opened, ["guest"]);
  await chat.end();
});

test("keep this page and forget the <title> page are Jarvis's own code words, said only, never in a guest chat, and need the hub's built pages", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, built: true });
  await chat.say("Keep this page.");
  await chat.say("Show me the tomorrow page.");
  await chat.say("Forget the tomorrow page.");
  assert.deepEqual(chat.phone, ["keep", "page kepta", "forget kepta"]);
  assert.deepEqual(chat.spoken.slice(-3), ["Kept. It's on the map of maps now.", "It's on the wall.", "Forgotten."]);
  assert.deepEqual(chat.asked, [], "none reaches Claude");
  await chat.say("Forget the weekend page.");
  assert.deepEqual(chat.phone, ["keep", "page kepta", "forget kepta"], "a title that isn't kept isn't a code word");
  assert.ok((chat.asked as string[]).at(-1)?.endsWith("Forget the weekend page."));
  await chat.type("keep this page");
  assert.deepEqual(chat.phone, ["keep", "page kepta", "forget kepta"], "typed words are never code words");
  await chat.type("/guest");
  await chat.say("Keep this page.");
  assert.deepEqual(chat.phone, ["keep", "page kepta", "forget kepta"], "a guest chat never keeps or forgets a page");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const without = modeChat({ modes: true, pages: true });
  await without.say("Keep this page.");
  assert.deepEqual(without.phone, []);
  assert.ok(without.asked.at(-1)?.endsWith("Keep this page."), "without built pages at the hub, the words go to Claude as before");
  await without.end();
});

test("with the wall's pages on, saying show me and a page opens it and back closes it, typed it goes to Claude, a guest chat can, and a held one can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true });
  await chat.say("Show me the server.");
  await chat.say("Back.");
  assert.deepEqual(chat.phone, ["page server", "back"]);
  assert.deepEqual(chat.spoken.slice(-2), ["It's on the wall.", "Back to the main page."]);
  assert.deepEqual(chat.asked, [], "neither reaches Claude");
  await chat.type("show me the server");
  assert.deepEqual(chat.phone, ["page server", "back"], "typed words are never code words");
  assert.equal(chat.asked.at(-1), "normal: show me the server");
  await chat.type("/guest");
  await chat.say("Show me the server.");
  assert.deepEqual(chat.phone, ["page server", "back", "page server"], "a guest chat can open pages: the hub keeps private ones shut in guest mode");
  await chat.end();
  const held = modeChat({ modes: true, guest: false, pages: true });
  await held.mode({ mode: "guest", until: null, by: "phone" });
  await held.say("Show me the server.");
  assert.deepEqual(held.phone, []);
  assert.equal(held.spoken.at(-1), guestHeldSay);
  await held.end();
  const off = modeChat({ modes: true });
  await off.say("Show me the server.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Show me the server."), "with them off, the words go to Claude as before");
  await off.end();
});

test("with the wall's pages on and Jarvis allowed to open them himself, ringing the phone also puts its page up; with words only, a failed ring or pages off, it doesn't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, himself: true });
  await chat.say("Find my phone.");
  assert.deepEqual(chat.phone, ["rang", "page phone by jarvis"], "he puts it up himself, so it isn't counted as Phil opening it");
  assert.equal(chat.spoken.at(-1), "Your phone's ringing for 30 seconds. Say found it when you have it.", "he says the ring, not the page");
  assert.ok(!chat.output().includes(phonePageNote));
  await chat.end();
  const words = modeChat({ modes: true, pages: true });
  await words.say("Find my phone.");
  assert.deepEqual(words.phone, ["rang"], "without his own page opening, only the page's own words open it");
  await words.end();
  const failed = modeChat({ modes: true, pages: true, himself: true, phoneFails: true });
  await failed.say("Find my phone.");
  assert.deepEqual(failed.phone, ["rang"]);
  await failed.end();
  const off = modeChat({ modes: true });
  await off.say("Find my phone.");
  assert.deepEqual(off.phone, ["rang"]);
  await off.end();
  const refused = modeChat({ modes: true, pages: true, himself: true, pageFails: true });
  await refused.say("Find my phone.");
  assert.deepEqual(refused.phone, ["rang", "page phone by jarvis"]);
  assert.ok(refused.output().includes(`(${phonePageNote}: the hub said: The wall is switched off)`), "a line says the page couldn't go up");
  assert.equal(refused.spoken.at(-1), "Your phone's ringing for 30 seconds. Say found it when you have it.");
  await refused.end();
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow = modeChat({ modes: true, pages: true, himself: true, pageGate: gate });
  await slow.say("Find my phone.");
  assert.equal(slow.spoken.at(-1), "Your phone's ringing for 30 seconds. Say found it when you have it.", "he says the ring while the page is still going up, not after");
  release();
  await settled();
  await slow.end();
});

test("a guest chat refuses a private page itself, even when the hub doesn't know it's in guest mode, and Phil's own chat opens it", { timeout: 5_000 }, async () => {
  for (const options of [{ modes: false }, { modes: true, fail: { guest: "the hub didn't answer" } }, { modes: true, off: true }]) {
    const chat = modeChat({ ...options, pages: "private" });
    await chat.say("Show me the server.");
    assert.deepEqual(chat.phone, ["page server"], JSON.stringify(options));
    await chat.type("/guest");
    await chat.say("Show me the server.");
    assert.deepEqual(chat.phone, ["page server"], JSON.stringify(options));
    assert.equal(chat.spoken.at(-1), pagePrivateSay, JSON.stringify(options));
    await chat.say("Back.");
    assert.deepEqual(chat.phone, ["page server", "back"], "back still works");
    await chat.end();
  }
});

test("with JARVIS_PROJECTOR on, saying projector on or off switches it through the hub, typed it goes to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, projector: true });
  await chat.say("Projector on.");
  await chat.say("Turn the projector off please.");
  assert.deepEqual(chat.phone, ["projector on", "projector off"]);
  assert.equal(chat.spoken.at(-1), "Turning the projector off.");
  await chat.type("projector on");
  assert.deepEqual(chat.phone, ["projector on", "projector off"], "typed words are never code words");
  assert.equal(chat.asked.at(-1), "normal: projector on");
  await chat.type("/guest");
  await chat.say("Projector on.");
  assert.deepEqual(chat.phone, ["projector on", "projector off"]);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Projector on.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Projector on."), "with it off, the words go to Claude as before");
  await off.end();
});

test("with the hub's WAND off, saying open that goes to Claude like any other question, and he never says the wand isn't on", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, wandOff: true });
  await chat.say("Open that.");
  assert.deepEqual(chat.phone, ["pointed normal"]);
  assert.equal(chat.asked.length, 1);
  assert.ok(chat.asked[0].endsWith("Open that."), "the words reach Claude as heard");
  assert.ok(!chat.spoken.some((line) => /wand/i.test(line)), "nothing about the wand is said");
  await chat.end();
});

test("with the wall's pages on, saying open that asks the wand what's pointed at and opens it, typed it goes to Claude, a guest chat can say so, and a held one can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true });
  await chat.say("Open that.");
  await chat.say("Jarvis, open this one please");
  assert.deepEqual(chat.phone, ["pointed normal", "pointed normal"]);
  assert.deepEqual(chat.spoken.slice(-2), ["It's on the wall.", "It's on the wall."]);
  assert.deepEqual(chat.asked, [], "never reaches Claude");
  await chat.say("Open that?");
  assert.deepEqual(chat.phone, ["pointed normal", "pointed normal"], "a question isn't the code word");
  await chat.type("open that");
  assert.deepEqual(chat.phone, ["pointed normal", "pointed normal"], "typed words are never code words");
  assert.equal(chat.asked.at(-1), "normal: open that");
  await chat.type("/guest");
  await chat.say("Open that.");
  assert.deepEqual(chat.phone.at(-1), "pointed guest", "a guest chat tells the wand's opener it's a guest, so a private page stays shut");
  await chat.end();
  const held = modeChat({ modes: true, guest: false, pages: true });
  await held.mode({ mode: "guest", until: null, by: "phone" });
  await held.say("Open that.");
  assert.deepEqual(held.phone, []);
  assert.equal(held.spoken.at(-1), guestHeldSay);
  await held.end();
  const off = modeChat({ modes: true });
  await off.say("Open that.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Open that."), "with the pages off, the words go to Claude as before");
  await off.end();
});

test("with the hub's dog log there, saying the dogs were fed or walked logs it through the hub, asking says the log, typed it goes to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, dogs: true });
  await chat.say("Jarvis, I've fed the dogs.");
  await chat.say("I've just walked the dogs, thanks.");
  await chat.say("Has anyone fed the dogs?");
  await chat.say("Have the dogs been walked yet");
  assert.deepEqual(chat.phone, ["dogs fed", "dogs walked", "dogs fed?", "dogs walked?"]);
  assert.equal(chat.spoken.at(-1), "Yes, the dogs were walked at 08:00.");
  assert.equal(chat.asked.length, 0, "none of them reached Claude");
  await chat.say("I've fed the dogs?");
  assert.equal(chat.phone.length, 4, "a statement said as a question isn't logged");
  await chat.type("I've fed the dogs");
  assert.equal(chat.phone.length, 4, "typed words are never code words");
  await chat.type("/guest");
  await chat.say("I've fed the dogs.");
  assert.equal(chat.phone.length, 4);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("I've fed the dogs.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("I've fed the dogs."), "with it off, the words go to Claude as before");
  await off.end();
});

test("with routines, saying a routine's name does each step in turn through his own code words, skips one that isn't, and never asks Claude", { timeout: 5_000 }, async () => {
  const routine: Routine = { id: "0a1b2c3d", name: "Heading out", steps: ["I'm off tomorrow", "what's the meaning of life", "I'm working from home today"] };
  const chat = modeChat({ modes: true, office: true, dayOff: true, routines: [routine] });
  await chat.say("Jarvis, heading out.");
  assert.deepEqual(chat.phone, ["off tomorrow", "home today"]);
  assert.equal(chat.asked.length, 0, "nothing to Claude, not even the step that isn't a code word");
  assert.ok(chat.output().includes(`(${routineNote(routine, 2, [2])})`), chat.output());
  assert.equal(routineNote(routine, 2, [2]), 'the routine "Heading out": 2 of 3 steps done in turn, step 2 skipped, as not something my code does');
  await chat.say("Heading out?");
  assert.equal(chat.asked.length, 1, "asked as a question, it goes to Claude");
  await chat.type("Heading out");
  assert.equal(chat.phone.length, 2, "typed, it isn't run");
  await chat.type("/guest");
  await chat.say("Heading out.");
  assert.equal(chat.phone.length, 2);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const nothing = modeChat({ modes: true, routines: [{ id: "1a1b2c3d", name: "Odd one", steps: ["tell me a joke"] }] });
  await nothing.say("Odd one.");
  assert.equal(nothing.spoken.at(-1), routineNothingSay);
  assert.equal(nothing.asked.length, 0);
  await nothing.end();
});

test("with voice ID on, only Phil's checked voice runs a routine: not a stranger's, and not one too short to check, and none of those goes to Claude", { timeout: 5_000 }, async () => {
  const routine: Routine = { id: "0a1b2c3d", name: "Heading out", steps: ["I'm off tomorrow"] };
  const chat = modeChat({ modes: true, office: true, dayOff: true, routines: [routine], voices: "answer" });
  await chat.say("Heading out.");
  assert.equal(chat.spoken.at(-1), routineUnjudgedSay);
  await chat.say("Heading out.", stranger);
  assert.equal(chat.spoken.at(-1), routineNotYoursSay);
  await chat.say("Heading out.", friend);
  assert.equal(chat.spoken.at(-1), routineNotYoursSay);
  assert.deepEqual(chat.phone, [], "unchecked, a stranger's or a friend's voice runs nothing");
  assert.deepEqual(chat.asked, [], "and passes nothing on");
  await chat.say("Heading out.", mine);
  assert.deepEqual(chat.phone, ["off tomorrow"]);
  await chat.end();
});

test("a routine step his code turns down at the time (the pointing word with the wand off) is skipped, not asked of Claude, and routines don't run in page-making mode", { timeout: 5_000 }, async () => {
  const routine: Routine = { id: "0a1b2c3d", name: "Heading out", steps: ["open that", "I'm off tomorrow"] };
  const chat = modeChat({ modes: true, office: true, dayOff: true, routines: [routine], pages: true, wandOff: true });
  await chat.say("Heading out.");
  assert.equal(chat.asked.length, 0, "nothing reaches Claude");
  assert.deepEqual(chat.phone, ["pointed normal", "off tomorrow"]);
  assert.ok(chat.output().includes(`(${routineNote(routine, 1, [1])})`), chat.output());
  await chat.say("What's the weather like?");
  assert.equal(chat.asked.length, 1, "after the routine, Claude is asked as usual");
  await chat.end();
  const heard: string[] = [];
  const pageMode: PageMode = { listenSeconds: 20, active: () => true, startIn: pageModeStartIn, endIn: pageModeEndIn, start: async () => ({ say: null, listen: true }), heard: async (text) => (heard.push(text), { say: null, listen: true }), silence: () => ({ say: null, listen: true }), listen: () => {}, stop: () => ({ say: null, listen: false }), close: () => {} };
  const making = modeChat({ modes: true, office: true, dayOff: true, routines: [routine], pageMode });
  await making.say("Heading out.");
  assert.deepEqual(making.phone, [], "in page-making mode the name is a change to the page, like anything else");
  assert.deepEqual(heard, ["Heading out."]);
  await making.end();
});

test("the build list's words are his own code's, before any list called build, and a guest gets neither the list nor anything on it", async () => {
  const chat = modeChat({ modes: true, buildList: true, lists: true, himself: true });
  await chat.say("Add a light for the desk to the build list.");
  await chat.say("Any patches waiting?");
  await chat.say("Add milk to the shopping list.");
  assert.deepEqual(chat.phone.filter((one) => /^(?:build|list) /.test(one)), ["build add a light for the desk", "build waiting", "list add shopping"]);
  assert.deepEqual(chat.asked, []);
  await chat.type("/guest");
  await chat.say("What went in last?");
  assert.ok(!chat.phone.includes("build went"));
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
});

test("the words for a favourite page are his own code's and never reach Claude, a guest can't star or read them, and without the hub they're ordinary words", async () => {
  const chat = modeChat({ modes: true, favourites: true, himself: true });
  await chat.say("Make this a favourite.");
  await chat.say("Take this off my favourites.");
  await chat.say("What are my favourite pages?");
  assert.deepEqual(chat.phone.filter((one) => one.startsWith("favourite ")), ["favourite add", "favourite remove", "favourite read"]);
  assert.deepEqual(chat.asked, []);
  await chat.type("/guest");
  for (const words of ["Make this a favourite.", "Take this off my favourites.", "What are my favourite pages?"]) {
    await chat.say(words);
    assert.equal(chat.spoken.at(-1), notInGuestSay, words);
  }
  assert.equal(chat.phone.filter((one) => one.startsWith("favourite ")).length, 3, "nothing more reached the hub");
  assert.deepEqual(chat.asked, []);
  await chat.end();
  const plain = modeChat({ modes: true, himself: true });
  await plain.say("Make this a favourite.");
  assert.deepEqual(plain.asked.length, 1, "with no hub token the words go to Claude like any others");
  await plain.end();
});

test("the print list's words are his own code's, before any list called print, the shopping list and the build list are untouched, and a guest gets nothing of it", async () => {
  const chat = modeChat({ modes: true, buildList: true, printList: true, lists: true, himself: true });
  await chat.say("Add a hook for the hallway to the print list.");
  await chat.say("What's on the print list?");
  await chat.say("Tick the hook off the print list.");
  await chat.say("Take the hook off the print list.");
  await chat.say("Add milk to the shopping list.");
  await chat.say("Add a light for the desk to the build list.");
  assert.deepEqual(chat.phone.filter((one) => /^(?:build|list|print) /.test(one)), ["print add a hook for the hallway", "print read", "print tick hook", "print remove hook", "list add shopping", "build add a light for the desk"]);
  assert.deepEqual(chat.asked, []);
  await chat.type("/guest");
  await chat.say("What's on the print list?");
  assert.equal(chat.phone.filter((one) => one === "print read").length, 1);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const without = modeChat({ modes: true, lists: true, himself: true });
  await without.say("Add a hook for the hallway to the print list.");
  assert.deepEqual(without.phone.filter((one) => /^list /.test(one)), [], "with no print list wired, the lists' words still leave it alone");
  await without.end();
});

test("a print list item's text may be words from outside, so reading, ticking, removing and showing its model are said as outside words, and adding his own aren't", async () => {
  const said: [string, boolean][] = [];
  const chat = modeChat({ modes: true, printList: true, modelPage: true, extra: { said: (line, outside) => void said.push([line, outside === true]) } });
  await chat.say("Add a hook to the print list.");
  await chat.say("What's on the print list?");
  await chat.say("Tick the hook off the print list.");
  await chat.say("Take the hook off the print list.");
  await chat.say("Show me the model for the hook.");
  await chat.say("Turn it round.");
  assert.deepEqual(said.map((one) => one[1]), [false, true, true, true, true, false]);
  await chat.end();
});

test("a thing's size is saved and said by the hub, kept at home, and what the hub doesn't know goes to Claude", async () => {
  const sent: string[] = [];
  const said: [string, boolean][] = [];
  const thingSizes = async (word: ThingSizeWord) => (sent.push(`${word.kind} ${word.words}`), word.kind === "save" ? { say: "Saved: Mug, 80 mm wide." } : /mug/.test(word.words) ? { say: "Mug: 80 mm wide." } : null);
  const chat = modeChat({ modes: true, himself: true, extra: { thingSizes, said: (line, outside) => void said.push([line, outside === true]) } });
  await chat.say("My mug is 8 cm wide.");
  await chat.say("How big is my mug?");
  assert.deepEqual(chat.spoken.slice(-2), ["Saved: Mug, 80 mm wide.", "Mug: 80 mm wide."]);
  assert.deepEqual(said.map((one) => one[1]), [false, false], "his own words, not words from outside");
  assert.deepEqual(chat.asked, [], "neither costs anything");
  await chat.say("How big is my garden?");
  assert.equal(chat.asked.length, 1, "a size he hasn't saved goes to Claude");
  await chat.type("/guest");
  await chat.say("My mug is 9 cm wide.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  assert.deepEqual(sent, ["save my mug is 8 cm wide", "ask how big is my mug", "ask how big is my garden"], "the hub isn't asked for a guest");
  await chat.end();
  const without = modeChat({ modes: true, himself: true });
  await without.say("My mug is 8 cm wide.");
  assert.equal(without.asked.length, 1, "with no sizes wired it goes to Claude as it did");
  await without.end();
});

test("the model's turning words are his only while the wall's model page is open, otherwise they go to Claude, and a guest gets nothing of them", async () => {
  const open = modeChat({ modes: true, printList: true, modelPage: true, himself: true });
  await open.say("Turn it round.");
  await open.say("Next plate.");
  await open.say("Show me the model for the hook.");
  assert.deepEqual(open.phone.filter((one) => one.startsWith("model ")), ["model round", "model plate", "model hook"]);
  assert.deepEqual(open.asked, []);
  assert.equal(open.spoken.at(-1), "Model.");
  await open.type("/guest");
  await open.say("Show me the model for the hook.");
  assert.equal(open.spoken.at(-1), notInGuestSay);
  assert.equal(open.phone.filter((one) => one.startsWith("model ")).length, 3, "the hub isn't asked for a guest");
  await open.end();
  const shut = modeChat({ modes: true, printList: true, modelPage: false, himself: true });
  await shut.say("Zoom in.");
  assert.deepEqual(shut.phone.filter((one) => one.startsWith("model ")), ["model in"]);
  assert.equal(shut.asked.length, 1, "with the page shut the words go on to Claude");
  await shut.end();
});

test("with days off, saying I'm off tomorrow or cancel my day off goes through the hub, office words still win for working from home, typed or asked it goes to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, office: true, dayOff: true });
  await chat.say("Jarvis, I'm off tomorrow.");
  await chat.say("I'm off sick today");
  await chat.say("Cancel my day off.");
  await chat.say("I'm working from home today.");
  assert.deepEqual(chat.phone, ["off tomorrow", "off today", "back next", "home today"]);
  assert.equal(chat.asked.length, 0);
  await chat.say("Am I off tomorrow?");
  await chat.type("I'm off tomorrow");
  assert.equal(chat.phone.length, 4, "a question and typed words are never code words");
  assert.equal(chat.asked.length, 2);
  await chat.type("/guest");
  await chat.say("I'm off tomorrow.");
  assert.equal(chat.phone.length, 4);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const without = modeChat({ modes: true });
  await without.say("I'm off tomorrow.");
  assert.equal(without.asked.length, 1, "with it off, it goes to Claude");
  await without.end();
});

test("saying I'm going in tomorrow or I'm working from home tomorrow changes the day through the hub, typed or asked it goes to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, office: true });
  await chat.say("Jarvis, I'm going in tomorrow.");
  await chat.say("I'm working from home tomorrow");
  await chat.say("Morning. I'm not going in today.");
  assert.deepEqual(chat.phone, ["in tomorrow", "home tomorrow", "home today"]);
  assert.equal(chat.spoken.at(-1), "Got it, a home day.");
  assert.equal(chat.asked.length, 0);
  await chat.say("Am I going in tomorrow?");
  await chat.type("I'm going in tomorrow");
  assert.equal(chat.phone.length, 3, "a question and typed words are never code words");
  assert.equal(chat.asked.length, 2);
  await chat.type("/guest");
  await chat.say("I'm going in tomorrow.");
  assert.equal(chat.phone.length, 3);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("I'm going in tomorrow.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("I'm going in tomorrow."), "with it off, the words go to Claude as before");
  await off.end();
});

test("with JARVIS_TVS on, turning a named TV off or opening the hub on one goes through the hub, typed or asked it goes to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, tvs: true, projector: true });
  await chat.say("Jarvis, turn the bedroom TV off.");
  await chat.say("Open the hub on the projector");
  assert.deepEqual(chat.phone, ["tv power bedroom", "tv open projector"]);
  assert.equal(chat.spoken.at(-1), "Done.");
  assert.equal(chat.asked.length, 0);
  await chat.say("Is the bedroom TV on?");
  await chat.type("Turn the bedroom TV off");
  assert.equal(chat.phone.length, 2, "a question and typed words are never TV words");
  assert.equal(chat.asked.length, 2);
  await chat.type("/guest");
  await chat.say("Turn the bedroom TV off.");
  assert.equal(chat.phone.length, 2);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Turn the bedroom TV off.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Turn the bedroom TV off."), "with it off, the words go to Claude as before");
  await off.end();
});

test("the room's light words switch the lights through the hub for Phil and for a guest alike, a question goes to Claude, and with the lights off the words go to Claude as before", { timeout: 5_000 }, async () => {
  const set: string[] = [];
  const chat = modeChat({ modes: true, tvs: true, extra: { lights: async (word) => (set.push(`${word.kind} ${word.target} ${JSON.stringify(word.change)}`), { say: "The lights are set." }) } });
  await chat.say("Jarvis, lights on.");
  await chat.say("Dim the lamps.");
  assert.deepEqual(set, ['power lights {"on":true}', 'level lamps {"brightness":30}']);
  assert.equal(chat.spoken.at(-1), "The lights are set.");
  assert.equal(chat.asked.length, 0, "neither reaches Claude");
  await chat.say("Are the lights on?");
  assert.equal(set.length, 2);
  assert.equal(chat.asked.length, 1);
  await chat.say("Turn the bedroom TV off.");
  assert.deepEqual(chat.phone, ["tv power bedroom"], "a TV's words are still the TV's");
  await chat.type("/guest");
  await chat.say("Turn the lights off.");
  assert.deepEqual(set.at(-1), 'power lights {"on":false}');
  assert.equal(chat.spoken.at(-1), "The lights are set.", "a guest isn't refused the lights");
  await chat.say("Turn the bedroom TV off.");
  assert.equal(chat.spoken.at(-1), notInGuestSay, "and is still refused everything else");
  assert.equal(chat.phone.length, 1);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Lights on.");
  assert.ok(off.asked.at(-1)?.endsWith("Lights on."), "with the lights off in the hub, the words go to Claude as before");
  await off.end();
});

test("asking when the wake-up light is goes through the hub, and a guest is refused it", { timeout: 5_000 }, async () => {
  let asked = 0;
  const chat = modeChat({ modes: true, extra: { wakeLight: async () => (asked++, { say: "Your lights fade up from 06:40 tomorrow." }), lights: async () => ({ say: "The lights are set." }) } });
  await chat.say("Jarvis, when's my wake-up light?");
  assert.deepEqual([asked, chat.spoken.at(-1), chat.asked.length], [1, "Your lights fade up from 06:40 tomorrow.", 0]);
  await chat.type("/guest");
  await chat.say("When's my wake-up light?");
  assert.deepEqual([asked, chat.spoken.at(-1)], [1, notInGuestSay]);
  await chat.end();
});

test("a scene's words set the room through the hub, a guest may say them too, and the mode words still switch the mode", { timeout: 5_000 }, async () => {
  const set: string[] = [];
  const chat = modeChat({ modes: true, extra: { scenes: async (word) => (set.push(word.id), { say: "Film: lights set." }) } });
  await chat.say("Jarvis, room to gaming.");
  await chat.say("Scene film.");
  assert.deepEqual([set, chat.spoken.at(-1), chat.asked.length], [["gaming", "film"], "Film: lights set.", 0]);
  await chat.say("Gaming mode.");
  assert.equal(set.length, 2, "gaming mode is the hub's mode, not a scene");
  assert.notEqual(chat.spoken.at(-1), "Film: lights set.");
  await chat.type("/guest");
  await chat.say("Room to bed.");
  assert.deepEqual([set.at(-1), chat.spoken.at(-1)], ["bed", "Film: lights set."], "the hub decides what a guest's scene may set");
  await chat.end();
});

test("with page sets on, a set by name starts a slideshow, the controls steer it, back goes to the page before while one runs and closes the page when none does, and the other controls go to Claude when no show runs", { timeout: 5_000 }, async () => {
  const sets = { running: true };
  const chat = modeChat({ modes: true, pages: true, sets });
  await chat.say("Hey Jarvis, display some of the cool visual pages for me with about 20 seconds between each one.");
  await chat.say("Show me network stuff.");
  await chat.say("Next.");
  await chat.say("Stay on this one.");
  await chat.say("Back.");
  await chat.say("Stop the show.");
  assert.deepEqual(chat.phone, ["show visual 20", "show network usual", "control next", "control stay", "control back", "control stop"]);
  assert.deepEqual(chat.asked, [], "none reaches Claude");
  assert.equal(chat.spoken.at(-1), "Show stop.");
  sets.running = false;
  await chat.say("Back.");
  assert.deepEqual(chat.phone.slice(-2), ["control back", "back"], "no show, so back takes the page down as before");
  await chat.say("Pause.");
  assert.deepEqual(chat.phone.slice(-1), ["control pause"]);
  assert.ok(String(chat.asked.at(-1)).endsWith("Pause."), "with no show running, pause is Claude's");
  const before = chat.asked.length;
  const spoken = chat.spoken.length;
  for (const said of ["Stop.", "That's enough.", "Okay, stop it."]) await chat.say(said);
  assert.equal(chat.asked.length, before, "with no show running, stop only stops him talking");
  assert.equal(chat.spoken.length, spoken, "and he says nothing back");
  assert.equal(chat.output().split(`(${stoppedNote})`).length - 1, 3, chat.output());
  await chat.say("Stop the slideshow.");
  assert.equal(chat.spoken.at(-1), noShowSay);
  await chat.type("show me network stuff");
  assert.equal(chat.phone.filter((one) => one === "show network usual").length, 1, "typed words are never code words");
  await chat.type("/guest");
  await chat.say("Show me the numbers.");
  assert.equal(chat.phone.at(-1), "show data usual", "a guest chat can start one: the hub skips private pages");
  await chat.end();
  const off = modeChat({ modes: true, pages: true });
  await off.say("Show me network stuff.");
  await off.say("Next.");
  assert.deepEqual(off.phone, []);
  assert.equal(off.asked.length, 2, "with page sets off the words go to Claude as before");
  await off.end();
});

test("without the extra voice words, which need the hub's tools, a page for a while, a chain, a timed mode and the music words all go to Claude as before", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, projector: true });
  for (const said of ["Show me the server for a minute.", "Projector on and show me the server.", "Gaming mode for 2 hours.", "Pause the music."]) await chat.say(said);
  assert.deepEqual(chat.phone, []);
  assert.deepEqual(chat.hub.sets, []);
  assert.equal(chat.asked.length, 4);
  await chat.end();
});

test("with it on, a page goes up for as long as asked, 10 seconds to ten minutes, and back comes by itself; too long, or a page that isn't there, is refused and nothing opens", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, more: {} });
  await chat.say("Show me the server for 30 seconds.");
  await chat.say("Open the server for a minute, then go back.");
  await chat.say("Show me the server then go back.");
  assert.deepEqual(chat.phone, ["page server for 30", "page server for 60", "page server for 120"]);
  assert.equal(chat.spoken.at(-2), "It's on the wall for a minute.");
  await chat.say("Show me the server for 10 minutes.");
  assert.equal(chat.phone.at(-1), "page server for 600");
  await chat.say("Show me the server for 15 minutes.");
  assert.equal(chat.spoken.at(-1), pageForBoundsSay);
  await chat.say("Show me the server for 5 seconds.");
  assert.equal(chat.spoken.at(-1), pageForBoundsSay);
  await chat.say("Open the banana for a minute.");
  assert.equal(chat.spoken.at(-1), noSuchPageSay);
  assert.equal(chat.phone.length, 4);
  assert.equal(chat.asked.length, 0);
  await chat.end();
});

test("with it on, two or three code words joined with and or then are each done in turn by their own rules; one that isn't a code word sends the whole thing to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, projector: true, more: { music: true } });
  await chat.say("Jarvis, projector on and show me the server for a minute.");
  assert.deepEqual(chat.phone, ["projector on", "page server for 60"]);
  assert.ok(chat.output().includes("2 short requests, each done in turn by its own rules"), chat.output());
  await chat.say("Mute the music and set bedtime at 11.");
  assert.deepEqual(chat.phone.slice(2), ["music pause"]);
  assert.deepEqual(chat.whens, ["11"]);
  assert.deepEqual(chat.hub.schedules.map((one) => one.mode), ["bedtime"]);
  await chat.say("Show me the server, then go back to the main page.");
  assert.deepEqual(chat.phone.slice(3), ["page server for 120"], "then go back after a page is the page's own end, not a back straight after");
  await chat.say("Projector off and tell me a joke.");
  assert.equal(chat.phone.length, 4, "nothing done when one part isn't a code word");
  assert.ok(chat.asked.at(-1)?.endsWith("Projector off and tell me a joke."));
  await chat.say("Note this: milk and show me the server.");
  assert.equal(chat.phone.length, 4, "a note is never split");
  await chat.end();
});

test("with it on, a mode for a while is set with its end, a minute to 12 hours, so a mode picked later replaces the end; a voice in guest mode can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, more: {} });
  await chat.say("Gaming mode for 2 hours.");
  assert.deepEqual(chat.hub.sets.map((one) => [one.mode, one.until]), [["gaming", new Date(now.getTime() + 7_200_000).toISOString()]]);
  assert.deepEqual(chat.hub.schedules, [], "no timed switch is left behind to end a later mode");
  assert.equal(chat.spoken.at(-1), "Gaming mode. I'll only speak when you ask. Back to normal today at 12:00.");
  for (const said of ["Coding mode for 30 hours.", "Coding mode for 30 seconds."]) {
    await chat.say(said);
    assert.equal(chat.spoken.at(-1), modeForBoundsSay, said);
  }
  assert.equal(chat.hub.sets.length, 1);
  await chat.say("Bedtime.");
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "bedtime", until: null, by: "voice" });
  await chat.type("/guest");
  await chat.say("Gaming mode for 2 hours.");
  assert.equal(chat.spoken.at(-1), guestModeRefusedSay);
  assert.equal(chat.hub.sets.filter((one) => one.mode === "gaming").length, 1);
  await chat.end();
});

test("a mode until a time is set with that time as its end, and one too far off is refused", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, more: {} });
  await chat.say("Gaming mode until 9.");
  assert.deepEqual(chat.hub.sets, [{ mode: "gaming", until: "2026-11-27T21:00:00.000Z", by: "voice" }]);
  assert.match(chat.spoken.at(-1) ?? "", /^Gaming mode\..* Back to normal today at 21:00\.$/);
  await chat.say("Coding mode for the next hour.");
  assert.equal(chat.hub.sets.at(-1)?.until, "2026-11-27T11:00:00.000Z");
  await chat.say("Coding mode until 9 in the morning.");
  assert.equal(chat.spoken.at(-1), modeForBoundsSay);
  assert.equal(chat.hub.sets.length, 2);
  assert.deepEqual(chat.asked, []);
  await chat.end();
});

test("with it on, a mode for a while the hub refuses says the mode couldn't be changed", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, more: {}, fail: { coding: "the hub said: until can be at most 12 hours ahead for coding" } });
  await chat.say("Coding mode for an hour.");
  assert.equal(chat.spoken.at(-1), modeFailedSay);
  assert.ok(chat.output().includes("until can be at most 12 hours ahead for coding"), chat.output());
  await chat.end();
});

test("with it on, the music words and the volume work only with music on, the volume is 0 to 100, and in guest mode music, private pages and chains are refused", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: "private", projector: true, more: { music: true } });
  await chat.say("Set the music volume to 30.");
  await chat.say("Music volume to 150.");
  assert.equal(chat.spoken.at(-1), volumeBoundsSay);
  assert.deepEqual(chat.phone, ["volume 30"]);
  await chat.type("/guest");
  await chat.say("Pause the music.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.say("Show me the server for a minute.");
  assert.equal(chat.spoken.at(-1), pagePrivateSay);
  await chat.say("Projector on and show me the server.");
  assert.deepEqual(chat.phone, ["volume 30"]);
  assert.ok(chat.asked.at(-1)?.startsWith("guest: "), "a chain isn't split in a guest chat");
  await chat.end();
  const quiet = modeChat({ modes: true, more: {} });
  await quiet.say("Pause the music.");
  assert.equal(quiet.asked.length, 1, "without music on, music words are Claude's, who asks by his own rules");
  await quiet.end();
});

test("with it on, a page set plugged in gets its every so many seconds, 5 to 600", { timeout: 5_000 }, async () => {
  const shown: string[] = [];
  const sets: PageSetPlug = { wordIn: (request) => (request === "show me the morning set" ? { id: "morning" } : null), show: async (id, every) => (shown.push(`${id} ${String(every)}`), { say: "Showing the morning set." }) };
  const chat = modeChat({ pages: true, more: { sets } });
  await chat.say("Show me the morning set every 20 seconds.");
  await chat.say("Show me the morning set every 2 seconds.");
  assert.equal(chat.spoken.at(-1), everyBoundsSay);
  assert.deepEqual(shown, ["morning 20"]);
  await chat.end();
});

test("with LOCKDOWN_CONFIRM on at the hub, lockdown asks first and opens a follow-up; only a yes locks it, anything else cancels and says so, and it isn't passed on", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, lockdown: true, lockYes: { needed: true } });
  await chat.say("Jarvis, lockdown.");
  assert.deepEqual(chat.phone, ["lockdown asked?"]);
  assert.equal(chat.spoken.at(-1), lockAskSay);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.deepEqual(chat.follows, ["follow"], "he listens for the answer without the wake word");
  await chat.say("Yes.");
  assert.deepEqual(chat.phone, ["lockdown asked?", "lockdown lock"]);
  assert.equal(chat.spoken.at(-1), "Locked down. Only your phone can undo it.");
  await chat.say("Lock it down.");
  await chat.say("Tell me a joke.");
  assert.deepEqual(chat.phone.slice(2), ["lockdown asked?"]);
  assert.equal(chat.spoken.at(-1), lockCancelledSay);
  assert.equal(chat.asked.length, 0, "the answer that cancelled isn't sent to Claude");
  await chat.say("Tell me a joke.");
  assert.equal(chat.asked.length, 1, "the next one is as usual");
  await chat.say("Lockdown.");
  await chat.say("Lockdown!");
  assert.deepEqual(chat.phone.slice(3), ["lockdown asked?", "lockdown lock"], "the code word again is a yes");
  await chat.say("Undo the lockdown.");
  assert.deepEqual(chat.phone.slice(5), ["lockdown undo"], "undo never asks");
  await chat.say("Lockdown.");
  await chat.type("what's on tonight");
  assert.ok(chat.output().includes(lockTypedNote), chat.output());
  await chat.say("Yes.");
  assert.deepEqual(chat.phone.slice(6), ["lockdown asked?"], "something typed in between cancels it, so a later yes locks nothing");
  await chat.end();
});

test("with LOCKDOWN_CONFIRM on, no answer within the time cancels it and says so; with it off at the hub, lockdown locks at once as before", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, lockdown: true, lockYes: { needed: true, ms: 30 } });
  await chat.say("Lockdown.");
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(chat.spoken.at(-1), lockNoAnswerSay);
  assert.ok(chat.output().includes(lockNoAnswerNote), chat.output());
  await chat.say("Yes.");
  assert.deepEqual(chat.phone, ["lockdown asked?"], "a late yes locks nothing");
  assert.equal(chat.asked.length, 1, "and goes to Claude as usual");
  await chat.say("Lockdown.");
  await chat.sayAfter("Yes.", 120);
  assert.deepEqual(chat.phone, ["lockdown asked?", "lockdown asked?", "lockdown lock"], "a yes he started saying in time still counts while it's being heard");
  await chat.end();
  const off = modeChat({ modes: true, lockdown: true, lockYes: { needed: false } });
  await off.say("Lockdown.");
  assert.deepEqual(off.phone, ["lockdown asked?", "lockdown lock"]);
  assert.equal(off.spoken.at(-1), "Locked down. Only your phone can undo it.");
  await off.end();
  const quiet = modeChat({ modes: true, lockdown: true, lockYes: { needed: true, ms: 300 } });
  await quiet.say("Lockdown.");
  await new Promise((resolve) => setTimeout(resolve, 30));
  await settled();
  assert.deepEqual(quiet.follows, ["follow"]);
  await quiet.unheardFollow();
  assert.equal(quiet.spoken.at(-1), lockAskSay);
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.equal(quiet.spoken.at(-1), lockNoAnswerSay, "a follow-up that heard nothing still ends with him saying so");
  assert.deepEqual(quiet.phone, ["lockdown asked?"]);
  await quiet.end();
});

test("with the hub's LOCKDOWN on, saying lockdown locks the hub without a yes, even in a guest chat; undo is only ever refused, and typed or asked it goes to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, lockdown: true });
  await chat.say("Jarvis, lockdown.");
  await chat.say("Hang on. Lock it down now.");
  assert.deepEqual(chat.phone, ["lockdown lock", "lockdown lock"]);
  assert.equal(chat.spoken.at(-1), "Locked down. Only your phone can undo it.");
  await chat.say("Jarvis, undo the lockdown.");
  await chat.say("Unlock the hub please");
  assert.deepEqual(chat.phone.slice(2), ["lockdown undo", "lockdown undo"]);
  assert.equal(chat.spoken.at(-1), "I can't undo a lockdown. Only your phone can, with a yes.");
  assert.equal(chat.asked.length, 0);
  await chat.say("Should I lock down?");
  await chat.type("lockdown");
  assert.equal(chat.phone.length, 4, "a question and typed words are never code words");
  assert.equal(chat.asked.length, 2);
  await chat.type("/guest");
  await chat.say("Lockdown!");
  assert.equal(chat.phone.at(-1), "lockdown lock", "locking is always safe, so a guest chat can too");
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Lockdown.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Lockdown."), "with it off, the words go to Claude as before");
  await off.end();
});

test("with the hub's WALL_PINS on, keep this up, the trains till I leave, let it go and loop it go through the hub before any other words, typed or asked go to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pins: true, pages: true, sets: { running: true } });
  await chat.say("Jarvis, keep this up.");
  await chat.say("Keep the weather up for 10 minutes.");
  await chat.say("Keep the trains up till I leave.");
  await chat.say("Let it go.");
  await chat.say("Loop it.");
  await chat.say("Faster.");
  assert.deepEqual(chat.phone, ['pin {"kind":"keep","page":null}', 'pin {"kind":"for","page":"weather","minutes":10}', 'pin {"kind":"leave"}', 'pin {"kind":"let go"}', 'pin {"kind":"loop","sets":null,"gapSeconds":null,"shuffled":false}', 'pin {"kind":"speed","change":"faster"}']);
  assert.equal(chat.spoken.at(-1), "Kept.");
  assert.equal(chat.asked.length, 0);
  await chat.say("Stay on this one.");
  await chat.say("Keep this page.");
  assert.equal(chat.phone.at(-1), "control stay", "the slideshow's own words still steer it");
  await chat.say("Can you keep this up?");
  await chat.type("Keep this up");
  assert.equal(chat.phone.filter((one) => one.startsWith("pin ")).length, 6, "a question and typed words are never pin words");
  await chat.type("/guest");
  await chat.say("Keep this up.");
  assert.equal(chat.phone.filter((one) => one.startsWith("pin ")).length, 6);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Keep this up.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Keep this up."), "with it off, the words go to Claude as before");
  await off.end();
});

test("put that on the wall, send that to my phone and save that to the brain act on his last whole answer before any other words, typed or asked go to Claude, and a guest can't", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, that: true, pins: true, pages: true });
  await chat.say("Send that to my phone.");
  assert.deepEqual(chat.phone, ["that phone nothing"]);
  await chat.say("What's on today?");
  assert.equal(chat.asked.length, 1);
  await chat.say("Jarvis, send that to my phone.");
  await chat.say("Put that on the wall.");
  await chat.say("Thanks. Save that to the brain.");
  assert.deepEqual(chat.phone.slice(1), ["that phone normal answer.", "that wall normal answer.", "that brain normal answer."]);
  assert.equal(chat.spoken.at(-1), "Sent.");
  assert.equal(chat.asked.length, 1, "none of them reached Claude");
  await chat.say("Keep this up.");
  assert.equal(chat.phone.at(-1), 'pin {"kind":"keep","page":null}', "keeping a page up is still the pin word");
  await chat.say("Can you send that to my phone?");
  await chat.type("send that to my phone");
  assert.equal(chat.phone.filter((one) => one.startsWith("that ")).length, 4, "a question and typed words go to Claude");
  assert.equal(chat.asked.length, 3);
  await chat.type("/guest");
  await chat.say("Send that to my phone.");
  assert.equal(chat.phone.filter((one) => one.startsWith("that ")).length, 4);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Send that to my phone.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Send that to my phone."), "with it off, the words go to Claude as before");
  await off.end();
});

test("with the hub's LISTS on, the list words run in his own code before Claude is asked, a reminder stays Claude's, typed words go to Claude, and a guest hears only a refusal", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, that: true, lists: true, pages: true });
  await chat.say("Add milk to the shopping list.");
  await chat.say("Jarvis, what's on the shopping list?");
  await chat.say("Take milk off my list please.");
  await chat.say("Clear the shopping list.");
  assert.deepEqual(chat.phone, ["list add shopping", "list read shopping", "list remove shopping", "list clear shopping"]);
  assert.equal(chat.spoken.at(-1), "Added.");
  assert.equal(chat.asked.length, 0, "none of them reached Claude");
  await chat.say("Remind me to buy milk.");
  await chat.say("Add that to the shopping list.");
  await chat.type("add milk to the shopping list");
  assert.equal(chat.asked.length, 3, "a reminder, a that he'd have to work out and typed words go to Claude");
  assert.equal(chat.phone.length, 4);
  await chat.say("Put that on the wall.");
  assert.equal(chat.phone.at(-1), "that wall normal answer.", "that is still that");
  await chat.type("/guest");
  await chat.say("What's on the shopping list?");
  await chat.say("Add milk to the shopping list.");
  assert.equal(chat.phone.filter((one) => one.startsWith("list ")).length, 4, "nothing is asked of the hub for a guest");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  assert.doesNotMatch(chat.spoken.slice(-2).join(" "), /milk/);
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Add milk to the shopping list.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Add milk to the shopping list."), "with it off, the words go to Claude as before");
  await off.end();
});

test("a lone noise or exclamation is dropped with a note and nothing is asked or said; without careful hearing, it goes to Claude as before", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Oh.");
  await chat.say("Yuck! Yuck!");
  assert.equal(chat.asked.length, 0);
  assert.deepEqual(chat.spoken, []);
  assert.equal(chat.output().split(`(${loneNoiseNote})`).length, 3);
  await chat.say("Oh, what time is the train?");
  assert.equal(chat.asked.length, 1, "a real question that starts with oh still goes");
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Oh.");
  assert.equal(off.asked.length, 1);
  await off.end();
});

test("with it on, a stray this from the end of Hey Jarvis is dropped when it's marked off or hides a code word, and left when it's part of the sentence", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, office: true, dayOff: true, hearing: true });
  await chat.say("this. I'm off tomorrow.");
  await chat.say("this I'm working from home today");
  assert.deepEqual(chat.phone, ["off tomorrow", "home today"]);
  assert.equal(chat.asked.length, 0);
  assert.equal(chat.output().split(`(${wakeTailNote})`).length, 3);
  await chat.say("This is taking a while, is the server all right?");
  assert.ok(chat.asked[0].endsWith("This is taking a while, is the server all right?"), chat.asked[0]);
  await chat.end();
});

test("with it on, you misheard me drops the last thing heard: his code says so, Claude is told once with the next question, and with nothing heard yet it says that", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Scratch that.");
  assert.equal(chat.spoken.at(-1), misheardNothingSay);
  await chat.say("Hi, I'm poor.");
  assert.equal(chat.asked.length, 1);
  await chat.say("You misheard me.");
  assert.equal(chat.asked.length, 1, "Claude isn't asked");
  assert.equal(chat.spoken.at(-1), misheardSay);
  assert.ok(chat.output().includes(`(${misheardNote})`));
  await chat.say("What time is the train?");
  assert.ok(chat.asked[1].startsWith(`normal: ${misheardLine}\n\n`), chat.asked[1]);
  await chat.say("And the one after?");
  assert.ok(!chat.asked[2].includes(misheardLine), "told once");
  await chat.end();
});

test("with it on, when Claude answers only that it wasn't said to him, nothing is spoken or kept and a note says why; a typed question is never held back", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Here's my case. Ladies and gentlemen.");
  assert.equal(chat.asked.length, 1);
  assert.ok(!chat.spoken.join(" ").includes("not for me"), chat.spoken.join(" | "));
  assert.ok(!chat.output().includes("[not for me]"), chat.output());
  assert.ok(chat.output().includes(`(${notForMeNote})`), chat.output());
  await chat.type("ladies and gentlemen");
  assert.ok(chat.output().includes("[not for me]"), "typed, the answer is shown as it came");
  await chat.end();
  const off = modeChat({ modes: true });
  await off.say("Ladies and gentlemen.");
  assert.ok(off.output().includes("[not for me]"), "with it off, the answer is shown as it came");
  await off.end();
});

test("the first question after the quiet gap starts a fresh chat and says why; before the gap it's the same chat", { timeout: 5_000 }, async () => {
  let at = Date.parse("2026-12-08T20:00:00Z");
  const chat = modeChat({ modes: true, fresh: { afterMs: 3 * 3_600_000, longAt: 80_000 }, clock: () => new Date(at) });
  await chat.say("What's on tonight?");
  at += 2 * 3_600_000;
  await chat.say("And tomorrow?");
  assert.deepEqual(chat.opened, []);
  at += 11 * 3_600_000;
  const saying = chat.sayAfter("What time is the train?", 60);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(chat.opened, [], "his chime and the listening never wait for a new chat to open");
  await saying;
  assert.deepEqual(chat.opened, ["normal"]);
  assert.ok(chat.output().includes(`(${freshNote(660)})`), chat.output());
  assert.equal(chat.asked.length, 3);
  await chat.end();
});

test("with it on, a noise that could be an answer goes to Claude when it follows something he said, and is still dropped after the wake word alone", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Shall I book it?");
  await chat.sayFollow("Uh-huh.");
  await chat.sayFollow("Mm-hmm.");
  assert.equal(chat.asked.length, 3, "a yes-noise in a follow-up is his answer");
  await chat.sayFollow("Urgh.");
  await chat.sayFollow("Hmm.");
  await chat.sayFollow("Uh.");
  await chat.say("Uh-huh.");
  assert.equal(chat.asked.length, 3, "a groan or a thinking sound in a follow-up, or a noise after the wake word alone, still isn't");
  await chat.end();
});

test("with it on, a noise isn't dropped while he waits for the lockdown's yes: anything but a yes there must count as no", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true, lockdown: true, lockYes: { needed: true } });
  await chat.say("Jarvis, lockdown.");
  await chat.say("Oh.");
  assert.ok(!chat.output().includes(`(${loneNoiseNote})`), chat.output());
  assert.deepEqual(chat.phone, ["lockdown asked?"], "and nothing was locked");
  await chat.say("Oh.");
  assert.ok(chat.output().includes(`(${loneNoiseNote})`), "afterwards a noise is a noise again");
  await chat.end();
});

test("with it on, an answer that wasn't for him isn't kept as that and opens no follow-up", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true, that: true });
  await chat.say("Shall I book it?");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  const follows = chat.follows.length;
  assert.equal(follows, 1, "a real answer is followed by listening");
  await chat.say("Here's my case. Ladies and gentlemen.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  await settled();
  assert.equal(chat.asked.length, 2);
  assert.equal(chat.follows.length, follows, "no listening after saying nothing");
  await chat.say("Send that to my phone.");
  assert.ok(chat.phone.at(-1)?.startsWith("that ") && chat.phone.at(-1)?.endsWith("normal answer."), `that is still his last real answer: ${chat.phone.join(" | ")}`);
  await chat.end();
});

test("with it on, you misheard me after one of his own code words says he did that himself and tells Claude nothing; from another voice it isn't taken at all", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("What's on tonight?");
  await chat.say("Gaming mode.");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardMineSay);
  assert.ok(!chat.output().includes(`(${misheardNote})`));
  await chat.say("What time is the train?");
  assert.ok(!chat.asked.at(-1)?.includes(misheardLine), "Claude's last exchange was fine, so he isn't told to drop it");
  await chat.end();
  const voiced = modeChat({ modes: true, hearing: true, voices: "answer" });
  await voiced.say("What's on tonight?", mine);
  await voiced.say("That's not what I said.", friend);
  assert.notEqual(voiced.spoken.at(-1), misheardSay);
  assert.equal(voiced.asked.length, 2, "from another voice the words are only words, answered or not as any others from that voice would be");
  assert.ok(!voiced.output().includes(`(${misheardNote})`), "and nothing is dropped on their say-so");
  await voiced.say("You misheard me.", mine);
  assert.equal(voiced.spoken.at(-1), misheardSay, "his own voice does drop it");
  await voiced.end();
});

test("a guest chat is never put away for a fresh one", { timeout: 5_000 }, async () => {
  let at = Date.parse("2026-12-08T20:00:00Z");
  const chat = modeChat({ modes: true, fresh: { afterMs: 3 * 3_600_000, longAt: 80_000 }, clock: () => new Date(at) });
  await chat.say("What's on tonight?");
  await chat.say("Guest mode.");
  const opened = chat.opened.length;
  at += 11 * 3_600_000;
  await chat.say("What time is the train?");
  assert.equal(chat.opened.length, opened, chat.opened.join(","));
  assert.ok(!chat.output().includes("a fresh chat:"), chat.output());
  await chat.end();
});

test("with it on, the word to Claude that he misheard isn't lost when the next question fails, and isn't carried into a new chat", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Hi, I'm poor.");
  await chat.say("You misheard me.");
  await chat.say("The line is down.");
  assert.ok(chat.asked[1].includes(misheardLine), chat.asked[1]);
  assert.ok(chat.output().includes("Jarvis couldn't answer: the line went down"), chat.output());
  await chat.say("What time is the train?");
  assert.ok(chat.asked[2].startsWith(`normal: ${misheardLine}\n\n`), `told again, since the first telling never arrived: ${chat.asked[2]}`);
  await chat.say("And the one after?");
  assert.ok(!chat.asked[3].includes(misheardLine), "then only once");
  await chat.say("Hi, I'm poor.");
  await chat.say("You misheard me.");
  await chat.type("new");
  await chat.say("What time is the train?");
  assert.ok(!chat.asked.at(-1)?.includes(misheardLine), `a new chat has nothing to drop: ${chat.asked.at(-1)}`);
  await chat.end();
});

test("with it on, an answer that starts again and then says only that it wasn't for him is still swallowed", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("They started again, ladies and gentlemen.");
  assert.equal(chat.asked.length, 1);
  assert.ok(!chat.output().includes("[not for me]"), chat.output());
  assert.ok(chat.output().includes(`(${notForMeNote})`), chat.output());
  await chat.end();
  const whole = modeChat({ modes: true, hearing: true });
  await whole.say("All in one piece, ladies and gentlemen.");
  assert.ok(!whole.output().includes("[not for me]"), whole.output());
  assert.ok(whole.output().includes(`(${notForMeNote})`), "an answer that arrives whole, with a full stop after the mark, is swallowed too");
  await whole.end();
  const retried = modeChat({ modes: true, hearing: true });
  await retried.say("They tried again, ladies and gentlemen.");
  assert.ok(!retried.output().includes("[not for me]"), retried.output());
  assert.ok(retried.output().includes(`(${notForMeNote})`), retried.output());
  await retried.end();
});

test("with it on, you misheard me picks its line by the last thing heard: nothing yet, one of his own code words, or something Claude was sent, and a new chat or a drop leaves nothing", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("Gaming mode.");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardMineSay, "a code word first thing is still something he did");
  await chat.say("What's on tonight?");
  await chat.type("new");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardNothingSay, "a new chat has nothing to drop, and he did nothing himself");
  await chat.say("What's on tonight?");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardSay);
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardNothingSay, "once dropped, there's nothing more to drop");
  await chat.say("Oh.");
  await chat.end();
  const noisy = modeChat({ modes: true, hearing: true });
  await noisy.say("What's on tonight?");
  await noisy.say("Urgh.");
  await noisy.say("You misheard me.");
  assert.equal(noisy.spoken.at(-1), misheardSay, "a dropped noise in between doesn't count as the last thing heard");
  await noisy.end();
});

test("with it on and voice ID on, you misheard me in a voice too short to check drops nothing and says to say it again, where it used to go to Claude as words", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true, voices: "answer" });
  await chat.say("What's on tonight?", mine);
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardUnjudgedSay);
  assert.equal(chat.asked.length, 1, "Claude isn't asked");
  assert.ok(!chat.output().includes(`(${misheardNote})`));
  await chat.say("You misheard me.", mine);
  assert.equal(chat.spoken.at(-1), misheardSay, "and the question before is still there to drop");
  await chat.end();
});

test("with it on, a question held back in guest mode never reached Claude, so you misheard me afterwards doesn't tell him to drop an older exchange", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true, guest: false });
  await chat.say("What's on tonight?");
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  await chat.say("What time is the train?");
  assert.equal(chat.asked.length, 1, "held for the guest");
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardMineSay);
  await chat.say("And tomorrow?");
  assert.ok(!chat.asked.at(-1)?.includes(misheardLine), String(chat.asked.at(-1)));
  await chat.end();
});

test("with it on, a typed line isn't something heard: you misheard me after one drops nothing, whatever was heard before it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.type("what about the weather");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardNothingSay);
  await chat.say("Gaming mode.");
  await chat.type("and tomorrow");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardNothingSay, "the typed line is now the last thing Claude was sent, so there's nothing heard for the line to point at");
  await chat.say("What time is the train?");
  assert.ok(!chat.asked.at(-1)?.includes(misheardLine), String(chat.asked.at(-1)));
  await chat.say("What's on tonight?");
  await chat.type("/mode gaming");
  await chat.say("You misheard me.");
  assert.equal(chat.spoken.at(-1), misheardSay, "a typed command that isn't sent to Claude leaves the question before it droppable");
  await chat.end();
});

test("with the hub's WALL_TRACKPAD off, next page with no slideshow still goes to Claude, previous page still closes the page, and up a level is just words for Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, pages: true, sets: { running: false } });
  await chat.say("Next page.");
  assert.ok(String(chat.asked.at(-1)).endsWith("Next page."), "Claude's, as before");
  await chat.say("Previous page.");
  assert.deepEqual(chat.phone.slice(-2), ["control back", "back"], "closes the page, as before");
  await chat.say("Up a level.");
  assert.ok(String(chat.asked.at(-1)).endsWith("Up a level."));
  assert.ok(!chat.phone.some((one) => one.startsWith("move ")));
});

test("with the hub's WALL_TRACKPAD on, next page and previous page move the wall when no slideshow runs, up a level goes up, a running slideshow keeps its own controls, and a guest moves nothing", { timeout: 5_000 }, async () => {
  const sets = { running: false };
  const chat = modeChat({ modes: true, pages: true, sets, moves: true });
  await chat.say("Next page.");
  await chat.say("Previous page.");
  await chat.say("Hey Jarvis, go up a level please.");
  assert.deepEqual(chat.phone, ["control next", "move next", "control back", "move previous", "move up"]);
  assert.deepEqual(chat.asked, [], "none reaches Claude");
  assert.deepEqual(chat.spoken.slice(-3), ["The weather.", "The weather.", "Your day."]);
  await chat.say("Up a level?");
  assert.ok(String(chat.asked.at(-1)).endsWith("Up a level?"), "a question isn't the code word");
  sets.running = true;
  await chat.say("Next page.");
  assert.deepEqual(chat.phone.slice(-1), ["control next"], "while a show runs it steps the show and nothing else is sent");
  sets.running = false;
  await chat.say("Pause.");
  assert.ok(!chat.phone.slice(-1)[0].startsWith("move "), "only next and previous become moves");
  const sofar = chat.phone.filter((one) => one.startsWith("move ")).length;
  await chat.say("Skip.");
  assert.ok(String(chat.asked.at(-1)).endsWith("Skip."), "a bare skip or next doesn't name a page, so it's Claude's as before");
  await chat.say("Next.");
  assert.ok(String(chat.asked.at(-1)).endsWith("Next."));
  await chat.say("Previous.");
  assert.deepEqual(chat.phone.slice(-2), ["control back", "back"], "and a bare previous closes the page as before");
  assert.equal(chat.phone.filter((one) => one.startsWith("move ")).length, sofar);
  await chat.type("up a level");
  assert.equal(chat.phone.filter((one) => one === "move up").length, 1, "typed words are never code words");
  await chat.type("/guest");
  const before = chat.phone.length;
  await chat.say("Up a level.");
  assert.equal(chat.phone.slice(before).filter((one) => one.startsWith("move ")).length, 0, "a guest's chat moves nothing");
  await chat.say("Next page.");
  assert.equal(chat.phone.slice(before).filter((one) => one.startsWith("move ")).length, 0);
});

test("next tab moves the wall's tab with no trackpad switch, a tab's name on its own goes to it only while its page is up, and guests get only the tabs that aren't private", { timeout: 5_000 }, async () => {
  const tabs: { open: string | null } = { open: "weather" };
  const chat = modeChat({ modes: true, pages: true, tabs });
  await chat.say("Next tab.");
  await chat.say("The tab before.");
  assert.deepEqual(chat.phone, ["tab nexttab", "tab previoustab"]);
  assert.equal(chat.spoken.at(-1), "Tonight.");
  await chat.say("Tonight.");
  assert.deepEqual(chat.phone.slice(2), ["what's open", "page tonight"]);
  await chat.say("Show me my reminders.");
  assert.equal(chat.phone.at(-1), "page reminder");
  assert.deepEqual(chat.asked, [], "none reaches Claude");
  await chat.say("Reminders.");
  assert.equal(chat.phone.at(-1), "what's open", "another page's tab isn't opened by its name alone");
  assert.ok(String(chat.asked.at(-1)).endsWith("Reminders."), "so it's Claude's, as before");
  const asked = chat.phone.length;
  await chat.say("What's on tonight?");
  await chat.say("Tonight?");
  await chat.type("tonight");
  assert.equal(chat.phone.length, asked, "the hub isn't asked what's open for anything but a tab's name said on its own");
  await chat.say("Change the heating.");
  await chat.say("Tonight.");
  assert.equal(chat.phone.length, asked, "just after he asked something it's the answer");
  assert.ok(String(chat.asked.at(-1)).endsWith("Tonight."));
  await chat.say("Thanks a lot for that.");
  tabs.open = null;
  await chat.say("Tonight.");
  assert.deepEqual(chat.phone.slice(asked), ["what's open"]);
  await chat.type("/guest");
  const before = chat.phone.length;
  tabs.open = "calendar";
  await chat.say("Reminders.");
  await chat.say("Show me my reminders.");
  assert.deepEqual(chat.phone.slice(before), ["what's open"], "a private tab is refused before the hub is asked for it");
  assert.equal(chat.spoken.at(-1), pagePrivateSay);
  await chat.say("Tonight's weather.");
  await chat.say("Next tab.");
  assert.deepEqual(chat.phone.slice(before + 1), ["page tonight", "tab nexttab"], "and the rest works, since the hub trims what a guest may see");
  await chat.end();
});

test("with the hub's WALL_TRACKPAD on, a chat held because the hub is in guest mode moves nothing either", { timeout: 5_000 }, async () => {
  const held = modeChat({ modes: true, guest: false, pages: true, sets: { running: false }, moves: true });
  await held.mode({ mode: "guest", until: null, by: "phone" });
  await held.say("Up a level.");
  assert.deepEqual(held.phone, []);
  assert.equal(held.spoken.at(-1), guestHeldSay);
  await held.say("Next page.");
  assert.equal(held.phone.map(String).filter((one) => one.startsWith("move ")).length, 0);
  await held.end();
});

test("with the page review, the page review words run in his own code before Claude is asked, a bare next stays the slideshow's, typed words go to Claude, and a guest hears only a refusal", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, review: true, pages: true, sets: { running: true } });
  await chat.say("Review the pages.");
  await chat.say("Jarvis, next page to review.");
  await chat.say("This one's finished.");
  await chat.say("This page needs work.");
  await chat.say("Bin this page.");
  await chat.say("Bring that page back.");
  assert.deepEqual(chat.phone, ["review start", "review next", "review finished", "review needs work", "review bin", "review unbin"]);
  assert.equal(chat.spoken.at(-1), "Review: unbin.");
  assert.equal(chat.asked.length, 0, "none of them reached Claude");
  await chat.say("Next.");
  assert.equal(chat.phone.at(-1), "control next", "a bare next is still the slideshow's");
  await chat.type("bin this page");
  assert.equal(chat.asked.length, 1, "typed words go to Claude, who has no tool for it");
  assert.equal(chat.phone.filter((one) => String(one).startsWith("review ")).length, 6);
  await chat.type("/guest");
  await chat.say("Bin this page.");
  assert.equal(chat.phone.filter((one) => String(one).startsWith("review ")).length, 6, "nothing is asked of the hub for a guest");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
  const off = modeChat({ modes: true, pages: true });
  await off.say("Bin this page.");
  assert.deepEqual(off.phone, []);
  assert.ok(off.asked.at(-1)?.endsWith("Bin this page."), "with it off, the words go to Claude as before");
  await off.end();
});

function fakeEars(numbers: Record<number, WakeNumbers> = {}, marks: Record<number, Marked> = {}) {
  const calls: string[] = [];
  const ears: WakeWhy = {
    facts: async (id) => (calls.push(`facts ${id}`), numbers[id] ?? null),
    mark: async (id) => {
      calls.push(`mark ${id}`);
      const result = marks[id] ?? "marked";
      if (result === "marked") marks[id] = "already";
      return result;
    },
  };
  return { ears, calls };
}

function movingClock(start = "2026-12-14T21:14:00Z") {
  let at = new Date(start).getTime();
  return { clock: () => new Date(at), forward: (ms: number) => void (at += ms) };
}

test("without the wake word, what set you off, what did you hear and that wasn't me are words for Claude like any others", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, hearing: true });
  await chat.say("What's on tonight?");
  await chat.say("What set you off?");
  await chat.say("What did you hear?");
  await chat.say("That wasn't me.");
  assert.equal(chat.asked.length, 4);
  assert.ok(chat.asked[1].endsWith("What set you off?") && chat.asked[3].endsWith("That wasn't me."), chat.asked.join(" | "));
  assert.ok(!chat.output().includes(notMeNote));
  await chat.end();
});

test("with it on, what set you off says when he last woke, how, and the numbers ears has, and what he heard only when asked", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars({ 1: { runMs: 512, speechMs: 640, score: 0.71 } });
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await chat.say("What set you off?");
  assert.equal(chat.spoken.at(-1), wakeNothingSay);
  const fresh = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await fresh.say("The bins go out on Tuesday.");
  assert.equal(fresh.asked.length, 1);
  time.forward(120_000);
  await fresh.say("Hey Jarvis, what set you off?");
  assert.equal(fresh.asked.length, 1, "Claude isn't asked");
  assert.equal(fresh.spoken.at(-1), "I last woke at 21:14, 2 minutes ago, on the wake word. The noise check heard 512 milliseconds of speech in one run before it. The voice score was 0.71.");
  assert.ok(!(fresh.spoken.at(-1) ?? "").includes("bins"), "the words aren't said unless asked for");
  assert.deepEqual(calls, ["facts 1"]);
  await fresh.say("What did you hear?");
  assert.equal(fresh.spoken.at(-1), 'What I heard then was: "The bins go out on Tuesday."', "about the wake before his own code words, not about them");
  assert.equal(fresh.asked.length, 1);
  await fresh.say("What woke you up?");
  assert.ok((fresh.spoken.at(-1) ?? "").startsWith("I last woke at 21:14, 2 minutes ago, on the wake word."));
  await chat.end();
  await fresh.end();
});

test("with no figures from ears, what set you off says so, and a follow-up is called a follow-up with the voice score Jarvis was given", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock, follow: true });
  await chat.say("What's on tonight?");
  time.forward(30_000);
  await chat.say("What set you off?");
  assert.equal(chat.spoken.at(-1), "I last woke at 21:14, 30 seconds ago, on the wake word. I've no noise-check figure or voice score for it.");
  await chat.sayFollow("And tomorrow?", mine);
  time.forward(4_000);
  await chat.say("What set you off?");
  assert.equal(chat.spoken.at(-1), "I last listened at 21:14, just now, to hear a follow-up, with no wake word. The voice score was 0.82.");
  assert.deepEqual(calls, ["facts 1"], "ears is asked only about a wake word's recording");
  await chat.end();
});

test("that wasn't me, straight after a wake Claude answered, drops it like you misheard me and marks that wake false in ears", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await chat.say("That wasn't me.");
  assert.equal(chat.spoken.at(-1), notMeNothingSay);
  assert.deepEqual(calls, []);
  await chat.say("Hi, I'm poor.");
  time.forward(20_000);
  await chat.say("That was the TV.");
  assert.equal(chat.asked.length, 1, "Claude isn't asked");
  assert.deepEqual(calls, ["mark 2"], "the wake before, by its number in ears");
  assert.equal(chat.spoken.at(-1), notMeDroppedSay);
  assert.ok(chat.output().includes(`(${notMeNote})`));
  await chat.say("That wasn't me.");
  assert.equal(chat.spoken.at(-1), notMeAlreadySay, "his own code words are never the wake that gets marked");
  assert.deepEqual(calls, ["mark 2", "mark 2"]);
  await chat.say("What time is the train?");
  assert.ok(chat.asked[1].startsWith(`normal: ${misheardLine}\n\n`), chat.asked[1]);
  await chat.say("And the one after?");
  assert.ok(!chat.asked[2].includes(misheardLine), "told once");
  await chat.end();
});

test("that wasn't me after the TV talks in a follow-up drops the TV's words and marks nothing, so his own wake before it isn't marked false", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await chat.say("What time is the train?");
  time.forward(10_000);
  await chat.sayFollow("And now the weather where you are.");
  assert.equal(chat.asked.length, 2, "the TV's words reached Claude");
  time.forward(10_000);
  await chat.say("That was the TV.");
  assert.deepEqual(calls, [], "nothing is marked: the wake before it was his own");
  assert.equal(chat.spoken.at(-1), notMeFollowSay);
  assert.ok(chat.output().includes(`(${notMeNote})`));
  await chat.say("What time is the train?");
  assert.ok(chat.asked[2].startsWith(`normal: ${misheardLine}\n\n`), chat.asked[2]);
  await chat.end();
});

test("that wasn't me said later than 3 minutes after the wake marks and drops nothing, and says so", { timeout: 5_000 }, async () => {
  assert.equal(notMeWithinMs, 180_000);
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await chat.say("Hi, I'm poor.");
  time.forward(notMeWithinMs + 1);
  await chat.say("That wasn't me.");
  assert.equal(chat.spoken.at(-1), notMeNothingSay);
  assert.deepEqual(calls, []);
  assert.ok(!chat.output().includes(notMeNote));
  await chat.say("What time is the train?");
  assert.ok(!chat.asked[1].includes(misheardLine));
  const edge = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await edge.say("Hi, I'm poor.");
  time.forward(notMeWithinMs);
  await edge.say("That wasn't me.");
  assert.equal(edge.spoken.at(-1), notMeDroppedSay, "at 3 minutes exactly it still counts");
  await chat.end();
  await edge.end();
});

test("when ears no longer has the wake or has already marked it, he says which, and a wake his own code answered is marked without dropping anything", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const gone = fakeEars({}, { 1: "gone" });
  const chat = modeChat({ modes: true, wakeWhy: gone.ears, clock: time.clock });
  await chat.say("Hi, I'm poor.");
  await chat.say("That wasn't me.");
  assert.equal(chat.spoken.at(-1), `I've dropped that. ${notMeGoneSay}`);
  const failing = fakeEars({}, { 1: { error: "ears couldn't be reached" } });
  const broken = modeChat({ modes: true, wakeWhy: failing.ears, clock: time.clock });
  await broken.say("Hi, I'm poor.");
  await broken.say("That wasn't me.");
  assert.equal(broken.spoken.at(-1), "I've dropped that. I couldn't mark it as a false wake: ears couldn't be reached");
  const fine = fakeEars();
  const own = modeChat({ modes: true, wakeWhy: fine.ears, clock: time.clock });
  await own.say("Gaming mode.");
  await own.say("That wasn't me.");
  assert.equal(own.spoken.at(-1), notMeMarkedSay);
  assert.deepEqual(fine.calls, ["mark 1"]);
  assert.ok(!own.output().includes(notMeNote));
  await chat.end();
  await broken.end();
  await own.end();
});

test("the three are refused in guest mode, and with voices on they need his own voice: an unjudged voice is told so and another voice's words go on as words", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const guest = modeChat({ modes: true, wakeWhy: ears, clock: time.clock });
  await guest.say("Hi, I'm poor.");
  await guest.type("/guest");
  for (const words of ["What set you off?", "What did you hear?", "That wasn't me."]) {
    await guest.say(words);
    assert.equal(guest.spoken.at(-1), notInGuestSay, words);
  }
  assert.deepEqual(calls, []);
  const voiced = modeChat({ modes: true, wakeWhy: ears, clock: time.clock, voices: "answer" });
  await voiced.say("What's on tonight?", mine);
  await voiced.say("That wasn't me.");
  assert.equal(voiced.spoken.at(-1), wakeUnjudgedSay);
  await voiced.say("That wasn't me.", friend);
  assert.equal(voiced.asked.length, 2, "from another voice the words are only words");
  assert.deepEqual(calls, []);
  await voiced.say("What did you hear?", friend);
  assert.equal(voiced.asked.length, 3, "and nobody else is told what was heard");
  await voiced.say("That wasn't me.", mine);
  assert.deepEqual(calls, ["mark 4"], "his own voice marks the last wake that wasn't one of his code words");
  await guest.end();
  await voiced.end();
});

test("what he heard is said and not noted for Claude, while what set him off is noted like anything else his code says", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock, aloud: true });
  await chat.say("The bins go out on Tuesday.");
  await chat.say("What did you hear?");
  assert.equal(chat.spoken.at(-1), 'What I heard then was: "The bins go out on Tuesday."');
  await chat.say("What time is the train?");
  assert.ok(!chat.asked[1].includes("What I heard then was"), chat.asked[1]);
  await chat.say("What set you off?");
  await chat.say("And the one after?");
  assert.ok(chat.asked[2].includes("I last woke at"), chat.asked[2]);
  await chat.end();
});

test("no, it wasn't me or that wasn't me said in the follow-up to his question is an answer for Claude, and marks and drops nothing, while a fresh Hey Jarvis, that wasn't me still marks", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock, follow: true });
  await chat.say("Did someone change the heating?");
  assert.equal(chat.spoken.at(-1), "Someone set it to 21. Was that you?");
  await chat.sayFollow("No, it wasn't me.");
  assert.equal(chat.asked.length, 2);
  assert.ok(chat.asked[1].endsWith("No, it wasn't me."), chat.asked[1]);
  await chat.say("Did someone change the heating again?");
  await chat.sayFollow("That wasn't me.");
  assert.equal(chat.asked.length, 4);
  assert.ok(chat.asked[3].endsWith("That wasn't me."), chat.asked[3]);
  assert.deepEqual(calls, [], "no wake is marked");
  assert.ok(!chat.output().includes(notMeNote), "and nothing is dropped");
  await chat.sayFollow("It wasn't me.");
  assert.equal(chat.asked.length, 5, "it wasn't me in a follow-up goes to Claude even when he didn't ask");
  await chat.say("Nobody called you.");
  assert.equal(chat.asked.length, 6, "nobody called you is never a code word");
  await chat.say("Did someone change the heating?");
  await chat.say("That wasn't me.");
  assert.equal(chat.asked.length, 7);
  assert.deepEqual(calls, ["mark 7"], "a fresh wake to say it marks the wake before, even after a question");
  await chat.say("It wasn't me.");
  assert.deepEqual(calls, ["mark 7", "mark 7"], "and it wasn't me counts straight after Hey Jarvis");
  await chat.end();
});

test("that wasn't me after a follow-up his own code answered has no words to drop, says so, and still marks nothing", { timeout: 5_000 }, async () => {
  const time = movingClock();
  const { ears, calls } = fakeEars();
  const chat = modeChat({ modes: true, wakeWhy: ears, clock: time.clock, follow: true });
  await chat.say("Hi, I'm poor.");
  await chat.sayFollow("What time is it?");
  assert.equal(chat.asked.length, 1, "the clock is his own code");
  await chat.say("That wasn't me.");
  assert.deepEqual(calls, []);
  assert.equal(chat.spoken.at(-1), notMeFollowNothingSay);
  assert.ok(!chat.output().includes(notMeNote));
  await chat.end();
});

test("a list he read out is that, so send that to my phone sends the list, and words of his own before the that word go to Claude", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, that: true, lists: true, pages: true });
  await chat.say("What's two and two?");
  await chat.say("Jarvis, what's on the shopping list?");
  await chat.say("Send that to my phone.");
  assert.equal(chat.phone.at(-1), "that phone On the shopping list: milk.", "the list's words, not the answer before them");
  const asked = chat.asked.length;
  const sent = chat.phone.length;
  await chat.say("Buy milk, eggs and bread. Send that to my phone.");
  assert.equal(chat.asked.length, asked + 1, "Claude gets the whole thing");
  assert.equal(chat.phone.length, sent, "and no older answer is sent");
  await chat.end();
});

test("a new chat lets go of that, so the last chat's answer can't be sent from the next one", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, that: true });
  await chat.say("What's two and two?");
  await chat.type("new");
  await chat.say("Send that to my phone.");
  assert.equal(chat.phone.at(-1), "that phone nothing");
  await chat.end();
});

test("not going into work asks whether it's a day off or working from home, with the day worked out, and does the one he picks", { timeout: 5_000 }, async () => {
  const time = movingClock("2026-12-14T07:40:00Z");
  const chat = modeChat({ modes: true, dayOff: true, clock: time.clock });
  await chat.say("I'm not going into work.");
  assert.equal(chat.spoken.at(-1), workAskSay("Monday"));
  assert.deepEqual(chat.phone, [], "nothing changes until he says which");
  assert.equal(chat.asked.length, 0);
  await chat.say("Day off.");
  assert.deepEqual(chat.phone, ["off today"]);
  await chat.say("Day off.");
  assert.equal(chat.asked.length, 1, "the answer counts once, then it's ordinary words");
  time.forward(6 * 3_600_000);
  await chat.say("Jarvis, I'm not going into work.");
  assert.equal(chat.spoken.at(-1), workAskSay("Tuesday"), "after midday, no day said means tomorrow");
  await chat.say("Working from home.");
  assert.deepEqual(chat.phone, ["off today", "home tomorrow"]);
  await chat.say("I'm not going into work today.");
  assert.equal(chat.spoken.at(-1), workAskSay("Monday"), "a day he says is the day");
  await chat.say("What's the weather like?");
  await chat.say("Day off.");
  assert.equal(chat.phone.length, 2, "anything else lets the question go");
  assert.equal(chat.asked.length, 3);
  await chat.say("I'm not going into work tomorrow.");
  time.forward(workAskMs + 1_000);
  await chat.say("From home.");
  assert.equal(chat.phone.length, 2, "after two minutes the question's gone");
  await chat.say("Make today a non-work day.");
  assert.deepEqual(chat.phone.at(-1), "off today", "said outright, it isn't asked about");
  await chat.end();
});

test("in guest mode not going into work asks nothing and changes nothing", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, dayOff: true });
  await chat.type("/guest");
  await chat.say("I'm not going into work.");
  await chat.say("Day off.");
  assert.deepEqual(chat.phone.filter((one) => one.startsWith("off") || one.startsWith("home")), []);
  assert.ok(!chat.spoken.some((line) => line.includes("working from home")));
  await chat.end();
});

test("turn off the morning alarm outside the morning asks whether he means tomorrow's, and yes turns off only the alarm while no leaves it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, dayOff: true });
  await chat.say("Turn off the morning alarm.");
  assert.equal(chat.spoken.at(-1), alarmAskSay("Saturday"));
  assert.deepEqual(chat.phone, []);
  await chat.say("Yes.");
  assert.deepEqual(chat.phone, ["alarm tomorrow"]);
  await chat.say("Jarvis, cancel my alarm.");
  await chat.say("No.");
  assert.equal(chat.spoken.at(-1), alarmLeftSay("Saturday"));
  assert.deepEqual(chat.phone, ["alarm tomorrow"]);
  await chat.say("Jarvis, cancel my alarm.");
  await chat.say("What time is it?");
  await chat.say("Yes.");
  assert.deepEqual(chat.phone, ["alarm tomorrow"], "one of his own code words in between lets the question go too");
  await chat.say("Turn my alarm off.");
  await chat.say("What's the weather?");
  await chat.say("Yes.");
  assert.deepEqual(chat.phone, ["alarm tomorrow"], "anything else lets the question go");
  assert.equal(chat.asked.length, 3);
  await chat.end();
});

test("heard with this in front, a set phrase still works and says why, and ordinary words starting with this go to Claude untouched", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, thisName: true });
  await chat.say("This. Bedtime mode.");
  assert.equal(chat.asked.length, 0, "it's his own code word, not a question for Claude");
  assert.ok(chat.output().includes(`(${leadingThisNote})`), chat.output());
  await chat.say("This is a lovely evening.");
  assert.ok(chat.asked.at(-1)?.endsWith(": This is a lovely evening."), String(chat.asked.at(-1)));
  assert.equal(chat.asked.length, 1);
  await chat.end();
});

test("a recording that ran its full length, or a voice that wasn't taken for his, is counted on the can't-do list without its words", { timeout: 5_000 }, async () => {
  const kept: CantDo[] = [];
  const chat = modeChat({ modes: true, cantDo: kept });
  await chat.say("Open the pod bay doors.");
  assert.deepEqual(kept.map((entry) => [entry.kind, entry.asked]), [["cant", "Open the pod bay doors."]]);
  await chat.sayFull("And tonight on channel four, a man tries to open the pod bay doors for half an hour.");
  await chat.say("They never did open the pod bay doors.", { who: null, owner: false, score: 0.21 });
  assert.deepEqual(kept.map((entry) => [entry.kind, entry.asked, entry.said]), [["cant", "Open the pod bay doors.", "I can't do that from here."], ["doubted", "", null], ["doubted", "", null]], "the TV's words aren't kept, only that there were two");
  await chat.say("Open the pod bay doors.", { who: "Phil", owner: true, score: 0.82 });
  assert.equal(kept.length, 4);
  assert.equal(kept[3].kind, "cant", "his own voice still counts");
  const said = cantDoSay(kept, new Date(kept[0].at));
  assert.ok(said.startsWith("This week, 2 things I couldn't do: \"Open the pod bay doors.\", twice."), said);
  assert.ok(said.endsWith(" I left out 2 more that I doubted were you: a recording that ran its full length, or a voice I didn't take for yours."), said);
  await chat.end();
});

test("a mode the hub switched but couldn't save is said out loud after his usual line, whichever way it was switched, and once", { timeout: 5_000 }, async () => {
  for (const unsaved of [true, false]) {
    const chat = modeChat({ modes: true, more: {}, extra: { journal: true }, ...(unsaved ? { unsaved } : {}) });
    const also = unsaved ? ` ${modeUnsavedSay}` : "";
    await chat.say("Coding mode.");
    assert.equal(chat.spoken.at(-1), `${modeSays.coding}${also}`);
    assert.equal(chat.output().includes(modeUnsavedNote), unsaved);
    await chat.say("Undo that.");
    assert.equal(chat.spoken.at(-1), `Back to normal mode.${also}`);
    await chat.say("Coding mode for an hour.");
    assert.equal(chat.spoken.at(-1), `Coding mode. Back to normal today at 11:00.${also}`);
    await chat.say("I'm not here.");
    assert.equal(chat.spoken.at(-1), `${also} ${whenBackAsk}`.trim());
    await chat.say("Sunday evening.");
    assert.equal(chat.spoken.at(-1), `${awaySay(new Date("2026-11-29T18:00:00Z"), now)}${also}`);
    await chat.say("I'm not here until Sunday evening.");
    assert.equal(chat.spoken.at(-1), `${awaySay(new Date("2026-11-29T18:00:00Z"), now)}${also}`);
    await chat.say("Guest mode.");
    assert.equal(chat.spoken.at(-1), `${modeSays.guest}${also}`);
    await chat.type("/guest off");
    assert.equal(chat.spoken.at(-1), `${guestOffSay}${also}`);
    assert.equal(chat.spoken.filter((line) => line.includes(modeUnsavedSay)).length, unsaved ? 8 : 0);
    await chat.end();
  }
});

test("with JARVIS_GUEST off and the hub in guest mode, even with a question of his left open, no set phrase said in the room changes anything, reads anything out or reaches Claude, whatever kind it is", { timeout: 60_000 }, async () => {
  const reached: Record<string, string[]> = {};
  const kinds = new Set<string>();
  for (const phrase of phrases) {
    const said = phrase.says[0] ?? "";
    const marks: string[] = [];
    const mark = (what: string) => async () => (marks.push(what), { say: `${what}.` });
    const chat = modeChat({ modes: true, guest: false, buildList: true, pages: true, built: true, sets: { running: true }, moves: true, projector: true, dogs: true, office: true, dayOff: true, tvs: true, pins: true, that: true, lists: true, review: true, more: { music: true }, lockdown: true, ring: { seconds: 30 }, stopWords: true, cantDo: [], routines: [{ id: "0a1b2c3d", name: "Heading out", steps: ["projector off"] }], extra: {
      setPhrase: isSetPhrase,
      snooze: createSnoozes({ signal: new AbortController().signal, wait: () => new Promise(() => {}), now: () => now.getTime() }),
      questions: { exists: async () => true, file: async () => (marks.push("questions filed"), { say: "Filed.", saved: true }), now: () => now },
      teach: { latest: mark("lesson"), file: async () => (marks.push("lesson filed"), { say: "Filed.", saved: true }), now: () => now },
      volumes: { store: { load: async () => noVolumes, save: async () => void marks.push("volumes") }, usual: 80, set: async () => {} },
      saidWords: { all: () => [], own: () => [{ word: "Cholmondeley", said: "chumley" }], add: async (word, said) => (marks.push("word added"), { added: { word, said } }), remove: async () => (marks.push("word removed"), true), changed: () => () => {} },
      research: { wordIn: researchWordIn, act: mark("research") },
      journal: true,
    } });
    await chat.type("/questions");
    assert.equal(chat.spoken.at(-1), "Which garden centre is Alpha?");
    await chat.remind(bins);
    await chat.hub.hub.set("guest", null, "typed", new AbortController().signal);
    await chat.mode({ mode: "guest", until: null, by: "phone" });
    chat.phone.length = chat.answers.length = chat.hub.sets.length = chat.hub.schedules.length = marks.length = 0;
    const before = chat.asked.length;
    await chat.say(`${said[0].toUpperCase()}${said.slice(1)}${said.endsWith("?") ? "" : "."}`);
    const got = [...marks, ...chat.phone, ...chat.answers.map(([id, answer]) => `reminder ${id} ${answer.kind}`), ...chat.hub.sets.map((set) => `mode ${set.mode}`), ...chat.hub.schedules.map((set) => `${set.mode} at ${set.at}`), ...(chat.asked.length > before ? ["Claude"] : [])];
    kinds.add(phrase.matcher);
    if (got.length > 0) reached[phrase.id] = got;
    await chat.end();
  }
  assert.ok(kinds.size > 25, `every kind of phrase was tried, ${kinds.size} of them`);
  assert.deepEqual(reached, { lockdown: ["lockdown lock"], "lockdown-undo": ["lockdown undo"] }, "anyone may lock the hub, and undoing it by voice only says the phone can");
});

test("guest mode coming on with JARVIS_GUEST off closes whatever he'd asked, so what a guest says next answers nothing", { timeout: 10_000 }, async () => {
  const filed: string[] = [];
  const said: string[] = [];
  const cut: string[] = [];
  const brain = modeChat({ modes: true, guest: false, extra: {
    speak: () => {
      let line = "";
      return { ...fakeSpeech([]), text: (text: string) => void said.push((line += text)), stop: () => void cut.push(line) };
    },
    questions: { exists: async () => true, file: async (text: string) => (filed.push(text), { say: "Filed.", saved: true }), now: () => now },
  } });
  await brain.say("Brain questions.");
  await brain.say("The one by the station.");
  assert.equal(said.at(-1), "Is the boiler service in March or May?");
  said.length = cut.length = 0;
  await brain.mode({ mode: "guest", until: null, by: "phone" });
  assert.deepEqual([...new Set(cut)], ["Is the boiler service in March or May?"], "he stops reading it out");
  assert.deepEqual(said, [guestHeldSay], "and nothing about filing is said");
  assert.equal(filed.length, 1);
  assert.ok(filed[0].includes("> The one by the station."), filed[0]);
  await brain.say("It's in May, I think.");
  assert.deepEqual([said, filed.length], [[guestHeldSay, guestHeldSay], 1]);
  await brain.end();

  const back = modeChat({ modes: true, guest: false });
  await back.say("I'm going away.");
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([back.spoken.at(-1), back.follows], [whenBackAsk, ["follow"]]);
  await back.mode({ mode: "guest", until: null, by: "phone" });
  await back.sayFollow("Sunday evening.");
  assert.equal(back.spoken.filter((line) => line === guestHeldSay).length, 1, "he isn't listening for an answer any more");
  await back.say("Sunday evening.");
  assert.deepEqual([back.whens, back.spoken.at(-1), back.hub.sets.length], [[], guestHeldSay, 1]);
  await back.end();

  const locking = modeChat({ modes: true, guest: false, lockdown: true, lockYes: { needed: true, ms: 60 } });
  await locking.say("Lockdown.");
  await locking.mode({ mode: "guest", until: null, by: "phone" });
  assert.ok(locking.output().includes(`(${lockGuestNote})`), locking.output());
  await locking.say("Yes.");
  assert.deepEqual([locking.phone, locking.spoken.at(-1)], [["lockdown asked?"], guestHeldSay]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(locking.spoken.at(-1), guestHeldSay, "nor does he say later that nobody answered");
  await locking.end();

  const alarm = modeChat({ modes: true, guest: false, dayOff: true });
  await alarm.say("Turn off the morning alarm.");
  assert.equal(alarm.spoken.at(-1), alarmAskSay("Saturday"));
  await alarm.mode({ mode: "guest", until: null, by: "phone" });
  await alarm.mode({ mode: "normal", until: null, by: "phone" });
  await alarm.say("Yes.");
  assert.deepEqual([alarm.phone, alarm.asked], [[], ["normal: Yes."]], "a yes after it isn't the alarm's");
  await alarm.end();
});

test("a lockdown waiting for its yes is dropped when a guest chat opens, so a guest's yes doesn't lock the hub", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, lockdown: true, lockYes: { needed: true, ms: 60 } });
  await chat.say("Lockdown.");
  assert.equal(chat.spoken.at(-1), lockAskSay);
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  assert.ok(chat.output().includes(`(${lockGuestNote})`), chat.output());
  await chat.say("Yes.");
  assert.deepEqual([chat.phone, chat.asked], [["lockdown asked?"], ["guest: Yes."]]);
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.ok(!chat.spoken.includes(lockNoAnswerSay));
  await chat.end();
});

test("questions nobody answered close without a word: a reminder he's saying still stops when he's spoken to, and say that again says the reminder", { timeout: 5_000 }, async () => {
  for (const answered of [false, true]) {
    let at = now.getTime();
    const said: string[] = [];
    const cut: string[] = [];
    const chat = modeChat({ follow: false, clock: () => new Date(at), extra: {
      sayAgain: true,
      speak: () => {
        let line = "";
        return { ...fakeSpeech([]), text: (text: string) => void said.push((line += text)), stop: () => void cut.push(line) };
      },
      questions: { exists: async () => true, file: async () => ({ say: "Filed.", note: "filed it", saved: true }), now: () => now },
    } });
    await chat.say("Brain questions.");
    if (answered) await chat.say("The one by the station.");
    at += openQuestionMs;
    await chat.remind(bins);
    assert.equal(said.at(-1), reminderSay([bins]));
    cut.length = 0;
    await chat.say("Say that again.");
    assert.deepEqual([cut[0], said.slice(-2)], [reminderSay([bins]), [reminderSay([bins]), reminderSay([bins])]]);
    assert.ok(chat.output().includes(`  (${answered ? "filed it" : nothingFiledReply.note})\n`), chat.output());
    assert.ok(!chat.output().includes(answered ? "Jarvis: Filed." : `Jarvis: ${nothingFiledReply.say}`), chat.output());
    await chat.end();
  }
});

const water: DueReminder = { id: "r2", text: "Water the plants", at: "2026-11-27T10:00:00.000Z", late: false, urgent: false, repeats: true };

test("two reminders said together are both marked done or snoozed by one answer, and cancel still takes only the last", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  const remindBoth = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    await chat.remind(bins, water);
    assert.equal(chat.spoken.at(-1), reminderSay([bins, water]));
  };
  await remindBoth();
  await chat.type("Done.");
  assert.deepEqual(chat.answers.splice(0), [["r1", { kind: "done" }], ["r2", { kind: "done" }]]);
  assert.equal(chat.spoken.at(-1), "Marked both as done.");
  await remindBoth();
  await chat.type("Snooze for ten minutes.");
  assert.deepEqual(chat.answers.splice(0), [["r1", { kind: "snooze", minutes: 10 }], ["r2", { kind: "snooze", minutes: 10 }]]);
  assert.equal(chat.spoken.at(-1), "Snoozed both for 10 minutes.");
  await remindBoth();
  await chat.type("Cancel it.");
  assert.deepEqual(chat.answers.splice(0), [["r2", { kind: "done" }]], "the last one repeats, so only this time is skipped");
  assert.equal(chat.spoken.at(-1), `${reminderSkippedSay} ${onlyLastReminderSay}`);
  await remindBoth();
  await chat.type("Stop reminding me.");
  assert.deepEqual(chat.answers.splice(0), [["r2", { kind: "stop" }]]);
  await chat.end();
  assert.equal(answeredAllSay({ kind: "done" }, 3), "Marked all 3 as done.");
  assert.equal(answeredAllSay({ kind: "snooze", minutes: 60 }, 3), "Snoozed all 3 for an hour.");
});

test("a reminder answer that didn't reach the hub is said as that, and so is one that reached it for only some of them", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, answerFails: ["r1", "f2"] });
  await chat.remind(bins);
  await chat.say("Done.");
  assert.deepEqual(chat.answers, []);
  assert.equal(chat.spoken.at(-1), reminderAnswerFailedSay);
  assert.ok(chat.output().includes("(reminder: the hub said: it's restarting)"), chat.output());
  await remindWhenQuiet(chat, { ...bins, id: "f2" });
  await chat.say("Snooze it.");
  assert.equal(chat.spoken.at(-1), reminderAnswerFailedSay);
  await new Promise((resolve) => setTimeout(resolve, 30));
  await chat.remind(bins, water);
  await chat.say("Done.");
  assert.deepEqual(chat.answers, [["r2", { kind: "done" }]]);
  assert.equal(chat.spoken.at(-1), remindersHalfAnsweredSay);
  assert.deepEqual(chat.asked, [], "Claude is asked nothing about it");
  await chat.end();
});

test("that's all after a request sends the request: a set phrase runs at once, anything else goes to Claude whole, and after thanks it still ends it", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, thisName: true, stopWords: true });
  await chat.say("Set a timer for ten minutes. That's all.");
  assert.deepEqual(chat.asked, ["normal: Set a timer for ten minutes. That's all."]);
  await chat.say("Set another for five minutes. That'll do.");
  assert.equal(chat.asked.length, 2, "that'll do isn't a stop word after a request");
  await chat.say("Gaming mode. That's all.");
  assert.deepEqual(chat.hub.sets.map((set) => set.mode), ["gaming"]);
  await chat.say("Thanks Jarvis. That's all.");
  await chat.say("Lovely. That'll do.");
  await chat.say("Okay, got it. That's all.");
  for (const said of ["Yeah, lovely. That's all.", "Yes, thank you. That's all.", "Yeah. That'll do.", "Done, thanks. That's all."]) await chat.say(said);
  assert.equal(chat.asked.length, 2, "nor is a yes to nothing asked");
  await chat.end();
  const reminded = modeChat({ modes: true, thisName: true, follow: false });
  for (const answer of ["Done.", "Okay, got it."]) {
    await reminded.remind(bins);
    await reminded.say(`${answer} That's all.`);
    assert.deepEqual(reminded.answers.splice(0), [["r1", { kind: "done" }]], answer);
  }
  assert.deepEqual(reminded.asked, []);
  await reminded.end();
});

test("a yes or a done he can't put to a reminder goes to Claude, and after five minutes it ends things again", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ modes: true, thisName: true, follow: false, clock: () => new Date(at) });
  const answered = async (said: string, later = 0) => {
    await chat.remind({ ...bins, id: `r${at}` });
    const before = chat.asked.length;
    at += later;
    await chat.say(said);
    at += 10 * 60_000;
    return chat.asked.slice(before);
  };
  assert.deepEqual(await answered("Yeah, done. That's all."), ["normal: Yeah, done."]);
  assert.deepEqual(await answered("Yes, got it. That's all.", reminderAnswerMs), ["normal: Yes, got it."]);
  assert.deepEqual(await answered("Yeah, done. That's all.", reminderAnswerMs + 1), []);
  assert.deepEqual(await answered("Lovely, thank you. That's all."), []);
  assert.deepEqual(chat.answers, []);
  await chat.end();
});

test("a yes or a done with that's all after it is an answer when he's just asked something, and anything else there still ends it", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ modes: true, thisName: true, stopWords: true, clock: () => new Date(at) });
  const answered = async (said: string, later = 0) => {
    await chat.say("Did you change the heating?");
    const before = chat.asked.length;
    at += later;
    await chat.say(said);
    return chat.asked.slice(before);
  };
  assert.deepEqual(await answered("Yeah, lovely. That's all."), ["normal: Yeah, lovely."]);
  assert.deepEqual(await answered("Yes, thank you. That's all."), ["normal: Yes, thank you."]);
  assert.deepEqual(await answered("Yeah. That'll do."), ["normal: Yeah."]);
  assert.deepEqual(await answered("Done. That's all.", startAskedMs), ["normal: Done."]);
  assert.deepEqual(await answered("Yes. That's all.", startAskedMs + 1), [], "a question from a while ago isn't open");
  for (const said of ["No, thanks. That's all.", "Lovely, thank you. That's all.", "That's all."]) assert.deepEqual(await answered(said), [], said);
  await chat.end();
});

test("while he's asked when he'll be back, a mode word is still a mode word, and after five minutes the next thing said is a question again", { timeout: 5_000 }, async () => {
  let at = now.getTime();
  const chat = modeChat({ modes: true, clock: () => new Date(at) });
  await chat.say("I'm going away.");
  assert.equal(chat.spoken.at(-1), whenBackAsk);
  await chat.say("I'm back.");
  assert.deepEqual(chat.hub.sets.at(-1), { mode: "normal", until: null, by: "voice" });
  assert.deepEqual(chat.whens, []);
  await chat.say("I'm going away.");
  at += openQuestionMs;
  await chat.say("What's the weather?");
  assert.deepEqual(chat.whens, [], "nobody answered in time");
  assert.deepEqual(chat.asked, ["normal: What's the weather?"]);
  await chat.say("I'm going away.");
  at += openQuestionMs - 1;
  await chat.say("Sunday evening.");
  assert.deepEqual(chat.whens, ["Sunday evening."]);
  await chat.say("I'm going away.");
  at += openQuestionMs;
  await chat.type("What's on tonight?");
  assert.deepEqual([chat.whens.length, chat.asked.at(-1)], [1, "normal: What's on tonight?"], "typed as well");
  await chat.end();
});

test("set back to normal on the phone with when he'll be back unanswered, the next thing said is a question; the hub saying away leaves it open", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true });
  await chat.say("I'm going away.");
  await chat.mode({ mode: "away", until: null, by: "voice" });
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.say("What's the weather like?");
  assert.deepEqual([chat.whens, chat.asked], [[], ["normal: What's the weather like?"]]);
  assert.equal(chat.hub.sets.length, 1, "and away isn't set again");
  await chat.say("I'm going away.");
  await chat.mode({ mode: "away", until: null, by: "voice" });
  await chat.say("Sunday evening.");
  assert.deepEqual(chat.whens, ["Sunday evening."]);
  await chat.end();
});

test("done after a reminder does nothing once the hub is in guest mode with JARVIS_GUEST off, typed or said", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, guest: false });
  await chat.remind(bins);
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  await chat.say("Done.");
  await chat.type("Done.");
  assert.deepEqual(chat.answers, []);
  assert.equal(chat.spoken.at(-1), guestHeldSay);
  await chat.end();
});

test("after midnight, not going in tomorrow and turning off the alarm both mean the morning coming, and the question names it, even if he answers after four", { timeout: 5_000 }, async () => {
  const time = movingClock("2026-12-15T03:59:30Z");
  const chat = modeChat({ modes: true, dayOff: true, clock: time.clock });
  await chat.say("I'm not going into work tomorrow.");
  assert.equal(chat.spoken.at(-1), workAskSay("Tuesday"));
  time.forward(60_000);
  await chat.say("Day off.");
  assert.deepEqual(chat.phone, ["off today"], "the day he was asked about, though it's gone four since");
  await chat.say("Turn off the morning alarm.");
  assert.equal(chat.spoken.at(-1), alarmAskSay("Wednesday"), "from four, tomorrow is tomorrow again");
  await chat.end();
  const night = modeChat({ modes: true, dayOff: true, clock: () => new Date("2026-12-15T01:00:00Z") });
  await night.say("Turn off the morning alarm.");
  assert.equal(night.spoken.at(-1), alarmAskSay("Tuesday"));
  await night.say("No.");
  assert.equal(night.spoken.at(-1), alarmLeftSay("Tuesday"));
  await night.say("Turn off the morning alarm.");
  await night.say("Yes.");
  assert.deepEqual(night.phone, ["alarm today"]);
  await night.end();
  const four = movingClock("2026-12-15T03:59:30Z");
  const late = modeChat({ modes: true, dayOff: true, clock: four.clock });
  await late.say("Turn off the morning alarm.");
  four.forward(60_000);
  await late.say("No.");
  assert.equal(late.spoken.at(-1), alarmLeftSay("Tuesday"), "left on for the morning he was asked about, though it's gone four since");
  await late.end();
});

test("Recent on the phone gets what he heard in the room and his answer, only in Phil's own chat and only in Phil's voice", { timeout: 5_000 }, async () => {
  const kept: RecentSaid[] = [];
  const chat = modeChat({ modes: true, voices: "answer", extra: { recent: (said) => void kept.push(said) } });
  await chat.say("What's on today?", mine);
  assert.deepEqual(kept.map((one) => [one.where, one.said, one.answer, one.missing]), [["room", "What's on today?", "normal answer.", null]]);
  await chat.say("Turn it up for the match.", friend);
  assert.equal(chat.asked.length, 2);
  assert.equal(kept.length, 1, "another voice in the room isn't kept");
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  await chat.say("What's the wifi password?", mine);
  await chat.type("Still here?");
  assert.equal(kept.length, 1, "nothing in a guest chat");
  await chat.end();
  const held: RecentSaid[] = [];
  const both = modeChat({ modes: true, extra: { recent: (said) => void held.push(said) } });
  await both.type("/guest");
  await both.say("Any trains?");
  assert.deepEqual(held, [], "nor in one switched to by hand");
  await both.end();
});

test("nothing goes on Recent in a guest chat, while the hub's in guest mode, or while guest mode is starting and the chat hasn't switched yet", () => {
  assert.equal(recentHeld({ guest: false, mode: "normal", switching: null }), false);
  assert.equal(recentHeld({ guest: false, mode: "bedtime", switching: null }), false, "bedtime still keeps it");
  assert.equal(recentHeld({ guest: true, mode: "normal", switching: "normal" }), true);
  assert.equal(recentHeld({ guest: false, mode: "guest", switching: null }), true);
  assert.equal(recentHeld({ guest: false, mode: "normal", switching: "guest" }), true);
});

test("say that again and go back are the walk-through's only straight after one of its lines: after anything else they are his own and the wall's, and its own words always work", async () => {
  const walk = { open: true };
  const chat = modeChat({ modes: true, pages: true, walk, himself: true, extra: { sayAgain: true } });
  await chat.say("Next step.");
  await chat.say("Say that again.");
  await chat.say("Go back.");
  await chat.say("Repeat that.");
  assert.deepEqual(chat.phone.slice(-4), ["walk next", "walk again", "walk back", "walk again"], "the walk-through is the thing in hand");
  await chat.say("How long do I boil an egg for?");
  const asked = chat.asked.length;
  const walked = chat.phone.filter((one) => one.startsWith("walk ")).length;
  await chat.say("Say that again.");
  await chat.say("Say it again.");
  await chat.say("Repeat that.");
  assert.equal(chat.phone.filter((one) => one.startsWith("walk ")).length, walked, "after Claude's answer the words are his own again");
  await chat.say("Go back.");
  assert.equal(chat.phone.at(-1), "back", "and go back is the wall's");
  assert.equal(chat.asked.length, asked);
  await chat.say("Repeat the step.");
  await chat.say("Go back a step.");
  assert.deepEqual(chat.phone.slice(-2), ["walk again", "walk back"], "words only a walk-through has are taken whatever came before");
  await chat.say("Say that again.");
  assert.equal(chat.phone.at(-1), "walk again");
  await chat.say("What time is it?");
  await chat.say("Say that again.");
  assert.equal(chat.phone.filter((one) => one.startsWith("walk ")).length, walked + 3, "a line of his own in between hands the words back too");
  await chat.say("Stop the walk-through.");
  await chat.say("Go back.");
  assert.deepEqual(chat.phone.slice(-2), ["walk stop", "back"], "a closed walk-through holds nothing");
  await chat.end();
});

test("skip this one puts a step off only straight after the walk-through's own line, and is the slideshow's next otherwise; a missing part's answer can be said again", async () => {
  const walk = { open: true };
  const chat = modeChat({ modes: true, pages: true, sets: { running: true }, walk, himself: true, extra: { sayAgain: true } });
  await chat.say("Next step.");
  await chat.say("Skip this one.");
  assert.deepEqual(chat.phone.slice(-2), ["walk next", "walk later"], "the walk-through is the thing in hand");
  await chat.say("What time is it?");
  await chat.say("Skip this one.");
  assert.equal(chat.phone.at(-1), "control next");
  await chat.say("I've only got 20.");
  assert.ok(String(chat.asked.at(-1)).endsWith("I've only got 20."), "and twenty of what is Claude's to ask");
  await chat.say("Next step.");
  await chat.say("I haven't got a 220.");
  assert.equal(chat.phone.at(-1), "walk without");
  const walked = chat.phone.length;
  await chat.say("Say that again.");
  assert.deepEqual([chat.phone.length, chat.spoken.at(-1)], [walked, "Walk-through."], "the answer about the part is said again, not the step");
  await chat.say("Next step.");
  await chat.say("I haven't got a 220.");
  await chat.say("Do another first.");
  assert.deepEqual(chat.phone.slice(-3), ["walk next", "walk without", "walk later"], "and the walk-through is still in hand after it");
  walk.open = false;
  await chat.say("I haven't got a 220.");
  assert.ok(String(chat.asked.at(-1)).endsWith("I haven't got a 220."), "with no build open it's Claude's");
  await chat.end();
});

test("the circuit on his phone and the build he stopped start by voice like any walk-through, and never for a guest", async () => {
  const chat = modeChat({ modes: true, walk: { open: false }, himself: true });
  await chat.say("Help me build my circuit.");
  await chat.say("Carry on with the build.");
  assert.deepEqual(chat.phone.slice(-2), ["walk mine", "walk resume"]);
  const before = chat.phone.length;
  await chat.type("/guest");
  await chat.say("Carry on with the build.");
  assert.deepEqual([chat.phone.slice(before).some((one) => one.startsWith("walk ")), chat.spoken.at(-1)], [false, notInGuestSay]);
  await chat.end();
});

test("after which wire, only the reply heard straight after is taken as the pick: a new request in that window is what it says", async () => {
  const picked: string[] = [];
  const set: string[] = [];
  let asking = false;
  const buildWalk = { wordIn: (said: string) => walkWordIn(said) ?? (asking ? { kind: "pick" as const, colour: "yellow" as const, said } : null), known: () => true, asking: () => asking, close: () => {}, act: async (word: WalkWord) => (picked.push(word.kind), (asking = word.kind === "show"), { say: word.kind === "show" ? "There are two yellow wires. Which one?" : "Walk-through." }) };
  const chat = modeChat({ modes: true, extra: { buildWalk, lights: async (word) => (set.push(word.kind), { say: "The lights are set." }) } });
  await chat.say("Show me where the yellow wire goes.");
  await chat.sayFollow("The second one.");
  assert.deepEqual(picked, ["show", "pick"]);
  await chat.say("Show me where the yellow wire goes.");
  await chat.say("Turn the lights off.");
  assert.deepEqual([picked, set.length, asking], [["show", "pick", "show"], 1, true], "said with his name, it's a new request");
  await chat.end();
});

test("next step and go back are a walk-through's only while one is open: with none, go back still closes the page, next still moves the slideshow and next step goes to Claude", async () => {
  const walk = { open: false };
  const chat = modeChat({ modes: true, pages: true, sets: { running: true }, walk, himself: true });
  await chat.say("Next step.");
  assert.ok(String(chat.asked.at(-1)).endsWith("Next step."), "nothing is open, so it is Claude's as before");
  await chat.say("Go back.");
  assert.ok(chat.phone.at(-1) === "back" || chat.phone.at(-1) === "control back", "the wall's own go back");
  await chat.say("Next.");
  assert.equal(chat.phone.at(-1), "control next", "the slideshow's own next");
  assert.ok(!chat.phone.some((one) => one.startsWith("walk ")));
  await chat.say("Walk me through the room board.");
  assert.equal(chat.phone.at(-1), "walk start");
  walk.open = true;
  const asked = chat.asked.length;
  await chat.say("Next step.");
  await chat.say("Go back.");
  await chat.say("Show me where the yellow wire goes.");
  assert.deepEqual(chat.phone.slice(-3), ["walk next", "walk back", "walk show"]);
  assert.equal(chat.asked.length, asked, "none of them reached Claude");
  await chat.say("Next.");
  assert.equal(chat.phone.at(-1), "control next", "plain next stays the slideshow's even with one open");
  await chat.type("/guest");
  await chat.say("Walk me through the room board.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.say("Next step.");
  assert.notEqual(chat.phone.at(-1), "walk next", "a guest's words never move it");
  await chat.end();
});

test("the printer's questions and its light are his own code's, pause and stop go to Claude (whose tools ask for a yes), and a guest gets none of it", async () => {
  const chat = modeChat({ modes: true, printList: true, printer: true, lists: true, himself: true });
  await chat.say("How's the print?");
  await chat.say("What's printing?");
  await chat.say("When will it be done?");
  await chat.say("Turn the printer light on.");
  await chat.say("Turn off the printer light.");
  await chat.say("What's on the print list?");
  assert.deepEqual(chat.phone.filter((one) => /^print/.test(one)), ["printer status", "printer what", "printer when", "printer light on", "printer light off", "print read"]);
  assert.deepEqual(chat.asked, [], "none of those cost a Claude call");
  await chat.say("Pause the print.");
  await chat.say("Stop the print.");
  await chat.say("Start the print.");
  await chat.say("Resume the print.");
  assert.equal(chat.phone.filter((one) => /^printer /.test(one)).length, 5, "his code never pauses, stops, starts or resumes anything");
  assert.equal(chat.asked.length, 4, "those four are Claude's to answer, with the hub's tools and their yes");
  await chat.type("/guest");
  await chat.say("How's the print?");
  await chat.say("Turn the printer light on.");
  assert.equal(chat.phone.filter((one) => /^printer /.test(one)).length, 5);
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  await chat.end();
});

test("an undo of a mode the hub won't change back says that once, never that there was nothing to undo, and the change can still be undone", { timeout: 5_000 }, async () => {
  const fail: Partial<Record<Mode, string>> = { normal: "the hub said: no" };
  const chat = modeChat({ modes: true, fail, extra: { journal: true } });
  await chat.say("Coding mode.");
  const before = chat.spoken.length;
  await chat.say("Undo that.");
  assert.deepEqual(chat.spoken.slice(before), [modeFailedSay]);
  delete fail.normal;
  await chat.say("Undo that.");
  assert.equal(chat.spoken.at(-1), "Back to normal mode.");
  await chat.end();
});

test("a can't-do list that can't be read is said to be that, never empty, and asking how he could improve goes to Claude as it was asked", { timeout: 5_000 }, async () => {
  const chat = modeChat({ modes: true, extra: { cantDo: { add: async () => {}, all: async () => Promise.reject(new Error("no access")), clear: async () => {} } } });
  await chat.say("What couldn't you do this week?");
  assert.equal(chat.spoken.at(-1), cantDoReadFailedSay);
  assert.ok(chat.output().includes(`  (${cantDoUnreadNote("no access")})\n`), chat.output());
  await chat.say("How could you improve?");
  assert.deepEqual(chat.asked, ["normal: How could you improve?"]);
  assert.equal(chat.output().split(cantDoUnreadNote("no access")).length, 3);
  await chat.end();
});

function faultsKept(on = true) {
  const turns: FaultTurn[] = [];
  const acts: string[] = [];
  const desk = { on: () => on, turn: (turn: FaultTurn) => void turns.push(turn), act: async (word: FaultWord, where: string) => (acts.push(`${where}: ${word.words}`), { say: "Saved." }), close: () => {} };
  return { turns, acts, desk };
}

test("each finished turn is kept for a fault report, set phrases and Claude's answers alike, and that's wrong saves one without being a turn itself", { timeout: 5_000 }, async () => {
  const { turns, acts, desk } = faultsKept();
  const chat = modeChat({ modes: true, lists: true, favourites: true, extra: { faults: desk } });
  await chat.say("Add milk to the shopping list.");
  await chat.say("What's on the shopping list?");
  await chat.say("Why is the sky blue?");
  await chat.say("That's wrong, the map's stuck.");
  assert.deepEqual(acts, ["room: the map's stuck."]);
  assert.equal(chat.spoken.at(-1), "Saved.");
  assert.equal(chat.asked.length, 1);
  assert.deepEqual(turns.map((turn) => [turn.where, turn.asked, turn.said !== null, turn.missing]), [["room", "Add milk to the shopping list.", true, null], ["room", "What's on the shopping list?", false, "outside"], ["room", "Why is the sky blue?", true, null]]);
  await chat.end();
});

test("with fault reports off in the hub, that's wrong goes to Claude as it always did and no turn is kept", { timeout: 5_000 }, async () => {
  const { turns, acts, desk } = faultsKept(false);
  const chat = modeChat({ modes: true, favourites: true, extra: { faults: desk } });
  await chat.say("That's wrong.");
  assert.deepEqual([acts, turns, chat.asked], [[], [], ["normal: That's wrong."]]);
  await chat.end();
});

test("in guest mode nothing is kept or sent, and that's wrong gets the usual line", { timeout: 5_000 }, async () => {
  const { turns, acts, desk } = faultsKept();
  const chat = modeChat({ modes: true, favourites: true, extra: { faults: desk } });
  await chat.say("Guest mode.");
  const before = turns.length;
  await chat.say("Why is the sky blue?");
  await chat.say("That's wrong.");
  assert.equal(chat.spoken.at(-1), notInGuestSay);
  assert.deepEqual([acts, turns.slice(before)], [[], []]);
  await chat.end();
});

test("once Claude has read words from outside, his later answers in that chat aren't kept either, until a new chat", { timeout: 5_000 }, async () => {
  const { turns, desk } = faultsKept();
  const chat = modeChat({ modes: true, extra: { faults: desk } });
  await chat.say("Why is the sky blue?");
  await chat.say("What's in my calendar?");
  await chat.say("Who was that one with again?");
  await chat.type("new");
  await chat.say("Why is grass green?");
  const claude = turns.filter((turn) => turn.asked?.endsWith("?"));
  assert.deepEqual(claude.map((turn) => [turn.said === null, turn.missing]), [[false, null], [true, "outside"], [true, "outside"], [false, null]]);
  await chat.end();
  const resumed = faultsKept();
  const again = modeChat({ modes: true, extra: { faults: resumed.desk, startsOutside: true } });
  await again.say("Who was that one with again?");
  assert.deepEqual(resumed.turns.map((turn) => turn.missing), ["outside"], "a chat picked up again may hold them already");
  await again.end();
});

test("somebody else's words aren't kept when he can tell voices apart, and only Phil can save a report", { timeout: 5_000 }, async () => {
  const { turns, acts, desk } = faultsKept();
  const chat = modeChat({ modes: true, lists: true, voices: "answer", extra: { faults: desk } });
  await chat.say("Add milk to the shopping list.", { owner: false, score: 0.1 } as unknown as EarsVoice);
  await chat.say("Why is the sky blue?", { owner: false, score: 0.1 } as unknown as EarsVoice);
  await chat.say("That's wrong, the map's stuck.", { owner: false, score: 0.1 } as unknown as EarsVoice);
  assert.deepEqual([turns, acts, chat.spoken.at(-1)], [[], [], faultNotYoursSay]);
  await chat.end();
});
