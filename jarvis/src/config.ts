import { researchSetting } from "./research-config.js";
import { freshLeast, freshMost } from "./hearing.js";
import { cacheLifetimes, type LongCache } from "./cache.js";
import { readHouseSoundsMode } from "./house-sounds.js";
import { webHelpers, webModes, type WebBy, type WebMode } from "./look-up.js";
import { afterOutsideModes, type AfterOutside } from "./look-up-tool.js";
import { mostLimitUsd, readLimit, type SpendLimits } from "./spend.js";

export const brainDir = "/brain";

export const engines = ["sdk", "api"] as const;
export const wallPagesChoices = ["off", "words", "on"] as const;
export const effortChoices = ["off", "low", "medium", "high"] as const;
export type Effort = Exclude<(typeof effortChoices)[number], "off">;

export type WallPages = (typeof wallPagesChoices)[number];

export type Engine = (typeof engines)[number];

export const thinkingHistories = ["keep", "drop"] as const;
export type ThinkingHistory = (typeof thinkingHistories)[number];

export const chatModes = ["fresh", "resume"] as const;
export type ChatMode = (typeof chatModes)[number];

export const lengthHintModes = ["note", "jarvis"] as const;
export type LengthHints = (typeof lengthHintModes)[number];

export const hubToolsModes = ["off", "on"] as const;
export type HubToolsMode = (typeof hubToolsModes)[number];

export const hubActionsModes = ["off", "on"] as const;
export type HubActionsMode = (typeof hubActionsModes)[number];

export const sessionNotesModes = ["off", "on"] as const;
export type SessionNotesMode = (typeof sessionNotesModes)[number];

export const voiceModes = ["off", "kokoro", "piper"] as const;
export type VoiceMode = (typeof voiceModes)[number];

export const speechStarts = ["sentence", "clause"] as const;
export type SpeechStart = (typeof speechStarts)[number];

export const speechStops = ["now", "sentence"] as const;
export type SpeechStop = (typeof speechStops)[number];

export const speechBundleModes = ["off", "on"] as const;
export type SpeechBundleMode = (typeof speechBundleModes)[number];

export const spokenStyleModes = ["off", "on"] as const;
export type SpokenStyleMode = (typeof spokenStyleModes)[number];
export const liveFactsModes = ["off", "on"] as const;
export type LiveFactsMode = (typeof liveFactsModes)[number];
export const personaNamePattern = /^[a-z0-9][a-z0-9-]{0,39}$/;

export const musicYesModes = ["changes", "all"] as const;
export type MusicYes = (typeof musicYesModes)[number];

export const earsModes = ["off", "push", "wake"] as const;
export type EarsMode = (typeof earsModes)[number];

export const otherVoicesModes = ["answer", "name", "guest"] as const;
export type OtherVoices = (typeof otherVoicesModes)[number];

export type Config = {
  apiKey: string;
  engine: Engine;
  thinkingHistory: ThinkingHistory;
  chats: ChatMode;
  lengthHints: LengthHints;
  lengthWarn: number;
  lengthCap: number | null;
  hubToken: string | null;
  hubActions: boolean;
  musicYes: MusicYes;
  reminderYes?: true;
  sessionNotes: boolean;
  voice: VoiceMode;
  kokoroVoice: string;
  kokoroSpeed: number;
  piperVoice: string;
  volume: number;
  speechStart: SpeechStart;
  speechStop: SpeechStop;
  speechBundle: boolean;
  spokenStyle: boolean;
  persona: string | null;
  liveFacts: boolean;
  filler: boolean;
  doneSounds?: true;
  instantLines?: true;
  ears: EarsMode;
  earsToken: string | null;
  followUp: number | null;
  conversation?: true;
  turnCheck: boolean;
  interrupt?: true;
  noFollowAfterFull?: true;
  spokenYes?: true;
  trainAlerts: boolean;
  brainQuestions: boolean;
  clock: boolean;
  intro: boolean;
  guest: boolean;
  modes: boolean;
  reminders: boolean;
  later?: true;
  snooze?: true;
  morning: boolean;
  voices: boolean;
  sessions: boolean;
  achievements?: true;
  voiceMore?: true;
  places?: true;
  canvas?: true;
  pages?: true;
  research?: true;
  pagesWeb?: true;
  pageMode?: true;
  pageLike?: true;
  better?: true;
  recapSunday?: true;
  bins?: true;
  disruptions?: true;
  saidAloud?: true;
  morningListen?: number;
  phoneWords?: true;
  tapAnswers?: true;
  volumes?: true;
  volumesShown?: true;
  missed?: true;
  daySummary?: true;
  closeLoop?: true;
  askFirst?: true;
  makeIdeas?: true;
  whatsNew?: true;
  phrases?: true;
  cantDo?: true;
  shortSpoken?: true;
  sayAgain?: true;
  journal?: true;
  why?: true;
  otherVoices: OtherVoices;
  digest: boolean;
  explain?: boolean;
  phone: boolean;
  wall: boolean;
  projector: boolean;
  wallPages: WallPages;
  wallBrain: boolean;
  musicBars?: true;
  houseSounds?: "on" | "say";
  web: WebMode;
  webBy: WebBy;
  foundOnly?: true;
  webToken: string | null;
  webLog: boolean;
  webAfterOutside?: AfterOutside;
  effort?: Effort;
  skipThinking?: true;
  cache?: LongCache;
  log: boolean;
  spend: SpendLimits | null;
  speaksOn?: "wall" | "both";
  timings?: true;
  teach?: true;
  patterns?: true;
  dogLog?: true;
  officeDays?: true;
  dayOff?: true;
  lookingAt?: true;
  routines?: true;
  stamps?: true;
  carefulHearing?: true;
  wakeWhy?: true;
  freshChat?: number;
  tvs?: true;
  wallPins?: true;
  pageMoves?: true;
  that?: true;
  lists?: true;
  pageReview?: true;
  pageSets?: "words" | "on";
  lockdown?: true;
  privacy?: true;
  deckbuilder?: true;
};

export const followUpSeconds = { least: 2, most: 15 };
export const morningListenSeconds = { least: 2, most: 20 };

export const defaultLengthWarn = 80_000;

export const defaultVolume = 80;

export const defaultKokoroVoice = "bm_george";

export const defaultKokoroSpeed = 1;

export const kokoroSpeeds = { min: 0.25, max: 4 };

export const defaultPiperVoice = "en_GB-alan-medium";

export const piperVoicePattern = /^[a-z]{2,3}_[A-Z]{2}-[a-z0-9_]+-(x_low|low|medium|high)$/;

export function readVolume(env: Record<string, string | undefined>): number {
  const text = env.JARVIS_VOLUME?.trim() || String(defaultVolume);
  if (!/^\d{1,3}$/.test(text) || Number(text) > 100) throw new Error(`JARVIS_VOLUME must be a whole number from 0 to 100, like 80, not "${text}"`);
  return Number(text);
}

function tokenCount(value: string): number | null {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
}

function isWebBy(value: string): value is WebBy {
  return (webHelpers as readonly string[]).includes(value);
}

function isWebMode(value: string): value is WebMode {
  return (webModes as readonly string[]).includes(value);
}

function isEngine(value: string): value is Engine {
  return (engines as readonly string[]).includes(value);
}

function isThinkingHistory(value: string): value is ThinkingHistory {
  return (thinkingHistories as readonly string[]).includes(value);
}

function isChatMode(value: string): value is ChatMode {
  return (chatModes as readonly string[]).includes(value);
}

function isLengthHints(value: string): value is LengthHints {
  return (lengthHintModes as readonly string[]).includes(value);
}

function isVoiceMode(value: string): value is VoiceMode {
  return (voiceModes as readonly string[]).includes(value);
}

function isSpeechStart(value: string): value is SpeechStart {
  return (speechStarts as readonly string[]).includes(value);
}

function isSpeechStop(value: string): value is SpeechStop {
  return (speechStops as readonly string[]).includes(value);
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const apiKey = env.ANTHROPIC_API_KEY ?? "";
  if (apiKey === "") throw new Error("Missing setting: ANTHROPIC_API_KEY");
  const engine = env.JARVIS_ENGINE?.trim() || "sdk";
  if (!isEngine(engine)) throw new Error(`JARVIS_ENGINE must be sdk or api, not "${engine}"`);
  const thinkingHistory = env.JARVIS_THINKING_HISTORY?.trim() || "keep";
  if (!isThinkingHistory(thinkingHistory)) throw new Error(`JARVIS_THINKING_HISTORY must be keep or drop, not "${thinkingHistory}"`);
  const chats = env.JARVIS_CHATS?.trim() || "fresh";
  if (!isChatMode(chats)) throw new Error(`JARVIS_CHATS must be fresh or resume, not "${chats}"`);
  const lengthHints = env.JARVIS_LENGTH_HINTS?.trim() || "note";
  if (!isLengthHints(lengthHints)) throw new Error(`JARVIS_LENGTH_HINTS must be note or jarvis, not "${lengthHints}"`);
  const warnText = env.JARVIS_LENGTH_WARN?.trim() || String(defaultLengthWarn);
  const lengthWarn = tokenCount(warnText);
  if (lengthWarn === null) throw new Error(`JARVIS_LENGTH_WARN must be a whole number of tokens above 0, like 80000, not "${warnText}"`);
  const capText = env.JARVIS_LENGTH_CAP?.trim() || "off";
  const lengthCap = capText === "off" ? null : tokenCount(capText);
  if (capText !== "off" && lengthCap === null) throw new Error(`JARVIS_LENGTH_CAP must be a whole number of tokens above 0, like 150000, or off, not "${capText}"`);
  const warnSource = env.JARVIS_LENGTH_WARN?.trim() ? "" : ", the default";
  if (lengthCap !== null && lengthCap <= lengthWarn) throw new Error(`JARVIS_LENGTH_CAP (${lengthCap}) must be above JARVIS_LENGTH_WARN (${lengthWarn}${warnSource})`);
  const hubTools = env.JARVIS_HUB_TOOLS?.trim() || "off";
  if (hubTools !== "on" && hubTools !== "off") throw new Error(`JARVIS_HUB_TOOLS must be on or off, not "${hubTools}"`);
  const token = env.API_TOKEN?.trim() ?? "";
  if (hubTools === "on" && token === "") throw new Error("JARVIS_HUB_TOOLS is on, but there's no API_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in");
  const hubActions = env.JARVIS_HUB_ACTIONS?.trim() || "off";
  if (hubActions !== "on" && hubActions !== "off") throw new Error(`JARVIS_HUB_ACTIONS must be on or off, not "${hubActions}"`);
  if (hubActions === "on" && hubTools !== "on") throw new Error("JARVIS_HUB_ACTIONS is on, but JARVIS_HUB_TOOLS is off. The actions come with the hub's tools, so turn both on");
  const musicYes = env.JARVIS_MUSIC_YES?.trim() || "changes";
  if (musicYes !== "changes" && musicYes !== "all") throw new Error(`JARVIS_MUSIC_YES must be changes or all, not "${musicYes}"`);
  const reminderYes = env.JARVIS_REMINDER_YES?.trim() || "off";
  if (reminderYes !== "off" && reminderYes !== "lures") throw new Error(`JARVIS_REMINDER_YES must be off or lures, not "${reminderYes}"`);
  if (reminderYes === "lures" && hubActions !== "on") throw new Error("JARVIS_REMINDER_YES is lures, but JARVIS_HUB_ACTIONS is off, and only the actions let him set reminders. Turn that on, or set JARVIS_REMINDER_YES=off");
  const sessionNotes = env.JARVIS_SESSION_NOTES?.trim() || "off";
  if (sessionNotes !== "on" && sessionNotes !== "off") throw new Error(`JARVIS_SESSION_NOTES must be on or off, not "${sessionNotes}"`);
  const voice = env.JARVIS_VOICE?.trim() || "off";
  if (!isVoiceMode(voice)) throw new Error(`JARVIS_VOICE must be off, kokoro or piper, not "${voice}"`);
  const kokoroVoice = env.JARVIS_KOKORO_VOICE?.trim() || defaultKokoroVoice;
  if (!/^[A-Za-z0-9_]+(\([0-9.]+\))?([+-][A-Za-z0-9_]+(\([0-9.]+\))?)*$/.test(kokoroVoice) || kokoroVoice.length > 200) throw new Error(`JARVIS_KOKORO_VOICE must be one of Kokoro's voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1), not "${kokoroVoice}"`);
  const speedText = env.JARVIS_KOKORO_SPEED?.trim() || String(defaultKokoroSpeed);
  const kokoroSpeed = Number(speedText);
  if (!/^[0-9]+(\.[0-9]+)?$/.test(speedText) || kokoroSpeed < kokoroSpeeds.min || kokoroSpeed > kokoroSpeeds.max) throw new Error(`JARVIS_KOKORO_SPEED must be a number from ${kokoroSpeeds.min} to ${kokoroSpeeds.max}, like 1 or 0.9, not "${speedText}"`);
  const piperVoice = env.JARVIS_PIPER_VOICE?.trim() || defaultPiperVoice;
  if (!piperVoicePattern.test(piperVoice)) throw new Error(`JARVIS_PIPER_VOICE must be a Piper voice name, its language, speaker and quality, like ${defaultPiperVoice}, not "${piperVoice}"`);
  const volume = readVolume(env);
  const speechStart = env.JARVIS_SPEECH_START?.trim() || "sentence";
  if (!isSpeechStart(speechStart)) throw new Error(`JARVIS_SPEECH_START must be sentence or clause, not "${speechStart}"`);
  const speechStop = env.JARVIS_SPEECH_STOP?.trim() || "now";
  if (!isSpeechStop(speechStop)) throw new Error(`JARVIS_SPEECH_STOP must be now or sentence, not "${speechStop}"`);
  const speechBundle = env.JARVIS_SPEECH_BUNDLE?.trim() || "off";
  if (speechBundle !== "on" && speechBundle !== "off") throw new Error(`JARVIS_SPEECH_BUNDLE must be on or off, not "${speechBundle}"`);
  const spokenStyle = env.JARVIS_SPOKEN_STYLE?.trim() || "off";
  if (spokenStyle !== "on" && spokenStyle !== "off") throw new Error(`JARVIS_SPOKEN_STYLE must be on or off, not "${spokenStyle}"`);
  const persona = env.JARVIS_PERSONA?.trim() || "off";
  if (persona !== "off" && !personaNamePattern.test(persona)) throw new Error(`JARVIS_PERSONA must be off or the name of a file in jarvis/persona/ without the .md, in lowercase letters, numbers and dashes, like butler, not "${persona}"`);
  const liveFacts = env.JARVIS_LIVE_FACTS?.trim() || "off";
  if (liveFacts !== "on" && liveFacts !== "off") throw new Error(`JARVIS_LIVE_FACTS must be on or off, not "${liveFacts}"`);
  const filler = env.JARVIS_FILLER?.trim() || "off";
  if (filler !== "on" && filler !== "off") throw new Error(`JARVIS_FILLER must be on or off, not "${filler}"`);
  const doneSounds = env.JARVIS_DONE_SOUNDS?.trim() || "off";
  if (doneSounds !== "on" && doneSounds !== "off") throw new Error(`JARVIS_DONE_SOUNDS must be on or off, not "${doneSounds}"`);
  const instantLines = env.JARVIS_INSTANT_LINES?.trim() || "off";
  if (instantLines !== "on" && instantLines !== "off") throw new Error(`JARVIS_INSTANT_LINES must be on or off, not "${instantLines}"`);
  const ears = env.JARVIS_EARS?.trim() || "off";
  if (ears !== "off" && ears !== "push" && ears !== "wake") throw new Error(`JARVIS_EARS must be off, push or wake, not "${ears}"`);
  const earsToken = env.EARS_TOKEN?.trim() ?? "";
  if (ears !== "off" && earsToken === "") throw new Error(`JARVIS_EARS is ${ears}, but there's no EARS_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from ears/.env`);
  const followText = env.JARVIS_FOLLOW_UP?.trim() || "off";
  const followUp = followText === "off" ? null : Number(followText);
  if (followUp !== null && (!/^[0-9]+$/.test(followText) || followUp < followUpSeconds.least || followUp > followUpSeconds.most)) throw new Error(`JARVIS_FOLLOW_UP must be off or a whole number of seconds from ${followUpSeconds.least} to ${followUpSeconds.most}, like 5, not "${followText}"`);
  if (followUp !== null && ears !== "wake") throw new Error(`JARVIS_FOLLOW_UP is ${followUp}, but follow-ups come after questions asked with the wake word, so they need JARVIS_EARS=wake. Set that, or set JARVIS_FOLLOW_UP=off`);
  const noFollowAfterFull = env.JARVIS_NO_FOLLOW_AFTER_FULL?.trim() || "off";
  if (noFollowAfterFull !== "on" && noFollowAfterFull !== "off") throw new Error(`JARVIS_NO_FOLLOW_AFTER_FULL must be on or off, not "${noFollowAfterFull}"`);
  if (noFollowAfterFull === "on" && followUp === null) throw new Error("JARVIS_NO_FOLLOW_AFTER_FULL is on, but it only stops the follow-up window opening after a recording that ran to ears's length limit, so it needs JARVIS_FOLLOW_UP set. Set that, or set JARVIS_NO_FOLLOW_AFTER_FULL=off");
  const spokenYes = env.JARVIS_SPOKEN_YES?.trim() || "off";
  if (spokenYes !== "on" && spokenYes !== "off") throw new Error(`JARVIS_SPOKEN_YES must be on or off, not "${spokenYes}"`);
  if (spokenYes === "on" && ears !== "wake") throw new Error("JARVIS_SPOKEN_YES is on, but he listens for your yes the way he listens for a follow-up, which needs the wake word, so it needs JARVIS_EARS=wake. Set that, or set JARVIS_SPOKEN_YES=off");
  const conversation = env.JARVIS_CONVERSATION?.trim() || "off";
  if (conversation !== "on" && conversation !== "off") throw new Error(`JARVIS_CONVERSATION must be on or off, not "${conversation}"`);
  if (conversation === "on" && followUp === null) throw new Error("JARVIS_CONVERSATION is on, but conversation mode keeps opening the follow-up window, so it needs JARVIS_FOLLOW_UP set (and JARVIS_EARS=wake). Set those, or set JARVIS_CONVERSATION=off");
  const turnCheck = env.JARVIS_TURN_CHECK?.trim() || "off";
  if (turnCheck !== "on" && turnCheck !== "off") throw new Error(`JARVIS_TURN_CHECK must be on or off, not "${turnCheck}"`);
  if (turnCheck === "on" && ears !== "wake") throw new Error("JARVIS_TURN_CHECK is on, but it judges recordings made after the wake word, so it needs JARVIS_EARS=wake. Set that, or set JARVIS_TURN_CHECK=off");
  const interrupt = env.JARVIS_INTERRUPT?.trim() || "off";
  if (interrupt !== "on" && interrupt !== "off") throw new Error(`JARVIS_INTERRUPT must be on or off, not "${interrupt}"`);
  if (interrupt === "on" && ears !== "wake") throw new Error("JARVIS_INTERRUPT is on, but you cut him off by saying Hey Jarvis while he speaks, so it needs JARVIS_EARS=wake. Set that, or set JARVIS_INTERRUPT=off");
  const trainAlerts = env.JARVIS_TRAIN_ALERTS?.trim() || "off";
  if (trainAlerts !== "on" && trainAlerts !== "off") throw new Error(`JARVIS_TRAIN_ALERTS must be on or off, not "${trainAlerts}"`);
  if (trainAlerts === "on" && hubTools !== "on") throw new Error("JARVIS_TRAIN_ALERTS is on, but train changes come from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TRAIN_ALERTS=off");
  const brainQuestions = env.JARVIS_BRAIN_QUESTIONS?.trim() || "off";
  if (brainQuestions !== "on" && brainQuestions !== "off") throw new Error(`JARVIS_BRAIN_QUESTIONS must be on or off, not "${brainQuestions}"`);
  if (brainQuestions === "on" && hubTools !== "on") throw new Error("JARVIS_BRAIN_QUESTIONS is on, but your answers go to the brain's inbox through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_BRAIN_QUESTIONS=off");
  const log = env.JARVIS_LOG ?? "";
  if (log === "") throw new Error("Missing setting: JARVIS_LOG (on or off)");
  if (log !== "on" && log !== "off") throw new Error(`JARVIS_LOG must be on or off, not "${log}"`);
  const clock = env.JARVIS_CLOCK?.trim() || "off";
  if (clock !== "on" && clock !== "off") throw new Error(`JARVIS_CLOCK must be on or off, not "${clock}"`);
  const intro = env.JARVIS_INTRO?.trim() || "off";
  if (intro !== "on" && intro !== "off") throw new Error(`JARVIS_INTRO must be on or off, not "${intro}"`);
  const guest = env.JARVIS_GUEST?.trim() || "off";
  if (guest !== "on" && guest !== "off") throw new Error(`JARVIS_GUEST must be on or off, not "${guest}"`);
  const modes = env.JARVIS_MODES?.trim() || "off";
  if (modes !== "on" && modes !== "off") throw new Error(`JARVIS_MODES must be on or off, not "${modes}"`);
  if (modes === "on" && hubTools !== "on") throw new Error("JARVIS_MODES is on, but modes live in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_MODES=off");
  const reminders = env.JARVIS_REMINDERS?.trim() || "off";
  if (reminders !== "on" && reminders !== "off") throw new Error(`JARVIS_REMINDERS must be on or off, not "${reminders}"`);
  if (reminders === "on" && hubTools !== "on") throw new Error("JARVIS_REMINDERS is on, but reminders live in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_REMINDERS=off");
  const later = env.JARVIS_LATER?.trim() || "off";
  if (later !== "on" && later !== "off") throw new Error(`JARVIS_LATER must be on or off, not "${later}"`);
  if (later === "on" && (reminders !== "on" || hubActions !== "on")) throw new Error("JARVIS_LATER is on, but he hears what's due through the hub's reminders and sets it with the hub's actions, so it needs JARVIS_REMINDERS=on and JARVIS_HUB_ACTIONS=on too. Set those, or set JARVIS_LATER=off");
  const snooze = env.JARVIS_SNOOZE?.trim() || "off";
  if (snooze !== "on" && snooze !== "off") throw new Error(`JARVIS_SNOOZE must be on or off, not "${snooze}"`);
  const morning = env.JARVIS_MORNING?.trim() || "off";
  if (morning !== "on" && morning !== "off") throw new Error(`JARVIS_MORNING must be on or off, not "${morning}"`);
  if (morning === "on" && hubTools !== "on") throw new Error("JARVIS_MORNING is on, but the morning lives in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_MORNING=off");
  const voices = env.JARVIS_VOICES?.trim() || "off";
  if (voices !== "on" && voices !== "off") throw new Error(`JARVIS_VOICES must be on or off, not "${voices}"`);
  if (voices === "on" && ears === "off") throw new Error("JARVIS_VOICES is on, but voices come from ears, so it needs JARVIS_EARS=push or wake too. Set that, or set JARVIS_VOICES=off");
  const sessions = env.JARVIS_SESSIONS?.trim() || "off";
  if (sessions !== "on" && sessions !== "off") throw new Error(`JARVIS_SESSIONS must be on or off, not "${sessions}"`);
  if (sessions === "on" && hubTools !== "on") throw new Error("JARVIS_SESSIONS is on, but the session manager is the hub's, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_SESSIONS=off");
  const achievements = env.JARVIS_ACHIEVEMENTS?.trim() || "off";
  if (achievements !== "on" && achievements !== "off") throw new Error(`JARVIS_ACHIEVEMENTS must be on or off, not "${achievements}"`);
  if (achievements === "on" && hubTools !== "on") throw new Error("JARVIS_ACHIEVEMENTS is on, but the achievements come from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_ACHIEVEMENTS=off");
  const places = env.JARVIS_PLACES?.trim() || "off";
  if (places !== "on" && places !== "off") throw new Error(`JARVIS_PLACES must be on or off, not "${places}"`);
  if (places === "on" && hubTools !== "on") throw new Error("JARVIS_PLACES is on, but your places come from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PLACES=off");
  const canvas = env.JARVIS_CANVAS?.trim() || "off";
  if (canvas !== "on" && canvas !== "off") throw new Error(`JARVIS_CANVAS must be on or off, not "${canvas}"`);
  if (canvas === "on" && hubTools !== "on") throw new Error("JARVIS_CANVAS is on, but cards go up through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_CANVAS=off");
  const pages = env.JARVIS_PAGES?.trim() || "off";
  if (pages !== "on" && pages !== "off") throw new Error(`JARVIS_PAGES must be on or off, not "${pages}"`);
  if (pages === "on" && canvas !== "on") throw new Error("JARVIS_PAGES is on, but his pages go up through the hub like his cards, so it needs JARVIS_CANVAS=on too. Set that, or set JARVIS_PAGES=off");
  const pagesWeb = env.JARVIS_PAGES_WEB?.trim() || "off";
  if (pagesWeb !== "on" && pagesWeb !== "off") throw new Error(`JARVIS_PAGES_WEB must be on or off, not "${pagesWeb}"`);
  if (pagesWeb === "on" && pages !== "on") throw new Error("JARVIS_PAGES_WEB is on, but it lets the Claude Code that writes his pages search the web, so it needs JARVIS_PAGES=on too. Set that, or set JARVIS_PAGES_WEB=off");
  const pageMode = env.JARVIS_PAGE_MODE?.trim() || "off";
  if (pageMode !== "on" && pageMode !== "off") throw new Error(`JARVIS_PAGE_MODE must be on or off, not "${pageMode}"`);
  if (pageMode === "on" && (pages !== "on" || ears !== "wake")) throw new Error("JARVIS_PAGE_MODE is on, but page-making mode changes a page he makes and keeps listening without the wake word, so it needs JARVIS_PAGES=on and JARVIS_EARS=wake too. Set those, or set JARVIS_PAGE_MODE=off");
  const pageLike = env.JARVIS_PAGE_LIKE?.trim() || "off";
  if (pageLike !== "on" && pageLike !== "off") throw new Error(`JARVIS_PAGE_LIKE must be on or off, not "${pageLike}"`);
  if (pageLike === "on" && pages !== "on") throw new Error("JARVIS_PAGE_LIKE is on, but it makes a page in the look of one he made earlier, so it needs JARVIS_PAGES=on too. Set that, or set JARVIS_PAGE_LIKE=off");
  const recapSunday = env.JARVIS_RECAP_SUNDAY?.trim() || "off";
  if (recapSunday !== "on" && recapSunday !== "off") throw new Error(`JARVIS_RECAP_SUNDAY must be on or off, not "${recapSunday}"`);
  if (recapSunday === "on" && hubTools !== "on") throw new Error("JARVIS_RECAP_SUNDAY is on, but the recap comes from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_RECAP_SUNDAY=off");
  const bins = env.JARVIS_BINS?.trim() || "off";
  if (bins !== "on" && bins !== "off") throw new Error(`JARVIS_BINS must be on or off, not "${bins}"`);
  if (bins === "on" && hubTools !== "on") throw new Error("JARVIS_BINS is on, but the bin days come from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_BINS=off");
  const disruptions = env.JARVIS_DISRUPTIONS?.trim() || "off";
  if (disruptions !== "on" && disruptions !== "off") throw new Error(`JARVIS_DISRUPTIONS must be on or off, not "${disruptions}"`);
  if (disruptions === "on" && hubTools !== "on") throw new Error("JARVIS_DISRUPTIONS is on, but the heads-up comes from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DISRUPTIONS=off");
  const otherVoices = env.JARVIS_OTHER_VOICES?.trim() || "answer";
  if (!otherVoicesModes.includes(otherVoices as OtherVoices)) throw new Error(`JARVIS_OTHER_VOICES must be answer, name or guest, not "${otherVoices}"`);
  if (otherVoices !== "answer" && voices !== "on") throw new Error(`JARVIS_OTHER_VOICES is ${otherVoices}, but that needs JARVIS_VOICES=on. Set that, or set JARVIS_OTHER_VOICES=answer`);
  if (otherVoices === "guest" && guest !== "on") throw new Error("JARVIS_OTHER_VOICES is guest, but that needs JARVIS_GUEST=on. Set that, or set JARVIS_OTHER_VOICES to answer or name");
  const digest = env.JARVIS_DIGEST?.trim() || "off";
  if (digest !== "on" && digest !== "off") throw new Error(`JARVIS_DIGEST must be on or off, not "${digest}"`);
  const phone = env.JARVIS_PHONE?.trim() || "off";
  if (phone !== "on" && phone !== "off") throw new Error(`JARVIS_PHONE must be on or off, not "${phone}"`);
  if (phone === "on" && hubTools !== "on") throw new Error("JARVIS_PHONE is on, but recordings from the phone come through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PHONE=off");
  if (phone === "on" && ears === "off") throw new Error("JARVIS_PHONE is on, but recordings from the phone are turned into words by ears' Whisper, so it needs JARVIS_EARS=push or wake too. Set that, or set JARVIS_PHONE=off");
  const wall = env.JARVIS_WALL?.trim() || "off";
  if (wall !== "on" && wall !== "off") throw new Error(`JARVIS_WALL must be on or off, not "${wall}"`);
  if (wall === "on" && hubTools !== "on") throw new Error("JARVIS_WALL is on, but the wall reads him from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_WALL=off");
  const projector = env.JARVIS_PROJECTOR?.trim() || "off";
  if (projector !== "on" && projector !== "off") throw new Error(`JARVIS_PROJECTOR must be on or off, not "${projector}"`);
  if (projector === "on" && hubTools !== "on") throw new Error("JARVIS_PROJECTOR is on, but the projector is switched through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PROJECTOR=off");
  const wallPages = env.JARVIS_WALL_PAGES?.trim() || "off";
  if (!(wallPagesChoices as readonly string[]).includes(wallPages)) throw new Error(`JARVIS_WALL_PAGES must be off, words or on, not "${wallPages}"`);
  if (wallPages !== "off" && hubTools !== "on") throw new Error(`JARVIS_WALL_PAGES is ${wallPages}, but pages are opened through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_WALL_PAGES=off`);
  const pageSets = env.JARVIS_PAGE_SETS?.trim() || "off";
  if (!(wallPagesChoices as readonly string[]).includes(pageSets)) throw new Error(`JARVIS_PAGE_SETS must be off, words or on, not "${pageSets}"`);
  if (pageSets === "words" && wallPages === "off") throw new Error("JARVIS_PAGE_SETS is words, but slideshows are pages on the wall, so it needs JARVIS_WALL_PAGES set to words or on too. Set that, or set JARVIS_PAGE_SETS=off");
  if (pageSets === "on" && wallPages !== "on") throw new Error("JARVIS_PAGE_SETS is on, but his slideshow tools come with his wall page tool, so it needs JARVIS_WALL_PAGES=on too. Set that, or set JARVIS_PAGE_SETS to words or off");
  const wallBrain = env.JARVIS_WALL_BRAIN?.trim() || "off";
  if (wallBrain !== "on" && wallBrain !== "off") throw new Error(`JARVIS_WALL_BRAIN must be on or off, not "${wallBrain}"`);
  if (wallBrain === "on" && wall !== "on") throw new Error("JARVIS_WALL_BRAIN is on, but the brain's summary goes to the hub with his other news for the wall, so it needs JARVIS_WALL=on too. Set that, or set JARVIS_WALL_BRAIN=off");
  const musicBars = env.JARVIS_MUSIC_BARS?.trim() || "off";
  if (musicBars !== "on" && musicBars !== "off") throw new Error(`JARVIS_MUSIC_BARS must be on or off, not "${musicBars}"`);
  if (musicBars === "on" && (wall !== "on" || ears !== "wake")) throw new Error("JARVIS_MUSIC_BARS is on, but he passes the room's loudness from ears to the wall, so it needs JARVIS_WALL=on and JARVIS_EARS=wake too. Set those, or set JARVIS_MUSIC_BARS=off");
  const web = env.JARVIS_WEB?.trim() || "off";
  if (!isWebMode(web)) throw new Error(`JARVIS_WEB must be ${webModes.slice(0, -1).join(", ")} or ${webModes[webModes.length - 1]}, not "${web}"`);
  const webBy = env.JARVIS_WEB_BY?.trim() || "claude";
  if (!isWebBy(webBy)) throw new Error(`JARVIS_WEB_BY must be ${webHelpers.join(" or ")}, not "${webBy}"`);
  const needsToken = web !== "off" && webBy === "claude";
  const foundOnly = env.JARVIS_WEB_FOUND_ONLY?.trim() || "off";
  if (foundOnly !== "on" && foundOnly !== "off") throw new Error(`JARVIS_WEB_FOUND_ONLY must be on or off, not "${foundOnly}"`);
  if (foundOnly === "on" && !needsToken && pagesWeb !== "on") throw new Error("JARVIS_WEB_FOUND_ONLY is on, but it's about the sites Claude Code opens for his look-ups and his pages, so it needs JARVIS_WEB on with JARVIS_WEB_BY=claude, or JARVIS_PAGES_WEB=on. Set one of those, or set JARVIS_WEB_FOUND_ONLY=off");
  const webToken = env.JARVIS_WEB_TOKEN?.trim() || null;
  if (needsToken && webToken === null) throw new Error("Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which look-ups by Claude Code need");
  if (pages === "on" && webToken === null) throw new Error("Missing setting: JARVIS_WEB_TOKEN (the token claude setup-token prints), which pages by Claude Code need");
  if ((needsToken || pages === "on") && webToken !== null && /\s/.test(webToken)) throw new Error("JARVIS_WEB_TOKEN must be the token alone on one line, with no spaces in it");
  const better = env.JARVIS_BETTER?.trim() || "off";
  if (better !== "on" && better !== "off") throw new Error(`JARVIS_BETTER must be on or off, not "${better}"`);
  if (better === "on" && pages !== "on" && web !== "auto") throw new Error("JARVIS_BETTER is on, but it lets him ask for a better page or look-up on Opus, so it needs JARVIS_PAGES=on or JARVIS_WEB=auto too. Set one of those, or set JARVIS_BETTER=off");
  const webLog = env.JARVIS_WEB_LOG?.trim() || "off";
  if (webLog !== "on" && webLog !== "off") throw new Error(`JARVIS_WEB_LOG must be on or off, not "${webLog}"`);
  const effort = env.JARVIS_EFFORT?.trim() || "off";
  if (!(effortChoices as readonly string[]).includes(effort)) throw new Error(`JARVIS_EFFORT must be off, low, medium or high, not "${effort}"`);
  const skipThinking = env.JARVIS_SKIP_THINKING?.trim() || "off";
  if (skipThinking !== "on" && skipThinking !== "off") throw new Error(`JARVIS_SKIP_THINKING must be on or off, not "${skipThinking}"`);
  const cache = env.JARVIS_CACHE?.trim() || "5m";
  if (!(cacheLifetimes as readonly string[]).includes(cache)) throw new Error(`JARVIS_CACHE must be 5m or 1h, not "${cache}"`);
  const webAfterOutside = env.JARVIS_WEB_AFTER_OUTSIDE?.trim() || "off";
  if (!(afterOutsideModes as readonly string[]).includes(webAfterOutside)) throw new Error(`JARVIS_WEB_AFTER_OUTSIDE must be off, ask or block, not "${webAfterOutside}"`);
  if (webAfterOutside !== "off" && web !== "auto" && pagesWeb !== "on") throw new Error(`JARVIS_WEB_AFTER_OUTSIDE is ${webAfterOutside}, but it's about the look-ups he makes himself and the pages Claude Code makes with the web, so it needs JARVIS_WEB=auto or JARVIS_PAGES_WEB=on too. Set one of those, or set JARVIS_WEB_AFTER_OUTSIDE=off`);
  const spendSwitch = env.JARVIS_SPEND?.trim() || "off";
  if (spendSwitch !== "on" && spendSwitch !== "off") throw new Error(`JARVIS_SPEND must be on or off, not "${spendSwitch}"`);
  if (spendSwitch === "on" && log !== "on") throw new Error("JARVIS_SPEND is on, but his spend is added up from the answer log, so it needs JARVIS_LOG=on too. Set that, or set JARVIS_SPEND=off");
  if (spendSwitch === "on" && hubTools !== "on") throw new Error("JARVIS_SPEND is on, but his totals and warnings go to the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_SPEND=off");
  const spendLimit = (name: string): number | null => {
    const text = spendSwitch === "on" ? env[name]?.trim() || "" : "";
    if (text === "") return null;
    const usd = readLimit(text);
    if (usd === null) throw new Error(`${name} must be a number of US dollars above 0 and at most ${mostLimitUsd}, with at most two decimal places, like 5 or 2.50, not "${text}"`);
    return usd;
  };
  const explain = env.JARVIS_EXPLAIN?.trim() || "off";
  if (explain !== "on" && explain !== "off") throw new Error(`JARVIS_EXPLAIN must be on or off, not "${explain}"`);
  if (explain === "on" && hubTools !== "on") throw new Error("JARVIS_EXPLAIN is on, but the explanation is asked for through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_EXPLAIN=off");
  const teach = env.JARVIS_TEACH?.trim() || "off";
  if (teach !== "on" && teach !== "off") throw new Error(`JARVIS_TEACH must be on or off, not "${teach}"`);
  if (teach === "on" && hubTools !== "on") throw new Error("JARVIS_TEACH is on, but the last patch comes from the hub and your answers go to the brain's inbox through it, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TEACH=off");
  const spend = spendSwitch === "on" ? { day: spendLimit("JARVIS_SPEND_DAY"), month: spendLimit("JARVIS_SPEND_MONTH") } : null;
  const speaksOn = env.JARVIS_SPEAKS_ON?.trim() || "server";
  if (speaksOn !== "server" && speaksOn !== "wall" && speaksOn !== "both") throw new Error(`JARVIS_SPEAKS_ON must be server, wall or both, not "${speaksOn}"`);
  if (speaksOn !== "server" && voice === "off") throw new Error(`JARVIS_SPEAKS_ON is ${speaksOn}, but his voice is off, so there's nothing for the wall to play. Set JARVIS_VOICE=kokoro or piper, or set JARVIS_SPEAKS_ON=server`);
  if (speaksOn !== "server" && hubTools !== "on") throw new Error(`JARVIS_SPEAKS_ON is ${speaksOn}, but his voice reaches the wall through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_SPEAKS_ON=server`);
  const timings = env.JARVIS_TIMINGS?.trim() || "off";
  if (timings !== "on" && timings !== "off") throw new Error(`JARVIS_TIMINGS must be on or off, not "${timings}"`);
  if (timings === "on" && log !== "on") throw new Error("JARVIS_TIMINGS is on, but his timings come from the answer log, so it needs JARVIS_LOG=on too. Set that, or set JARVIS_TIMINGS=off");
  if (timings === "on" && hubTools !== "on") throw new Error("JARVIS_TIMINGS is on, but his timings go to the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TIMINGS=off");
  const patterns = env.JARVIS_PATTERNS?.trim() || "off";
  if (patterns !== "on" && patterns !== "off") throw new Error(`JARVIS_PATTERNS must be on or off, not "${patterns}"`);
  if (patterns === "on" && (hubTools !== "on" || hubActions !== "on")) throw new Error("JARVIS_PATTERNS is on, but he reads the patterns from the hub and offers them through its actions, so it needs JARVIS_HUB_TOOLS=on and JARVIS_HUB_ACTIONS=on too. Set those, or set JARVIS_PATTERNS=off");
  const houseSoundsSetting = env.JARVIS_HOUSE_SOUNDS?.trim() || "off";
  const houseSounds = readHouseSoundsMode(houseSoundsSetting, ears, hubTools);
  const dogLog = env.JARVIS_DOG_LOG?.trim() || "off";
  if (dogLog !== "on" && dogLog !== "off") throw new Error(`JARVIS_DOG_LOG must be on or off, not "${dogLog}"`);
  if (dogLog === "on" && hubTools !== "on") throw new Error("JARVIS_DOG_LOG is on, but the dog log is kept on the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DOG_LOG=off");
  const why = env.JARVIS_WHY?.trim() || "off";
  if (why !== "on" && why !== "off") throw new Error(`JARVIS_WHY must be on or off, not "${why}"`);
  const journal = env.JARVIS_JOURNAL?.trim() || "off";
  if (journal !== "on" && journal !== "off") throw new Error(`JARVIS_JOURNAL must be on or off, not "${journal}"`);
  const sayAgain = env.JARVIS_SAY_AGAIN?.trim() || "off";
  if (sayAgain !== "on" && sayAgain !== "off") throw new Error(`JARVIS_SAY_AGAIN must be on or off, not "${sayAgain}"`);
  const shortSpoken = env.JARVIS_SHORT_SPOKEN?.trim() || "off";
  if (shortSpoken !== "on" && shortSpoken !== "off") throw new Error(`JARVIS_SHORT_SPOKEN must be on or off, not "${shortSpoken}"`);
  const cantDo = env.JARVIS_CANT_DO?.trim() || "off";
  if (cantDo !== "on" && cantDo !== "off") throw new Error(`JARVIS_CANT_DO must be on or off, not "${cantDo}"`);
  const whatsNew = env.JARVIS_WHATS_NEW?.trim() || "off";
  if (whatsNew !== "on" && whatsNew !== "off") throw new Error(`JARVIS_WHATS_NEW must be on or off, not "${whatsNew}"`);
  const phrases = env.JARVIS_PHRASES?.trim() || "off";
  if (phrases !== "on" && phrases !== "off") throw new Error(`JARVIS_PHRASES must be on or off, not "${phrases}"`);
  if (phrases === "on" && hubTools !== "on") throw new Error("JARVIS_PHRASES is on, but the full list of what you can say goes to your phone through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PHRASES=off");
  const listenText = env.JARVIS_MORNING_LISTEN?.trim() || "off";
  const morningListen = listenText === "off" ? null : Number(listenText);
  if (morningListen !== null && (!/^[0-9]+$/.test(listenText) || morningListen < morningListenSeconds.least || morningListen > morningListenSeconds.most)) throw new Error(`JARVIS_MORNING_LISTEN must be off or a whole number of seconds from ${morningListenSeconds.least} to ${morningListenSeconds.most}, like 15, not "${listenText}"`);
  if (morningListen !== null && (morning !== "on" || followUp === null)) throw new Error(`JARVIS_MORNING_LISTEN is ${morningListen}, but it's how long he listens after each morning line, so it needs JARVIS_MORNING=on and JARVIS_FOLLOW_UP set. Set those, or set JARVIS_MORNING_LISTEN=off`);
  const phoneWords = env.JARVIS_PHONE_WORDS?.trim() || "off";
  if (phoneWords !== "on" && phoneWords !== "off") throw new Error(`JARVIS_PHONE_WORDS must be on or off, not "${phoneWords}"`);
  if (phoneWords === "on" && phone !== "on") throw new Error("JARVIS_PHONE_WORDS is on, but it's for questions from the phone, so it needs JARVIS_PHONE=on too. Set that, or set JARVIS_PHONE_WORDS=off");
  const tapAnswers = env.JARVIS_TAP_ANSWERS?.trim() || "off";
  if (tapAnswers !== "on" && tapAnswers !== "off") throw new Error(`JARVIS_TAP_ANSWERS must be on or off, not "${tapAnswers}"`);
  if (tapAnswers === "on" && phone !== "on") throw new Error("JARVIS_TAP_ANSWERS is on, but a tapped answer comes to him the way the phone's questions do, so it needs JARVIS_PHONE=on too. Set that, or set JARVIS_TAP_ANSWERS=off");
  const closeLoop = env.JARVIS_CLOSE_LOOP?.trim() || "off";
  if (closeLoop !== "on" && closeLoop !== "off") throw new Error(`JARVIS_CLOSE_LOOP must be on or off, not "${closeLoop}"`);
  const askFirst = env.JARVIS_ASK_FIRST?.trim() || "off";
  if (askFirst !== "on" && askFirst !== "off") throw new Error(`JARVIS_ASK_FIRST must be on or off, not "${askFirst}"`);
  const makeIdeas = env.JARVIS_MAKE_IDEAS?.trim() || "off";
  if (makeIdeas !== "on" && makeIdeas !== "off") throw new Error(`JARVIS_MAKE_IDEAS must be on or off, not "${makeIdeas}"`);
  const missed = env.JARVIS_MISSED?.trim() || "off";
  if (missed !== "on" && missed !== "off") throw new Error(`JARVIS_MISSED must be on or off, not "${missed}"`);
  const daySummary = env.JARVIS_DAY_SUMMARY?.trim() || "off";
  if (daySummary !== "on" && daySummary !== "off") throw new Error(`JARVIS_DAY_SUMMARY must be on or off, not "${daySummary}"`);
  if (daySummary === "on" && hubTools !== "on") throw new Error("JARVIS_DAY_SUMMARY is on, but your day comes from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DAY_SUMMARY=off");
  const volumes = env.JARVIS_VOLUMES?.trim() || "off";
  if (volumes !== "on" && volumes !== "off") throw new Error(`JARVIS_VOLUMES must be on or off, not "${volumes}"`);
  const volumesShown = env.JARVIS_VOLUMES_SHOWN?.trim() || "off";
  if (volumesShown !== "on" && volumesShown !== "off") throw new Error(`JARVIS_VOLUMES_SHOWN must be on or off, not "${volumesShown}"`);
  if (volumesShown === "on" && (volumes !== "on" || wall !== "on")) throw new Error("JARVIS_VOLUMES_SHOWN is on, but it sends his volumes to the hub with his switches for the Settings page, so it needs JARVIS_VOLUMES=on and JARVIS_WALL=on too. Set those, or set JARVIS_VOLUMES_SHOWN=off");
  const saidAloud = env.JARVIS_SAID_ALOUD?.trim() || "off";
  if (saidAloud !== "on" && saidAloud !== "off") throw new Error(`JARVIS_SAID_ALOUD must be on or off, not "${saidAloud}"`);
  const privacy = env.JARVIS_PRIVACY?.trim() || "off";
  if (privacy !== "on" && privacy !== "off") throw new Error(`JARVIS_PRIVACY must be on or off, not "${privacy}"`);
  if (privacy === "on" && hubTools !== "on") throw new Error("JARVIS_PRIVACY is on, but his logs' sizes go to the hub with his token, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PRIVACY=off");
  const officeDays = env.JARVIS_OFFICE_DAYS?.trim() || "off";
  if (officeDays !== "on" && officeDays !== "off") throw new Error(`JARVIS_OFFICE_DAYS must be on or off, not "${officeDays}"`);
  if (officeDays === "on" && hubTools !== "on") throw new Error("JARVIS_OFFICE_DAYS is on, but office days live in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_OFFICE_DAYS=off");
  const dayOff = env.JARVIS_DAY_OFF?.trim() || "off";
  if (dayOff !== "on" && dayOff !== "off") throw new Error(`JARVIS_DAY_OFF must be on or off, not "${dayOff}"`);
  if (dayOff === "on" && hubTools !== "on") throw new Error("JARVIS_DAY_OFF is on, but a day off is kept by the hub's morning and office days, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DAY_OFF=off");
  const stamps = env.JARVIS_STAMPS?.trim() || "off";
  if (stamps !== "on" && stamps !== "off") throw new Error(`JARVIS_STAMPS must be on or off, not "${stamps}"`);
  const carefulHearing = env.JARVIS_CAREFUL_HEARING?.trim() || "off";
  if (carefulHearing !== "on" && carefulHearing !== "off") throw new Error(`JARVIS_CAREFUL_HEARING must be on or off, not "${carefulHearing}"`);
  const wakeWhy = env.JARVIS_WAKE_WHY?.trim() || "off";
  if (wakeWhy !== "on" && wakeWhy !== "off") throw new Error(`JARVIS_WAKE_WHY must be on or off, not "${wakeWhy}"`);
  if (wakeWhy === "on" && ears !== "wake") throw new Error("JARVIS_WAKE_WHY is on, but it tells you about the wake word and marks false wakes in ears, so it needs JARVIS_EARS=wake. Set that, or set JARVIS_WAKE_WHY=off");
  const freshText = env.JARVIS_FRESH_CHAT?.trim() || "off";
  const freshChat = freshText === "off" ? null : /^\d{1,4}$/.test(freshText) ? Number(freshText) : Number.NaN;
  if (freshChat !== null && !(freshChat >= freshLeast && freshChat <= freshMost)) throw new Error(`JARVIS_FRESH_CHAT must be off, or a whole number of minutes from ${freshLeast} to ${freshMost}, like 180, not "${freshText}"`);
  const lookingAt = env.JARVIS_LOOKING_AT?.trim() || "off";
  if (lookingAt !== "on" && lookingAt !== "off") throw new Error(`JARVIS_LOOKING_AT must be on or off, not "${lookingAt}"`);
  if (lookingAt === "on" && hubTools !== "on") throw new Error("JARVIS_LOOKING_AT is on, but what's on the wall is read from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_LOOKING_AT=off");
  const routines = env.JARVIS_ROUTINES?.trim() || "off";
  if (routines !== "on" && routines !== "off") throw new Error(`JARVIS_ROUTINES must be on or off, not "${routines}"`);
  if (routines === "on" && hubTools !== "on") throw new Error("JARVIS_ROUTINES is on, but routines are kept by the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_ROUTINES=off");
  const voiceMore = env.JARVIS_VOICE_MORE?.trim() || "off";
  if (voiceMore !== "on" && voiceMore !== "off") throw new Error(`JARVIS_VOICE_MORE must be on or off, not "${voiceMore}"`);
  if (voiceMore === "on" && hubTools !== "on") throw new Error("JARVIS_VOICE_MORE is on, but the extra voice commands go through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_VOICE_MORE=off");
  const tvs = env.JARVIS_TVS?.trim() || "off";
  if (tvs !== "on" && tvs !== "off") throw new Error(`JARVIS_TVS must be on or off, not "${tvs}"`);
  if (tvs === "on" && hubTools !== "on") throw new Error("JARVIS_TVS is on, but the TVs are switched through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TVS=off");
  const wallPins = env.JARVIS_WALL_PINS?.trim() || "off";
  if (wallPins !== "on" && wallPins !== "off") throw new Error(`JARVIS_WALL_PINS must be on or off, not "${wallPins}"`);
  if (wallPins === "on" && hubTools !== "on") throw new Error("JARVIS_WALL_PINS is on, but kept pages live in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_WALL_PINS=off");
  const pageMoves = env.JARVIS_PAGE_MOVES?.trim() || "off";
  if (pageMoves !== "on" && pageMoves !== "off") throw new Error(`JARVIS_PAGE_MOVES must be on or off, not "${pageMoves}"`);
  if (pageMoves === "on" && wallPages === "off") throw new Error("JARVIS_PAGE_MOVES is on, but it moves pages on the wall, so it needs JARVIS_WALL_PAGES set to words or on too. Set that, or set JARVIS_PAGE_MOVES=off");
  const that = env.JARVIS_THAT?.trim() || "off";
  if (that !== "on" && that !== "off") throw new Error(`JARVIS_THAT must be on or off, not "${that}"`);
  if (that === "on" && hubTools !== "on") throw new Error("JARVIS_THAT is on, but the wall, your phone's inbox and the brain are reached through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_THAT=off");
  const lists = env.JARVIS_LISTS?.trim() || "off";
  if (lists !== "on" && lists !== "off") throw new Error(`JARVIS_LISTS must be on or off, not "${lists}"`);
  if (lists === "on" && hubTools !== "on") throw new Error("JARVIS_LISTS is on, but your lists are kept on the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_LISTS=off");
  const pageReview = env.JARVIS_PAGE_REVIEW?.trim() || "off";
  if (pageReview !== "on" && pageReview !== "off") throw new Error(`JARVIS_PAGE_REVIEW must be on or off, not "${pageReview}"`);
  if (pageReview === "on" && hubTools !== "on") throw new Error("JARVIS_PAGE_REVIEW is on, but the page review is kept on the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PAGE_REVIEW=off");
  const lockdown = env.JARVIS_LOCKDOWN?.trim() || "off";
  if (lockdown !== "on" && lockdown !== "off") throw new Error(`JARVIS_LOCKDOWN must be on or off, not "${lockdown}"`);
  if (lockdown === "on" && hubTools !== "on") throw new Error("JARVIS_LOCKDOWN is on, but the lockdown lives in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_LOCKDOWN=off");
  const research = researchSetting(env.JARVIS_RESEARCH?.trim() || "off", { webToken, hubTools: hubTools === "on", lockdown: lockdown === "on" });
  if (research && webToken !== null && /\s/.test(webToken)) throw new Error("JARVIS_WEB_TOKEN must be the token alone on one line, with no spaces in it");
  const deckbuilder = env.JARVIS_DECKBUILDER?.trim() || "off";
  if (deckbuilder !== "on" && deckbuilder !== "off") throw new Error(`JARVIS_DECKBUILDER must be on or off, not "${deckbuilder}"`);
  if (deckbuilder === "on" && hubTools !== "on") throw new Error("JARVIS_DECKBUILDER is on, but the deckbuilder's runs are kept on the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DECKBUILDER=off");
  return { apiKey, engine, thinkingHistory, chats, lengthHints, lengthWarn, lengthCap, hubToken: hubTools === "on" ? token : null, hubActions: hubActions === "on", musicYes, ...(reminderYes === "lures" ? { reminderYes: true as const } : {}), sessionNotes: sessionNotes === "on", voice, kokoroVoice, kokoroSpeed, piperVoice, volume, speechStart, speechStop, speechBundle: speechBundle === "on", spokenStyle: spokenStyle === "on", persona: persona === "off" ? null : persona, liveFacts: liveFacts === "on", filler: filler === "on", ...(doneSounds === "on" ? { doneSounds: true as const } : {}), ...(instantLines === "on" ? { instantLines: true as const } : {}), ears, earsToken: ears === "off" ? null : earsToken, followUp, ...(conversation === "on" ? { conversation: true as const } : {}), turnCheck: turnCheck === "on", ...(interrupt === "on" ? { interrupt: true as const } : {}), ...(noFollowAfterFull === "on" ? { noFollowAfterFull: true as const } : {}), ...(spokenYes === "on" ? { spokenYes: true as const } : {}), trainAlerts: trainAlerts === "on", brainQuestions: brainQuestions === "on", clock: clock === "on", digest: digest === "on", phone: phone === "on", wall: wall === "on", projector: projector === "on", wallPages: wallPages as WallPages, wallBrain: wallBrain === "on", intro: intro === "on", guest: guest === "on", modes: modes === "on", reminders: reminders === "on", ...(later === "on" ? { later: true as const } : {}), ...(snooze === "on" ? { snooze: true as const } : {}), morning: morning === "on", voices: voices === "on", sessions: sessions === "on", otherVoices: otherVoices as OtherVoices, web, webBy, ...(foundOnly === "on" ? { foundOnly: true as const } : {}), webToken: needsToken || pages === "on" || research ? webToken : null, webLog: webLog === "on", ...(webAfterOutside === "off" ? {} : { webAfterOutside: webAfterOutside as AfterOutside }), ...(effort === "off" ? {} : { effort: effort as Effort }), ...(skipThinking === "on" ? { skipThinking: true as const } : {}), ...(cache === "1h" ? { cache: "1h" as const } : {}), log: log === "on", spend, ...(speaksOn === "server" ? {} : { speaksOn }), ...(explain === "on" ? { explain: true } : {}), ...(timings === "on" ? { timings: true as const } : {}), ...(teach === "on" ? { teach: true as const } : {}), ...(patterns === "on" ? { patterns: true as const } : {}), ...(musicBars === "on" ? { musicBars: true as const } : {}), ...(dogLog === "on" ? { dogLog: true as const } : {}), ...(houseSounds === "off" ? {} : { houseSounds }), ...(officeDays === "on" ? { officeDays: true as const } : {}), ...(dayOff === "on" ? { dayOff: true as const } : {}), ...(lookingAt === "on" ? { lookingAt: true as const } : {}), ...(routines === "on" ? { routines: true as const } : {}), ...(stamps === "on" ? { stamps: true as const } : {}), ...(carefulHearing === "on" ? { carefulHearing: true as const } : {}), ...(wakeWhy === "on" ? { wakeWhy: true as const } : {}), ...(freshChat !== null ? { freshChat } : {}), ...(tvs === "on" ? { tvs: true as const } : {}), ...(wallPins === "on" ? { wallPins: true as const } : {}), ...(pageMoves === "on" ? { pageMoves: true as const } : {}), ...(that === "on" ? { that: true as const } : {}), ...(lists === "on" ? { lists: true as const } : {}), ...(pageReview === "on" ? { pageReview: true as const } : {}), ...(pageSets === "off" ? {} : { pageSets: pageSets as "words" | "on" }), ...(deckbuilder === "on" ? { deckbuilder: true as const } : {}), ...(achievements === "on" ? { achievements: true as const } : {}), ...(voiceMore === "on" ? { voiceMore: true as const } : {}), ...(lockdown === "on" ? { lockdown: true as const } : {}), ...(privacy === "on" ? { privacy: true as const } : {}), ...(places === "on" ? { places: true as const } : {}), ...(canvas === "on" ? { canvas: true as const } : {}), ...(pages === "on" ? { pages: true as const } : {}), ...(research ? { research: true as const } : {}), ...(pagesWeb === "on" ? { pagesWeb: true as const } : {}), ...(pageMode === "on" ? { pageMode: true as const } : {}), ...(pageLike === "on" ? { pageLike: true as const } : {}), ...(better === "on" ? { better: true as const } : {}), ...(recapSunday === "on" ? { recapSunday: true as const } : {}), ...(bins === "on" ? { bins: true as const } : {}), ...(disruptions === "on" ? { disruptions: true as const } : {}), ...(saidAloud === "on" ? { saidAloud: true as const } : {}), ...(morningListen === null ? {} : { morningListen }), ...(phoneWords === "on" ? { phoneWords: true as const } : {}), ...(tapAnswers === "on" ? { tapAnswers: true as const } : {}), ...(volumes === "on" ? { volumes: true as const } : {}), ...(volumesShown === "on" ? { volumesShown: true as const } : {}), ...(missed === "on" ? { missed: true as const } : {}), ...(daySummary === "on" ? { daySummary: true as const } : {}), ...(closeLoop === "on" ? { closeLoop: true as const } : {}), ...(askFirst === "on" ? { askFirst: true as const } : {}), ...(makeIdeas === "on" ? { makeIdeas: true as const } : {}), ...(whatsNew === "on" ? { whatsNew: true as const } : {}), ...(phrases === "on" ? { phrases: true as const } : {}), ...(cantDo === "on" ? { cantDo: true as const } : {}), ...(shortSpoken === "on" ? { shortSpoken: true as const } : {}), ...(sayAgain === "on" ? { sayAgain: true as const } : {}), ...(journal === "on" ? { journal: true as const } : {}), ...(why === "on" ? { why: true as const } : {}) };
}