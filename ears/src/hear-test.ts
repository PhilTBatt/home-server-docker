import { readMicChannel, readMicSettings, type MicChannel } from "./config.js";
import { busyLine } from "./mic-test.js";
import { applyMicSettings, cardRecorder, findMicCard, type MicCard, type MicSetters } from "./mic-card.js";
import { startRecording, type Recorder } from "./recorder.js";
import type { ToText } from "./whisper.js";

export const hearSentences = [
  "Hey Jarvis, what's the weather like tomorrow?",
  "Set a timer for ten minutes.",
  "Show me the trains.",
  "Put some music on in the kitchen.",
  "What can I say?",
  "Keep the weather up for twenty minutes.",
  "I'm off tomorrow.",
  "Show me how you work.",
] as const;
export const hearSentencesPath = "/sentences/hear-test.txt";
export const mostSentences = 20;
export const longestSentence = 200;
export const mostPasses = 5;
export const hearReadyMs = 2_000;
export const hearLeastMs = 4_000;
export const hearMostMs = 10_000;
export const hearMsPerWord = 500;
export const anotherPassLine = "To hear the same recordings again with another Whisper setting: change it in the top-level .env, run docker compose up -d --wait whisper in another terminal, then press Enter here. Or type q and Enter to finish.";

export type HearDeps = MicSetters & {
  env: Record<string, string | undefined>;
  say: (line: string) => void;
  toText: ToText;
  readLine: () => Promise<string | null>;
  sentences: readonly string[];
  findCard?: () => Promise<MicCard>;
  recorder?: (card: MicCard, channel: MicChannel | null) => Recorder;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  clipMs?: (sentence: string) => number;
};

export type Compared = { right: number; total: number; extra: number; marked: string; missed: string[] };
export type PassResult = { right: number; total: number; extra: number; medianMs: number | null; failed: number };

const ones = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const tens = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function numberWords(value: number): string[] {
  if (value < 20) return [ones[value]];
  if (value < 100) return value % 10 === 0 ? [tens[Math.floor(value / 10)]] : [tens[Math.floor(value / 10)], ones[value % 10]];
  return [String(value)];
}

export async function loadSentences(read: () => Promise<string>): Promise<string[] | string> {
  try {
    return readSentences(await read());
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return readSentences(null);
    return `couldn't read ears/hear-test.txt (${error instanceof Error ? error.message : String(error)})`;
  }
}

export function readSentences(text: string | null): string[] | string {
  if (text === null) return [...hearSentences];
  const sentences = text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#"));
  if (sentences.length === 0) return `ears/hear-test.txt has no sentences in it, so put one on each line, or remove the file to use the ${hearSentences.length} built-in ones`;
  if (sentences.length > mostSentences) return `ears/hear-test.txt has ${sentences.length} sentences, but the test takes at most ${mostSentences}`;
  const long = sentences.findIndex((sentence) => sentence.length > longestSentence);
  if (long >= 0) return `sentence ${long + 1} in ears/hear-test.txt is longer than ${longestSentence} characters, so split it`;
  const odd = sentences.findIndex((sentence) => /[\u0000-\u001f\u007f-\u009f]/.test(sentence));
  if (odd >= 0) return `sentence ${odd + 1} in ears/hear-test.txt has a control character in it`;
  return sentences;
}

export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^'+|'+$/g, ""))
    .filter((word) => word !== "")
    .flatMap((word) => (/^\d+$/.test(word) ? numberWords(Number(word)) : [word]));
}

export function compare(said: string, heard: string): Compared {
  const want = wordsOf(said);
  const got = wordsOf(heard);
  const cost: number[][] = Array.from({ length: want.length + 1 }, (_, row) => Array.from({ length: got.length + 1 }, (_, column) => (row === 0 ? column : column === 0 ? row : 0)));
  for (let row = 1; row <= want.length; row++) {
    for (let column = 1; column <= got.length; column++) {
      const same = want[row - 1] === got[column - 1] ? 0 : 1;
      cost[row][column] = Math.min(cost[row - 1][column] + 1, cost[row][column - 1] + 1, cost[row - 1][column - 1] + same);
    }
  }
  const marks: string[] = [];
  const missed: string[] = [];
  let right = 0;
  let extra = 0;
  let row = want.length;
  let column = got.length;
  while (row > 0 || column > 0) {
    if (row > 0 && column > 0 && cost[row][column] === cost[row - 1][column - 1] + (want[row - 1] === got[column - 1] ? 0 : 1)) {
      const same = want[row - 1] === got[column - 1];
      if (same) right++;
      else missed.unshift(want[row - 1]);
      marks.unshift(same ? got[column - 1] : `*${got[column - 1]}*`);
      row--;
      column--;
    } else if (column > 0 && (row === 0 || cost[row][column] === cost[row][column - 1] + 1)) {
      extra++;
      marks.unshift(`*${got[column - 1]}*`);
      column--;
    } else {
      missed.unshift(want[row - 1]);
      row--;
    }
  }
  return { right, total: want.length, extra, marked: marks.join(" "), missed };
}

export function clipMsFor(sentence: string): number {
  return Math.min(hearMostMs, Math.max(hearLeastMs, 2_000 + wordsOf(sentence).length * hearMsPerWord));
}

function percent(right: number, total: number): string {
  return total === 0 ? "0%" : `${Math.round((right / total) * 100)}%`;
}

function secondsText(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function median(list: readonly number[]): number | null {
  if (list.length === 0) return null;
  const sorted = [...list].sort((one, other) => one - other);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function passLine(pass: number, result: PassResult): string {
  return `Pass ${pass}: ${result.right} of ${result.total} words right (${percent(result.right, result.total)}), ${result.extra} extra word${result.extra === 1 ? "" : "s"}${result.failed === 0 ? "" : `, ${result.failed} not turned into text`}${result.medianMs === null ? "" : `, Whisper took a median of ${secondsText(result.medianMs)}`}.`;
}

async function hearPass(deps: HearDeps, sounds: readonly Uint8Array[], pass: number): Promise<PassResult> {
  const now = deps.now ?? (() => performance.now());
  const took: number[] = [];
  let right = 0;
  let total = 0;
  let extra = 0;
  let failed = 0;
  deps.say(`== Pass ${pass}: what Whisper heard`);
  for (const [index, sound] of sounds.entries()) {
    const sentence = deps.sentences[index];
    const began = now();
    let heard: string;
    try {
      heard = await deps.toText(sound, new AbortController().signal);
      took.push(now() - began);
    } catch (error) {
      failed++;
      total += wordsOf(sentence).length;
      deps.say(`${index + 1}. You said: ${sentence}`);
      deps.say(`   Whisper couldn't turn it into text: ${error instanceof Error ? error.message : String(error)}.`);
      continue;
    }
    const result = compare(sentence, heard);
    right += result.right;
    total += result.total;
    extra += result.extra;
    deps.say(`${index + 1}. You said: ${sentence}`);
    deps.say(`   It heard: ${heard === "" ? "(nothing)" : heard}`);
    deps.say(`   ${result.right} of ${result.total} words right${result.extra === 0 ? "" : `, ${result.extra} extra`}${result.missed.length === 0 ? "" : `. Missed or wrong: ${result.missed.join(", ")}`}${result.marked.includes("*") ? `. Its words, wrong ones in stars: ${result.marked}` : ""}.`);
  }
  const summary = { right, total, extra, medianMs: median(took), failed };
  deps.say(passLine(pass, summary));
  return summary;
}

export async function runHearTest(deps: HearDeps): Promise<number> {
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let card: MicCard;
  let channel: MicChannel | null;
  try {
    channel = readMicChannel(deps.env);
    card = await (deps.findCard ?? (() => findMicCard()))();
    await applyMicSettings(card.number, readMicSettings(deps.env), deps);
  } catch (error) {
    deps.say(`The hearing test didn't start: ${error instanceof Error ? error.message : String(error)}.`);
    return 1;
  }
  deps.say(`== Recording ${deps.sentences.length} sentences. Each one shows for 2 seconds, then records for a few seconds. Say it as you would to Jarvis, from where you talk to him. Nothing is saved: the recordings stay in memory until this ends.`);
  const sounds: Uint8Array[] = [];
  for (const [index, sentence] of deps.sentences.entries()) {
    deps.say(`(${index + 1} of ${deps.sentences.length}) Say: ${sentence}`);
    await sleep(hearReadyMs);
    const limitMs = (deps.clipMs ?? clipMsFor)(sentence);
    deps.say(`   Recording for ${secondsText(limitMs)}...`);
    const stopped = await startRecording({ recorder: (deps.recorder ?? cardRecorder)(card, channel), limitMs }).ended;
    if (stopped.failed) {
      deps.say(/busy/i.test(stopped.reason) ? busyLine : `The recording didn't work: ${stopped.reason}.`);
      return 1;
    }
    sounds.push(stopped.sound);
  }
  const passes: PassResult[] = [];
  for (;;) {
    passes.push(await hearPass(deps, sounds, passes.length + 1));
    if (passes.length >= mostPasses) break;
    deps.say(anotherPassLine);
    const answer = await deps.readLine();
    if (answer === null || answer.trim().toLowerCase() === "q") break;
  }
  if (passes.length > 1) {
    deps.say("== Every pass, on the same recordings");
    for (const [index, result] of passes.entries()) deps.say(passLine(index + 1, result));
  }
  return 0;
}
