import type { SpeechEngine } from "./speech.js";

export const sentencePauseMs = 220;
export const commaPauseMs = 120;
export const quietLevelMost = 200;
export const longestUnended = 200;

const endMark = /[.!?\u2026:][\s"'\u2019\u201d)\]]*$/;
const commaMark = /(?:[,;]|\s[-\u2013\u2014])[\s"'\u2019\u201d)\]]*$/;

const mostCuts = 64;
const cuts = new Map<string, boolean>();

export function noteCut(text: string, atComma: boolean): void {
  if (text === "") return;
  cuts.delete(text);
  cuts.set(text, atComma);
  if (cuts.size > mostCuts) cuts.delete(cuts.keys().next().value ?? "");
}

export function cutOf(text: string): "comma" | "space" | null {
  const words = text.trim();
  if (endMark.test(words)) return null;
  for (const [cut, atComma] of cuts) if (words === cut || words.endsWith(` ${cut}`)) return atComma ? "comma" : "space";
  return null;
}

export function pausedWords(text: string, cut: "comma" | "space" | null = null): string {
  const said = text
    .replace(/(?<=\p{L})\((e?s)\)/gu, "$1")
    .replace(/\(\)|\[\]|\{\}/g, "")
    .replace(/\s*[([{]\s*/g, ", ")
    .replace(/\s*[)\]}](?=\s*[\p{L}\p{N}])/gu, ",")
    .replace(/[)\]}]/g, "")
    .replace(/,(?=\p{L})/gu, ", ")
    .replace(/\s+--+\s+|\s*[\u2013\u2014]\s*|\s+-(?=\s|$)\s*/g, ", ")
    .replace(/\s+/g, " ")
    .replace(/ (?=[,.;:!?](?:[\s,.;:!?]|$))/g, "")
    .replace(/([ap]\.m\.)\./g, "$1")
    .replace(/([,;:!?])(?:\s?[,;:])+/g, "$1")
    .replace(/\.\s?[,;:](?=\s|$)/g, (all, at: number, whole: string) => (/[ap]\.m$/.test(whole.slice(0, at)) ? `.${all.trim().slice(-1)}` : "."))
    .replace(/[,;:]\s?(?=[.!?])/g, "")
    .replace(/(?<!\.)\.\.(?!\.)/g, ".")
    .replace(/^[\s,;:.]+(?=[\p{L}\p{N}])/u, "")
    .trim();
  if (said === "" || !/[\p{L}\p{N}]/u.test(said) || endMark.test(said) || commaMark.test(said) || said.length > longestUnended) return said;
  return cut === "space" ? said : `${said}${cut === "comma" ? "," : "."}`;
}

export function pauseAfter(text: string): number {
  const words = text.trim();
  if (!/[\p{L}\p{N}]/u.test(words)) return 0;
  if (endMark.test(words)) return sentencePauseMs;
  if (commaMark.test(words)) return commaPauseMs;
  const cut = cutOf(words);
  if (cut !== null) return cut === "comma" ? commaPauseMs : 0;
  return words.length > longestUnended ? 0 : sentencePauseMs;
}

export function quietAtEnd(sound: Uint8Array): number {
  const view = new DataView(sound.buffer, sound.byteOffset, sound.byteLength);
  let at = sound.length - (sound.length % 2);
  while (at >= 2 && Math.abs(view.getInt16(at - 2, true)) <= quietLevelMost) at -= 2;
  return (sound.length - (sound.length % 2) - at) / 2;
}

function joined(one: Uint8Array, two: Uint8Array): Uint8Array {
  const whole = new Uint8Array(one.length + two.length);
  whole.set(one);
  whole.set(two, one.length);
  return whole;
}

async function* oneText(text: string): AsyncGenerator<string> {
  yield text;
}

export function withPauses(engine: SpeechEngine): SpeechEngine {
  return {
    name: engine.name,
    sampleRate: engine.sampleRate,
    splitsSentences: engine.splitsSentences,
    check: (signal) => engine.check(signal),
    async *speak(text, signal) {
      for await (const piece of text) {
        const wanted = Math.round((pauseAfter(piece) * engine.sampleRate) / 1000);
        let odd: Uint8Array | null = null;
        let held: Uint8Array | null = null;
        let quiet = 0;
        for await (const made of engine.speak(oneText(piece), signal)) {
          let sound: Uint8Array = odd === null ? made : joined(odd, made);
          odd = null;
          if (sound.length % 2 === 1) {
            odd = sound.slice(-1);
            sound = sound.subarray(0, sound.length - 1);
          }
          if (sound.length === 0) continue;
          const tail = quietAtEnd(sound);
          quiet = tail * 2 === sound.length ? quiet + tail : tail;
          if (held !== null) yield held;
          held = sound;
        }
        if (held === null) continue;
        yield quiet >= wanted ? held : joined(held, new Uint8Array((wanted - quiet) * 2));
      }
    },
  };
}
