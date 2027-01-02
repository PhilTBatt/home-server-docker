import { emailGoneIn, emailWordIn, type EmailWord } from "./email-words.js";
import { misheardIn, misheardWords } from "./hearing.js";
import { notMeWords, wakeHeardWords, wakeWhatWords, wakeWordIn, type WakeWord } from "./wake-why.js";
import { backWords, bareTabIn, nextTabWords, previousTabWords, upLevelWords, codeWordIn, dateWords, explainWords, foundWords, keepWords, neverMindWords, phoneFoundIn, phoneWords, pointedWords, projectorOffWords, projectorOnWords, questionWords, serverWords, timeWords, trainWords, type CodeWord, type WallPageList } from "./code-words.js";
import { goOnWords, nextWords, pauseWords, previousWords, stayWords, stopWords as showStopWords, type ShowControl } from "./show-words.js";
import { fasterWords, letGoWords, loopWords, pinWordIn, slowerWords, type PinWord } from "./pin-words.js";
import { canSeeWords, cantSeeWords, screenWordIn, type ScreenWord } from "./screen.js";
import { tvWordIn, type TvWord } from "./tv-words.js";
import { lightWordIn, type LightWord } from "./light-words.js";
import { wakeLightWordIn } from "./wake-light-words.js";
import { sceneWordIn, type SceneWord } from "./scene-words.js";
import { findingsWords, researchWordIn, type ResearchWord } from "./research-words.js";
import { correctWordWays, forgetWordWays, saidWordIn, teachWordWays, type SaidHeard } from "./say-it.js";
import { louderWords, quieterWords, quietOffWords, quietOnWords, tellWords, volumeWordIn, type VolumeWord } from "./volumes.js";
import { away, awake, back, bedtime, coding, gaming, guestOff, guestOn, modeWordIn, normal, type Mode, type ModeWord } from "./modes.js";
import { faultSays, faultWordIn } from "./fault.js";
import { buildNextWords, buildWordIn, offWords, waitingWords, wentWords } from "./build-list.js";
import { favouriteAddWords, favouriteReadWords, favouriteRemoveWords, favouriteWordIn, type FavouriteWord } from "./favourite-words.js";
import { printWordIn, type PrintWord } from "./print-list.js";
import { thingSizeWordIn, type ThingSizeWord } from "./size-book.js";
import { modelStepWords, modelWordIn, type ModelWord } from "./model-words.js";
import { benchWordIn, boardWords, carryOnWords, doneWords, droppedWords, partWords, pieceWords, pointWords, seeWords, stepWords, waitWords, whereWords, whyDeadWords, type BenchAsk, type BenchWord } from "./benchcam-words.js";
import { walkAgainWords, walkApartWords, walkBackWords, walkLaterWords, walkMineWords, walkNextWords, walkResumeWords, walkShowWords, walkStartWords, walkStepWords, walkStopWords, walkTogetherWords, walkWhereWords, walkWithoutWords, walkWordIn, type WalkWord } from "./build-walk.js";
import { lessonWords } from "./lesson-words.js";
import { renderFilmWords, renderPictureWords, renderStopWords, renderWordIn, type RenderWord } from "./render-words.js";
import { pieceNamedWords, pieceThisWords, pieceWordIn, type PieceWord } from "./piece-words.js";
import { lightOffWords, lightOnWords, needsWords, printerWordIn, statusWords, whatWords as printingWords, whenWords, type PrinterWord } from "./printer-words.js";
import { designWordIn, sizeAnswerIn, type DesignWord } from "./design-words.js";
import { exampleTitles, partWordIn } from "./known-parts.js";
import { cameraOffWords, driveOffWords, driveOnWords, driveWordIn, type DriveWord } from "./drive-words.js";
import { droneWordIn, droneWords, type DroneWord } from "./drone-words.js";
import { himselfWordIn, himselfWords } from "./drive-himself-words.js";
import { goingIn, officeWordIn, stayingHome } from "./office-days.js";
import { dayOffUndoWords, dayOffWordIn, dayOffWords, notGoingIn, workAnswerIn } from "./day-off.js";
import { alarmAnswerIn, alarmOffIn } from "./morning.js";
import { lookingIn, lookingWords } from "./looking.js";
import { routineExamples, routineIn } from "./routines.js";
import { dueRoutineWords, nextRoutineWords, notTodayWords, runAfterAllWords, skipNextWords, startWordIn, type StartWord } from "./routine-starts.js";
import { morningAnswerIn, snoozeWords, stopWords as morningStopWords, upWords, type MorningWord } from "./morning.js";
import { reminderAnswerIn, type ReminderAnswer } from "./reminders.js";
import { moreNewsIn, moreWords, words as whatsNewWords, whatsNewIn } from "./whats-new.js";
import { phrasesIn, phrasesWords } from "./phrase-words.js";
import { sayAgainIn, sayAgainWords, whyIn, whyWords } from "./chat.js";
import { correctionIn, journalWordIn, undoThatWords, whatWords, type JournalWord } from "./journal.js";
import { cantDoWordIn, clearWords, improveWords, listWords, type CantDoWord } from "./cant-do.js";
import { lockdownWordIn, lockWords, lockYesIn, lockYesWords, undoWords as lockUndoWords, type LockdownWord } from "./lockdown.js";
import { chainableKinds, chainParts, moreWordIn, musicWords, type MoreWord, type MusicMove } from "./voice-more.js";
import { teachIn, teachWords } from "./teach.js";
import { quizStartExamples, quizStopWords, quizWordIn, type QuizWord } from "./quiz.js";
import { missedIn, missedWords } from "./missed.js";
import { dayIn, dayWords } from "./day.js";
import { thatWordIn, type ThatWord } from "./that.js";
import { listWordIn, type ListWord } from "./lists.js";
import { reviewWordIn, reviewWords, type ReviewWord } from "./page-review.js";
import { snoozeWordIn } from "./snooze.js";
import { ringStopIn, stopWordIn, stopWords } from "./interrupt.js";
import { doorStopIn, doorStopWords } from "./stopping.js";
import { conversationEndWords, conversationStartWords, conversationWordIn, type ConversationWord } from "./conversation.js";
import { pageModeCancelWords, pageModeDoneWords, pageModeEndIn, pageModeStartIn, pageModeStartWords, type PageModeWord } from "./page-mode.js";
import { hubApiUrl } from "./hub-tools.js";
import { followedNames, hubSwitchOf, hubThere } from "./twins.js";

export type PhoneWay = "asks first" | "says why" | "as a question" | "to Claude";
export type TypedWay = "his code" | "to Claude";

export type Phrase = {
  id: string;
  matcher: MatcherName;
  kind: string;
  is?: Readonly<Record<string, unknown>>;
  does: string;
  says: readonly string[];
  parts?: string;
  phone: PhoneWay;
  typed: TypedWay;
  when?: string;
  switches: readonly string[];
  viaHub?: true;
  hub?: readonly string[];
};

export type PhraseView = { id: string; does: string; says: string[]; parts: string | null; room: boolean; phone: PhoneWay | null; typed: TypedWay; when: string | null; switches: string[]; hub: string[] };

type Caught = { kind: string } & Record<string, unknown>;
type Matcher = { run(said: string): Caught | null; kinds: Readonly<Record<string, boolean>> };

export const examplePages: WallPageList = Object.assign(
  [
    { id: "weather", title: "Weather", say: ["show me the weather"], private: false, tabs: [{ id: "tonight", title: "Tonight", say: ["tonight's weather"], private: false }, { id: "tomorrow", title: "Tomorrow", say: ["tomorrow's weather"], private: false }] },
    { id: "server", title: "Server", say: ["show me the server"], private: false, tabs: [{ id: "memory", title: "Memory", say: ["show me the memory"], private: true }] },
    { id: "built", title: "The page I made", say: ["show me the page you made"], private: false },
    { id: "kepta", title: "Tomorrow", say: ["show me the tomorrow page"], private: false },
  ],
  { claudePages: true as const },
);

const yes = (kind: string, found: boolean): Caught | null => (found ? { kind } : null);
const named = (word: string | null): Caught | null => (word === null ? null : { kind: word });
const codeWordOf = (said: string): CodeWord | null => codeWordIn(said, true, true, true, examplePages, true, true, true);
const modesTried: readonly Mode[] = ["normal", "bedtime"];

function chainable(part: string): boolean {
  const mode = modeWordIn(part, "normal", true);
  if (mode !== null) return mode.kind === "set mode" || mode.kind === "bedtime at" || mode.kind === "mode for" || mode.kind === "mode until";
  const word = codeWordOf(part);
  if (word !== null) return chainableKinds.includes(word.kind);
  return moreWordIn(part, { pages: examplePages, music: true }) !== null;
}

export const matchers = {
  lockYesIn: { run: (said) => yes("yes", lockYesIn(said)), kinds: { yes: true } },
  lockdownWordIn: { run: (said) => named(lockdownWordIn(said)), kinds: { lock: true, undo: true } satisfies Record<LockdownWord, boolean> },
  chainOf: { run: (said) => yes("chain", chainParts(said)?.every(chainable) === true), kinds: { chain: true } },
  answerToMorning: { run: (said) => named(morningAnswerIn(said)), kinds: { up: true, snooze: true, stop: true } satisfies Record<MorningWord, boolean> },
  answerToReminder: { run: (said) => reminderAnswerIn(said), kinds: { snooze: true, done: true, cancel: true, stop: true } satisfies Record<ReminderAnswer["kind"], boolean> },
  dayAnswerOf: { run: (said) => named(workAnswerIn(said)) ?? named(alarmAnswerIn(said)), kinds: { off: true, home: true, yes: true, no: true } },
  alarmOffIn: { run: (said) => yes("alarm off", alarmOffIn(said)), kinds: { "alarm off": true } },
  notGoingIn: { run: (said) => yes("not going", notGoingIn(said) !== null), kinds: { "not going": true } },
  phoneFoundIn: { run: (said) => yes("found", phoneFoundIn(said)), kinds: { found: true } },
  ringStopIn: { run: (said) => yes("stop ring", ringStopIn(said)), kinds: { "stop ring": true } },
  spokenModeWord: { run: (said) => modesTried.map((mode) => modeWordIn(said, mode, true)).find((word) => word !== null) ?? null, kinds: { "set mode": true, "guest on": true, "guest off": true, away: true, "bedtime at": true, "mode for": true, "mode until": true } satisfies Record<ModeWord["kind"], boolean> },
  officeWordIn: { run: (said) => { const word = officeWordIn(said); return word === null ? null : { kind: word.office ? "office" : "home", when: word.when }; }, kinds: { office: true, home: true } },
  faultWordOf: { run: (said) => faultWordIn(said), kinds: { fault: true } satisfies Record<NonNullable<ReturnType<typeof faultWordIn>>["kind"], boolean> },
  buildWordIn: { run: (said) => buildWordIn(said), kinds: { waiting: true, went: true, next: true, add: true, off: true } satisfies Record<NonNullable<ReturnType<typeof buildWordIn>>["kind"], boolean> },
  favouriteWordIn: { run: (said) => favouriteWordIn(said), kinds: { add: true, remove: true, read: true } satisfies Record<FavouriteWord["kind"], boolean> },
  printWordIn: { run: (said) => printWordIn(said), kinds: { add: true, read: true, remove: true, tick: true } satisfies Record<PrintWord["kind"], boolean> },
  thingSizeWordIn: { run: (said) => thingSizeWordIn(said), kinds: { save: true, ask: true } satisfies Record<ThingSizeWord["kind"], boolean> },
  pieceWordIn: { run: (said) => pieceWordIn(said), kinds: { this: true, named: true } satisfies Record<PieceWord["kind"], boolean> },
  modelWordIn: { run: (said) => modelWordIn(said), kinds: { step: true, show: true } satisfies Record<ModelWord["kind"], boolean> },
  renderWordIn: { run: (said) => renderWordIn(said), kinds: { picture: true, turn: true, stop: true } satisfies Record<RenderWord["kind"], boolean> },
  "bench.wordIn": { run: (said) => { const word = benchWordIn(said); return word === null ? null : word.kind === "ask" ? { kind: word.ask } : { kind: word.kind }; }, kinds: { point: true, step: true, board: true, part: true, where: true, why: true, see: true, piece: true, wait: true, "carry on": true, done: true, dropped: true } satisfies Record<Exclude<BenchWord["kind"], "ask"> | BenchAsk, boolean> },
  "buildWalk.wordIn": { run: (said) => { const word = walkWordIn(said); return word === null ? null : word.kind === "move" ? { kind: word.to } : { kind: word.kind }; }, kinds: { lesson: true, start: true, mine: true, resume: true, next: true, back: true, again: true, where: true, step: true, apart: true, together: true, later: true, without: true, show: true, stop: true, pick: false } satisfies Record<Exclude<WalkWord["kind"], "move"> | Extract<WalkWord, { kind: "move" }>["to"], boolean> },
  printerWordIn: { run: (said) => printerWordIn(said), kinds: { status: true, what: true, when: true, needs: true, light: true } satisfies Record<PrinterWord["kind"], boolean> },
  driveWordIn: { run: (said) => driveWordIn(said), kinds: { on: true, off: true, "camera off": true } satisfies Record<DriveWord["kind"], boolean> },
  droneWordIn: { run: (said) => droneWordIn(said), kinds: { fly: true } satisfies Record<DroneWord["kind"], boolean> },
  himselfWordIn: { run: (said) => { const word = himselfWordIn(said); return word === null ? null : { ...word, kind: "go" }; }, kinds: { go: true } },
  designWordIn: { run: (said) => designWordIn(said), kinds: { new: true, change: true } satisfies Record<DesignWord["kind"], boolean> },
  partOf: { run: (said) => partWordIn(said, exampleTitles), kinds: { part: true } },
  designAnswerOf: { run: (said) => yes("size", sizeAnswerIn(said) !== null), kinds: { size: true } },
  startWordOf: { run: (said) => startWordIn(said, routineExamples), kinds: { next: true, due: true, skip: true, run: true } satisfies Record<StartWord["kind"], boolean> },
  dayOffWordIn: { run: (said) => { const word = dayOffWordIn(said); return word === null ? null : { kind: word.off ? "off" : "back", when: word.when }; }, kinds: { off: true, back: true } },
  emailGoneOf: { run: (said) => yes("gone", emailGoneIn(said)), kinds: { gone: true } },
  emailWordOf: { run: (said) => emailWordIn(said), kinds: { important: true, question: true, reply: true, send: true } satisfies Record<EmailWord["kind"], boolean> },
  volumeWordIn: { run: (said) => volumeWordIn(said), kinds: { step: true, set: true, quiet: true, tell: true } satisfies Record<VolumeWord["kind"], boolean> },
  saidWordOf: { run: (said) => saidWordIn(said), kinds: { teach: true, correct: true, forget: true } satisfies Record<SaidHeard["kind"], boolean> },
  screenWordIn: { run: (said) => screenWordIn(said), kinds: { see: true, not: true } satisfies Record<ScreenWord["kind"], boolean> },
  moreNewsIn: { run: (said) => yes("yes", moreNewsIn(said)), kinds: { yes: true } },
  whatsNewIn: { run: (said) => yes("yes", whatsNewIn(said)), kinds: { yes: true } },
  phrasesIn: { run: (said) => yes("yes", phrasesIn(said)), kinds: { yes: true } },
  sayAgainIn: { run: (said) => yes("yes", sayAgainIn(said)), kinds: { yes: true } },
  misheardIn: { run: (said) => yes("yes", misheardIn(said)), kinds: { yes: true } },
  wakeWordIn: { run: (said) => named(wakeWordIn(said)), kinds: { what: true, heard: true, "not me": true } satisfies Record<WakeWord, boolean> },
  whyIn: { run: (said) => yes("yes", whyIn(said)), kinds: { yes: true } },
  journalWordIn: { run: (said) => journalWordIn(said), kinds: { what: true, undo: true } satisfies Record<JournalWord["kind"], boolean> },
  cantDoWordIn: { run: (said) => named(cantDoWordIn(said)), kinds: { list: true, clear: true, improve: false } satisfies Record<CantDoWord, boolean> },
  tvWordIn: { run: (said) => tvWordIn(said), kinds: { power: true, open: true } satisfies Record<TvWord["kind"], boolean> },
  lightWordIn: { run: (said) => lightWordIn(said), kinds: { power: true, level: true, look: true } satisfies Record<LightWord["kind"], boolean> },
  wakeLightWordIn: { run: (said) => yes("when", wakeLightWordIn(said)), kinds: { when: true } },
  sceneWordIn: { run: (said) => sceneWordIn(said), kinds: { set: true } satisfies Record<SceneWord["kind"], boolean> },
  "research.wordIn": { run: (said) => researchWordIn(said), kinds: { findings: true } satisfies Record<ResearchWord["kind"], boolean> },
  "pins.wordIn": { run: (said) => pinWordIn(said, examplePages, true), kinds: { keep: true, for: true, until: true, leave: true, "let go": true, loop: true, speed: true } satisfies Record<PinWord["kind"], boolean> },
  snoozeWordOf: { run: (said) => { const word = snoozeWordIn(said); return word === null ? null : { kind: word.minutes === null ? "not now" : "again in" }; }, kinds: { "not now": true, "again in": true } },
  "that.wordIn": { run: (said) => named(thatWordIn(said)), kinds: { wall: true, phone: true, brain: true } satisfies Record<ThatWord, boolean> },
  "lists.wordIn": { run: (said) => listWordIn(said), kinds: { add: true, remove: true, read: true, clear: true } satisfies Record<ListWord["kind"], boolean> },
  "pageReview.wordIn": { run: (said) => named(reviewWordIn(said)), kinds: { start: true, next: true, finished: true, "needs work": true, bin: true, unbin: true } satisfies Record<ReviewWord, boolean> },
  conversationWordIn: { run: (said) => named(conversationWordIn(said)), kinds: { start: true, end: true } satisfies Record<ConversationWord, boolean> },
  stopWordIn: { run: (said) => yes("stop", stopWordIn(said)), kinds: { stop: true } },
  doorStopIn: { run: (said) => yes("door stop", doorStopIn(said)), kinds: { "door stop": true } },
  "pageMode.endIn": { run: (said) => named(pageModeEndIn(said)), kinds: { done: true, cancel: true, keep: true } satisfies Record<PageModeWord, boolean> },
  "pageMode.startIn": { run: (said) => { const found = pageModeStartIn(said); return found === null ? null : { kind: "start", topic: found.topic }; }, kinds: { start: true } },
  codeWordIn: {
    run: (said) => codeWordOf(said),
    kinds: { note: true, phone: true, projector: true, page: true, "keep page": true, "forget page": true, back: true, pointed: true, "never mind": true, trains: true, server: true, explain: true, "stop listening": true, questions: true, time: true, date: true, "look up": true, dogs: true, slideshow: true, "show control": true, "page move": true } satisfies Record<CodeWord["kind"], boolean>,
  },
  moreOf: { run: (said) => moreWordIn(said, { pages: examplePages, music: true }), kinds: { "page for": true, music: true, volume: true, set: false } satisfies Record<MoreWord["kind"], boolean> },
  openTabOf: { run: (said) => yes("tab", bareTabIn(said, examplePages) !== null), kinds: { tab: true } },
  teachIn: { run: (said) => yes("yes", teachIn(said)), kinds: { yes: true } },
  quizWordIn: { run: (said) => quizWordIn(said), kinds: { start: true, stop: true } satisfies Record<QuizWord["kind"], boolean> },
  missedOr: { run: (said) => yes("yes", missedIn(said)), kinds: { yes: true } },
  dayOr: { run: (said) => yes("yes", dayIn(said)), kinds: { yes: true } },
  lookingOr: { run: (said) => yes("yes", lookingIn(said)), kinds: { yes: true } },
  routineOf: { run: (said) => yes("routine", routineIn(said, routineExamples) !== null), kinds: { routine: true } },
  correctedOr: { run: (said) => yes("yes", correctionIn(said)), kinds: { yes: true } },
  improveOr: { run: (said) => yes("yes", cantDoWordIn(said) === "improve"), kinds: { yes: true } },
} satisfies Record<string, Matcher>;

export type MatcherName = keyof typeof matchers;

const music = (what: MusicMove, does: string): Phrase => ({ id: `music-${what}`, matcher: "moreOf", kind: "music", is: { what }, does, says: musicWords[what], phone: "asks first", typed: "to Claude", switches: ["JARVIS_HUB_ACTIONS"], hub: ["SPOTIFY"] });
const show = (what: ShowControl, says: readonly string[], does: string): Phrase => ({ id: `show-${what.replace(/ /g, "-")}`, matcher: "codeWordIn", kind: "show control", is: { what }, does, says, phone: "asks first", typed: "to Claude", when: "while a slideshow is on the wall", switches: [], viaHub: true, hub: ["WALL_PAGE_SETS"] });
const mode = (id: string, mode: string, says: readonly string[], when?: string): Phrase => ({ id, matcher: "spokenModeWord", kind: "set mode", is: { mode }, does: `switch the hub to ${mode} mode`, says, phone: "asks first", typed: "to Claude", ...(when === undefined ? {} : { when }), switches: [], viaHub: true, hub: ["MODES"] });

export const phrases: readonly Phrase[] = [
  { id: "lockdown", matcher: "lockdownWordIn", kind: "lock", does: "lock the hub down", says: lockWords, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["LOCKDOWN"] },
  { id: "lockdown-undo", matcher: "lockdownWordIn", kind: "undo", does: "tell you only your phone can undo a lockdown", says: lockUndoWords, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["LOCKDOWN"] },
  { id: "lockdown-yes", matcher: "lockYesIn", kind: "yes", does: "lock down after he asks first", says: lockYesWords, phone: "to Claude", typed: "to Claude", when: "within 20 seconds of him asking \"Lock everything down?\"", switches: [], viaHub: true, hub: ["LOCKDOWN", "LOCKDOWN_CONFIRM"] },
  { id: "routine", matcher: "routineOf", kind: "routine", does: "run one of your routines: each of its steps in turn, as if you'd said it, skipping any that isn't one of his code words", says: routineExamples.map((one) => one.name), parts: "[a routine's name]", phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["ROUTINES"] },
  { id: "two-at-once", matcher: "chainOf", kind: "chain", does: "do two or three short things in turn", says: ["show me the weather and then the trains", "projector on and show me the server", "gaming mode then show me the weather for a minute"], parts: "[one thing] and [another], or [one] then [another], up to three", phone: "to Claude", typed: "to Claude", switches: [], viaHub: true },
  { id: "morning-up", matcher: "answerToMorning", kind: "up", does: "end the morning for good, for when you're up, never for stopping the noise", says: upWords, phone: "asks first", typed: "to Claude", when: "while the morning is waking you", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "morning-snooze", matcher: "answerToMorning", kind: "snooze", does: "quieten the morning for five minutes", says: snoozeWords, phone: "asks first", typed: "to Claude", when: "while the morning is waking you", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "morning-stop", matcher: "answerToMorning", kind: "stop", does: "quieten the morning for five minutes", says: morningStopWords, phone: "asks first", typed: "to Claude", when: "while the morning is talking or snoozed", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "reminder-snooze", matcher: "answerToReminder", kind: "snooze", does: "snooze the reminder he just said", says: ["snooze", "snooze it for 10 minutes", "remind me again in half an hour", "remind me again in an hour"], parts: "snooze it, or remind me again in [any time up to 4 hours]", phone: "asks first", typed: "his code", when: "within 5 minutes of a reminder", switches: [], viaHub: true, hub: ["REMINDERS"] },
  { id: "reminder-done", matcher: "answerToReminder", kind: "done", does: "mark the reminder he just said done", says: ["done", "i've done it", "it's done", "got it"], phone: "asks first", typed: "his code", when: "within 5 minutes of a reminder", switches: [], viaHub: true, hub: ["REMINDERS"] },
  { id: "reminder-cancel", matcher: "answerToReminder", kind: "cancel", does: "cancel the reminder he just said, just this time if it repeats", says: ["cancel it", "cancel that reminder", "forget it"], phone: "asks first", typed: "his code", when: "within 5 minutes of a reminder; cancel it and forget it only until he asks for something else", switches: [], viaHub: true, hub: ["REMINDERS"] },
  { id: "reminder-stop", matcher: "answerToReminder", kind: "stop", does: "end the reminder he just said for good, even one that repeats", says: ["stop reminding me", "cancel it for good"], phone: "asks first", typed: "his code", when: "within 5 minutes of a reminder", switches: [], viaHub: true, hub: ["REMINDERS"] },
  { id: "found-phone", matcher: "phoneFoundIn", kind: "found", does: "stop your phone ringing", says: [...foundWords, "stop pinging my phone", "cancel the ringing", "end the ring", "turn off the beeping", "shut up the buzzing", "got it, you can stop ringing", "stop it ringing, i've found it", "never mind, i found it", "stop pinging on my phone", "stop pinging me", "stop the ping", "kill the ringing", "stop my phone"], parts: "[stop, cancel, end, turn off, switch off, shut up, silence, mute or kill] [ringing, pinging, beeping, buzzing or finding] [my phone, it or me], or the ring; stop [my phone]; I've found it may follow", phone: "asks first", typed: "to Claude", when: "within 2 minutes of find my phone", switches: [], viaHub: true, hub: ["FIND_PHONE"] },
  { id: "stop-ring", matcher: "ringStopIn", kind: "stop ring", does: "stop your phone ringing, if the hub says it still is", says: ["stop", "got it", "make it stop", "turn it off", "shut up", "stop peeing my phone", "stop bringing the phone", "stop wringing", "you can stop now", "stop, i've found it", "turn off my phone", "turn the phone off", "cancel my phone", "silence my phone", "mute my phone", "shut my phone up"], parts: "stop on its own, got it, you can stop, a stop word with my phone and no ring word, or stop and a word Whisper heard for pinging or ringing", phone: "to Claude", typed: "to Claude", when: "while your phone is ringing, after find my phone", switches: [], viaHub: true, hub: ["FIND_PHONE", "FIND_PHONE_RING"] },
  mode("bedtime", "bedtime", bedtime),
  mode("gaming", "gaming", gaming),
  mode("coding", "coding", coding),
  mode("normal", "normal", normal),
  mode("im-back", "normal", back, "when the hub isn't in normal mode"),
  mode("awake", "normal", awake, "in bedtime"),
  { id: "guest-on", matcher: "spokenModeWord", kind: "guest on", does: "start a guest chat", says: guestOn, phone: "says why", typed: "to Claude", switches: [] },
  { id: "guest-off", matcher: "spokenModeWord", kind: "guest off", does: "end guest mode (only your voice)", says: guestOff, phone: "says why", typed: "to Claude", switches: [] },
  { id: "away", matcher: "spokenModeWord", kind: "away", is: { until: null }, does: "switch to away mode and ask when you'll be back", says: away, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["MODES"] },
  { id: "away-until", matcher: "spokenModeWord", kind: "away", does: "switch to away mode until a time", says: ["i'm away until sunday evening", "i'm going out till 6"], parts: "I'm away until [a time]", phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["MODES"] },
  { id: "bedtime-at", matcher: "spokenModeWord", kind: "bedtime at", does: "switch to bedtime later, once", says: ["bedtime at half twelve", "set bedtime for 1 am"], parts: "bedtime at [a time]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MODES", "REMINDERS"] },
  { id: "mode-for", matcher: "spokenModeWord", kind: "mode for", does: "switch mode for a while, then back", says: ["gaming mode for an hour", "coding mode for 2 hours", "gaming mode for the next hour"], parts: "[gaming, coding or bedtime] mode for [any time]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MODES", "REMINDERS"] },
  { id: "mode-until", matcher: "spokenModeWord", kind: "mode until", does: "switch mode until a time, then back", says: ["gaming mode until 9", "coding mode until half past ten"], parts: "[gaming, coding or bedtime] mode until [a time of day]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MODES", "REMINDERS"] },
  { id: "office-in", matcher: "officeWordIn", kind: "office", does: "make today or tomorrow an office day", says: goingIn.map((words) => `${words} tomorrow`), parts: "I'm going in [today or tomorrow]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["OFFICE_DAYS"] },
  { id: "office-home", matcher: "officeWordIn", kind: "home", does: "make today or tomorrow a home day", says: stayingHome.map((words) => `${words} today`), parts: "I'm working from home [today or tomorrow]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["OFFICE_DAYS"] },
  { id: "fault-report", matcher: "faultWordOf", kind: "fault", does: "save a report of what just went wrong, for a chat with Claude to look at", says: [...faultSays, "that's wrong, the map's stuck"], parts: "report a fault, [what's wrong]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["FAULT_REPORTS"] },
  { id: "patches-waiting", matcher: "buildWordIn", kind: "waiting", does: "say which batches of patches are waiting to go in, as of the last time the patch script ran", says: waitingWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "patches-went", matcher: "buildWordIn", kind: "went", does: "say which patches went in last", says: wentWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "build-next", matcher: "buildWordIn", kind: "next", does: "say what's next on the build list and what you've asked for", says: buildNextWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "build-add", matcher: "buildWordIn", kind: "add", does: "put something on the build list for a chat to pick up", says: ["add a light for the desk to the build list", "put bin day on the wall on the build list"], parts: "add [anything] to the build list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "build-off", matcher: "buildWordIn", kind: "off", does: "take the last thing you asked for off the build list", says: offWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "favourite-add", matcher: "favouriteWordIn", kind: "add", does: "make the page that's on the wall a favourite, so it comes first on the map of pages", says: favouriteAddWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "favourite-remove", matcher: "favouriteWordIn", kind: "remove", does: "take the page that's on the wall off your favourites", says: favouriteRemoveWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "favourite-read", matcher: "favouriteWordIn", kind: "read", does: "tell you your favourite pages, in order", says: favouriteReadWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "print-add", matcher: "printWordIn", kind: "add", does: "put one thing to make on the print list", says: ["add a hook for the hallway to the print list", "put a cable clip on the print list"], parts: "add [anything] to the print list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "print-read", matcher: "printWordIn", kind: "read", does: "read out what's still to make on the print list", says: ["what's on the print list?", "read me the print list", "what's left on the print list?"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "print-tick", matcher: "printWordIn", kind: "tick", does: "tick one thing on the print list as made", says: ["tick the hook off the print list", "mark the hook as printed on the print list"], parts: "tick [a thing] off the print list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "print-remove", matcher: "printWordIn", kind: "remove", does: "take one thing off the print list for good", says: ["take the hook off the print list", "remove the hook from the print list"], parts: "take [a thing] off the print list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "thing-size", matcher: "thingSizeWordIn", kind: "save", does: "save a thing's size for designs to use", says: ["my battery box is 73 by 62 by 21", "remember my phone is 150 by 74 by 12 mm", "my mug is 8 cm wide"], parts: "my [thing] is [its size]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "thing-size-ask", matcher: "thingSizeWordIn", kind: "ask", does: "tell you a size you've saved", says: ["how big is my battery box?", "what size is my phone?"], parts: "how big is my [thing]?", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "model-turn", matcher: "modelWordIn", kind: "step", does: "turn, tip or zoom what's on the workbench on the wall, or go to a model's next plate, only while the workbench is open there", says: [modelStepWords.round[0], modelStepWords.left[0], modelStepWords.right[0], modelStepWords.up[0], modelStepWords.down[0], modelStepWords.in[0], modelStepWords.out[0], modelStepWords.plate[0], modelStepWords.reset[0]], phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "model-show", matcher: "modelWordIn", kind: "show", does: "put the model linked to something on the print list on the wall, in 3D", says: ["show me the model for the hook", "show me the hook's model"], parts: "show me the model for [a thing on the print list]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "render-picture", matcher: "renderWordIn", kind: "picture", does: "make a realistic picture of the model that's up, or the newest", says: renderPictureWords, parts: "make a picture of the model", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "render-film", matcher: "renderWordIn", kind: "turn", does: "make one of it turning round", says: renderFilmWords, parts: "make a film of the model turning", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "render-stop", matcher: "renderWordIn", kind: "stop", does: "stop either one", says: renderStopWords, parts: "stop making the picture", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "bench-point", matcher: "bench.wordIn", kind: "point", does: "say which hole your finger's on and which way to move it", says: pointWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-step", matcher: "bench.wordIn", kind: "step", does: "look at the step you've just done", says: stepWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-see", matcher: "bench.wordIn", kind: "see", does: "say whether he can see the board, and what's in the way", says: seeWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-board", matcher: "bench.wordIn", kind: "board", does: "look over the whole board against the drawing", says: boardWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-part", matcher: "bench.wordIn", kind: "part", does: "look at the part you're holding and say what it is", says: partWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-piece", matcher: "bench.wordIn", kind: "piece", does: "look at the printed piece you're holding and say which one it is", says: pieceWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-where", matcher: "bench.wordIn", kind: "where", does: "look at what you're holding and say where it goes", says: whereWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-why", matcher: "bench.wordIn", kind: "why", does: "look at the board and say why it isn't working", says: whyDeadWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-wait", matcher: "bench.wordIn", kind: "wait", does: "wait for you before moving on", says: waitWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-carry-on", matcher: "bench.wordIn", kind: "carry on", does: "move on by himself again after waiting", says: carryOnWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-dropped", matcher: "bench.wordIn", kind: "dropped", does: "wait while you find what you dropped", says: droppedWords, phone: "asks first", typed: "to Claude", when: "while Build with Jarvis is watching", switches: [], viaHub: true, hub: ["BENCH_CAMERA"] },
  { id: "bench-done", matcher: "bench.wordIn", kind: "done", does: "go to the next step", says: doneWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-start", matcher: "buildWalk.wordIn", kind: "start", does: "walk you through a build a step at a time, with its wiring on the wall", says: walkStartWords, parts: "walk me through the [room, filament box, door, window or doorway] board, the led strips or the door opener, or let's build [a starter circuit, or the name of one of yours] circuit", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "walk-lesson", matcher: "buildWalk.wordIn", kind: "lesson", does: "open that electronics lesson there", says: lessonWords, parts: "show me lesson [its number] step [a number], or show me the [breadboard, or another name] lesson; asked on your phone it opens there, unless you say on the wall", phone: "as a question", typed: "to Claude", switches: [], viaHub: true },
  { id: "walk-mine", matcher: "buildWalk.wordIn", kind: "mine", does: "walk you through the circuit open on your phone", says: walkMineWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "walk-resume", matcher: "buildWalk.wordIn", kind: "resume", does: "pick your last build up where you left it", says: walkResumeWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "pieces-this", matcher: "pieceWordIn", kind: "this", does: "take you through putting the model on the wall together, a piece at a time", says: pieceThisWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "pieces-named", matcher: "pieceWordIn", kind: "named", does: "take you through it, a piece at a time", says: pieceNamedWords, parts: "help me put the [printed model's name] together", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "walk-next", matcher: "buildWalk.wordIn", kind: "next", does: "say the next step of the walk-through and light its wire on the wall", says: walkNextWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-back", matcher: "buildWalk.wordIn", kind: "back", does: "go back a step in the walk-through", says: walkBackWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-again", matcher: "buildWalk.wordIn", kind: "again", does: "say the walk-through's step again", says: walkAgainWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-where", matcher: "buildWalk.wordIn", kind: "where", does: "say which step of the walk-through you're on and what done looks like", says: walkWhereWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-step", matcher: "buildWalk.wordIn", kind: "step", does: "go to a step of the walk-through by its number", says: walkStepWords, parts: "go to step [a number]", phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-apart", matcher: "buildWalk.wordIn", kind: "apart", does: "take what's on the workbench apart on the wall, each part named", says: walkApartWords, phone: "asks first", typed: "to Claude", when: "while the workbench is on the wall or a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-together", matcher: "buildWalk.wordIn", kind: "together", does: "put what's on the workbench back together on the wall", says: walkTogetherWords, phone: "asks first", typed: "to Claude", when: "while the workbench is on the wall or a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-later", matcher: "buildWalk.wordIn", kind: "later", does: "put this step off and do another first, if the order allows", says: walkLaterWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-without", matcher: "buildWalk.wordIn", kind: "without", does: "say what else in your parts would do, or that nothing would", says: walkWithoutWords, parts: "I haven't got a [part]", phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-show", matcher: "buildWalk.wordIn", kind: "show", does: "flash a wire on the wall by its colour, asking which when two share one", says: walkShowWords, parts: "show me where the [colour] wire goes", phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "walk-stop", matcher: "buildWalk.wordIn", kind: "stop", does: "close the walk-through", says: walkStopWords, phone: "asks first", typed: "to Claude", when: "while a build walk-through is open", switches: [], viaHub: true },
  { id: "printer-status", matcher: "printerWordIn", kind: "status", does: "say how the print is doing: percent, layer and when it should be done, or that it finished or failed", says: statusWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PRINTER"] },
  { id: "printer-what", matcher: "printerWordIn", kind: "what", does: "say what the printer is printing", says: printingWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PRINTER"] },
  { id: "printer-when", matcher: "printerWordIn", kind: "when", does: "say when the print will be done", says: whenWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PRINTER"] },
  { id: "printer-light", matcher: "printerWordIn", kind: "light", does: "switch the printer's light on or off", says: [...lightOnWords, ...lightOffWords], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PRINTER"] },
  { id: "part-new", matcher: "partOf", kind: "part", does: "make a model of a part he knows, free", says: ["make me a spacer 12 mm tall for an m3 screw", "make me a phone stand", "i need a hook for the hallway", "print me a cable clip"], parts: "make me a [part he knows, like a spacer or a phone stand]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "part-size", matcher: "designAnswerOf", kind: "size", does: "use that size for the model he asked about", says: ["12 mm", "it's nine and a half", "just guess", "guess the rest"], parts: "[a size], just guess, guess the rest or never mind", phone: "as a question", typed: "to Claude", when: "within 2 minutes of him asking for a size", switches: [], viaHub: true },
  { id: "design-new", matcher: "designWordIn", kind: "new", does: "make it, asking before Claude does", says: ["design me a hook for the hallway", "design a model for a cable clip"], parts: "design me [a thing]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "design-change", matcher: "designWordIn", kind: "change", does: "change the open design", says: ["make it 5 mm taller", "make it thicker", "give it a rounder edge"], parts: "make it [a change]", phone: "to Claude", typed: "to Claude", switches: [], viaHub: true },
  { id: "printer-needs", matcher: "printerWordIn", kind: "needs", does: "say which of the printer's upkeep jobs are due or due soon", says: needsWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PRINTER"] },
  { id: "drive-on", matcher: "driveWordIn", kind: "on", does: "turn drive mode on for the real robot, if it's been heard in the last minute, and put it on the wall", says: driveOnWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["DRIVE_MODE"] },
  { id: "drive-off", matcher: "driveWordIn", kind: "off", does: "turn drive mode off", says: driveOffWords, phone: "as a question", typed: "to Claude", switches: [], viaHub: true, hub: ["DRIVE_MODE"] },
  { id: "drive-cameras-off", matcher: "driveWordIn", kind: "camera off", does: "turn the robot's cameras off, and drive mode", says: cameraOffWords, phone: "as a question", typed: "to Claude", switches: [], viaHub: true, hub: ["DRIVE_MODE"] },
  { id: "drone", matcher: "droneWordIn", kind: "fly", does: "fly the pretend drone one move at a time, while its page is open; it goes 50 centimetres or turns 90 degrees unless you say how far", says: droneWords, parts: "drone, take off, land, stop, forward, back, left, right, up or down [a distance], or turn left, right or round", phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "drive-himself", matcher: "himselfWordIn", kind: "go", does: "drive the robot himself, one short move at a time, and tell you what he sees; say stop, whoa or wait to stop him", says: himselfWords, parts: "robot, have a look round, find [a thing in the room], come back, or go forward a little", phone: "says why", typed: "to Claude", when: "without saying robot, only while drive mode is on", switches: [], viaHub: true, hub: ["DRIVE_MODE", "JARVIS_DRIVES"] },
  { id: "routine-next", matcher: "startWordOf", kind: "next", does: "say which routine starts itself next, and when", says: nextRoutineWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["ROUTINES"] },
  { id: "routines-due", matcher: "startWordOf", kind: "due", does: "say the next three routines due to start themselves, and any skipped today", says: dueRoutineWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["ROUTINES"] },
  { id: "routine-skip", matcher: "startWordOf", kind: "skip", does: "stop a routine starting itself once", says: [...skipNextWords, ...notTodayWords, ...routineExamples.flatMap((one) => [`skip ${one.name} today`, `skip ${one.name}`, `don't run ${one.name} tomorrow`])], parts: "skip [a routine's name] [today or tomorrow], skip my next routine, or not today", phone: "asks first", typed: "to Claude", when: "not today only while a routine is due today and he hasn't just asked you something else", switches: [], viaHub: true, hub: ["ROUTINES"] },
  { id: "routine-run-after-all", matcher: "startWordOf", kind: "run", does: "let a routine you skipped start itself after all", says: [...runAfterAllWords, ...runAfterAllWords.slice(0, 1).map((words) => `never mind, ${words}`), ...routineExamples.flatMap((one) => [`don't skip ${one.name}`, `run ${one.name} after all`])], parts: "do run it, or don't skip [a routine's name]", phone: "asks first", typed: "to Claude", when: "after you've skipped one", switches: [], viaHub: true, hub: ["ROUTINES"] },
  { id: "day-off", matcher: "dayOffWordIn", kind: "off", does: "make today or tomorrow a day off: no morning alarm, train alerts or office nudges", says: [...dayOffWords.map((words) => `${words} tomorrow`), "make today a non-work day", "make tomorrow a day off", "i've got the day off today"], parts: "I'm off [today or tomorrow], or make [today or tomorrow] a day off", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MORNING", "OFFICE_DAYS"] },
  { id: "work-off", matcher: "dayAnswerOf", kind: "off", does: "make the day he asked about a day off", says: ["day off", "a day off", "off sick"], phone: "asks first", typed: "to Claude", when: "within 2 minutes of him asking whether it's a day off or working from home", switches: [], viaHub: true, hub: ["MORNING", "OFFICE_DAYS"] },
  { id: "work-home", matcher: "dayAnswerOf", kind: "home", does: "make the day he asked about a home day, leaving the morning alarm on", says: ["working from home", "from home", "wfh"], phone: "asks first", typed: "to Claude", when: "within 2 minutes of him asking whether it's a day off or working from home", switches: [], viaHub: true, hub: ["OFFICE_DAYS"] },
  { id: "alarm-off", matcher: "alarmOffIn", kind: "alarm off", does: "ask whether he means tomorrow's morning alarm (while the morning is talking it quietens it for five minutes instead)", says: ["turn off the morning alarm", "turn my alarm off", "cancel my alarm"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "alarm-yes", matcher: "dayAnswerOf", kind: "yes", does: "turn off tomorrow's morning alarm", says: ["yes", "tomorrow's"], phone: "asks first", typed: "to Claude", when: "within 2 minutes of him asking whether he means tomorrow's alarm", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "alarm-no", matcher: "dayAnswerOf", kind: "no", does: "leave tomorrow's morning alarm on", says: ["no", "leave it"], phone: "asks first", typed: "to Claude", when: "within 2 minutes of him asking whether he means tomorrow's alarm", switches: [], viaHub: true, hub: ["MORNING"] },
  { id: "not-going", matcher: "notGoingIn", kind: "not going", does: "ask whether he means a day off or working from home, then do the one he picks", says: ["i'm not going into work", "i'm not going into work tomorrow", "i'm not going to work today"], parts: "I'm not going into work [today or tomorrow; with no day, today before midday and tomorrow after]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MORNING", "OFFICE_DAYS"] },
  { id: "day-off-undo", matcher: "dayOffWordIn", kind: "back", does: "call off a day off", says: [...dayOffUndoWords, "cancel my day off tomorrow"], parts: "cancel my day off [today or tomorrow, or the next one]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MORNING", "OFFICE_DAYS"] },
  { id: "see-screen", matcher: "screenWordIn", kind: "see", does: "keep his spoken answers short, with the rest on the screen, until the time you give, you say otherwise, or 4 in the morning", says: ["i can see the screen for the next hour", "i can see the screen until 9", ...canSeeWords], parts: "I can see the screen [for any time, or until a time]", phone: "asks first", typed: "to Claude", switches: ["JARVIS_VOICE"] },
  { id: "cant-see-screen", matcher: "screenWordIn", kind: "not", does: "say his whole answers out loud again", says: cantSeeWords, phone: "asks first", typed: "to Claude", switches: ["JARVIS_VOICE"] },
  { id: "email-important", matcher: "emailWordOf", kind: "important", does: "say what matters in his email, three things at most", says: ["anything important in my email", "any important emails", "what's important in my email", "check my email", "check my email for anything important"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["EMAIL_READER"] },
  { id: "email-question", matcher: "emailWordOf", kind: "question", does: "look for anything an email might hold, like when his MOT or insurance is due, and tell him himself; use it again, with the whole question, for one that leans on the last answer", says: ["check my email for my order number", "ask my email when's my mot", "what did the letting agent say in their email", "is there an email about my parcel", "has the garage emailed me", "when's my flight in my email", "find my order number for the printer"], parts: "check my email for [what he wants to know]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["EMAIL_READER"] },
  { id: "email-reply", matcher: "emailWordOf", kind: "reply", does: "have a reply written for him to read on his phone; you can't send one", says: ["reply to the letting agent saying thursday's fine", "write an email back to the garage asking when it'll be ready", "email the landlord back saying thanks"], parts: "reply to [who] saying [what]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["EMAIL_READER"] },
  { id: "email-send", matcher: "emailWordOf", kind: "send", does: "tell you he can't send email: the Send button is on your phone", says: ["send the email", "send my reply", "send it"], phone: "says why", typed: "to Claude", when: "for send it, within 10 minutes of asking for a reply", switches: [], viaHub: true, hub: ["EMAIL_READER"] },
  { id: "email-gone", matcher: "emailGoneOf", kind: "gone", does: "tell you he hasn't kept what he read from your email", says: ["note that", "save that", "tell me more", "remember that"], phone: "says why", typed: "to Claude", when: "straight after an answer from your email", switches: [], viaHub: true, hub: ["EMAIL_READER"] },
  { id: "quieter", matcher: "volumeWordIn", kind: "step", is: { by: -10 }, does: "turn his voice down a step", says: quieterWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "louder", matcher: "volumeWordIn", kind: "step", is: { by: 10 }, does: "turn his voice up a step", says: louderWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "quiet-mode-on", matcher: "volumeWordIn", kind: "quiet", is: { on: true }, does: "turn everything he says down", says: quietOnWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "quiet-mode-off", matcher: "volumeWordIn", kind: "quiet", is: { on: false }, does: "put his volumes back", says: quietOffWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "volume-tell", matcher: "volumeWordIn", kind: "tell", does: "say his volumes", says: tellWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "say-word", matcher: "saidWordOf", kind: "teach", does: "say a word your way from now on", says: teachWordWays, parts: "[a word] is pronounced [how it sounds]", phone: "asks first", typed: "to Claude", switches: ["JARVIS_VOICE"] },
  { id: "say-that-word", matcher: "saidWordOf", kind: "correct", does: "say a word he just got wrong your way from now on", says: correctWordWays, parts: "it's pronounced [how it sounds]", phone: "asks first", typed: "to Claude", when: "when it's in the last thing he said", switches: ["JARVIS_VOICE"] },
  { id: "forget-word", matcher: "saidWordOf", kind: "forget", does: "go back to the usual way of saying a word", says: forgetWordWays, parts: "forget how to say [a word]", phone: "asks first", typed: "to Claude", switches: ["JARVIS_VOICE"] },
  { id: "volume-set", matcher: "volumeWordIn", kind: "set", does: "set one of his volumes", says: ["set your volume to 60", "alarm volume 40", "set the reminders volume to 30"], parts: "set [your, the alarm's or the reminders'] volume to [a number]", phone: "asks first", typed: "to Claude", switches: [] },
  { id: "whats-new", matcher: "whatsNewIn", kind: "yes", does: "say what's new in him since you last asked, three things at a time", says: whatsNewWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "whats-new-more", matcher: "moreNewsIn", kind: "yes", does: "say the rest of what's new in him", says: moreWords, phone: "asks first", typed: "to Claude", when: "straight after he offers the rest of what's new", switches: [] },
  { id: "what-can-i-say", matcher: "phrasesIn", kind: "yes", does: "say a few things you can say, with this list on your phone", says: phrasesWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PHRASES"] },
  { id: "misheard", matcher: "misheardIn", kind: "yes", does: "drop the last thing he heard, and his answer to it, when he misheard you", says: misheardWords, phone: "to Claude", typed: "to Claude", switches: [] },
  { id: "wake-what", matcher: "wakeWordIn", kind: "what", does: "say when he last woke, how, and the noise check's figure and the voice score if he has them", says: wakeWhatWords, phone: "to Claude", typed: "to Claude", switches: ["JARVIS_EARS"] },
  { id: "wake-heard", matcher: "wakeWordIn", kind: "heard", does: "say what the speech-to-text made of the last thing he heard", says: wakeHeardWords, phone: "to Claude", typed: "to Claude", switches: ["JARVIS_EARS"] },
  { id: "not-me", matcher: "wakeWordIn", kind: "not me", does: "drop what he just heard and mark the wake as a false one, for the wake report", says: notMeWords, phone: "to Claude", typed: "to Claude", when: "within 3 minutes of the wake word, and not as an answer to a question he asked; it wasn't me only straight after Hey Jarvis", switches: ["JARVIS_EARS"] },
  { id: "say-again", matcher: "sayAgainIn", kind: "yes", does: "say again what he last said", says: sayAgainWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "why", matcher: "whyIn", kind: "yes", does: "say why he said what he last said by himself", says: whyWords, phone: "asks first", typed: "to Claude", when: "after he said something by himself, before you ask anything else", switches: [] },
  { id: "what-changed", matcher: "journalWordIn", kind: "what", does: "say what he last changed", says: whatWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "undo", matcher: "journalWordIn", kind: "undo", is: { count: 1 }, does: "undo his last change", says: undoThatWords, phone: "asks first", typed: "to Claude", when: "within 15 minutes of the change", switches: [] },
  { id: "undo-some", matcher: "journalWordIn", kind: "undo", does: "undo his last few changes", says: ["undo the last two things", "undo the last 3 changes"], parts: "undo the last [two to five] things", phone: "asks first", typed: "to Claude", when: "within 15 minutes of the changes", switches: [] },
  { id: "cant-do-list", matcher: "cantDoWordIn", kind: "list", does: "read this week's can't-do list", says: listWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "cant-do-clear", matcher: "cantDoWordIn", kind: "clear", does: "empty the can't-do list (only your voice)", says: clearWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "tv-power", matcher: "tvWordIn", kind: "power", does: "switch a TV on or off", says: ["turn on the bedroom tv", "switch the spare room tv off", "put the bedroom tv to sleep"], parts: "turn the [TV's name] TV on or off", phone: "asks first", typed: "to Claude", switches: ["JARVIS_TVS"], hub: ["PROJECTOR", "PROJECTOR_TVS"] },
  { id: "tv-open", matcher: "tvWordIn", kind: "open", does: "open the hub's wall on a TV", says: ["open the hub on the bedroom tv", "put the wall on the projector"], parts: "open the hub on [the projector or a TV's name]", phone: "asks first", typed: "to Claude", switches: ["JARVIS_TVS"], hub: ["PROJECTOR", "PROJECTOR_OPEN_HUB"] },
  { id: "lights-power", matcher: "lightWordIn", kind: "power", does: "switch the room's lights, a group of them or one of them on or off, guests too", says: ["lights on", "turn the lights off", "turn the lamp off", "turn the ceiling light on", "switch off the led strip"], parts: "turn [the lights, the lamps, the ceiling light, the strips or one light's name] on or off", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LIGHTS"] },
  { id: "lights-level", matcher: "lightWordIn", kind: "level", does: "dim or brighten the room's lights, guests too", says: ["dim the lights", "lights to 30 percent", "brighten the lamps", "set the desk lamp to 60 percent"], parts: "[the lights or one light's name] to [1 to 100] percent", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LIGHTS"] },
  { id: "lights-look", matcher: "lightWordIn", kind: "look", does: "make the room's lights warm, cool or a colour, guests too", says: ["make the lights warm", "make the lights blue", "turn the lamps cool", "set the led strip to purple"], parts: "make [the lights or one light's name] warm, cool, white, red, orange, yellow, green, mint, blue, purple or pink", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LIGHTS"] },
  { id: "wake-light", matcher: "wakeLightWordIn", kind: "when", does: "say when the room's lights next fade up for the morning and dim for bed", says: ["when's my wake-up light", "when do the lights come on in the morning", "what time is the wake-up light"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LIGHTS"] },
  { id: "room-scene", matcher: "sceneWordIn", kind: "set", does: "set the room for a scene: its lights, and for you its TV and music too", says: ["room to gaming", "set the room for a film", "scene bed", "film scene", "gaming lights", "film mode"], parts: "room to [gaming, film, bed or a scene you made], or scene [its name]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LIGHTS"] },
  { id: "research-findings", matcher: "research.wordIn", kind: "findings", does: "tell you what the research he's doing found, or that it's still going", says: findingsWords.slice(0, 3), phone: "asks first", typed: "to Claude", switches: ["JARVIS_RESEARCH"] },
  { id: "keep-up", matcher: "pins.wordIn", kind: "keep", does: "keep the page up instead of going back after two minutes", says: ["keep this up", "pin it", "don't go back", "keep the weather up"], parts: "keep [this, or a page's name] up", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS"] },
  { id: "keep-up-for", matcher: "pins.wordIn", kind: "for", does: "keep a page up for a while", says: ["keep this up for an hour", "keep the weather up for 20 minutes"], parts: "keep [this, or a page's name] up for [a minute to 12 hours]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS"] },
  { id: "keep-up-until", matcher: "pins.wordIn", kind: "until", does: "keep a page up until a time", says: ["keep this up until 9", "keep the weather up until half past ten"], parts: "keep [this, or a page's name] up until [a time of day]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS"] },
  { id: "keep-trains-up", matcher: "pins.wordIn", kind: "leave", does: "keep the trains up until it's time to leave", says: ["keep the trains up until i leave", "show me the trains till i have to go"], parts: "keep the trains up until I leave", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS"] },
  { id: "let-go", matcher: "pins.wordIn", kind: "let go", does: "stop keeping a page up", says: letGoWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS"] },
  { id: "loop", matcher: "pins.wordIn", kind: "loop", does: "loop the slideshow", says: loopWords, parts: "loop it, or loop [some pages]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS", "WALL_PAGE_SETS"] },
  { id: "faster", matcher: "pins.wordIn", kind: "speed", is: { change: "faster" }, does: "make the slideshow go faster", says: fasterWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS", "WALL_PAGE_SETS"] },
  { id: "slower", matcher: "pins.wordIn", kind: "speed", is: { change: "slower" }, does: "make the slideshow go slower", says: slowerWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS", "WALL_PAGE_SETS"] },
  { id: "show-every", matcher: "pins.wordIn", kind: "speed", does: "change pages every so often", says: ["every 30 seconds", "change pages every 2 minutes"], parts: "every [any time]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PINS", "WALL_PAGE_SETS"] },
  { id: "note", matcher: "codeWordIn", kind: "note", does: "save a note in the brain's inbox", says: ["note this buy milk", "make a note of this the boiler code is on the fridge", "take a note call the garage"], parts: "note this [anything]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MEMORY_UPLOAD"] },
  { id: "find-phone", matcher: "codeWordIn", kind: "phone", does: "ring your phone", says: phoneWords, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["FIND_PHONE"] },
  { id: "projector-on", matcher: "codeWordIn", kind: "projector", is: { on: true }, does: "turn the projector on", says: projectorOnWords, phone: "asks first", typed: "to Claude", switches: ["JARVIS_PROJECTOR"], hub: ["PROJECTOR"] },
  { id: "projector-off", matcher: "codeWordIn", kind: "projector", is: { on: false }, does: "turn the projector off", says: projectorOffWords, phone: "asks first", typed: "to Claude", switches: ["JARVIS_PROJECTOR"], hub: ["PROJECTOR"] },
  { id: "page-mode", matcher: "pageMode.startIn", kind: "start", does: "start page-making mode: he keeps listening, no Hey Jarvis needed, and each thing you say changes the one page", says: pageModeStartWords, parts: "let's make a page about [anything]", phone: "says why", typed: "to Claude", switches: ["JARVIS_PAGE_MODE"], hub: ["CANVAS_JARVIS_PAGES"] },
  { id: "page-mode-done", matcher: "pageMode.endIn", kind: "done", does: "end page-making mode, with keeping the page offered", says: pageModeDoneWords, phone: "to Claude", typed: "to Claude", when: "in page-making mode", switches: ["JARVIS_PAGE_MODE"], hub: ["CANVAS_JARVIS_PAGES"] },
  { id: "page-mode-cancel", matcher: "pageMode.endIn", kind: "cancel", does: "cancel the change he's making, or end page-making mode", says: pageModeCancelWords, phone: "to Claude", typed: "to Claude", when: "in page-making mode", switches: ["JARVIS_PAGE_MODE"], hub: ["CANVAS_JARVIS_PAGES"] },
  { id: "page-mode-keep", matcher: "pageMode.endIn", kind: "keep", does: "end page-making mode and keep the page", says: keepWords, phone: "to Claude", typed: "to Claude", when: "in page-making mode", switches: ["JARVIS_PAGE_MODE"], hub: ["CANVAS_JARVIS_PAGES"] },
  { id: "page", matcher: "codeWordIn", kind: "page", does: "open a page on the wall", says: ["show me the weather", "show me the server", "show me the memory", "tomorrow's weather", "show me the weather on the wall"], parts: "show me [a page's or a tab's name], each one's words are under Every page in Settings on the wall", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "keep-page", matcher: "codeWordIn", kind: "keep page", does: "keep the page he made", says: keepWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_BUILT_PAGES"] },
  { id: "forget-page", matcher: "codeWordIn", kind: "forget page", does: "forget a page he kept", says: ["forget the tomorrow page"], parts: "forget the [kept page's name] page", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_BUILT_PAGES"] },
  { id: "back", matcher: "codeWordIn", kind: "back", does: "close the page on the wall", says: backWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "up-a-level", matcher: "codeWordIn", kind: "page move", is: { move: "up" }, does: "go up on the wall, from a page to the list of every page", says: upLevelWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL", "WALL_TRACKPAD"] },
  { id: "next-tab", matcher: "codeWordIn", kind: "page move", is: { move: "nexttab" }, does: "go to the next tab of the page on the wall, or of its main page when none is open", says: nextTabWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "previous-tab", matcher: "codeWordIn", kind: "page move", is: { move: "previoustab" }, does: "go back a tab on the page on the wall, or on its main page when none is open", says: previousTabWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "tab-name", matcher: "openTabOf", kind: "tab", does: "go to a tab of the page that's on the wall by its name alone", says: ["tonight", "tomorrow", "memory"], parts: "[a tab's name], as it's written along the bottom of the page", phone: "to Claude", typed: "to Claude", when: "while that page is on the wall", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "open-that", matcher: "codeWordIn", kind: "pointed", does: "open what the phone's wand points at", says: pointedWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  { id: "not-now", matcher: "snoozeWordOf", kind: "not now", does: "say what he just said by himself again in 30 minutes", says: ["not now", "tell me later", "remind me later"], when: "within 5 minutes of something he said by himself", phone: "asks first", typed: "to Claude", switches: [] },
  { id: "again-in", matcher: "snoozeWordOf", kind: "again in", does: "say what he just said by himself again later", says: ["again in an hour", "say that again in 20 minutes", "tell me in half an hour"], parts: "again in [up to 4 hours]", when: "within 5 minutes of something he said by himself", phone: "asks first", typed: "to Claude", switches: [] },
  { id: "that-wall", matcher: "that.wordIn", kind: "wall", does: "put his last answer on the wall as a card", says: ["put that on the wall", "show that on the wall"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["CANVAS"] },
  { id: "that-phone", matcher: "that.wordIn", kind: "phone", does: "send his last answer to the phone's inbox", says: ["send that to my phone", "send it to my phone"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["PHONE_INBOX"] },
  { id: "that-brain", matcher: "that.wordIn", kind: "brain", does: "save his last answer to the brain's inbox", says: ["save that to the brain", "save that in the brain"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["MEMORY_UPLOAD"] },
  { id: "list-add", matcher: "lists.wordIn", kind: "add", does: "add things to your shopping list, or to another list you already have (a new one is started by asking Claude); and always splits, so salt and vinegar crisps is two things", says: ["add milk to the shopping list", "put milk on my list", "add milk and eggs to the shopping list", "add paint to the diy list"], parts: "add [a thing, or up to five with and between] to the [shopping] list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LISTS"] },
  { id: "list-read", matcher: "lists.wordIn", kind: "read", does: "read out what's on a list: the first six, then how many more", says: ["what's on the shopping list?", "read me the shopping list", "what's on my list?"], phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LISTS"] },
  { id: "list-remove", matcher: "lists.wordIn", kind: "remove", does: "take one thing off a list", says: ["take milk off the shopping list", "cross milk off my list", "remove milk from the shopping list"], parts: "take [a thing] off the [shopping] list", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["LISTS"] },
  { id: "list-clear", matcher: "lists.wordIn", kind: "clear", does: "empty a list, once you've said it twice within 30 seconds", says: ["clear the shopping list", "empty the shopping list"], phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["LISTS"] },
  { id: "review-start", matcher: "pageReview.wordIn", kind: "start", does: "start the page review: put the next page you haven't sorted up on the wall", says: reviewWords.start, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "review-next", matcher: "pageReview.wordIn", kind: "next", does: "put the next page you haven't sorted up on the wall", says: reviewWords.next, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "review-finished", matcher: "pageReview.wordIn", kind: "finished", does: "sort the page that's on the wall as finished", says: reviewWords.finished, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "review-needs-work", matcher: "pageReview.wordIn", kind: "needs work", does: "sort the page that's on the wall as needing work (type the note on your phone)", says: reviewWords["needs work"], phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "review-bin", matcher: "pageReview.wordIn", kind: "bin", does: "bin the page that's on the wall, so it isn't opened or offered until you bring it back", says: reviewWords.bin, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "review-unbin", matcher: "pageReview.wordIn", kind: "unbin", does: "bring the binned page that's on the wall back, as not reviewed", says: reviewWords.unbin, phone: "says why", typed: "to Claude", switches: [], viaHub: true, hub: ["PAGE_REVIEW"] },
  { id: "conversation", matcher: "conversationWordIn", kind: "start", does: "keep listening while you keep talking, with no Hey Jarvis, only your voice", says: conversationStartWords, phone: "says why", typed: "to Claude", switches: ["JARVIS_CONVERSATION", "JARVIS_VOICES"] },
  { id: "conversation-end", matcher: "conversationWordIn", kind: "end", does: "end conversation mode", says: conversationEndWords, phone: "to Claude", typed: "to Claude", when: "in conversation mode", switches: ["JARVIS_CONVERSATION"] },
  { id: "door-stop", matcher: "doorStopIn", kind: "door stop", does: "stop the door where it is", says: doorStopWords, phone: "says why", typed: "to Claude", switches: [], viaHub: true },
  { id: "stop", matcher: "stopWordIn", kind: "stop", does: "stop him talking, and ask nothing; a robot being driven and a moving door stop too", says: stopWords, phone: "says why", typed: "to Claude", switches: ["JARVIS_INTERRUPT"] },
  { id: "never-mind", matcher: "codeWordIn", kind: "never mind", does: "drop it, with no follow-up", says: neverMindWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "trains", matcher: "codeWordIn", kind: "trains", does: "read the next trains", says: trainWords, parts: "[tell me, check or what are] the trains", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["TRAINS"] },
  { id: "server-check", matcher: "codeWordIn", kind: "server", does: "say the server check", says: serverWords, phone: "asks first", typed: "to Claude", switches: [], viaHub: true },
  { id: "server-explain", matcher: "codeWordIn", kind: "explain", does: "ask Claude on your plan what's wrong with the server", says: explainWords, phone: "asks first", typed: "to Claude", switches: ["JARVIS_EXPLAIN"], hub: ["EXPLAIN"] },
  { id: "stop-listening", matcher: "codeWordIn", kind: "stop listening", does: "mute the room's microphone", says: ["stop listening"], phone: "says why", typed: "to Claude", switches: [] },
  { id: "brain-questions", matcher: "codeWordIn", kind: "questions", does: "ask you a gap question or two about your brain", says: questionWords, phone: "says why", typed: "to Claude", switches: [], viaHub: true },
  { id: "time", matcher: "codeWordIn", kind: "time", does: "say the time", says: timeWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "date", matcher: "codeWordIn", kind: "date", does: "say the date", says: dateWords, phone: "asks first", typed: "to Claude", switches: [] },
  { id: "look-up", matcher: "codeWordIn", kind: "look up", does: "look it up on the web", says: ["look up how tall giraffes are", "search the web for the best pizza dough", "google when the clocks change"], parts: "look up [any question]", phone: "to Claude", typed: "to Claude", switches: ["JARVIS_WEB"] },
  { id: "dogs-fed", matcher: "codeWordIn", kind: "dogs", is: { what: "fed", asked: false }, does: "log that the dogs were fed", says: ["i've fed the dogs", "the dogs have been fed", "the dogs have had their dinner"], parts: "I've fed the dogs", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["DOG_LOG"] },
  { id: "dogs-walked", matcher: "codeWordIn", kind: "dogs", is: { what: "walked", asked: false }, does: "log that the dogs were walked", says: ["i've walked the dogs", "we took the dogs out", "the dogs have been walked"], parts: "I've walked the dogs", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["DOG_LOG"] },
  { id: "dogs-fed-asked", matcher: "codeWordIn", kind: "dogs", is: { what: "fed", asked: true }, does: "say when the dogs were fed", says: ["has anyone fed the dogs?", "when were the dogs last fed?", "have the dogs been fed today?"], parts: "has anyone fed the dogs?", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["DOG_LOG"] },
  { id: "dogs-walked-asked", matcher: "codeWordIn", kind: "dogs", is: { what: "walked", asked: true }, does: "say when the dogs were walked", says: ["have the dogs been walked?", "has anyone taken the dogs out today?", "when were the dogs last walked?"], parts: "have the dogs been walked?", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["DOG_LOG"] },
  { id: "slideshow", matcher: "codeWordIn", kind: "slideshow", does: "start a slideshow of pages on the wall", says: ["show me the data pages", "show me the visual pages every 30 seconds", "show me what's on"], parts: "show me the [visual, data or other set] pages, every [any time], shuffled", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_PAGE_SETS"] },
  show("next", nextWords, "go to the next page"),
  show("back", previousWords, "go back a page"),
  show("pause", pauseWords, "pause the slideshow"),
  show("stay", stayWords, "stay on this page"),
  show("go on", goOnWords, "carry on with the slideshow"),
  show("stop", showStopWords, "stop the slideshow"),
  { id: "page-for", matcher: "moreOf", kind: "page for", does: "show a page for a while", says: ["show me the weather for a minute", "open the server for 30 seconds then go back", "show me the weather for a minute and a half"], parts: "show me [a page's name] for [10 seconds to 10 minutes]", phone: "asks first", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL"] },
  music("pause", "pause the music"),
  music("play", "carry on playing the music"),
  music("next", "skip to the next song"),
  music("previous", "go back a song"),
  { id: "music-volume", matcher: "moreOf", kind: "volume", does: "set the music's volume", says: ["set the music volume to 40", "spotify volume 25 percent"], parts: "set the music volume to [a number]", phone: "asks first", typed: "to Claude", switches: ["JARVIS_HUB_ACTIONS"], hub: ["SPOTIFY"] },
  { id: "teach", matcher: "teachIn", kind: "yes", does: "teach you the last patch, a question at a time", says: teachWords, phone: "says why", typed: "to Claude", switches: ["JARVIS_TEACH"], hub: ["TEACH"] },
  { id: "quiz", matcher: "quizWordIn", kind: "start", does: "quiz you on your server: five questions, marked, with what you missed", says: quizStartExamples, parts: "quiz me on [my server, or a part: the setup, security, privacy, Jarvis, the microphone, the wall, the phone, trains, patches, the API, my day or health]", phone: "as a question", typed: "to Claude", switches: [] },
  { id: "quiz-stop", matcher: "quizWordIn", kind: "stop", does: "end the quiz and give your score", says: quizStopWords, phone: "as a question", typed: "his code", when: "during a quiz", switches: [] },
  { id: "what-did-i-miss", matcher: "missedOr", kind: "yes", does: "ask Claude what you missed, with what he said since you last spoke", says: missedWords, phone: "as a question", typed: "his code", switches: [] },
  { id: "hows-my-day", matcher: "dayOr", kind: "yes", does: "ask Claude for what's happened today and what's left, with what the hub has for today", says: dayWords, phone: "as a question", typed: "to Claude", switches: [], viaHub: true },
  { id: "looking-at", matcher: "lookingOr", kind: "yes", does: "ask Claude what the page on the wall shows, with the hub's own explanation of it", says: lookingWords, phone: "as a question", typed: "to Claude", switches: [], viaHub: true, hub: ["WALL_LOOKING"] },
  { id: "no-i-meant", matcher: "correctedOr", kind: "yes", does: "tell Claude his last changes, so he puts them right", says: ["no, i meant the other one", "sorry, i meant tomorrow", "not that, i wanted the kitchen light"], parts: "no, I meant [what you meant]", phone: "as a question", typed: "his code", when: "after a request where he changed something", switches: [] },
  { id: "how-could-you-improve", matcher: "improveOr", kind: "yes", does: "ask Claude for up to three fixes from the can't-do list", says: improveWords, phone: "as a question", typed: "his code", switches: [] },
];

function isOn(switches: Readonly<Record<string, string>>, name: string): boolean {
  const value = switches[name];
  return value !== undefined && value !== "off";
}

export function phrasesNow(switches: Readonly<Record<string, string>>, list: readonly Phrase[] = phrases): PhraseView[] {
  const room = isOn(switches, "JARVIS_EARS");
  const phone = isOn(switches, "TALK");
  return list
    .filter((phrase) => (phrase.viaHub !== true || isOn(switches, hubThere)) && phrase.switches.every((name) => (name === "JARVIS_EARS" ? switches[name] === "wake" : isOn(switches, name))) && (phrase.hub ?? []).every((name) => !followedNames.includes(name) || isOn(switches, name)))
    .map((phrase): PhraseView => {
      const anyTime = (phrase.id === "show-next" || phrase.id === "show-back") && isOn(switches, hubSwitchOf("trackpad"));
      return { id: phrase.id, does: phrase.does, says: phrase.says.filter((words) => !anyTime || /\bpage\b/.test(words)), parts: phrase.parts ?? null, room, phone: phone ? phrase.phone : null, typed: phrase.typed, when: anyTime ? null : (phrase.when ?? null), switches: [], hub: [...(phrase.hub ?? [])] };
    })
    .filter((view) => view.room || (view.phone !== null && view.phone !== "to Claude") || view.typed === "his code");
}

export const spokenSamples = ["time", "trains", "page", "note", "never-mind", "say-again"];
export const phrasesFailedSay = "The hub didn't take the full list, so ask me again in a minute.";

export function phrasesSay(shown: readonly PhraseView[], told: boolean): string {
  if (shown.length === 0) return "None of my code words are on right now.";
  const picked = [...spokenSamples.flatMap((id) => shown.filter((view) => view.id === id && view.id !== "what-can-i-say")), ...shown.filter((view) => !spokenSamples.includes(view.id) && view.id !== "what-can-i-say")].slice(0, 3).map((view) => `"${view.says[0]}"`);
  const listed = picked.length === 1 ? picked[0] : `${picked.slice(0, -1).join(", ")} or ${picked[picked.length - 1]}`;
  return `You can say things like ${listed}. ${told ? `The full list of ${shown.length} is on your phone.` : phrasesFailedSay}`;
}

export const phrasesEveryMs = 5 * 60_000;
export const phrasesTimeoutMs = 5_000;
export const phrasesOffWhy = "this hub is older than Jarvis and has the list switched off";

export type PhrasesSend = (shown: readonly PhraseView[], signal: AbortSignal) => Promise<void>;
export type PhrasesTeller = { told(): boolean; now(shown: readonly PhraseView[]): void; close(): void };

export function phrasesToHub(token: string, url = hubApiUrl): PhrasesSend {
  return async (shown, signal) => {
    const response = await fetch(`${url}/phrases`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ phrases: shown }), redirect: "error", signal });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) throw new Error(phrasesOffWhy);
    if (response.status === 401) throw new Error("the hub refused his token");
    if (response.status === 400) throw new Error("the hub didn't take the list, so the API may be older than Jarvis");
    if (response.status !== 200) throw new Error(`the hub answered ${response.status}`);
  };
}

export function tellPhrases(options: { send: PhrasesSend; shown: readonly PhraseView[]; note: (line: string) => void; everyMs?: number; timeoutMs?: number }): PhrasesTeller {
  const closing = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown = options.shown;
  let told = false;
  let failing: string | null = null;
  const once = async () => {
    clearTimeout(timer);
    const sending = shown;
    try {
      await options.send(sending, AbortSignal.any([closing.signal, AbortSignal.timeout(options.timeoutMs ?? phrasesTimeoutMs)]));
      if (failing !== null) options.note("told the hub the list of what you can say");
      told = sending === shown;
      failing = null;
    } catch (error) {
      if (closing.signal.aborted) return;
      const why = error instanceof Error && error.name !== "TimeoutError" ? error.message : "the hub didn't answer in time";
      const minutes = Math.max(1, Math.round((options.everyMs ?? phrasesEveryMs) / 60_000));
      if (why !== failing) options.note(`couldn't tell the hub the list of what you can say: ${why}; trying again every ${minutes === 1 ? "minute" : `${minutes} minutes`}`);
      told = false;
      failing = why;
    }
    if (!closing.signal.aborted && sending === shown) timer = setTimeout(() => void once(), options.everyMs ?? phrasesEveryMs);
  };
  void once();
  return {
    told: () => told,
    now(list) {
      if (closing.signal.aborted || JSON.stringify(list) === JSON.stringify(shown)) return;
      shown = list;
      told = false;
      void once();
    },
    close() {
      closing.abort();
      if (timer !== undefined) clearTimeout(timer);
    },
  };
}
