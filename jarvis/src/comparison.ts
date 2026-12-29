import { logVersion, type LogLine, type LookUpLogLine, type NewChatLine, type Rating, type RatingLine, type SpeechLine } from "./answer-log.js";
import { chatModes, effortChoices, engines, hubActionsModes, hubToolsModes, kokoroSpeeds, lengthHintModes, liveFactsModes, personaNamePattern, sessionNotesModes, speechBundleModes, speechStarts, speechStops, spokenStyleModes, thinkingHistories, voiceModes, type ChatMode, type Effort, type Engine, type HubActionsMode, type HubToolsMode, type LengthHints, type LiveFactsMode, type SessionNotesMode, type SpeechBundleMode, type SpeechStart, type SpeechStop, type SpokenStyleMode, type ThinkingHistory, type VoiceMode } from "./config.js";
import { isLookUpLine, lookUpReport } from "./look-up-report.js";
import { afterOutsideModes, type AfterOutside } from "./look-up-tool.js";
import { seconds, summarise } from "./timing.js";

export type ReadLog = { lines: LogLine[]; ratings?: RatingLine[]; newChats?: NewChatLine[]; speech?: SpeechLine[]; lookUps?: LookUpLogLine[]; skipped: number };

export type Group = {
  label: string;
  engine: Engine;
  thinking: ThinkingHistory | null;
  model: string;
  chats: ChatMode;
  lengthHints: LengthHints;
  hubTools: HubToolsMode;
  hubActions: HubActionsMode;
  sessionNotes: SessionNotesMode;
  voice: VoiceMode;
  kokoroSpeed: number | "not logged" | null;
  speechStart: SpeechStart | null;
  speechStop: SpeechStop | null;
  speechBundle: SpeechBundleMode | null;
  spokenStyle: SpokenStyleMode | null;
  persona: string;
  liveFacts: LiveFactsMode;
  guest: boolean;
  webAfterOutside: AfterOutside;
  effort: Effort | "default";
  skipThinking: boolean;
  lines: LogLine[];
};

const numberFields = ["firstWordsMs", "totalMs", "rounds", "toolUses", "inputTokens", "outputTokens", "costUsd", "earlierThinkingBlocks"] as const;
const laterNumberFields = ["cacheWriteTokens", "cacheReadTokens", "largestRequestTokens", "refusedTools"] as const;
const outsideFields = ["outsideAsked", "outsideYes", "outsideRefused"] as const;
const lastQuestionColumn = 6;

function isNumberOrNull(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isFinite(value));
}

function isHeard(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const heard = value as Record<string, unknown>;
  if (heard.wake !== undefined && heard.wake !== true) return false;
  if (heard.follow !== undefined && heard.follow !== true) return false;
  if (heard.button !== undefined && heard.button !== true) return false;
  if (heard.full !== undefined && heard.full !== true) return false;
  if (heard.ender !== undefined && heard.ender !== "loudness" && heard.ender !== "silero") return false;
  if (heard.pauseMs !== undefined && !(typeof heard.pauseMs === "number" && Number.isSafeInteger(heard.pauseMs) && heard.pauseMs > 0)) return false;
  if (heard.voice !== undefined && heard.voice !== "owner" && heard.voice !== "known" && heard.voice !== "unknown") return false;
  return [heard.recordedMs, heard.textMs].every((time) => typeof time === "number" && Number.isFinite(time) && time >= 0);
}

export function isLogLine(value: unknown): value is LogLine {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    line.v === logVersion &&
    typeof line.at === "string" &&
    typeof line.chat === "string" &&
    Number.isInteger(line.question) &&
    (line.question as number) >= 1 &&
    (engines as readonly unknown[]).includes(line.engine) &&
    (line.thinking === null || (thinkingHistories as readonly unknown[]).includes(line.thinking)) &&
    typeof line.model === "string" &&
    (line.chats === undefined || (chatModes as readonly unknown[]).includes(line.chats)) &&
    (line.lengthHints === undefined || (lengthHintModes as readonly unknown[]).includes(line.lengthHints)) &&
    (line.hubTools === undefined || (hubToolsModes as readonly unknown[]).includes(line.hubTools)) &&
    (line.hubActions === undefined || (hubActionsModes as readonly unknown[]).includes(line.hubActions)) &&
    (line.sessionNotes === undefined || (sessionNotesModes as readonly unknown[]).includes(line.sessionNotes)) &&
    (line.voice === undefined || (voiceModes as readonly unknown[]).includes(line.voice)) &&
    (line.kokoroSpeed === undefined || (typeof line.kokoroSpeed === "number" && line.kokoroSpeed >= kokoroSpeeds.min && line.kokoroSpeed <= kokoroSpeeds.max)) &&
    (line.speechStart === undefined || (speechStarts as readonly unknown[]).includes(line.speechStart)) &&
    (line.speechStop === undefined || (speechStops as readonly unknown[]).includes(line.speechStop)) &&
    (line.speechBundle === undefined || (speechBundleModes as readonly unknown[]).includes(line.speechBundle)) &&
    (line.spokenStyle === undefined || (spokenStyleModes as readonly unknown[]).includes(line.spokenStyle)) &&
    (line.persona === undefined || line.persona === "off" || (typeof line.persona === "string" && personaNamePattern.test(line.persona))) &&
    (line.liveFacts === undefined || (liveFactsModes as readonly unknown[]).includes(line.liveFacts)) &&
    (line.guest === undefined || line.guest === true) &&
    typeof line.ok === "boolean" &&
    (line.error === null || typeof line.error === "string") &&
    numberFields.every((field) => isNumberOrNull(line[field])) &&
    laterNumberFields.every((field) => line[field] === undefined || isNumberOrNull(line[field])) &&
    (line.webAfterOutside === undefined || line.webAfterOutside === "ask" || line.webAfterOutside === "block") &&
    (line.effort === undefined || (line.effort !== "off" && (effortChoices as readonly unknown[]).includes(line.effort))) &&
    (line.skipThinking === undefined || line.skipThinking === true) &&
    outsideFields.every((field) => line[field] === undefined || (Number.isInteger(line[field]) && (line[field] as number) >= 0)) &&
    (line.recovered === null || typeof line.recovered === "boolean") &&
    (line.spokeFirst === undefined || line.spokeFirst === null || typeof line.spokeFirst === "boolean") &&
    (line.retried === undefined || line.retried === null || typeof line.retried === "boolean") &&
    (line.lookedFirst === undefined || line.lookedFirst === true) &&
    isHeard(line.heard)
  );
}

export function isRatingLine(value: unknown): value is RatingLine {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    line.v === logVersion &&
    line.kind === "rating" &&
    typeof line.at === "string" &&
    typeof line.chat === "string" &&
    Number.isInteger(line.question) &&
    (line.question as number) >= 1 &&
    (line.rating === "good" || line.rating === "bad")
  );
}

export function isNewChatLine(value: unknown): value is NewChatLine {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    line.v === logVersion &&
    line.kind === "new chat" &&
    typeof line.at === "string" &&
    typeof line.chat === "string" &&
    Number.isInteger(line.questions) &&
    (line.questions as number) >= 1 &&
    (line.lastRequestTokens === null || (Number.isInteger(line.lastRequestTokens) && (line.lastRequestTokens as number) >= 0))
  );
}

export function isOnlineVoiceLine(value: unknown): boolean {
  return typeof value === "object" && value !== null && (value as Record<string, unknown>).v === logVersion && (value as Record<string, unknown>).kind === "online-voice";
}

export function isSpeechLine(value: unknown): value is SpeechLine {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const line = value as Record<string, unknown>;
  return (
    line.v === logVersion &&
    line.kind === "speech" &&
    typeof line.at === "string" &&
    typeof line.chat === "string" &&
    Number.isInteger(line.question) &&
    (line.question as number) >= 1 &&
    ["firstSentenceMs", "firstSoundMadeMs", "firstSoundMs", "longestSilenceMs"].every((field) => isNumberOrNull(line[field])) &&
    ["spoken", "failed", "left"].every((field) => Number.isInteger(line[field]) && (line[field] as number) >= 0) &&
    hasFailedSplit(line) &&
    hasRequests(line) &&
    ["stopped", "gaveUp", "tooLong"].every((field) => typeof line[field] === "boolean")
  );
}

function hasRequests(line: Record<string, unknown>): boolean {
  if (line.requests === undefined && line.requestedSentences === undefined) return true;
  if (!["requests", "requestedSentences"].every((field) => Number.isInteger(line[field]) && (line[field] as number) >= 0)) return false;
  const requests = line.requests as number;
  const sentences = line.requestedSentences as number;
  return sentences >= requests && (requests === 0) === (sentences === 0);
}

function hasFailedSplit(line: Record<string, unknown>): boolean {
  if (line.failedMaking === undefined && line.failedPlaying === undefined) return true;
  return ["failedMaking", "failedPlaying"].every((field) => Number.isInteger(line[field]) && (line[field] as number) >= 0) && (line.failedMaking as number) + (line.failedPlaying as number) === line.failed;
}

export function readLog(text: string): ReadLog {
  const lines: LogLine[] = [];
  const ratings: RatingLine[] = [];
  const newChats: NewChatLine[] = [];
  const speech: SpeechLine[] = [];
  const lookUps: LookUpLogLine[] = [];
  let skipped = 0;
  for (const raw of text.split("\n")) {
    if (raw.trim() === "") continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      skipped++;
      continue;
    }
    if (isRatingLine(parsed)) ratings.push(parsed);
    else if (isNewChatLine(parsed)) newChats.push(parsed);
    else if (isSpeechLine(parsed)) speech.push(parsed);
    else if (isLookUpLine(parsed)) lookUps.push(parsed);
    else if (isOnlineVoiceLine(parsed)) continue;
    else if (isLogLine(parsed)) lines.push(parsed);
    else skipped++;
  }
  return { lines, ratings, newChats, speech, lookUps, skipped };
}

function settingName(engine: Engine, thinking: ThinkingHistory | null): string {
  if (engine === "sdk") return "Agent SDK";
  return thinking === null ? "API" : `API, ${thinking}`;
}

function order(group: Group): [number, number, string, number, number, number, number, number, number, number, number, number, number, number, string, number, number, number, number, number] {
  return [engines.indexOf(group.engine), group.thinking === null ? -1 : thinkingHistories.indexOf(group.thinking), group.model, chatModes.indexOf(group.chats), lengthHintModes.indexOf(group.lengthHints), hubToolsModes.indexOf(group.hubTools), hubActionsModes.indexOf(group.hubActions), sessionNotesModes.indexOf(group.sessionNotes), voiceModes.indexOf(group.voice), group.kokoroSpeed === null ? -2 : group.kokoroSpeed === "not logged" ? -1 : group.kokoroSpeed, group.speechStart === null ? -1 : speechStarts.indexOf(group.speechStart), group.speechStop === null ? -1 : speechStops.indexOf(group.speechStop), group.speechBundle === null ? -1 : speechBundleModes.indexOf(group.speechBundle), group.spokenStyle === null ? -1 : spokenStyleModes.indexOf(group.spokenStyle), group.persona === "off" ? "" : group.persona, liveFactsModes.indexOf(group.liveFacts), group.guest ? 1 : 0, afterOutsideModes.indexOf(group.webAfterOutside), group.effort === "default" ? 0 : effortChoices.indexOf(group.effort), group.skipThinking ? 1 : 0];
}

function compareGroups(a: Group, b: Group): number {
  const [engineA, thinkingA, modelA, chatsA, hintsA, hubA, actionsA, notesA, voiceA, speedA, startA, stopA, bundleA, styleA, personaA, factsA, guestA, outsideA, effortA, skipA] = order(a);
  const [engineB, thinkingB, modelB, chatsB, hintsB, hubB, actionsB, notesB, voiceB, speedB, startB, stopB, bundleB, styleB, personaB, factsB, guestB, outsideB, effortB, skipB] = order(b);
  return engineA - engineB || thinkingA - thinkingB || (modelA < modelB ? -1 : modelA > modelB ? 1 : 0) || chatsA - chatsB || hintsA - hintsB || hubA - hubB || actionsA - actionsB || notesA - notesB || voiceA - voiceB || speedA - speedB || startA - startB || stopA - stopB || bundleA - bundleB || styleA - styleB || (personaA < personaB ? -1 : personaA > personaB ? 1 : 0) || factsA - factsB || guestA - guestB || outsideA - outsideB || effortA - effortB || skipA - skipB;
}

const chatNames: Record<ChatMode, string> = { fresh: "fresh", resume: "resumed" };
const hintNames: Record<LengthHints, string> = { note: "length note", jarvis: "Jarvis says" };
const hubNames: Record<HubToolsMode, string> = { off: "no hub tools", on: "hub tools" };
const actionNames: Record<HubActionsMode, string> = { off: "no hub actions", on: "hub actions" };
const notesNames: Record<SessionNotesMode, string> = { off: "no session notes", on: "session notes" };
const voiceNames: Record<VoiceMode, string> = { off: "no voice", kokoro: "Kokoro voice", piper: "Piper voice", elevenlabs: "ElevenLabs voice" };
const engineNames: Record<VoiceMode, string> = { off: "The speech engine", kokoro: "Kokoro", piper: "Piper", elevenlabs: "ElevenLabs" };
const startNames: Record<SpeechStart, string> = { sentence: "whole first sentence", clause: "first clause early" };
const stopNames: Record<SpeechStop, string> = { now: "stops at once", sentence: "finishes the sentence" };
const bundleNames: Record<SpeechBundleMode, string> = { off: "a sentence at a time", on: "sentences bundled" };
const styleNames: Record<SpokenStyleMode, string> = { off: "usual style", on: "written for the ear" };
const factsNames: Record<LiveFactsMode, string> = { off: "no live facts", on: "live facts" };
const outsideNames: Record<AfterOutside, string> = { off: "look-ups as usual", ask: "asks after outside text", block: "no look-up after outside text" };

export function groupLines(lines: LogLine[]): Group[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const thinking = line.engine === "api" ? line.thinking : null;
    const chats = line.chats ?? "fresh";
    const lengthHints = line.lengthHints ?? "note";
    const hubTools = line.hubTools ?? "off";
    const hubActions = line.hubActions ?? "off";
    const sessionNotes = line.sessionNotes ?? "off";
    const voice = line.voice ?? "off";
    const kokoroSpeed = voice === "kokoro" ? (line.kokoroSpeed ?? "not logged") : null;
    const speechStart = voice === "off" ? null : (line.speechStart ?? "sentence");
    const speechStop = voice === "off" ? null : (line.speechStop ?? "now");
    const speechBundle = voice === "off" ? null : (line.speechBundle ?? "off");
    const spokenStyle = voice === "off" ? null : (line.spokenStyle ?? "off");
    const persona = line.persona ?? "off";
    const liveFacts = line.liveFacts ?? "off";
    const guest = line.guest === true;
    const webAfterOutside = line.webAfterOutside ?? "off";
    const effort = line.effort ?? "default";
    const skipThinking = line.skipThinking === true;
    const key = JSON.stringify([line.engine, thinking, line.model, chats, lengthHints, hubTools, hubActions, sessionNotes, voice, kokoroSpeed, speechStart, speechStop, speechBundle, spokenStyle, persona, liveFacts, guest, webAfterOutside, effort, skipThinking]);
    const group = groups.get(key) ?? { label: "", engine: line.engine, thinking, model: line.model, chats, lengthHints, hubTools, hubActions, sessionNotes, voice, kokoroSpeed, speechStart, speechStop, speechBundle, spokenStyle, persona, liveFacts, guest, webAfterOutside, effort, skipThinking, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  const models = new Set(lines.map((line) => line.model));
  const chatSettings = new Set(lines.map((line) => line.chats ?? "fresh"));
  const hintSettings = new Set(lines.map((line) => line.lengthHints ?? "note"));
  const hubSettings = new Set(lines.map((line) => line.hubTools ?? "off"));
  const actionSettings = new Set(lines.map((line) => line.hubActions ?? "off"));
  const notesSettings = new Set(lines.map((line) => line.sessionNotes ?? "off"));
  const voiceSettings = new Set(lines.map((line) => line.voice ?? "off"));
  const speedSettings = new Set(lines.flatMap((line) => (line.voice === "kokoro" ? [line.kokoroSpeed ?? "not logged"] : [])));
  const startSettings = new Set(lines.flatMap((line) => ((line.voice ?? "off") === "off" ? [] : [line.speechStart ?? "sentence"])));
  const stopSettings = new Set(lines.flatMap((line) => ((line.voice ?? "off") === "off" ? [] : [line.speechStop ?? "now"])));
  const bundleSettings = new Set(lines.flatMap((line) => ((line.voice ?? "off") === "off" ? [] : [line.speechBundle ?? "off"])));
  const styleSettings = new Set(lines.flatMap((line) => ((line.voice ?? "off") === "off" ? [] : [line.spokenStyle ?? "off"])));
  const personaSettings = new Set(lines.map((line) => line.persona ?? "off"));
  const factsSettings = new Set(lines.map((line) => line.liveFacts ?? "off"));
  const outsideSettings = new Set(lines.map((line) => line.webAfterOutside ?? "off"));
  const effortSettings = new Set(lines.map((line) => line.effort ?? "default"));
  const skipSettings = new Set(lines.map((line) => line.skipThinking === true));
  const label = (group: Group) => {
    const parts = [
      settingName(group.engine, group.thinking),
      ...(chatSettings.size > 1 ? [chatNames[group.chats]] : []),
      ...(hintSettings.size > 1 ? [hintNames[group.lengthHints]] : []),
      ...(hubSettings.size > 1 ? [hubNames[group.hubTools]] : []),
      ...(actionSettings.size > 1 ? [actionNames[group.hubActions]] : []),
      ...(notesSettings.size > 1 ? [notesNames[group.sessionNotes]] : []),
      ...(voiceSettings.size > 1 ? [voiceNames[group.voice]] : []),
      ...(speedSettings.size > 1 && group.kokoroSpeed !== null ? [group.kokoroSpeed === "not logged" ? "speed not logged" : `speed ${group.kokoroSpeed}`] : []),
      ...(startSettings.size > 1 && group.speechStart !== null ? [startNames[group.speechStart]] : []),
      ...(stopSettings.size > 1 && group.speechStop !== null ? [stopNames[group.speechStop]] : []),
      ...(bundleSettings.size > 1 && group.speechBundle !== null ? [bundleNames[group.speechBundle]] : []),
      ...(styleSettings.size > 1 && group.spokenStyle !== null ? [styleNames[group.spokenStyle]] : []),
      ...(personaSettings.size > 1 ? [group.persona === "off" ? "no persona" : `persona ${group.persona}`] : []),
      ...(factsSettings.size > 1 ? [factsNames[group.liveFacts]] : []),
      ...(group.guest ? ["guests"] : []),
      ...(outsideSettings.size > 1 ? [outsideNames[group.webAfterOutside]] : []),
      ...(effortSettings.size > 1 ? [group.effort === "default" ? "default effort" : `effort ${group.effort}`] : []),
      ...(skipSettings.size > 1 ? [group.skipThinking ? "thinking skipped" : "thinking as usual"] : []),
    ];
    const name = parts.join(", ");
    return models.size > 1 ? `${name} (${group.model})` : name;
  };
  return [...groups.values()].map((group) => ({ ...group, label: label(group) })).sort(compareGroups);
}

function numbers(lines: LogLine[], pick: (line: LogLine) => number | null | undefined): number[] {
  return lines.map(pick).filter((value): value is number => typeof value === "number");
}

function median(values: number[]): number | null {
  return summarise(values)?.median ?? null;
}

function average(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function shown(value: number | null, format: (value: number) => string): string {
  return value === null ? "-" : format(value);
}

export function withCommas(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function dollars(value: number): string {
  return `$${value.toFixed(4)}`;
}

function fineDollars(value: number): string {
  return `$${value.toFixed(5)}`;
}

function oneDecimal(value: number): string {
  return value.toFixed(1);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function table(header: string[], rows: string[][]): string {
  const widths = header.map((cell, column) => Math.max(cell.length, ...rows.map((row) => row[column].length)));
  const render = (cells: string[]) =>
    cells
      .map((cell, column) => (column === 0 ? cell.padEnd(widths[0]) : cell.padStart(widths[column])))
      .join("   ")
      .trimEnd();
  return [render(header), ...rows.map(render)].join("\n");
}

function questionKey(line: { chat: string; question: number }): string {
  return JSON.stringify([line.chat, line.question]);
}

function latestRatings(ratings: RatingLine[]): Map<string, Rating> {
  const latest = new Map<string, Rating>();
  for (const rating of ratings) latest.set(questionKey(rating), rating.rating);
  return latest;
}

function latestSpeech(speech: SpeechLine[]): Map<string, SpeechLine> {
  const latest = new Map<string, SpeechLine>();
  for (const line of speech) latest.set(questionKey(line), line);
  return latest;
}

function summaryRows(groups: Group[], ratings: Map<string, Rating>, newChats: NewChatLine[], speech: Map<string, SpeechLine>): string[][] {
  const answered = groups.map((group) => group.lines.filter((line) => line.ok));
  const startedAnew = (group: Group) => {
    const chats = new Set(group.lines.map((line) => line.chat));
    return newChats.filter((line) => chats.has(line.chat));
  };
  const row = (label: string, cell: (group: Group, answered: LogLine[]) => string) => [label, ...groups.map((group, index) => cell(group, answered[index]))];
  return [
    row("Answers", (_group, lines) => String(lines.length)),
    row("Failed", (group) => String(group.lines.filter((line) => !line.ok).length)),
    row("Recovered", (group, lines) => (group.engine === "api" ? String(lines.filter((line) => line.recovered === true).length) : "-")),
    row("Retried after a network error", (group, lines) => (group.engine === "api" ? String(lines.filter((line) => line.retried === true).length) : "-")),
    row("Rated good", (_group, lines) => String(lines.filter((line) => ratings.get(questionKey(line)) === "good").length)),
    row("Rated bad", (_group, lines) => String(lines.filter((line) => ratings.get(questionKey(line)) === "bad").length)),
    row("First words, median", (_group, lines) => shown(median(numbers(lines, (line) => line.firstWordsMs)), seconds)),
    row("Full answer, median", (_group, lines) => shown(median(numbers(lines, (line) => line.totalMs)), seconds)),
    row("First sound, median", (_group, lines) => shown(median(numbers(lines, (line) => speech.get(questionKey(line))?.firstSoundMs)), seconds)),
    row("Speech stopped early", (group, lines) => {
      const spoken = lines.flatMap((line) => speech.get(questionKey(line)) ?? []).filter((line) => line.firstSoundMs !== null);
      return group.voice === "off" || spoken.length === 0 ? "-" : `${spoken.filter((line) => line.stopped).length} of ${spoken.length}`;
    }),
    row("Rounds, average", (_group, lines) => shown(average(numbers(lines, (line) => line.rounds)), oneDecimal)),
    row("Tool uses, average", (_group, lines) => shown(average(numbers(lines, (line) => line.toolUses)), oneDecimal)),
    row("Refused tool calls, total", (_group, lines) => {
      const refused = numbers(lines, (line) => line.refusedTools);
      return refused.length === 0 ? "-" : String(refused.reduce((sum, count) => sum + count, 0));
    }),
    row("Look-ups and web pages after outside text: asked, yes, refused", (_group, lines) => {
      const counted = lines.filter((line) => typeof line.outsideAsked === "number");
      const total = (pick: (line: LogLine) => number | undefined) => counted.reduce((sum, line) => sum + (pick(line) ?? 0), 0);
      return counted.length === 0 ? "-" : `${total((line) => line.outsideAsked)}, ${total((line) => line.outsideYes)}, ${total((line) => line.outsideRefused)}`;
    }),
    row("Spoke before first tool", (_group, lines) => {
      const used = lines.filter((line) => typeof line.spokeFirst === "boolean");
      return used.length === 0 ? "-" : `${used.filter((line) => line.spokeFirst).length} of ${used.length}`;
    }),
    row("Input tokens, median", (_group, lines) => shown(median(numbers(lines, (line) => line.inputTokens)), withCommas)),
    row("Largest request, median", (_group, lines) => shown(median(numbers(lines, (line) => line.largestRequestTokens)), withCommas)),
    row("Read from cache, median", (_group, lines) => shown(median(numbers(lines, (line) => line.cacheReadTokens)), withCommas)),
    row("Written to cache, median", (_group, lines) => shown(median(numbers(lines, (line) => line.cacheWriteTokens)), withCommas)),
    row("Output tokens, median", (_group, lines) => shown(median(numbers(lines, (line) => line.outputTokens)), withCommas)),
    row("Earlier thinking blocks, median", (group, lines) => (group.engine === "api" ? shown(median(numbers(lines, (line) => line.earlierThinkingBlocks)), withCommas) : "-")),
    row("New chats started", (group) => String(startedAnew(group).length)),
    row("Size when a new chat was started, median", (group) => shown(median(startedAnew(group).flatMap((line) => (line.lastRequestTokens === null ? [] : [line.lastRequestTokens]))), withCommas)),
    row("Cost per answer, median", (_group, lines) => shown(median(numbers(lines, (line) => line.costUsd)), fineDollars)),
    row("Cost, total", (group) => {
      const costs = numbers(group.lines, (line) => line.costUsd);
      return costs.length === 0 ? "-" : dollars(costs.reduce((sum, cost) => sum + cost, 0));
    }),
  ];
}

function questionColumn(question: number): number {
  return Math.min(question, lastQuestionColumn);
}

function questionRows(groups: Group[]): string[][] {
  return groups.map((group) => [
    group.label,
    ...Array.from({ length: lastQuestionColumn }, (_unused, index) => {
      const lines = group.lines.filter((line) => line.ok && questionColumn(line.question) === index + 1);
      return shown(median(numbers(lines, (line) => line.largestRequestTokens)), withCommas);
    }),
  ]);
}

type Spoken = { line: LogLine; speech: SpeechLine };

function spokenAnswers(group: Group, speech: Map<string, SpeechLine>): Spoken[] {
  return group.lines.flatMap((line) => {
    const said = speech.get(questionKey(line));
    return line.ok && said !== undefined && said.firstSoundMs !== null ? [{ line, speech: said }] : [];
  });
}

function speechRows(groups: Group[], speech: Map<string, SpeechLine>): string[][] {
  const cell = (answers: Spoken[], pick: (answer: Spoken) => number | null) => {
    const summary = summarise(answers.map(pick).filter((value): value is number => value !== null));
    return summary === null ? "-" : `${seconds(summary.median)} (${seconds(summary.max)})`;
  };
  return groups.flatMap((group) =>
    [
      { when: "first question", answers: spokenAnswers(group, speech).filter((answer) => answer.line.question === 1) },
      { when: "later questions", answers: spokenAnswers(group, speech).filter((answer) => answer.line.question > 1) },
    ].flatMap(({ when, answers }) =>
      answers.length === 0 ? [] : [[`${group.label}, ${when}`, String(answers.length), cell(answers, (answer) => answer.line.firstWordsMs), cell(answers, (answer) => answer.speech.firstSentenceMs), cell(answers, (answer) => answer.speech.firstSoundMadeMs), cell(answers, (answer) => answer.speech.firstSoundMs), cell(answers, (answer) => answer.speech.longestSilenceMs)]],
    ),
  );
}

function speechLinesOf(group: Group, speech: Map<string, SpeechLine>): SpeechLine[] {
  return group.voice === "off" ? [] : group.lines.flatMap((line) => (line.ok ? (speech.get(questionKey(line)) ?? []) : []));
}

function speechCountRows(groups: Group[], speech: Map<string, SpeechLine>): string[][] {
  return groups.flatMap((group) => {
    const said = speechLinesOf(group, speech);
    if (said.length === 0) return [];
    const total = (pick: (line: SpeechLine) => number) => String(said.reduce((sum, line) => sum + pick(line), 0));
    const count = (pick: (line: SpeechLine) => boolean) => String(said.filter(pick).length);
    return [[group.label, String(said.length), total((line) => line.spoken), total((line) => line.failed), total((line) => line.left), count((line) => line.firstSoundMs === null), count((line) => line.stopped), count((line) => line.gaveUp), count((line) => line.tooLong)]];
  });
}

function failedSplitLines(groups: Group[], speech: Map<string, SpeechLine>): string[] {
  return groups.flatMap((group) => {
    const said = speechLinesOf(group, speech);
    const total = (pick: (line: SpeechLine) => number) => said.reduce((sum, line) => sum + pick(line), 0);
    const failed = total((line) => line.failed);
    if (failed === 0) return [];
    const older = total((line) => (line.failedMaking === undefined ? line.failed : 0));
    if (older === failed) return [`${group.label}: ${plural(failed, "sentence")} failed, ${failed === 1 ? "from an older log line that doesn't" : "all from older log lines that don't"} say which.`];
    const parts = [`${total((line) => line.failedMaking ?? 0)} couldn't be made`, `${total((line) => line.failedPlaying ?? 0)} couldn't be played`];
    if (older > 0) parts.push(`${older} ${older === 1 ? "is" : "are"} from older log lines that don't say which`);
    return [`${group.label}: ${plural(failed, "sentence")} failed, ${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}.`];
  });
}

function requestLines(groups: Group[], speech: Map<string, SpeechLine>): string[] {
  return groups.flatMap((group) => {
    const said = speechLinesOf(group, speech);
    const logged = said.filter((line) => line.requests !== undefined && line.requestedSentences !== undefined);
    const requests = logged.reduce((sum, line) => sum + (line.requests ?? 0), 0);
    if (requests === 0) return [];
    const sentences = logged.reduce((sum, line) => sum + (line.requestedSentences ?? 0), 0);
    const from = logged.length < said.length ? `, from the ${logged.length} of ${said.length} answers that log it` : "";
    return [`${group.label}: ${engineNames[group.voice]} was asked for ${plural(sentences, "sentence")} in ${plural(requests, "request")}, ${(sentences / requests).toFixed(1)} a request${from}.`];
  });
}

const enderNames = [
  ["loudness", "on loudness"],
  ["silero", "on the speech detector"],
] as const;

function heardLine(lines: LogLine[]): string | null {
  const spoken = lines.flatMap((line) => (line.heard === undefined ? [] : [line.heard]));
  const recorded = summarise(spoken.map((heard) => heard.recordedMs));
  const text = summarise(spoken.map((heard) => heard.textMs));
  if (recorded === null || text === null) return null;
  const woken = spoken.filter((heard) => heard.wake === true).length;
  const followed = spoken.filter((heard) => heard.follow === true).length;
  const pressed = spoken.filter((heard) => heard.button === true).length;
  const kind = pressed > 0 ? "spoken question" : followed === 0 ? "wake question" : "wake or follow-up question";
  const how = pressed > 0 ? `, ${[...(woken > 0 ? [`${woken} with the wake word`] : []), `${pressed} with the talk button`, ...(followed > 0 ? [plural(followed, "follow-up")] : [])].join(", ")}` : followed > 0 ? (spoken.length === 1 ? ", as a follow-up" : `, ${woken} with the wake word and ${plural(followed, "follow-up")}`) : woken === 0 ? "" : spoken.length === 1 ? ", with the wake word" : `, ${woken === spoken.length ? "all" : woken} of them with the wake word`;
  const line = `${plural(spoken.length, "question")} ${spoken.length === 1 ? "was" : "were"} asked through ears${how}. Recording ${seconds(recorded.median)} (${seconds(recorded.max)}), and the text back once it ended ${seconds(text.median)} (${seconds(text.max)}): the median, with the slowest in brackets.`;
  const ended = enderNames.flatMap(([ender, name]) => {
    const these = spoken.filter((heard) => heard.ender === ender);
    const times = summarise(these.map((heard) => heard.recordedMs));
    return times === null ? [] : [`${plural(these.length, kind)} ${name}, recording ${seconds(times.median)} (${seconds(times.max)})`];
  });
  const pauses = [...new Set(spoken.flatMap((heard) => (heard.pauseMs === undefined ? [] : [heard.pauseMs])))].sort((a, b) => a - b);
  const paused = pauses.flatMap((pause) => {
    const these = spoken.filter((heard) => heard.pauseMs === pause);
    const times = summarise(these.map((heard) => heard.recordedMs));
    return times === null ? [] : [`${plural(these.length, kind)} at ${pause / 1000} s, recording ${seconds(times.median)} (${seconds(times.max)})`];
  });
  const byEnder = ended.length < 2 ? line : `${line} Split by how ears was set to end them: ${ended.join("; ")}.`;
  const full = spoken.filter((heard) => heard.full === true).length;
  const split = paused.length < 2 ? byEnder : `${byEnder} Split by the pause that ends them: ${paused.join("; ")}.`;
  return full === 0 ? split : `${split} ${full} of them ran to ears's length limit.`;
}

function failureLines(groups: Group[]): string[] {
  return groups.flatMap((group) => {
    const counts = new Map<string, number>();
    for (const line of group.lines) if (!line.ok) counts.set(line.error ?? "other", (counts.get(line.error ?? "other") ?? 0) + 1);
    if (counts.size === 0) return [];
    const kinds = [...counts.entries()].sort(([kindA, countA], [kindB, countB]) => countB - countA || (kindA < kindB ? -1 : 1));
    return [`  ${group.label}: ${kinds.map(([kind, count]) => `${kind} (${count})`).join(", ")}`];
  });
}

export function compareReport({ lines, ratings = [], newChats = [], speech = [], lookUps = [], skipped }: ReadLog): string {
  const out: string[] = [];
  const looked = lookUpReport(lookUps, table);
  const skippedNote = `${plural(skipped, "line")} couldn't be read and ${skipped === 1 ? "was" : "were"} left out.`;
  if (lines.length === 0) {
    out.push("No answers logged yet. Set JARVIS_LOG=on, chat for a while, then run this again.");
    if (skipped > 0) out.push(skippedNote);
    if (looked.length > 0) out.push("", "Look-ups:", ...looked);
    return `${out.join("\n")}\n`;
  }
  const days = lines.map((line) => line.at.slice(0, 10)).sort();
  const span = days[0] === days[days.length - 1] ? `on ${days[0]}` : `from ${days[0]} to ${days[days.length - 1]}`;
  const chats = new Set(lines.map((line) => line.chat)).size;
  out.push(`${plural(lines.length, "question")} logged in ${plural(chats, "chat")}, ${span} (UTC).`);
  if (skipped > 0) out.push(skippedNote);
  const groups = groupLines(lines);
  const said = latestSpeech(speech);
  out.push("", table(["", ...groups.map((group) => group.label)], summaryRows(groups, latestRatings(ratings), newChats, said)));
  out.push("", "Largest single request by question number in the chat, median (tokens):");
  out.push(table(["", ...Array.from({ length: lastQuestionColumn }, (_unused, index) => (index + 1 === lastQuestionColumn ? `${index + 1}+` : String(index + 1)))], questionRows(groups)));
  const spoken = speechRows(groups, said);
  if (spoken.length > 0) {
    out.push("", "Speech, timed from the question being sent, and the longest silence between one sound ending and the next starting: the median, with the slowest in brackets.");
    out.push(table(["", "Answers", "First words", "First sentence sent", "Its sound made", "First sound", "Longest silence"], spoken));
    const silent = groups.reduce((sum, group) => sum + (group.voice === "off" ? 0 : group.lines.filter((line) => line.ok).length - spokenAnswers(group, said).length), 0);
    if (silent > 0) out.push(`${plural(silent, "answer")} with the voice on had no sound and ${silent === 1 ? "is" : "are"} left out of this table.`);
  }
  const counted = speechCountRows(groups, said);
  if (counted.length > 0) {
    out.push("", "Speech, added up for each setting: sentences played to the end, sentences that failed, and sentences not played in full (cut off or dropped when he stopped, or past the 40-sentence limit). Then how many answers made no sound, were stopped (before or after any sound), were given up on because two sentences in a row couldn't be made or couldn't be played, or went over 40 sentences.");
    out.push(table(["", "Answers", "Played", "Failed", "Not played in full", "No sound", "Stopped", "Given up", "Over 40"], counted));
    out.push(...failedSplitLines(groups, said));
    out.push(...requestLines(groups, said));
    const unlogged = groups.reduce((sum, group) => sum + (group.voice === "off" ? 0 : group.lines.filter((line) => line.ok && !said.has(questionKey(line))).length), 0);
    if (unlogged > 0) out.push(`${plural(unlogged, "answer")} with the voice on had no speech line in the log, so ${unlogged === 1 ? "isn't" : "aren't"} in this table: still being spoken when this ran, or the chat ended first.`);
  }
  const heard = heardLine(lines);
  if (heard !== null) out.push("", heard);
  const uncached = lines.filter((line) => line.ok && (line.cacheReadTokens === undefined || line.cacheWriteTokens === undefined)).length;
  if (uncached > 0) out.push("", `The cache rows leave out ${plural(uncached, "answer")} logged before cache tokens were counted.`);
  const older = lines.filter((line) => line.ok && line.largestRequestTokens === undefined).length;
  if (older > 0) out.push("", `The refused, spoke-first and largest-request numbers leave out ${plural(older, "answer")} logged before they were counted.`);
  const failures = failureLines(groups);
  if (failures.length > 0) out.push("", "Failures:", ...failures);
  out.push("", "Medians and averages leave out failed questions; the total cost includes them. Costs are estimates: the Agent SDK's own (apart from a resumed chat's first answer), and the plain API's from list prices.");
  if (looked.length > 0) out.push("", "Look-ups:", ...looked);
  return `${out.join("\n")}\n`;
}
