import { researchSetting } from "./research-config.js";
import { freshLeast, freshMost } from "./hearing.js";
import { cacheLifetimes, type LongCache } from "./cache.js";
import { readHouseSoundsMode } from "./house-sounds.js";
import { webHelpers, webModes, type WebBy, type WebMode } from "./look-up.js";
import { afterOutsideModes, type AfterOutside } from "./look-up-tool.js";
import { mostLimitUsd, readLimit, type SpendLimits } from "./spend.js";

export const brainDir = "/brain";

export const engines = ["sdk", "api"] as const;
export const effortChoices = ["off", "low", "medium", "high"] as const;
export type Effort = Exclude<(typeof effortChoices)[number], "off">;

export type WallPages = "off" | "on";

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

export const voiceModes = ["off", "kokoro", "piper", "elevenlabs"] as const;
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
  elevenlabs?: { key: string; most: number };
  volume: number;
  speechStart: SpeechStart;
  speechStop: SpeechStop;
  persona: string | null;
  doneSounds?: true;
  ears: EarsMode;
  earsToken: string | null;
  followUp: number | null;
  conversation?: true;
  interrupt?: true;
  trainAlerts: boolean;
  brainQuestions: boolean;
  guest: boolean;
  modes: boolean;
  reminders: boolean;
  later?: true;
  morning: boolean;
  voices: boolean;
  sessions: boolean;
  achievements?: true;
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
  morningListen?: number;
  volumesShown?: true;
  daySummary?: true;
  makeIdeas?: true;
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
  spendLimits?: SpendLimits;
  spendLimitsUnread?: string[];
  spendLimitsIdle?: string[];
  speaksOn?: "wall" | "both";
  timings?: true;
  teach?: true;
  patterns?: true;
  dogLog?: true;
  officeDays?: true;
  dayOff?: true;
  routines?: true;
  freshChat?: number;
  tvs?: true;
  wallPins?: true;
  pageMoves?: true;
  lists?: true;
  lights?: true;
  printer?: true;
  emailReader?: true;
  driveMode?: true;
  jarvisDrives?: true;
  explainerFilms?: true;
  pageReview?: true;
  pageSets?: "on";
  lockdown?: true;
  privacy?: true;
  deckbuilder?: true;
};

export const builtInSettings = ["JARVIS_SPEECH_BUNDLE", "JARVIS_SPOKEN_STYLE", "JARVIS_SHORT_SPOKEN", "JARVIS_LIVE_FACTS", "JARVIS_INTRO", "JARVIS_CLOCK", "JARVIS_FILLER", "JARVIS_INSTANT_LINES", "JARVIS_VOLUMES", "JARVIS_SAID_ALOUD", "JARVIS_MISSED", "JARVIS_LOOKING_AT", "JARVIS_THAT", "JARVIS_ASK_FIRST", "JARVIS_CLOSE_LOOP", "JARVIS_SAY_AGAIN", "JARVIS_WHY", "JARVIS_JOURNAL", "JARVIS_CANT_DO", "JARVIS_WHATS_NEW", "JARVIS_PHRASES", "JARVIS_VOICE_MORE", "JARVIS_SNOOZE", "JARVIS_TURN_CHECK", "JARVIS_CAREFUL_HEARING", "JARVIS_NO_FOLLOW_AFTER_FULL", "JARVIS_SPOKEN_YES", "JARVIS_WAKE_WHY", "JARVIS_STAMPS", "JARVIS_PHONE_WORDS", "JARVIS_TAP_ANSWERS", "JARVIS_SESSION_NOTES", "JARVIS_BRAIN_QUESTIONS", "JARVIS_GUEST", "JARVIS_MODES", "JARVIS_REMINDERS", "JARVIS_BINS", "JARVIS_WALL", "JARVIS_WALL_PAGES", "JARVIS_PAGE_SETS", "JARVIS_WALL_BRAIN", "JARVIS_DAY_OFF", "JARVIS_ROUTINES", "JARVIS_PAGE_REVIEW", "JARVIS_WEB_LOG"] as const;

export function builtInLine(env: Record<string, string | undefined>): string | null {
  const left = builtInSettings.filter((name) => (env[name]?.trim() ?? "") !== "");
  return left.length === 0 ? null : `Built in now, so ${left.length === 1 ? "this line in jarvis/.env does nothing. It" : "these lines in jarvis/.env do nothing. They"} can go once you're sure you won't undo this: ${left.join(", ")}`;
}

export function spendLimitNotes(config: Pick<Config, "spendLimitsUnread" | "spendLimitsIdle">): string[] {
  const idle = (config.spendLimitsIdle ?? []).map((name) => `${name} is set, but spending is only counted with JARVIS_LOG=on and JARVIS_HUB_TOOLS=on, so there's no limit`);
  return idle.concat((config.spendLimitsUnread ?? []).map((name) => `${name} can't be read, so there's no limit for it: it must be a number of US dollars above 0 and at most ${mostLimitUsd}, with at most two decimal places, like 5 or 2.50`));
}

export const followUpSeconds = { least: 2, most: 15 };
export const morningListenSeconds = { least: 2, most: 20 };

export const defaultLengthWarn = 80_000;

export const defaultVolume = 80;

export const defaultKokoroVoice = "bm_george";

export const defaultKokoroSpeed = 1;

export const kokoroSpeeds = { min: 0.25, max: 4 };

export const defaultPiperVoice = "en_GB-alan-medium";

export const piperVoicePattern = /^[a-z]{2,3}_[A-Z]{2}-[a-z0-9_]+-(x_low|low|medium|high)$/;

export const elevenKeyPattern = /^[A-Za-z0-9_-]{20,200}$/;

export const elevenCharacters = { least: 1_000, most: 5_000_000, usual: 140_000 };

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

export function withoutValue(message: string): string {
  const at = message.search(/,? not "/);
  const end = message.lastIndexOf('"');
  if (at < 0 || end <= at) return message;
  return `${message.slice(0, at)}${message.slice(end + 1)}`.replace(/\.$/, "");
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
  const voice = env.JARVIS_VOICE?.trim() || "off";
  if (!isVoiceMode(voice)) throw new Error(`JARVIS_VOICE must be off, kokoro, piper or elevenlabs, not "${voice}"`);
  const kokoroVoice = env.JARVIS_KOKORO_VOICE?.trim() || defaultKokoroVoice;
  if (!/^[A-Za-z0-9_]+(\([0-9.]+\))?([+-][A-Za-z0-9_]+(\([0-9.]+\))?)*$/.test(kokoroVoice) || kokoroVoice.length > 200) throw new Error(`JARVIS_KOKORO_VOICE must be one of Kokoro's voice names, like bm_george, or a blend like bm_george(2)+bm_fable(1), not "${kokoroVoice}"`);
  const speedText = env.JARVIS_KOKORO_SPEED?.trim() || String(defaultKokoroSpeed);
  const kokoroSpeed = Number(speedText);
  if (!/^[0-9]+(\.[0-9]+)?$/.test(speedText) || kokoroSpeed < kokoroSpeeds.min || kokoroSpeed > kokoroSpeeds.max) throw new Error(`JARVIS_KOKORO_SPEED must be a number from ${kokoroSpeeds.min} to ${kokoroSpeeds.max}, like 1 or 0.9, not "${speedText}"`);
  const piperVoice = env.JARVIS_PIPER_VOICE?.trim() || defaultPiperVoice;
  if (!piperVoicePattern.test(piperVoice)) throw new Error(`JARVIS_PIPER_VOICE must be a Piper voice name, its language, speaker and quality, like ${defaultPiperVoice}, not "${piperVoice}"`);
  const charactersText = env.JARVIS_ELEVENLABS_CHARACTERS?.trim() || String(elevenCharacters.usual);
  const characters = Number(charactersText);
  if (!/^\d{1,9}$/.test(charactersText) || characters < elevenCharacters.least || characters > elevenCharacters.most) throw new Error(`JARVIS_ELEVENLABS_CHARACTERS must be a whole number from ${elevenCharacters.least} to ${elevenCharacters.most}, like ${elevenCharacters.usual}, with no commas, not "${charactersText}"`);
  const elevenKey = env.JARVIS_ELEVENLABS_KEY?.trim() ?? "";
  if (voice === "elevenlabs" && hubTools !== "on") throw new Error("JARVIS_VOICE is elevenlabs, but his voice is picked on the phone, through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_VOICE=kokoro");
  if (voice === "elevenlabs" && elevenKey === "") throw new Error("JARVIS_VOICE is elevenlabs, but there's no JARVIS_ELEVENLABS_KEY. Make a key on their site, as the README says, and put it in jarvis/.env, or set JARVIS_VOICE=kokoro");
  if (voice === "elevenlabs" && !elevenKeyPattern.test(elevenKey)) throw new Error("JARVIS_ELEVENLABS_KEY doesn't look like a key. It must be the key alone on one line, as they showed it, with no quotes or spaces inside it");
  const volume = readVolume(env);
  const startSet = env.JARVIS_SPEECH_START?.trim() || "sentence";
  if (!isSpeechStart(startSet)) throw new Error(`JARVIS_SPEECH_START must be sentence or clause, not "${startSet}"`);
  const speechStart: SpeechStart = voice === "elevenlabs" ? "sentence" : startSet;
  const speechStop = env.JARVIS_SPEECH_STOP?.trim() || "now";
  if (!isSpeechStop(speechStop)) throw new Error(`JARVIS_SPEECH_STOP must be now or sentence, not "${speechStop}"`);
  const persona = env.JARVIS_PERSONA?.trim() || "off";
  if (persona !== "off" && !personaNamePattern.test(persona)) throw new Error(`JARVIS_PERSONA must be off or the name of a file in jarvis/persona/ without the .md, in lowercase letters, numbers and dashes, like butler, not "${persona}"`);
  const doneSounds = env.JARVIS_DONE_SOUNDS?.trim() || "off";
  if (doneSounds !== "on" && doneSounds !== "off") throw new Error(`JARVIS_DONE_SOUNDS must be on or off, not "${doneSounds}"`);
  const ears = env.JARVIS_EARS?.trim() || "off";
  if (ears !== "off" && ears !== "push" && ears !== "wake") throw new Error(`JARVIS_EARS must be off, push or wake, not "${ears}"`);
  const earsToken = env.EARS_TOKEN?.trim() ?? "";
  if (ears !== "off" && earsToken === "") throw new Error(`JARVIS_EARS is ${ears}, but there's no EARS_TOKEN. Start Jarvis with bash host/jarvis.sh, which passes it in from ears/.env`);
  const followText = env.JARVIS_FOLLOW_UP?.trim() || "off";
  const followUp = followText === "off" ? null : Number(followText);
  if (followUp !== null && (!/^[0-9]+$/.test(followText) || followUp < followUpSeconds.least || followUp > followUpSeconds.most)) throw new Error(`JARVIS_FOLLOW_UP must be off or a whole number of seconds from ${followUpSeconds.least} to ${followUpSeconds.most}, like 5, not "${followText}"`);
  if (followUp !== null && ears !== "wake") throw new Error(`JARVIS_FOLLOW_UP is ${followUp}, but follow-ups come after questions asked with the wake word, so they need JARVIS_EARS=wake. Set that, or set JARVIS_FOLLOW_UP=off`);
  const conversation = env.JARVIS_CONVERSATION?.trim() || "off";
  if (conversation !== "on" && conversation !== "off") throw new Error(`JARVIS_CONVERSATION must be on or off, not "${conversation}"`);
  if (conversation === "on" && followUp === null) throw new Error("JARVIS_CONVERSATION is on, but conversation mode keeps opening the follow-up window, so it needs JARVIS_FOLLOW_UP set (and JARVIS_EARS=wake). Set those, or set JARVIS_CONVERSATION=off");
  const interrupt = env.JARVIS_INTERRUPT?.trim() || "off";
  if (interrupt !== "on" && interrupt !== "off") throw new Error(`JARVIS_INTERRUPT must be on or off, not "${interrupt}"`);
  if (interrupt === "on" && ears !== "wake") throw new Error("JARVIS_INTERRUPT is on, but you cut him off by saying Hey Jarvis while he speaks, so it needs JARVIS_EARS=wake. Set that, or set JARVIS_INTERRUPT=off");
  const log = env.JARVIS_LOG ?? "";
  if (log === "") throw new Error("Missing setting: JARVIS_LOG (on or off)");
  if (log !== "on" && log !== "off") throw new Error(`JARVIS_LOG must be on or off, not "${log}"`);
  const voices = env.JARVIS_VOICES?.trim() || "off";
  if (voices !== "on" && voices !== "off") throw new Error(`JARVIS_VOICES must be on or off, not "${voices}"`);
  if (voices === "on" && ears === "off") throw new Error("JARVIS_VOICES is on, but voices come from ears, so it needs JARVIS_EARS=push or wake too. Set that, or set JARVIS_VOICES=off");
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
  const otherVoices = env.JARVIS_OTHER_VOICES?.trim() || "answer";
  if (!otherVoicesModes.includes(otherVoices as OtherVoices)) throw new Error(`JARVIS_OTHER_VOICES must be answer, name or guest, not "${otherVoices}"`);
  if (otherVoices !== "answer" && voices !== "on") throw new Error(`JARVIS_OTHER_VOICES is ${otherVoices}, but that needs JARVIS_VOICES=on. Set that, or set JARVIS_OTHER_VOICES=answer`);
  const digest = env.JARVIS_DIGEST?.trim() || "off";
  if (digest !== "on" && digest !== "off") throw new Error(`JARVIS_DIGEST must be on or off, not "${digest}"`);
  const projector = env.JARVIS_PROJECTOR?.trim() || "off";
  if (projector !== "on" && projector !== "off") throw new Error(`JARVIS_PROJECTOR must be on or off, not "${projector}"`);
  if (projector === "on" && hubTools !== "on") throw new Error("JARVIS_PROJECTOR is on, but the projector is switched through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_PROJECTOR=off");
  const musicBars = env.JARVIS_MUSIC_BARS?.trim() || "off";
  if (musicBars !== "on" && musicBars !== "off") throw new Error(`JARVIS_MUSIC_BARS must be on or off, not "${musicBars}"`);
  if (musicBars === "on" && (hubTools !== "on" || ears !== "wake")) throw new Error("JARVIS_MUSIC_BARS is on, but he passes the room's loudness from ears to the wall, so it needs JARVIS_HUB_TOOLS=on and JARVIS_EARS=wake too. Set those, or set JARVIS_MUSIC_BARS=off");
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
  const effort = env.JARVIS_EFFORT?.trim() || "off";
  if (!(effortChoices as readonly string[]).includes(effort)) throw new Error(`JARVIS_EFFORT must be off, low, medium or high, not "${effort}"`);
  const skipThinking = env.JARVIS_SKIP_THINKING?.trim() || "off";
  if (skipThinking !== "on" && skipThinking !== "off") throw new Error(`JARVIS_SKIP_THINKING must be on or off, not "${skipThinking}"`);
  const cache = env.JARVIS_CACHE?.trim() || "5m";
  if (!(cacheLifetimes as readonly string[]).includes(cache)) throw new Error(`JARVIS_CACHE must be 5m or 1h, not "${cache}"`);
  const webAfterOutside = env.JARVIS_WEB_AFTER_OUTSIDE?.trim() || "off";
  if (!(afterOutsideModes as readonly string[]).includes(webAfterOutside)) throw new Error(`JARVIS_WEB_AFTER_OUTSIDE must be off, ask or block, not "${webAfterOutside}"`);
  if (webAfterOutside !== "off" && web !== "auto" && pagesWeb !== "on") throw new Error(`JARVIS_WEB_AFTER_OUTSIDE is ${webAfterOutside}, but it's about the look-ups he makes himself and the pages Claude Code makes with the web, so it needs JARVIS_WEB=auto or JARVIS_PAGES_WEB=on too. Set one of those, or set JARVIS_WEB_AFTER_OUTSIDE=off`);
  const spendLimitsUnread: string[] = [];
  const spendLimitsIdle: string[] = [];
  const spendLimit = (name: string): number | null => {
    const text = env[name]?.trim() || "";
    if (text === "") return null;
    if (log !== "on" || hubTools !== "on") {
      spendLimitsIdle.push(name);
      return null;
    }
    const usd = readLimit(text);
    if (usd === null) spendLimitsUnread.push(name);
    return usd;
  };
  const spendLimits = { day: spendLimit("JARVIS_SPEND_DAY"), month: spendLimit("JARVIS_SPEND_MONTH") };
  const explain = env.JARVIS_EXPLAIN?.trim() || "off";
  if (explain !== "on" && explain !== "off") throw new Error(`JARVIS_EXPLAIN must be on or off, not "${explain}"`);
  if (explain === "on" && hubTools !== "on") throw new Error("JARVIS_EXPLAIN is on, but the explanation is asked for through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_EXPLAIN=off");
  const teach = env.JARVIS_TEACH?.trim() || "off";
  if (teach !== "on" && teach !== "off") throw new Error(`JARVIS_TEACH must be on or off, not "${teach}"`);
  if (teach === "on" && hubTools !== "on") throw new Error("JARVIS_TEACH is on, but the last patch comes from the hub and your answers go to the brain's inbox through it, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TEACH=off");
  const speaksOn = env.JARVIS_SPEAKS_ON?.trim() || "server";
  if (speaksOn !== "server" && speaksOn !== "wall" && speaksOn !== "both") throw new Error(`JARVIS_SPEAKS_ON must be server, wall or both, not "${speaksOn}"`);
  if (speaksOn !== "server" && voice === "off") throw new Error(`JARVIS_SPEAKS_ON is ${speaksOn}, but his voice is off, so there's nothing for the wall to play. Set JARVIS_VOICE=kokoro, piper or elevenlabs, or set JARVIS_SPEAKS_ON=server`);
  if (speaksOn !== "server" && hubTools !== "on") throw new Error(`JARVIS_SPEAKS_ON is ${speaksOn}, but his voice reaches the wall through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_SPEAKS_ON=server`);
  const houseSoundsSetting = env.JARVIS_HOUSE_SOUNDS?.trim() || "off";
  const houseSounds = readHouseSoundsMode(houseSoundsSetting, ears, hubTools);
  const listenText = env.JARVIS_MORNING_LISTEN?.trim() || "off";
  const morningListen = listenText === "off" ? null : Number(listenText);
  if (morningListen !== null && (!/^[0-9]+$/.test(listenText) || morningListen < morningListenSeconds.least || morningListen > morningListenSeconds.most)) throw new Error(`JARVIS_MORNING_LISTEN must be off or a whole number of seconds from ${morningListenSeconds.least} to ${morningListenSeconds.most}, like 15, not "${listenText}"`);
  if (morningListen !== null && followUp === null) throw new Error(`JARVIS_MORNING_LISTEN is ${morningListen}, but it's how long he listens after each morning line, so it needs JARVIS_FOLLOW_UP set. Set that, or set JARVIS_MORNING_LISTEN=off`);
  const makeIdeas = env.JARVIS_MAKE_IDEAS?.trim() || "off";
  if (makeIdeas !== "on" && makeIdeas !== "off") throw new Error(`JARVIS_MAKE_IDEAS must be on or off, not "${makeIdeas}"`);
  const daySummary = env.JARVIS_DAY_SUMMARY?.trim() || "off";
  if (daySummary !== "on" && daySummary !== "off") throw new Error(`JARVIS_DAY_SUMMARY must be on or off, not "${daySummary}"`);
  if (daySummary === "on" && hubTools !== "on") throw new Error("JARVIS_DAY_SUMMARY is on, but your day comes from the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_DAY_SUMMARY=off");
  const volumesShown = env.JARVIS_VOLUMES_SHOWN?.trim() || "off";
  if (volumesShown !== "on" && volumesShown !== "off") throw new Error(`JARVIS_VOLUMES_SHOWN must be on or off, not "${volumesShown}"`);
  if (volumesShown === "on" && hubTools !== "on") throw new Error("JARVIS_VOLUMES_SHOWN is on, but it sends his volumes to the hub with his switches for the Settings page, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_VOLUMES_SHOWN=off");
  const officeDays = env.JARVIS_OFFICE_DAYS?.trim() || "off";
  if (officeDays !== "on" && officeDays !== "off") throw new Error(`JARVIS_OFFICE_DAYS must be on or off, not "${officeDays}"`);
  if (officeDays === "on" && hubTools !== "on") throw new Error("JARVIS_OFFICE_DAYS is on, but office days live in the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_OFFICE_DAYS=off");
  const freshText = env.JARVIS_FRESH_CHAT?.trim() || "off";
  const freshChat = freshText === "off" ? null : /^\d{1,4}$/.test(freshText) ? Number(freshText) : Number.NaN;
  if (freshChat !== null && !(freshChat >= freshLeast && freshChat <= freshMost)) throw new Error(`JARVIS_FRESH_CHAT must be off, or a whole number of minutes from ${freshLeast} to ${freshMost}, like 180, not "${freshText}"`);
  const tvs = env.JARVIS_TVS?.trim() || "off";
  if (tvs !== "on" && tvs !== "off") throw new Error(`JARVIS_TVS must be on or off, not "${tvs}"`);
  if (tvs === "on" && hubTools !== "on") throw new Error("JARVIS_TVS is on, but the TVs are switched through the hub, so it needs JARVIS_HUB_TOOLS=on too. Set that, or set JARVIS_TVS=off");
  const research = researchSetting(env.JARVIS_RESEARCH?.trim() || "off", { webToken, hubTools: hubTools === "on" });
  if (research && webToken !== null && /\s/.test(webToken)) throw new Error("JARVIS_WEB_TOKEN must be the token alone on one line, with no spaces in it");
  return { apiKey, engine, thinkingHistory, chats, lengthHints, lengthWarn, lengthCap, hubToken: hubTools === "on" ? token : null, hubActions: hubActions === "on", musicYes, ...(reminderYes === "lures" ? { reminderYes: true as const } : {}), sessionNotes: true, voice, kokoroVoice, kokoroSpeed, piperVoice, ...(voice === "elevenlabs" ? { elevenlabs: { key: elevenKey, most: characters } } : {}), volume, speechStart, speechStop, persona: persona === "off" ? null : persona, ...(doneSounds === "on" ? { doneSounds: true as const } : {}), ears, earsToken: ears === "off" ? null : earsToken, followUp, ...(conversation === "on" ? { conversation: true as const } : {}), ...(interrupt === "on" ? { interrupt: true as const } : {}), trainAlerts: false, brainQuestions: hubTools === "on", digest: digest === "on", phone: false, wall: hubTools === "on", projector: projector === "on", wallPages: hubTools === "on" ? "on" : "off", wallBrain: hubTools === "on", guest: true, modes: hubTools === "on", reminders: hubTools === "on", morning: false, voices: voices === "on", sessions: false, otherVoices: otherVoices as OtherVoices, web, webBy, ...(foundOnly === "on" ? { foundOnly: true as const } : {}), webToken: needsToken || pages === "on" || research ? webToken : null, webLog: log === "on", ...(webAfterOutside === "off" ? {} : { webAfterOutside: webAfterOutside as AfterOutside }), ...(effort === "off" ? {} : { effort: effort as Effort }), ...(skipThinking === "on" ? { skipThinking: true as const } : {}), ...(cache === "1h" ? { cache: "1h" as const } : {}), log: log === "on", spend: null, ...(spendLimits.day === null && spendLimits.month === null ? {} : { spendLimits }), ...(spendLimitsUnread.length === 0 ? {} : { spendLimitsUnread }), ...(spendLimitsIdle.length === 0 ? {} : { spendLimitsIdle }), ...(speaksOn === "server" ? {} : { speaksOn }), ...(explain === "on" ? { explain: true } : {}), ...(teach === "on" ? { teach: true as const } : {}), ...(musicBars === "on" ? { musicBars: true as const } : {}), ...(houseSounds === "off" ? {} : { houseSounds }), ...(officeDays === "on" ? { officeDays: true as const } : {}), ...(hubTools === "on" ? { dayOff: true as const, routines: true as const } : {}), ...(freshChat !== null ? { freshChat } : {}), ...(tvs === "on" ? { tvs: true as const } : {}), ...(hubTools === "on" ? { pageReview: true as const, pageSets: "on" as const } : {}), ...(places === "on" ? { places: true as const } : {}), ...(canvas === "on" ? { canvas: true as const } : {}), ...(pages === "on" ? { pages: true as const } : {}), ...(research ? { research: true as const } : {}), ...(pagesWeb === "on" ? { pagesWeb: true as const } : {}), ...(pageMode === "on" ? { pageMode: true as const } : {}), ...(pageLike === "on" ? { pageLike: true as const } : {}), ...(better === "on" ? { better: true as const } : {}), ...(hubTools === "on" ? { bins: true as const } : {}), ...(morningListen === null ? {} : { morningListen }), ...(volumesShown === "on" ? { volumesShown: true as const } : {}), ...(daySummary === "on" ? { daySummary: true as const } : {}), ...(makeIdeas === "on" ? { makeIdeas: true as const } : {}) };
}