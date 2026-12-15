import { enders, type Ender } from "./levels.js";
import { readLoudnessSetting } from "./loudness.js";
import { readSoundsSetting } from "./sounds.js";

export const microphones = ["pretend", "card"] as const;
export type Microphone = (typeof microphones)[number];

export type MicLevel = number | "keep";

export type MicChannel = { take: number; of: number };

export const mostMicChannels = 16;

export function readMicChannel(env: Record<string, string | undefined>): MicChannel | null {
  const channel = env.EARS_MIC_CHANNEL?.trim() ?? "";
  if (channel === "" || channel === "all") return null;
  if (!/^(0|[1-9][0-9]?)$/.test(channel)) throw new Error(`EARS_MIC_CHANNEL must be all, or one channel's number counting from 0, like 1, not "${channel}"`);
  const count = env.EARS_MIC_CHANNELS?.trim() ?? "";
  if (count === "") throw new Error(`EARS_MIC_CHANNEL is ${channel}, but ears wasn't told how many channels the card's microphone has. Start it with bash host/ears.sh start, which reads that from the card`);
  if (!/^[1-9][0-9]?$/.test(count) || Number(count) > mostMicChannels) throw new Error(`EARS_MIC_CHANNELS must be the card's number of channels, from 1 to ${mostMicChannels}, which bash host/ears.sh start fills in, not "${count}"`);
  if (Number(channel) >= Number(count)) throw new Error(`EARS_MIC_CHANNEL is ${channel}, but the card's microphone has ${count} channel${count === "1" ? "" : "s"}, numbered from 0 to ${Number(count) - 1}. bash host/ears.sh mic-test channels shows each one`);
  return { take: Number(channel), of: Number(count) };
}

export type MicSettings = { micLevel: MicLevel; micControl: string; micBoost: MicLevel; micBoostControl: string };

export const voiceIdModes = ["off", "observe", "require"] as const;
export type VoiceIdMode = (typeof voiceIdModes)[number];

export type VoiceIdSettings = { mode: VoiceIdMode; threshold: number; owner?: string; quietLog?: true };

export const defaultVoiceOwner = "voiceprint";
export const voiceNamePattern = /^[a-z0-9-]{1,20}$/;

export const defaultVoiceIdThreshold = 0.5;

export type Config = { token: string; microphone: Microphone | null; wake: boolean; wakeEnd: Ender; wakePauseMs: number; turnWords: boolean; interrupt: Interrupt; voiceId: VoiceIdSettings; loudness?: true; sounds?: "beeps"; noiseCheck?: true; noiseRunMs?: number; interruptCheck?: true; micReopen?: true; whisperLimitMs?: number; micChannel?: MicChannel; nightVoice?: NightVoice; keepWarmMs?: number } & MicSettings;

export const wakePauses = { least: 1, most: 5, usual: 1.5 };

export const shortestToken = 32;
export const defaultMicLevel = 80;
export const defaultMicControl = "Capture";
export const defaultMicBoostControl = "Internal Mic Boost";
export const mostBoostSteps = 10;

function readMicLevel(value: string | undefined): MicLevel {
  const level = value?.trim() ?? "";
  if (level === "") return defaultMicLevel;
  if (level === "keep") return "keep";
  if (/^\d{1,3}$/.test(level) && Number(level) <= 100) return Number(level);
  throw new Error(`EARS_MIC_LEVEL must be a whole number from 0 to 100, or keep to leave the card's own level, not "${level}"`);
}

function readMicBoost(value: string | undefined): MicLevel {
  const boost = value?.trim() ?? "";
  if (boost === "" || boost === "keep") return "keep";
  if (/^\d{1,2}$/.test(boost) && Number(boost) <= mostBoostSteps) return Number(boost);
  throw new Error(`EARS_MIC_BOOST must be a whole number of steps from 0 to ${mostBoostSteps}, or keep to leave the card's own boost, not "${boost}"`);
}

function readControl(name: string, value: string | undefined, fallback: string, like: string): string {
  const control = value?.trim() ?? "";
  if (control === "") return fallback;
  if (/^[A-Za-z0-9][A-Za-z0-9 _-]{0,39}$/.test(control)) return control;
  throw new Error(`${name} must be a mixer control's name, like ${like}, as amixer scontrols lists them, not "${control}"`);
}

export function readMicSettings(env: Record<string, string | undefined>): MicSettings {
  return {
    micLevel: readMicLevel(env.EARS_MIC_LEVEL),
    micControl: readControl("EARS_MIC_CONTROL", env.EARS_MIC_CONTROL, defaultMicControl, "Capture or Mic"),
    micBoost: readMicBoost(env.EARS_MIC_BOOST),
    micBoostControl: readControl("EARS_MIC_BOOST_CONTROL", env.EARS_MIC_BOOST_CONTROL, defaultMicBoostControl, "Internal Mic Boost or Mic Boost"),
  };
}

export function readWakeEnd(value: string | undefined): Ender {
  const end = value?.trim() ?? "";
  if (end === "") return "loudness";
  if ((enders as readonly string[]).includes(end)) return end as Ender;
  throw new Error(`EARS_WAKE_END must be loudness or silero, not "${end}"`);
}

export function readWakePause(value: string | undefined): number {
  const pause = value?.trim() ?? "";
  if (pause === "") return wakePauses.usual * 1000;
  const seconds = Number(pause);
  if (!/^[0-9](\.[0-9])?$/.test(pause) || seconds < wakePauses.least || seconds > wakePauses.most) throw new Error(`EARS_WAKE_PAUSE must be a number of seconds from ${wakePauses.least} to ${wakePauses.most}, with at most one decimal place, like 1.5 or 2.5, not "${pause}"`);
  return Math.round(seconds * 1000);
}

export const interrupts = ["off", "wake", "speech"] as const;
export type Interrupt = (typeof interrupts)[number];

export function readInterrupt(value: string | undefined): Interrupt {
  const mode = value?.trim() || "off";
  if (mode !== "off" && mode !== "wake" && mode !== "speech") throw new Error(`EARS_INTERRUPT must be off, wake or speech, not "${mode}"`);
  return mode;
}

export function readTurnWords(value: string | undefined): boolean {
  const words = value?.trim() ?? "";
  if (words === "" || words === "off") return false;
  if (words !== "on") throw new Error(`EARS_TURN_WORDS must be on or off, not "${words}"`);
  return true;
}

export function readVoiceIdMode(value: string | undefined): VoiceIdMode {
  const mode = value?.trim() ?? "";
  if (mode === "") return "off";
  if ((voiceIdModes as readonly string[]).includes(mode)) return mode as VoiceIdMode;
  throw new Error(`EARS_VOICE_ID must be off, observe or require, not "${mode}"`);
}

export function readVoiceIdThreshold(value: string | undefined): number {
  const threshold = value?.trim() ?? "";
  if (threshold === "") return defaultVoiceIdThreshold;
  if (!/^0\.[0-9]{1,2}$/.test(threshold) || Number(threshold) === 0) throw new Error(`EARS_VOICE_ID_THRESHOLD must be a number above 0 and below 1, with up to 2 decimal places, like 0.5 or 0.45, not "${threshold}"`);
  return Number(threshold);
}

export function readVoiceOwner(value: string | undefined): string {
  const owner = value?.trim() ?? "";
  if (owner === "") return defaultVoiceOwner;
  if (!voiceNamePattern.test(owner)) throw new Error(`EARS_VOICE_OWNER must be the name of a voiceprint in ears/voice, 1 to 20 of a to z, 0 to 9 and -, like ${defaultVoiceOwner}, not "${owner}"`);
  return owner;
}

export function readVoiceQuietLog(value: string | undefined): boolean {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return false;
  if (setting !== "on") throw new Error(`EARS_VOICE_QUIET_LOG must be on or off, not "${setting}"`);
  return true;
}

export function readVoiceIdSettings(env: Record<string, string | undefined>): VoiceIdSettings {
  return { mode: readVoiceIdMode(env.EARS_VOICE_ID), threshold: readVoiceIdThreshold(env.EARS_VOICE_ID_THRESHOLD), owner: readVoiceOwner(env.EARS_VOICE_OWNER), ...(readVoiceQuietLog(env.EARS_VOICE_QUIET_LOG) ? { quietLog: true as const } : {}) };
}

export function readNoiseCheck(value: string | undefined): boolean {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return false;
  if (setting !== "on") throw new Error(`EARS_NOISE_CHECK must be on or off, not "${setting}"`);
  return true;
}

export type NightVoice = { from: number; to: number };

export const nightZone = "Europe/London";

export function readNightVoice(value: string | undefined, voiceId: VoiceIdMode): NightVoice | null {
  const night = value?.trim() ?? "";
  if (night === "" || night === "off") return null;
  const times = /^([01][0-9]|2[0-3]):([0-5][0-9])-([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(night);
  if (times === null) throw new Error(`EARS_NIGHT_VOICE must be off, or the night's hours on a 24-hour clock in London time, from-to, like 23:00-07:00, not "${night}"`);
  const from = Number(times[1]) * 60 + Number(times[2]);
  const to = Number(times[3]) * 60 + Number(times[4]);
  if (from === to) throw new Error(`EARS_NIGHT_VOICE must start and end at different times, like 23:00-07:00, not "${night}"`);
  if (voiceId === "off") throw new Error("EARS_NIGHT_VOICE is set, but it's voice ID that tells whose voice it is, so it needs EARS_VOICE_ID=observe (or require) and a voiceprint too. Set that, or set EARS_NIGHT_VOICE=off");
  return { from, to };
}

export function londonMinutes(when: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: nightZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(when);
  const part = (type: string) => Number(parts.find((each) => each.type === type)?.value ?? "0");
  return (part("hour") % 24) * 60 + part("minute");
}

export function isNight(night: NightVoice, when: Date): boolean {
  const minutes = londonMinutes(when);
  return night.from < night.to ? minutes >= night.from && minutes < night.to : minutes >= night.from || minutes < night.to;
}

export function clockText(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export const noiseRuns = { least: 100, most: 1000 };

export function readNoiseRun(value: string | undefined, noiseCheck: boolean): number | null {
  const run = value?.trim() ?? "";
  if (run === "" || run === "off") return null;
  if (!/^[1-9][0-9]{0,3}$/.test(run) || Number(run) < noiseRuns.least || Number(run) > noiseRuns.most) throw new Error(`EARS_NOISE_RUN must be off, or a whole number of milliseconds from ${noiseRuns.least} to ${noiseRuns.most}, like 400, not "${run}"`);
  if (!noiseCheck) throw new Error("EARS_NOISE_RUN is set, but it's part of the noise check, so it needs EARS_NOISE_CHECK=on too. Set that, or set EARS_NOISE_RUN=off");
  return Number(run);
}

export function readInterruptCheck(value: string | undefined, noiseCheck: boolean): boolean {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return false;
  if (setting !== "on") throw new Error(`EARS_INTERRUPT_CHECK must be on or off, not "${setting}"`);
  if (!noiseCheck) throw new Error("EARS_INTERRUPT_CHECK is on, but it's the noise check that does the checking, so it needs EARS_NOISE_CHECK=on too. Set that, or set EARS_INTERRUPT_CHECK=off");
  return true;
}

export function readMicReopen(value: string | undefined): boolean {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return false;
  if (setting !== "on") throw new Error(`EARS_MIC_REOPEN must be on or off, not "${setting}"`);
  return true;
}

export const whisperLimits = { least: 5, most: 60 };

export function readWhisperLimit(value: string | undefined): number | null {
  const limit = value?.trim() ?? "";
  if (limit === "" || limit === "off") return null;
  if (!/^[1-9][0-9]?$/.test(limit) || Number(limit) < whisperLimits.least || Number(limit) > whisperLimits.most) throw new Error(`EARS_WHISPER_LIMIT must be off, or a whole number of seconds from ${whisperLimits.least} to ${whisperLimits.most}, like 20, not "${limit}"`);
  return Number(limit) * 1000;
}

export const keepWarmMinutes = { least: 1, most: 30, usual: 5 };

export function readKeepWarm(value: string | undefined, minutes: string | undefined): number | null {
  const setting = value?.trim() ?? "";
  if (setting === "" || setting === "off") return null;
  if (setting !== "on") throw new Error(`EARS_KEEP_WARM must be on or off, not "${setting}"`);
  const every = minutes?.trim() ?? "";
  if (every !== "" && (!/^[1-9][0-9]?$/.test(every) || Number(every) < keepWarmMinutes.least || Number(every) > keepWarmMinutes.most)) throw new Error(`EARS_KEEP_WARM_MINUTES must be a whole number of minutes from ${keepWarmMinutes.least} to ${keepWarmMinutes.most}, like ${keepWarmMinutes.usual}, not "${every}"`);
  return (every === "" ? keepWarmMinutes.usual : Number(every)) * 60_000;
}

function readWake(value: string | undefined, microphone: Microphone | null): boolean {
  const wake = value?.trim() ?? "";
  if (wake === "" || wake === "off") return false;
  if (wake !== "on") throw new Error(`EARS_WAKE must be on or off, not "${wake}"`);
  if (microphone === null) throw new Error("EARS_WAKE is on, but EARS_MICROPHONE isn't set, so there's nothing to listen with. Set EARS_MICROPHONE=card, or pretend to try it out");
  return true;
}

export function readConfig(env: Record<string, string | undefined>): Config {
  const token = env.EARS_TOKEN?.trim() ?? "";
  if (token === "") throw new Error("Missing setting: EARS_TOKEN. Make one with: openssl rand -hex 32");
  if (token.length < shortestToken) throw new Error(`EARS_TOKEN must be at least ${shortestToken} characters, like the 64 that openssl rand -hex 32 makes`);
  const microphone = env.EARS_MICROPHONE?.trim() || "";
  if (microphone !== "" && !(microphones as readonly string[]).includes(microphone)) throw new Error(`EARS_MICROPHONE must be pretend or card, or left out until a microphone is set up, not "${microphone}"`);
  const mic = microphone === "" ? null : (microphone as Microphone);
  const settings = readMicSettings(env);
  const wake = readWake(env.EARS_WAKE, mic);
  const loudness = readLoudnessSetting(env.EARS_LOUDNESS, wake);
  const sounds = readSoundsSetting(env.EARS_SOUNDS, wake);
  const noiseCheck = readNoiseCheck(env.EARS_NOISE_CHECK);
  const noiseRunMs = readNoiseRun(env.EARS_NOISE_RUN, noiseCheck);
  const interruptCheck = readInterruptCheck(env.EARS_INTERRUPT_CHECK, noiseCheck);
  const micReopen = readMicReopen(env.EARS_MIC_REOPEN);
  const whisperLimitMs = readWhisperLimit(env.EARS_WHISPER_LIMIT);
  const micChannel = mic === "card" ? readMicChannel(env) : null;
  const keepWarmMs = readKeepWarm(env.EARS_KEEP_WARM, env.EARS_KEEP_WARM_MINUTES);
  const config: Config = { token, microphone: mic, micLevel: settings.micLevel, micControl: settings.micControl, micBoost: settings.micBoost, micBoostControl: settings.micBoostControl, wake, wakeEnd: readWakeEnd(env.EARS_WAKE_END), wakePauseMs: readWakePause(env.EARS_WAKE_PAUSE), turnWords: readTurnWords(env.EARS_TURN_WORDS), interrupt: readInterrupt(env.EARS_INTERRUPT), voiceId: readVoiceIdSettings(env), ...(loudness ? { loudness: true as const } : {}), ...(sounds === "beeps" ? { sounds: "beeps" as const } : {}), ...(noiseCheck ? { noiseCheck: true as const } : {}), ...(noiseRunMs === null ? {} : { noiseRunMs }), ...(interruptCheck ? { interruptCheck: true as const } : {}), ...(micReopen ? { micReopen: true as const } : {}), ...(whisperLimitMs === null ? {} : { whisperLimitMs }), ...(micChannel === null ? {} : { micChannel }), ...(keepWarmMs === null ? {} : { keepWarmMs }) };
  const nightVoice = readNightVoice(env.EARS_NIGHT_VOICE, config.voiceId.mode);
  return nightVoice === null ? config : { ...config, nightVoice };
}

export function cutInCheckLine(config: Config): string | null {
  if (config.interruptCheck !== true) return null;
  if (!config.wake) return "EARS_INTERRUPT_CHECK is on, but EARS_WAKE is off, so there are no cut-ins to check.";
  if (config.interrupt === "off") return "EARS_INTERRUPT_CHECK is on, but EARS_INTERRUPT is off, so there are no cut-ins to check.";
  return "Cut-ins are checked too: a wake word heard while Jarvis speaks, or just after, goes through the noise check, and one that counts as a noise doesn't interrupt him. For that, ears keeps the last few seconds it heard while he speaks as well, in memory only.";
}

export function micReopenLine(config: Config): string | null {
  if (config.micReopen !== true) return null;
  if (!config.wake) return "EARS_MIC_REOPEN is on, but EARS_WAKE is off, so ears never keeps the microphone open to listen, and there's nothing to open again.";
  return "The microphone is opened again by itself, up to 3 times, if it sends no sound for 5 seconds while ears is listening.";
}

export function nightVoiceLine(config: Config): string | null {
  if (config.nightVoice === undefined) return null;
  if (!config.wake) return "EARS_NIGHT_VOICE is set, but EARS_WAKE is off, so there are no wake words for the night rule to check.";
  return `The night rule is on: from ${clockText(config.nightVoice.from)} to ${clockText(config.nightVoice.to)}, London time, a recording after the wake word only goes on if its voice counts as the owner's at the threshold of ${config.voiceId.threshold}. One in another voice, or with too little speech to judge, or that can't be checked, is ignored: it isn't turned into text and nothing of it reaches Jarvis. Follow-ups, the talk button and /talk aren't checked by it, and guests being on lets every voice through.`;
}

export function keepWarmLine(config: Config): string | null {
  if (config.keepWarmMs === undefined) return null;
  const minutes = config.keepWarmMs / 60_000;
  return `Whisper is kept warm: while ears is unmuted and idle, a second of silence that ears makes itself goes to Whisper whenever it hasn't been used for ${minutes} ${minutes === 1 ? "minute" : "minutes"}, so its model stays in memory. Nothing from the microphone is in it, and what Whisper makes of it is thrown away.`;
}
