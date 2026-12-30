import type { TimingsSummary } from "../../timings/timings.js";
import type { BrainPage } from "../../wall/brain.js";
import type { HowPage } from "../../wall/how.js";
import type { JarvisSwitchesView } from "../../wall/switchboard.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTone } from "../types.js";

export type HowParts = {
  how: (now: Date) => HowPage;
  switches: (now: Date) => JarvisSwitchesView | null;
  running?: () => boolean | null;
  timed?: boolean;
  brain?: (now: Date) => BrainPage;
  whisperMb?: () => Promise<number | null>;
  talk?: boolean;
  music?: () => Promise<boolean>;
};

export type HowBall = { name: string; time: string | null; tone: LookTone; off: boolean };
export type HowDraw = { kind: "wire"; balls: HowBall[]; lit: number[]; waves: "in" | "out" | null; built: boolean };
export type BrainFolderDraw = { name: string; tone: LookTone; count: number; dots: number };
export type BrainDraw = { kind: "brain"; folders: BrainFolderDraw[]; links: { a: number; b: number; strands: number }[] };

export const mostBrainDots = 90;
export const mostStrands = 6;
export const builtWords = "Jarvis isn’t running, so this is how he’s built.";
export const soonBuiltWords = "He hasn’t told me how he’s set up yet, so this is how he’s built.";
const folderNames: Readonly<Record<string, string>> = { me: "You", projects: "Projects", knowledge: "Things to know", ideas: "Ideas", work: "Work" };
const folderTones: Readonly<Record<string, LookTone>> = { me: "jarvis", projects: "media", knowledge: "watch", ideas: "next", work: "civic" };
const spareTones: readonly LookTone[] = ["field", "bad", "stone", "soft"];

export function secondsOf(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined) return null;
  if (ms < 50) return "under 0.1\u00a0s";
  return ms < 9_950 ? `${(ms / 1000).toFixed(1)}\u00a0s` : `${Math.round(ms / 1000)}\u00a0s`;
}

export function memoryOf(mb: number | null | undefined): string | null {
  if (mb === null || mb === undefined || mb <= 0) return null;
  return mb < 1000 ? `${Math.round(mb)}\u00a0MB` : `${(mb / 1024).toFixed(1)}\u00a0GB`;
}

export function folderName(folder: string): string {
  if (Object.hasOwn(folderNames, folder)) return folderNames[folder];
  const words = folder.replace(/[-_.]+/g, " ").trim();
  return words === "" ? "Other notes" : `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

export function dotsOf(counts: readonly number[], most: number = mostBrainDots): number[] {
  const all = counts.reduce((sum, one) => sum + one, 0);
  if (all <= most) return [...counts];
  return counts.map((one) => (one === 0 ? 0 : Math.max(1, Math.floor((one / all) * most))));
}

function listed(words: readonly string[]): string {
  return words.join(", ");
}

export type HowFacts = { page: HowPage; switches: ReadonlyMap<string, string> | null; timed: boolean; talk: boolean; music: boolean; whisperMb: number | null; running?: boolean | null };

const voiceNames: Readonly<Record<string, string>> = { piper: "Piper", elevenlabs: "ElevenLabs" };

function voiceName(value: string | null | undefined): string {
  return voiceNames[value ?? ""] ?? "Kokoro";
}

function stateOf(page: HowPage, id: string): "on" | "off" | "untold" {
  const step = page.steps.find((one) => one.id === id);
  return step === undefined || step.state === "untold" ? "untold" : step.state === "on" ? "on" : "off";
}

export function timesOf(timings: TimingsSummary | null | undefined): { of: (id: string) => number | null; wait: number | null; stale: boolean } {
  const stages = timings?.averages.stages ?? [];
  return { of: (id) => stages.find((one) => one.id === id)?.ms ?? null, wait: timings?.averages.wait.ms ?? null, stale: timings?.stale === true };
}

export function wireOf(facts: HowFacts): HowBall[] {
  const { page, switches } = facts;
  const times = page.told ? timesOf(page.timings) : timesOf(null);
  const off = (id: string) => page.told && stateOf(page, id) === "off";
  const voice = page.steps.find((one) => one.id === "voice")?.value ?? null;
  const pushed = page.told && page.steps.find((one) => one.id === "mic")?.value === "push";
  const plays = switches?.get("JARVIS_SPEAKS_ON");
  const said = off("voice");
  const time = (id: string, isOff: boolean) => (isOff ? "off" : secondsOf(times.of(id)));
  return [
    { name: "Mic", time: off("mic") ? "off" : null, tone: "next", off: off("mic") },
    pushed ? { name: "Button", time: null, tone: "next", off: false } : { name: "His name", time: time("wake", off("wake")), tone: "next", off: off("wake") },
    { name: "Whisper", time: time("whisper", off("whisper")), tone: "jarvis", off: off("whisper") },
    { name: "Claude", time: secondsOf(times.of("claude")), tone: "civic", off: false },
    { name: voiceName(voice), time: time("kokoro", said), tone: "watch", off: said },
    { name: plays === "wall" ? "The wall" : plays === "both" ? "Speakers" : "Speaker", time: said ? "off" : null, tone: "watch", off: said },
  ];
}

export function talkWords(facts: HowFacts): { big: string; sub: string; rows: [string, string | null][] } {
  const { page, switches, talk } = facts;
  const mic = page.steps.find((one) => one.id === "mic");
  const phone: [string, string | null] = ["Or", talk ? "hold your phone’s button" : null];
  if (page.told && mic?.state === "off") return { big: "Type to him", sub: "His ears are switched off, so he isn’t listening to the room.", rows: [] };
  if (page.told && mic?.value === "push") return { big: "Hold to talk", sub: "He only records when you press the button. He isn’t listening for his name.", rows: [phone] };
  const on = (key: string) => switches !== null && (switches.get(key) ?? "off") !== "off";
  const more = on("JARVIS_CONVERSATION") ? "He starts recording at his name, and again after he answers. In a chat he goes on listening." : on("JARVIS_FOLLOW_UP") ? "He starts recording at his name, and for a moment after he answers." : "He only starts recording at his name.";
  return {
    big: "“Hey Jarvis”",
    sub: `${more}${on("JARVIS_HOUSE_SOUNDS") ? " He notices sounds like the doorbell too." : ""}`,
    rows: [["It keeps", "the last 3 seconds"], phone, ["Picks it up in", page.told ? secondsOf(timesOf(page.timings).of("wake")) : null]],
  };
}

export function howBodies(facts: HowFacts): Record<"how" | "listens" | "thinks" | "answers" | "tiny", LookBody> {
  const { page } = facts;
  const times = page.told ? timesOf(page.timings) : timesOf(null);
  const balls = wireOf(facts);
  const built = !page.told || facts.running === false;
  const plain = facts.running === true || facts.running === null ? soonBuiltWords : builtWords;
  const draw = (lit: number[], waves: HowDraw["waves"]): HowDraw => ({ kind: "wire", balls, lit, waves, built });
  const sub = (words: string, timed: boolean) => {
    if (built) return plain;
    if (!facts.timed) return `${words}${timed ? " His times are switched off in this hub." : ""}`;
    return timed && times.stale ? `${words} The times are from earlier.` : words;
  };
  const reaches = (id: string) => page.told && page.reach.find((one) => one.id === id)?.state === "on";
  const can = [...(reaches("tools") ? ["the hub"] : []), ...(reaches("brain") || reaches("notes") ? ["notes"] : []), ...(reaches("lookups") ? ["web"] : [])];
  const talk = talkWords(facts);
  const voice = page.steps.find((one) => one.id === "voice");
  const speaks = voice?.state !== "off";
  const persona = facts.switches?.get("JARVIS_PERSONA") ?? null;
  const deaf = page.told && stateOf(page, "whisper") === "off";
  return {
    how: bodyOf({ kick: "You talk", big: talk.big, sub: built ? plain : sub(talk.sub, true), tone: "next", rows: talk.rows, draw: draw([0, 1], "in") }),
    listens: bodyOf({
      kick: "Whisper",
      big: "Sound to words",
      sub: deaf ? "It’s switched off, so nothing you say is turned into words." : built ? plain : sub("Done on your own server. The sound never leaves the house.", true),
      tone: "jarvis",
      rows: deaf ? [] : [["Takes", secondsOf(times.of("whisper"))], ["Memory", memoryOf(facts.whisperMb)], ["Whole wait", secondsOf(times.wait)]],
      draw: draw([2], null),
    }),
    thinks: bodyOf({
      kick: "Claude",
      big: "Works it out",
      sub: sub(built || reaches("lookups") ? "He looks things up if he needs to." : "He works it out from what he knows. He can’t look at the web.", true),
      tone: "civic",
      rows: [["First words in", secondsOf(times.of("claude"))], ["Can use", can.length === 0 ? null : listed(can)], ["Can’t", "unmute himself"]],
      draw: draw([3], null),
    }),
    answers: speaks
      ? bodyOf({
          kick: voiceName(voice?.value),
          big: "Words to voice",
          sub: sub("He starts talking before he’s finished thinking.", true),
          tone: "watch",
          rows: [["Takes", secondsOf(times.of("kokoro"))], ["Manner", built || persona === null || persona === "off" ? null : "his own"], ["Music", facts.music && page.told && reaches("tools") ? "dips for him" : null]],
          draw: draw([4, 5], "out"),
        })
      : bodyOf({ kick: "His voice", big: "Words on screen", sub: "His voice is switched off, so he answers in writing.", tone: "watch", rows: [], draw: draw([4, 5], null) }),
    tiny: bodyOf({ kick: "The tiny AI", big: "Makes up a story", sub: "A very small AI that writes dinosaur stories, one word at a time.", tone: "civic", rows: [], draw: draw([3], null) }),
  };
}

export function brainBody(page: BrainPage): LookBody {
  if (!page.told) return emptyBody({ kick: "The brain", big: "Waiting for him", sub: "Jarvis hasn’t read his notes out yet. They come a moment after he starts.", tone: "media" });
  if (page.notes === 0) return emptyBody({ kick: "The brain", big: "No notes yet", sub: "Say “note this” and what to remember.", tone: "media" });
  let spare = 0;
  const dots = dotsOf(page.folders.map((one) => one.count));
  const folders: BrainFolderDraw[] = page.folders.map((one, i) => ({ name: folderName(one.name), tone: Object.hasOwn(folderTones, one.name) ? folderTones[one.name] : spareTones[spare++ % spareTones.length], count: one.count, dots: dots[i] }));
  const place = (name: string) => page.folders.findIndex((one) => one.name === name);
  const most = Math.max(1, ...page.links.map((one) => one.count));
  const links = page.links.map((one) => ({ a: place(one.a), b: place(one.b), strands: Math.max(1, Math.round((one.count / most) * mostStrands)) })).filter((one) => one.a >= 0 && one.b >= 0);
  const recent = page.folders.reduce((sum, one) => sum + one.recent, 0);
  return bodyOf({
    kick: "The brain",
    big: `${page.notes}\u00a0${page.notes === 1 ? "note" : "notes"}`,
    sub: `${links.length > 0 ? "The notes he can read. The lines are folders that mention each other." : "The notes he can read, by folder."}${page.more === 0 ? "" : ` ${page.more} more ${page.more === 1 ? "folder isn’t" : "folders aren’t"} drawn.`}`,
    tone: "media",
    rows: [["Newest", page.latest[0]?.title ?? null], ["Most linked", page.mostLinked?.title ?? null], ["Changed this week", page.more === 0 ? String(recent) : null]],
    draw: { kind: "brain", folders, links } satisfies BrainDraw,
  });
}

export function howLook(parts: HowParts): LookReader {
  return async (ask) => {
    const page = parts.how(ask.now);
    const told = parts.switches(ask.now);
    const [whisperMb, music] = await Promise.all([within(parts.whisperMb?.()), within(parts.music?.())]);
    const facts: HowFacts = { page, switches: told === null ? null : new Map(told.switches), timed: parts.timed === true, talk: parts.talk === true, music: music === true, whisperMb, ...(parts.running === undefined ? {} : { running: parts.running() }) };
    const bodies = howBodies(facts);
    const brainUp = ask.tab === "brain" && !ask.guest && parts.brain !== undefined;
    const readBrain = (): LookBody => {
      try {
        return brainBody((parts.brain as NonNullable<HowParts["brain"]>)(ask.now));
      } catch {
        return failedBody("the brain");
      }
    };
    const brain = brainUp ? readBrain() : null;
    return pageOf({
      id: "how",
      title: "How Jarvis works",
      under: "From your voice to his",
      bar: "steps",
      now: ask.now,
      guest: ask.guest,
      tabs: [
        { id: "how", name: "You talk", body: bodies.how },
        { id: "listens", name: "He listens", body: bodies.listens },
        { id: "thinks", name: "He thinks", body: bodies.thinks },
        { id: "answers", name: "He answers", body: bodies.answers },
        !ask.guest && parts.brain !== undefined && { id: "brain", name: "What he knows", body: brain },
        { id: "tiny", name: "The tiny AI", body: bodies.tiny },
      ],
    });
  };
}
