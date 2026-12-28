import { hubAsk } from "./code-words.js";

const nearestMost = 4;
const sayable = /^[\p{L}\p{N}][\p{L}\p{N} '\u2019-]{0,39}$/u;

function isNamed(value: unknown): value is { name: string } {
  return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string" && sayable.test(value.name);
}

export function nearestSay(names: readonly string[], lead: string): string {
  const some = names.slice(0, nearestMost);
  if (some.length === 0) return "";
  const listed = some.length === 1 ? some[0] : `${some.slice(0, -1).join(", ")} and ${some[some.length - 1]}`;
  return ` ${lead} ${listed}${names.length > some.length ? ", among others" : ""}.`;
}

export async function namesAt(path: string, key: string, headers: Readonly<Record<string, string>>, signal: AbortSignal, url: string): Promise<string[]> {
  try {
    const { status, fields } = await hubAsk(path, { headers }, signal, url);
    const listed = fields[key];
    return status === 200 && Array.isArray(listed) ? listed.filter(isNamed).map((one) => one.name) : [];
  } catch {
    return [];
  }
}
