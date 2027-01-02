import { createHash } from "node:crypto";
import type { AgentSession, AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import type { SpeechReport } from "./speech-queue.js";
import { createBuildWalk } from "./build-walk.js";
import { createFaultDesk } from "./fault.js";
import { onBuildWord } from "./build-list.js";
import { benchWordIn } from "./benchcam-words.js";
import type { Bench, BenchEvent, BenchTake } from "./benchcam.js";
import { forgetBuiltPage } from "./built-words.js";
import type { CantDo } from "./cant-do.js";
import { runChat, type ChatDeps } from "./chat.js";
import { keepShowingPage } from "./claude-page-words.js";
import { putBackThrough } from "./changes-told.js";
import { closeWallPage, findPhone, movePage, openWallPage, phoneFound, projectorPower, readWallPages, saveVoiceNote, serverCheck, trainTimes, wallBack, wallPageNow, type WallPageWords } from "./code-words.js";
import { conversation } from "./conversation.js";
import { createDayOff } from "./day-off.js";
import { onDesignWord } from "./design-words.js";
import { exampleTitles } from "./known-parts.js";
import { dogCodeWords } from "./dog-log.js";
import { createHimself, himselfHub } from "./drive-himself.js";
import { createManner } from "./drive-himself-manner.js";
import { onDriveWord } from "./drive-words.js";
import { onDroneWord } from "./drone-words.js";
import type { EarsVoice } from "./ears-client.js";
import { emailOnPhoneSay, onEmailWord } from "./email-words.js";
import { onFavouriteWord } from "./favourite-words.js";
import { hubApiUrl } from "./hub-tools.js";
import { lightAction } from "./light-words.js";
import { listsWords } from "./lists.js";
import { hubLockdownAsk, onLockdownWord } from "./lockdown.js";
import { noNumbers } from "./look-up.js";
import { createLooking } from "./looking.js";
import { onModelWord } from "./model-words.js";
import { hubModes, type Mode, type ModeEvent } from "./modes.js";
import { hubMorning, type MorningEvent } from "./morning.js";
import { setOfficeDay } from "./office-days.js";
import { pageReviewWords } from "./page-review.js";
import { pageModeEndIn, pageModeStartIn, type PageMode } from "./page-mode.js";
import { createLoosely } from "./loose.js";
import type { Loosely } from "./loose-type.js";
import { createStopMoving, stopRoutes } from "./stopping.js";
import { idsOf, isSetPhrase } from "./phrase-ways.js";
import { onRenderWord } from "./render-words.js";
import { onPieceWord } from "./piece-words.js";
import { pinWords } from "./pin-words.js";
import { onPrintWord } from "./print-list.js";
import { onThingSize } from "./size-book.js";
import { onPrinterWord } from "./printer-words.js";
import type { PhoneEvent, PhoneRequest } from "./phone.js";
import { hubReminders, type DueReminder, type ReminderEvent } from "./reminders.js";
import { researchWordIn } from "./research-words.js";
import { createStartWords } from "./routine-starts.js";
import type { Routine } from "./routines.js";
import { createSaidWords } from "./said-words.js";
import { sceneAction } from "./scene-words.js";
import { quizQuestions } from "./quiz-questions.js";
import { controlSlideshow, startSlideshow } from "./show-words.js";
import type { SnoozeEvent, Snoozes } from "./snooze.js";
import type { Sent } from "./talk.js";
import { thatTracker } from "./that.js";
import { tvAction } from "./tv-words.js";
import { voiceMoreActions } from "./voice-more.js";
import type { Volumes } from "./volumes.js";
import type { WakeEvent } from "./wake.js";
import { wakeLightAsk } from "./wake-light-words.js";

export type HubAsk = { method: string; path: string; body: unknown };
export type Turn = { asks: HubAsk[]; said: string[]; claude: string[]; notes: string; follow: boolean };
export type Trouble = "none" | "error" | "silent" | "off";

export const token = "p".repeat(40);
export const phil: EarsVoice = { owner: true, who: null, score: 0.9 };
export const startsAt = "2026-12-15T18:00:00Z";

const looselies = new WeakMap<readonly WallPageWords[], Loosely>();

function looselyFor(pages: readonly WallPageWords[]): Loosely {
  const loosely = looselies.get(pages) ?? createLoosely({ pages: () => pages, ids: idsOf });
  looselies.set(pages, loosely);
  return loosely;
}

const over = Promise.resolve();
const kept = { id: "kepta", title: "Holiday", say: ["show me the holiday page"], private: false, listed: false };

export function standInPages(pages: readonly unknown[]): WallPageWords[] {
  const read = readWallPages({ pages: [...pages, kept], claudePages: true });
  if (read === null) throw new Error("the hub's pages couldn't be read");
  return read;
}

export const lookingOnly = /^GET \/(?:wall\/(?:looking|pages|sets)|mode|spotify\/playing|wand\/state|routines)\b/;

function queue<T>(): { items: AsyncIterable<T>; push(item: T): void; close(): void; idle(): boolean } {
  const waiting: T[] = [];
  let over = false;
  let asking: (() => void) | null = null;
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (asking = resolve));
      asking = null;
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  const wake = () => asking?.();
  return { items: read(), push: (item) => (waiting.push(item), wake()), close: () => ((over = true), wake()), idle: () => waiting.length === 0 && asking !== null };
}

export type House = {
  say(text: string, how?: { voice?: EarsVoice; follow?: true }): Promise<Turn>;
  phone(text: string, answer?: "yes" | "no"): Promise<Turn>;
  remind(text?: string): Promise<Turn>;
  wakeUp(): Promise<Turn>;
  mode(mode: Mode): Promise<Turn>;
  bench(say: string): Promise<Turn>;
  alert(say: string): Promise<Turn>;
  pageModeOn(on: boolean): void;
  trouble(kind: Trouble): void;
  later(ms: number): void;
  alone<Got>(work: () => Promise<Got>): Promise<Got>;
  hub: StandInHub;
  end(): Promise<void>;
};

export type StandInHub = { page: { id: string; tab: string | null } | null; pinned: string | null; show: boolean; ringing: boolean; playing: boolean; volume: number; mode: Mode; lights: Record<string, string>; lists: Record<string, string[]>; prints: { id: string; text: string; done: string | null; model: { id: string } }[]; asked: string[]; walk: number | null; driving: boolean; doorMoving: boolean; skipped: boolean };

const idOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 8);
const json = (body: unknown, status = 200) => ({ status, json: async () => body }) as unknown as Response;

function designSaid(request: string): Record<string, unknown> {
  if (/^(?:make|give|add|change|alter) (?:it|the design|the model|the part)\b/.test(request)) return { did: "changed", says: "It's changed.", shown: null };
  if (/\bstand\b/.test(request) && !/\d/.test(request)) return { did: "asks", says: "How thick is your phone in its case?" };
  if (/\b(?:spacer|hook|clip|stand|box)s?\b|\d|^(?:it's |just guess|guess the rest)|^(?:\w+ ){0,4}(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|teen|twenty)\b/.test(request)) return { did: "made", says: "It's made.", shown: null };
  return { did: "unknown", claude: true };
}

export type HouseOptions = { pages: readonly WallPageWords[]; loosely?: boolean; claude?: (question: string) => string | null | Promise<string | null>; changed?: Partial<ChatDeps> };

export async function openHouse(options: HouseOptions): Promise<House> {
  let now = Date.parse(startsAt);
  const clock = () => new Date(now);
  let turn: Turn = { asks: [], said: [], claude: [], notes: "", follow: false };
  let trouble: Trouble = "none";
  const hub: StandInHub = { page: null, pinned: null, show: false, ringing: false, playing: true, volume: 40, mode: "normal", lights: {}, lists: { shopping: ["bread", "washing powder", "milk"], diy: ["paint", "screws"], camping: ["tent pegs"] }, prints: [{ id: "aaaa0001", text: "a hook for the hallway", done: null, model: { id: "hook-one" } }, { id: "aaaa0002", text: "a cable clip", done: null, model: { id: "clip-one" } }], asked: [], walk: null, driving: false, doorMoving: false, skipped: false };
  const routines = () => [
    { id: "a1a1a1a1", name: "film night", steps: ["lights off"], next: hub.skipped ? { day: "2026-12-16", at: "20:00", when: "tomorrow" } : { day: "2026-12-15", at: "20:00", when: "today" }, skipped: hub.skipped ? [{ day: "2026-12-15", at: "20:00", when: "today" }] : [] },
    { id: "b2b2b2b2", name: "tidy up", steps: ["lights on"], next: { day: "2026-12-16", at: "18:30", when: "tomorrow" }, skipped: [] },
    { id: "c3c3c3c3", name: "I'm heading out", steps: ["keep the trains up"], next: null, skipped: [] },
  ];
  const showView = () => ({ name: "network", count: 4, gapSeconds: 20, page: { title: "Network" } });
  const answer = (method: string, path: string, body: Record<string, unknown>): Response => {
    const at = `${method} ${path}`;
    if (at === "GET /mode") return json({ mode: hub.mode, until: null, by: "hub" });
    if (at === "POST /mode") return (hub.mode = body.mode as Mode), json({ mode: body.mode, until: body.until ?? null, by: body.by });
    if (at === "POST /reminders") return json({ id: "0a0a0a0a0a0a0a0a" }, 201);
    if (path.startsWith("/reminders/")) return json({ ok: true });
    if (path.startsWith("/morning/off")) return json({ day: body.when === "today" ? "2026-12-15" : "2026-12-16", changed: true });
    if (at === "GET /morning") return json({ phase: "waiting", day: "2026-12-16", at: "06:45", speakSlot: null, dayOff: false, offTomorrow: false });
    if (path.startsWith("/morning/")) return json({ phase: path.endsWith("up") ? "up" : "snoozed", day: "2026-12-16", at: "06:45", speakSlot: null });
    if (at === "GET /office-days") return json({ today: { day: "2026-12-15", office: true }, tomorrow: { day: "2026-12-16", office: true } });
    if (at === "POST /office-days/one-off") return json({ day: { day: body.when === "today" ? "2026-12-15" : "2026-12-16" }, changed: true });
    if (at === "GET /lights") return json({ lights: [{ name: "ceiling light" }, { name: "desk lamp" }, { name: "led strip" }] });
    if (at === "GET /scenes") return json({ scenes: ["gaming", "film", "bed", "reading"].map((name) => ({ name })) });
    if (at === "GET /projector/tvs") return json({ tvs: [{ name: "projector" }, { name: "bedroom" }, { name: "spare room" }] });
    if (at === "POST /lights/set") {
      const target = String(body.target);
      if (!/^(?:lights?|room lights?|lamps?|desk lamp|ceiling lights?|(?:led |light )?strips?|leds?)$/.test(target)) return json({ error: "There's no light or group of lights called that" }, 404);
      hub.lights[target] = JSON.stringify({ ...body, target: undefined });
      return json({ changed: ["ceiling"], silent: [] });
    }
    if (/^POST \/scenes\/[^/]+\/set$/.test(at)) return /\/(?:gaming|film|bed|reading)\//.test(path) ? json({ said: `The room's set for ${path.split("/")[2]}.` }) : json({ error: "There's no scene called that" }, 404);
    if (at === "GET /wake-light") return json({ on: true, wake: { from: "06:15", when: "tomorrow" }, wind: { from: "22:30", when: "today" } });
    if (/^\/projector\/tvs\/(?!projector\/|bedroom\/|spare-room\/)/.test(path)) return json({ error: "There's no TV with that name in PROJECTOR_TVS" }, 404);
    if (path.startsWith("/projector")) return json(path.endsWith("/open") ? { opened: true } : { on: body.on });
    if (at === "GET /wall/looking") return json({ page: hub.page === null ? null : { id: hub.page.id, title: hub.page.id }, guest: false });
    if (at === "POST /wall/page") return (hub.page = { id: String(body.page), tab: null }), (hub.show = false), json({ page: body.page, seconds: body.seconds ?? 120 });
    if (at === "POST /wall/page/back") return (hub.page = null), (hub.show = false), json({ page: null });
    if (at === "POST /wall/page/move") return json({ title: "The next one" });
    if (at === "POST /wall/pin") return hub.page === null && body.page === undefined && body.how !== "leave" ? json({ error: "Nothing is open" }, 409) : ((hub.pinned = String(body.page ?? hub.page?.id ?? "train")), json({ pin: { how: body.how, leave: "nudge" } }));
    if (at === "POST /wall/pin/off") return hub.pinned === null ? json({ error: "Nothing is kept" }, 409) : ((hub.pinned = null), json({}));
    if (at === "POST /wall/pin/pace") return hub.show ? json({ show: { ...showView(), ...(body.gapSeconds === undefined ? {} : { gapSeconds: body.gapSeconds }) } }) : json({ error: "No show" }, 409);
    if (at === "GET /wall/sets") return json({ show: hub.show ? showView() : null });
    if (at === "POST /wall/show") return (hub.show = true), json({ show: showView() });
    if (at === "POST /wall/show/control") return hub.show ? (body.do === "stop" ? ((hub.show = false), json({ ended: true })) : json({ show: showView() })) : json({ error: "No show" }, 409);
    if (at === "GET /wall/favourites") return json({ favourites: [{ id: "weather", title: "Weather" }] });
    if (at === "POST /wall/favourites") return hub.page === null ? json({ error: "No page is open" }, 409) : json({ title: "Weather", on: body.on, changed: true });
    if (path.startsWith("/pieces/")) return json({ say: "First, the base.", open: { key: 1 } }, 201);
    if (path.startsWith("/phone/inbox")) return json({ id: "0a0b0c0d" }, 201);
    if (/^\/page-review\//.test(path)) return json({ page: { id: "weather", title: "Weather" }, title: "Weather", left: 3, state: body.state ?? null });
    if (path.startsWith("/wand")) return json({ page: "weather", title: "Weather" });
    if (at === "GET /spotify/playing") return json({ playing: hub.playing, device: { volumePercent: hub.volume } });
    if (path === "/spotify/volume") return (hub.volume = Number(body.percent)), json({}, 200);
    if (path.startsWith("/spotify/")) return (hub.playing = path.endsWith("pause") ? false : path.endsWith("play") ? true : hub.playing), json({}, 200);
    if (at === "POST /phone/find") return (hub.ringing = true), json({ sent: true, seconds: 30, ringSeconds: 30 });
    if (at === "POST /phone/found") return hub.ringing ? ((hub.ringing = false), json({ stopped: true, cleared: true })) : json({ stopped: false });
    if (at === "GET /trains") return json({ from: "Fernbridge", to: "Oakley", departures: [{ due: "18:12", expected: "On time", platform: "2", cancelled: false, reason: null }], buses: 0, messages: [] });
    if (at === "GET /system/doctor") return json({ summary: "The server is fine.", checks: [] });
    if (at === "POST /memory/inbox") return json({ saved: "note.md" }, 201);
    if (at === "GET /dogs") return json({ day: "2026-12-15", fed: { last: "2026-12-15T07:30:00Z", by: "voice", today: 1 }, walked: { last: "2026-12-15T12:30:00Z", by: "voice", today: 1 } });
    if (at === "POST /dogs") return json({ id: "d0", what: body.what, at: clock().toISOString(), added: true }, 201);
    const list = /^\/lists\/([^/]+)(\/items(?:\/([^/]+))?)?$/.exec(path);
    if (at === "GET /lists") return json({ lists: Object.entries(hub.lists).map(([name, items]) => ({ name, items: items.map((text) => ({ id: idOf(text), text })) })) });
    if (list !== null && method === "POST") return hub.lists[list[1]]?.push(String(body.text)), json({ item: { id: idOf(String(body.text)), text: body.text } }, 201);
    if (list !== null) return (hub.lists[list[1]] = list[3] === undefined ? [] : (hub.lists[list[1]] ?? []).filter((text) => idOf(text) !== list[3])), json({ cleared: 3 });
    if (at === "POST /parts/sizes/say") return json(/battery box|phone|case|mug|tin/i.test(String(body.request)) ? { did: "saved", says: "Saved.", size: null, sizes: [] } : { did: "unknown", sizes: [] });
    if (at === "GET /print-list") return json({ items: hub.prints });
    if (at === "POST /print-list") return json({ id: "aaaa0009", text: body.text }, 201);
    if (path.startsWith("/print-list/")) return json({ ok: true });
    if (at === "POST /faults") return json({ id: "0a1b2c3d", at: clock().toISOString() }, 201);
    if (at === "GET /roadmap") return json({ next: { title: "the lamp" }, patches: { seenAt: "2026-12-15T09:00:00Z", waiting: [], went: [{ name: "a-batch", others: 0, first: 890, last: 897, at: "2026-12-14T09:00:00Z" }], trouble: null, asked: [{ words: "a light for the desk" }] } });
    if (at === "POST /roadmap/asked") return json({ added: true }, 201);
    if (at === "DELETE /roadmap/asked/last") return json({ removed: { words: "a light for the desk" } });
    if (at === "GET /printer") return json({ live: true, upkeep: { due: [], soon: ["Clean the plate"] }, printer: { state: "printing", name: "hook", percent: 40, layer: 20, layers: 50, minutesLeft: 60, doneAt: "2026-12-15T19:00:00Z" } });
    if (at === "POST /printer/light") return json({ sent: true });
    if (at === "GET /drive") return json({ on: hub.driving, robot: { pretend: false, ageMs: 100 } });
    if (at === "POST /drive/start") return (hub.driving = true), json({ on: true });
    if (at === "POST /drive/stop") return (hub.driving = false), json({ on: false });
    if (at === "POST /drone/say") return json({ reply: "ok" });
    if (at === "POST /drive/himself/go") return json({ error: "There's something close in front, so I've stayed where I am.", why: "close" }, 409);
    if (at === "POST /door/stop") return hub.doorMoving ? ((hub.doorMoving = false), json({ state: "stopped" })) : json({ error: "The door isn't moving" }, 409);
    if (at === "POST /design/say") return json(designSaid(String(body.request)));
    if (path.startsWith("/design/")) return json({ id: "0123456789abcdef", state: "working", words: "Designing that now." }, 202);
    if (at === "POST /bench/look") return hub.page?.id === "bench" ? json({ ok: true, step: body.step }) : json({ error: "The workbench isn't open" }, 409);
    if (at === "GET /bench") return json({ error: "A model is on the workbench" }, 403);
    if (at === "POST /renders") return json({ job: { id: "aaaa000b" } }, 202);
    if (at === "DELETE /renders/job") return json({ stopped: true });
    if (path.startsWith("/model-library")) return json({ ok: true, name: "octopus" });
    if (path.startsWith("/guides/lesson-")) return json({ title: "Breadboards", steps: [{ say: "one" }, { say: "two" }, { say: "three" }, { say: "four" }, { say: "five" }, { say: "six" }] });
    if (at === "POST /guides/open") return (hub.walk = 1), json({ say: "First, put the board down.", open: { key: 1, guide: "room" } }, 201);
    if (at === "DELETE /guides/open") return hub.walk === null ? json({ error: "Nothing is open" }, 404) : ((hub.walk = null), json({ say: "Closed." }));
    if (path.startsWith("/guides/open/")) return hub.walk === null ? json({ error: "Nothing is open" }, 404) : json({ say: "The next one.", open: { key: 2, guide: "room" } });
    if (path.startsWith("/routines")) return method === "GET" ? json({ routines: routines() }) : ((hub.skipped = method === "POST"), json({ ok: true, id: "a1a1a1a1" }));
    if (path === "/email/aloud") return json({ count: 0, lines: [] });
    if (path === "/email/question") return json({ say: "It's order 1234." });
    if (path === "/email/reply") return json({ say: emailOnPhoneSay });
    if (path.startsWith("/lockdown")) return json({ locked: method === "POST" });
    if (at === "GET /teach/latest") return json({ error: "nothing" }, 404);
    return json({ ok: true });
  };
  const real = globalThis.fetch;
  const hubFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(hubApiUrl)) throw new Error("only the stand-in hub is there");
    const path = url.slice(hubApiUrl.length);
    const method = init?.method ?? "GET";
    const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (!((path === stopRoutes.robot && !hub.driving) || (path === stopRoutes.door && !hub.doorMoving))) turn.asks.push({ method, path, body });
    if (trouble === "silent") throw new TypeError("fetch failed");
    if (trouble === "error") return json({ error: "Something went wrong" }, 500);
    if (trouble === "off") return json({ error: "That is switched off" }, 404);
    return answer(method, path, (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>);
  }) as typeof fetch;
  globalThis.fetch = hubFetch;

  const lines = queue<string>();
  const wake = queue<WakeEvent>();
  const phoneEvents = queue<PhoneEvent>();
  const reminderEvents = queue<ReminderEvent>();
  const morningEvents = queue<MorningEvent>();
  const modeEvents = queue<ModeEvent>();
  const benchEvents = queue<BenchEvent>();
  const snoozeEvents = queue<SnoozeEvent>();
  let due: DueReminder[] = [];
  let waiting: PhoneRequest | null = null;
  let phoneAnswer: "yes" | "no" = "yes";
  let pageMaking = false;
  let benchLines: BenchTake[] = [];
  let benchOpen = false;
  let alert: Parameters<Snoozes["remember"]>[0] | null = null;
  let prompted = 0;
  const did = (path: string, body: unknown) => void turn.asks.push({ method: "HERE", path, body });
  const session: AgentSession = {
    async ask(question: string, listener: AnswerListener = {}) {
      turn.claude.push(question);
      const text = (await options.claude?.(question)) ?? "Right you are, sir.";
      listener.text?.(text);
      return { text, firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close: () => {},
  };
  const speak = (): AnswerSpeech => {
    const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
    return { text: (text: string) => void turn.said.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => void (report.stopped = true), finish: () => false, done: () => over, report: () => report };
  };
  const pages = () => options.pages;
  const signal = new AbortController().signal;
  const walk = createBuildWalk(token, { now: () => now });
  const starts = createStartWords(token, { list: () => routines() as Routine[], refresh: async () => {} }, { now: clock });
  const bench: Bench = {
    events: benchEvents.items,
    wordIn: benchWordIn,
    open: () => benchOpen,
    listens: () => undefined,
    heard: () => {},
    waiting: () => (benchLines.length === 0 ? null : { urgent: false, moved: false }),
    take: () => benchLines.shift() ?? null,
    saying: () => {},
    told: () => undefined,
    onDanger: () => {},
    drop: () => {},
    takes: () => benchOpen,
    acts: () => true,
    act: async (word) => (benchOpen ? (did("bench", word), { say: "Looking at it now." }) : null),
    walked: () => {},
    asked: () => {},
    note: async () => null,
  };
  const pageMode: PageMode = {
    listenSeconds: 20,
    active: () => pageMaking,
    startIn: pageModeStartIn,
    endIn: pageModeEndIn,
    start: async (topic) => ((pageMaking = true), did("page mode start", topic), { say: "Tell me what goes on it.", listen: false }),
    heard: async (text) => {
      const word = pageModeEndIn(text);
      if (word !== null) pageMaking = false;
      did(word === null ? "page mode heard" : `page mode ${word}`, word === null ? text : null);
      return { say: "Right.", listen: false };
    },
    silence: () => ({ say: null, listen: false }),
    listen: () => {},
    stop: (why) => ((pageMaking = false), did(`page mode stop ${why}`, null), { say: "That's page-making mode over.", listen: false }),
    close: () => {},
  };
  const cantDos: CantDo[] = [];
  let volumes: Volumes | null = null;
  const saidWords = await createSaidWords({ load: async () => [], save: async (words) => did("said words", words) });
  const deps: ChatDeps = {
    lines: lines.items,
    session,
    write: (text) => void (turn.notes += text),
    prompt: () => void prompted++,
    questionTimeoutMs: 5_000,
    speak,
    wake: wake.items,
    clock,
    stopWords: true,
    ...(options.loosely === false ? {} : { stopMoving: createStopMoving(token) }),
    carefulHearing: true,
    aloud: true,
    talk: { check: async () => "", start: async () => ({ ok: true, id: 1 }), send: async (): Promise<Sent> => ({ ok: false, why: "unused" }), drop: async () => null },
    followUp: { seconds: 5, ask: () => void (turn.follow = true), gapMs: 0 },
    confirm: async () => "yes",
    voices: { other: "name" },
    codeWords: { note: (text, one) => saveVoiceNote(text, token, one), phone: (one) => findPhone(token, one), found: (one) => phoneFound(token, one), trains: (one) => trainTimes(token, one), server: (one) => serverCheck(token, one), projector: (want, one) => projectorPower(token, want, one), ...dogCodeWords(true, token), explain: { start: async () => (did("explain", null), { say: "Claude's having a look at it now." }), wait: async () => ({ say: "Nothing's wrong." }) } },
    projectorWords: true,
    dogWords: true,
    pageWords: pages,
    wallWords: { page: (id, one, by) => openWallPage(token, id, one, undefined, by), back: (one) => wallBack(token, one), tab: (move, one) => movePage(token, move, one), now: (one) => wallPageNow(token, one), close: (id, one) => closeWallPage(token, id, one), move: (move, one) => movePage(token, move, one), pointed: async () => (did("pointed", null), { say: "It's on the wall." }), keep: (one) => keepShowingPage(token, pages(), one), forget: (id, one) => forgetBuiltPage(token, id, one), show: (word, one) => startSlideshow(token, word, one), control: (what, one) => controlSlideshow(token, what, one) },
    voiceMore: { options: () => ({ pages: pages(), music: true }), actions: voiceMoreActions(token, true) },
    officeDays: (word, one) => setOfficeDay(token, word, one, undefined, clock()),
    dayOff: createDayOff(token, undefined, undefined, clock),
    faults: { ...createFaultDesk({ token, on: () => false, note: () => {} }), on: () => true },
    buildList: (word, one) => onBuildWord(token, word, one),
    favouritePages: (word, one) => onFavouriteWord(token, word, one),
    printList: (word, one) => onPrintWord(token, word, one),
    thingSizes: (word, one) => onThingSize(token, word, one),
    modelPage: (word, one) => onModelWord(token, word, one),
    pieces: (word, one) => onPieceWord(token, word, one),
    renders: (word, one) => onRenderWord(token, word, one),
    buildWalk: walk,
    bench,
    printer: (word, one) => onPrinterWord(token, word, one, clock()),
    drive: (word, one) => onDriveWord(token, word, one),
    drone: (word, one) => onDroneWord(token, word, one),
    himselfWords: true,
    himself: (room) => createHimself({ ...room, hub: himselfHub(token), think: () => Promise.reject(new Error("unused")), manner: createManner({ random: () => 0 }), turnOn: (one) => onDriveWord(token, { kind: "on" }, one), note: (line) => void (turn.notes += `  (${line})\n`), now: () => now, signal }),
    design: (word, one) => onDesignWord(token, word, one),
    partTitles: () => exampleTitles,
    lockdown: onLockdownWord(hubLockdownAsk(token)),
    lockdownYes: { needed: async () => true, ms: 60_000 },
    tvs: (word, one) => tvAction(token, word, one),
    lights: (word, one) => lightAction(token, word, one),
    scenes: (word, one) => sceneAction(token, word, one),
    wakeLight: (one) => wakeLightAsk(token, one),
    pins: pinWords(token, pages, true),
    research: { wordIn: researchWordIn, act: async () => (did("findings", null), { say: "It's still going." }) },
    email: (word, one) => onEmailWord(token, word, one),
    lists: listsWords({ token, now: () => now }),
    that: thatTracker({ token, now: () => now }),
    pageReview: pageReviewWords({ token }),
    looking: createLooking(token),
    routines: { list: () => routines() as Routine[] },
    starts: { words: starts, news: { events: queue<never>().items, due: () => null, waits: () => false, begin: async () => ({ refused: "unused" }) } },
    setPhrase: (said) => isSetPhrase(said),
    ...(options.loosely === false ? {} : { loosely: looselyFor(options.pages) }),
    missed: { hubTools: true },
    day: { gather: async () => [] },
    putBack: putBackThrough(token),
    whatsNew: { things: [], unseen: () => Array.from({ length: 5 }, (_, n) => ({ day: "2026-12-14", needs: null, text: `I can do thing ${n + 1}.` })), markSeen: async () => did("news seen", null) },
    phrases: () => "Here are a few.",
    cantDo: { add: async (one) => void cantDos.push(one), all: async () => cantDos, clear: async () => did("can't-do cleared", null) },
    sayAgain: true,
    why: true,
    journal: true,
    volumes: { usual: 50, store: { load: async () => volumes ?? { answers: null, alarm: null, reminders: null, quiet: false } as unknown as Volumes, save: async (one) => ((volumes = one), did("volumes", one)) }, set: async () => {} },
    saidWords,
    conversation: conversation(),
    pageMode,
    web: { helper: async (question) => (did("web", question), { answer: "Quite tall.", error: null, numbers: noNumbers, found: [], opened: [], refused: [] }), now: () => now },
    questions: { exists: async () => true, file: async () => (did("answers filed", null), { filed: true } as never) },
    teach: { latest: async () => (did("teach", null), { say: "There's no patch to teach yet." }), file: async () => ({ filed: true } as never) },
    quiz: { pick: (part) => (did("quiz", part), quizQuestions.slice(0, 2)), mark: async () => ({ mark: "right", say: "Right." }) },
    modes: { hub: hubModes(token), events: modeEvents.items },
    when: async (said) => (did("when", said), new Date(now + 3_600_000)),
    guest: { open: async () => (did("guest", null), { session, notes: [] }) as never },
    wakeWhy: { facts: async () => null, mark: async () => (did("not me", null), "marked" as const) },
    reminders: { news: { events: reminderEvents.items, take: () => due.splice(0) }, hub: hubReminders(token) },
    morning: { news: { events: morningEvents.items }, hub: hubMorning(token), loud: async () => {}, sound: async () => {}, train: async () => null, volume: 50 },
    snooze: { remember: (one) => (alert = one), last: (at) => (alert !== null && at - alert.ms <= 300_000 ? alert : null), forget: () => (alert = null), later: (_one, minutes) => (did("say later", minutes), now + minutes * 60_000), take: () => [], waiting: () => 0, events: snoozeEvents.items },
    phoneWords: true,
    phone: { mode: async () => "normal", news: { events: phoneEvents.items, take: () => { const one = waiting; waiting = null; return one; }, peek: () => waiting } as never, desk: { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async (_id: string, text: string) => void turn.said.push(text), failed: async (_id: string, text: string) => void turn.said.push(text), ask: async (_id: string, question: string) => did("phone asks", question), answer: async () => phoneAnswer, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} } as never, hear: async () => "", voice: null, askPollMs: 0, wait: async () => {} } as never,
    ...options.changed,
  };
  const running = runChat(deps);
  let ids = 0;
  const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
  const quietNow = async (done: () => boolean) => {
    for (let round = 0, still = 0; round < 4_000 && still < 3; round++) {
      await tick();
      still = done() ? still + 1 : 0;
    }
  };
  const taken = async (work: () => void | Promise<void>): Promise<Turn> => {
    turn = { asks: [], said: [], claude: [], notes: "", follow: false };
    await work();
    return turn;
  };
  await quietNow(() => wake.idle());
  return {
    hub,
    say: async (text, how = {}) => {
      if (how.follow === true) await quietNow(() => turn.follow);
      return taken(async () => {
        const id = ++ids;
        wake.push({ kind: "wake", id, ...(how.follow === true ? { follow: true as const } : {}) });
        await quietNow(() => wake.idle());
        wake.push({ kind: "done", id, answer: { status: 200, state: "idle", reason: null, error: null, seconds: null, last: { seconds: 3, reason: "quiet", text, textProblem: null, voice: how.voice ?? phil } }, textMs: 1 } as WakeEvent);
        await quietNow(() => wake.idle());
      });
    },
    phone: (text, answered = "yes") =>
      taken(async () => {
        phoneAnswer = answered;
        waiting = { id: "00000000000000a1", audio: new Uint8Array(0), typed: text } as PhoneRequest;
        phoneEvents.push({ kind: "phone" } as PhoneEvent);
        await quietNow(() => phoneEvents.idle() && waiting === null);
      }),
    remind: (text = "Take the bins out") =>
      taken(async () => {
        due = [{ id: "00000000000000b1", text, at: startsAt, late: false, urgent: false }];
        reminderEvents.push({ kind: "reminders" });
        await quietNow(() => reminderEvents.idle());
      }),
    wakeUp: () =>
      taken(async () => {
        morningEvents.push({ kind: "morning", view: { phase: "speaking", day: "2026-12-16", at: "06:45", speakSlot: 0 } });
        await quietNow(() => morningEvents.idle());
      }),
    mode: (mode) =>
      taken(async () => {
        hub.mode = mode;
        modeEvents.push({ kind: "mode", state: { mode, until: null, by: "phone" } });
        await quietNow(() => modeEvents.idle());
      }),
    bench: (say) =>
      taken(async () => {
        benchOpen = true;
        benchLines = [{ say, urgent: false, listen: false, step: true }];
        benchEvents.push({ kind: "bench" });
        await quietNow(() => benchEvents.idle());
      }),
    alert: (say) =>
      taken(async () => {
        alert = { say, outside: false, why: "a train changed", ms: now };
        await quietNow(() => wake.idle());
      }),
    pageModeOn: (on) => void (pageMaking = on),
    trouble: (kind) => void (trouble = kind),
    later: (ms) => void (now += ms),
    async alone(work) {
      const before = globalThis.fetch;
      globalThis.fetch = hubFetch;
      try {
        return await work();
      } finally {
        globalThis.fetch = before;
      }
    },
    async end() {
      for (const one of [lines, wake, phoneEvents, reminderEvents, morningEvents, modeEvents, benchEvents, snoozeEvents]) one.close();
      await running;
      globalThis.fetch = real;
      void signal;
    },
  };
}
