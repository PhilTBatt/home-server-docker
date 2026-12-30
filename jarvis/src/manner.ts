export const sirGapMs = 120_000;

export const hubToolsOffWhy = "My hub tools are off.";
export const offInHubWhy = "That's switched off in the hub.";
export const hubErrorWhy = "The hub gave an error.";
export const hubSilentWhy = "The hub didn't answer.";
export const hubOddWhy = "The hub's answer made no sense.";
export const hubRefusedWhy = "The hub didn't take it.";

export function failed(problem: string, why: string): string {
  return `${problem} ${why}`;
}

const lastSir = new WeakMap<object, number>();

export function hasSir(line: string): boolean {
  return /^\s*sir[,.]|,\s*sir(?:[.?,]|\s*$)/i.test(line);
}

export function withoutSir(line: string): string {
  return line
    .replace(/^(\s*)sir[,.]\s*(\S)/i, (_, space: string, next: string) => `${space}${next.toUpperCase()}`)
    .replace(/,\s*sir(?=[.?!]|\s*$)/gi, "")
    .replace(/,\s*sir,/gi, ",");
}

export function sirFor(chat: object, line: string, guest: boolean, ours: boolean, ms: number): string {
  const last = lastSir.get(chat);
  return guest || (ours && last !== undefined && ms - last >= 0 && ms - last < sirGapMs) ? withoutSir(line) : line;
}

export function heardSir(chat: object, line: string, ms: number): void {
  if (hasSir(line)) lastSir.set(chat, ms);
}

const sirStart = /([.?!]\s+|\n\s*)sir[,.]\s*(\S)/gi;
const sirEnd = /,\s*sir(?=[.?!,;:)]|\s*\n)/gi;
const sirEndLast = /,\s*sir(?=[.?!,;:)]|\s*(?:\n|$))/gi;
const sirMaybe = /(?:,\s*(?:s(?:i(?:r\s*)?)?)?|(?<=[.?!]\s+|\n\s*)s(?:i(?:r(?:[,.]\s*)?)?)?)$/i;

function stripped(text: string, last: boolean): string {
  return text.replace(sirStart, (_, before: string, next: string) => `${before}${next.toUpperCase()}`).replace(last ? sirEndLast : sirEnd, "");
}

export function withoutSirs(text: string): string {
  return stripped(`\n${text}`, true).slice(1);
}

export type SirStrip = { push(delta: string): string; end(): string; reset(): void };

export function createSirStrip(): SirStrip {
  let context = "\n";
  let pending = "";
  const emit = (text: string): string => {
    context = (context + text).slice(-8);
    return text;
  };
  return {
    push(delta) {
      const joined = context + stripped(context + pending + delta, false).slice(context.length);
      const maybe = sirMaybe.exec(joined);
      const cut = maybe === null ? joined.length : Math.max(maybe.index, context.length);
      pending = joined.slice(cut);
      return emit(joined.slice(context.length, cut));
    },
    end() {
      const rest = stripped(context + pending, true).slice(context.length);
      pending = "";
      return emit(rest);
    },
    reset() {
      context = "\n";
      pending = "";
    },
  };
}

export function personaForGuest(persona: string | null): string | null {
  return persona === null ? null : persona.split("\n").filter((line) => !/\bsir\b/i.test(line)).join("\n");
}
