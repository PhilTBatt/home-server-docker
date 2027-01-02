const pageId = /^[a-z0-9-]{8,40}$/;
const plain = /^(?:takeoff|land|stop)$/;
const hop = /^(?:up|down|left|right|forward|back) ([1-9]\d{1,2})$/;
const turn = /^c?cw ([1-9]\d{0,2})$/;
const answer = /^(?:ok|error(?: [a-z']{1,12}){1,6})$/;

function fieldsOf(body: unknown, names: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const keys = Object.keys(body);
  return keys.length === names.length && keys.every((key) => names.includes(key)) ? (body as Record<string, unknown>) : null;
}

const counted = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

export function wordOk(word: string): boolean {
  if (plain.test(word)) return true;
  const far = Number(hop.exec(word)?.[1] ?? 0);
  const round = Number(turn.exec(word)?.[1] ?? 0);
  return (far >= 20 && far <= 500) || (round >= 1 && round <= 360);
}

export function readNext(body: unknown): { id: string; after: number } | null {
  const fields = fieldsOf(body, ["id", "after"]);
  return fields !== null && typeof fields.id === "string" && pageId.test(fields.id) && counted(fields.after) ? { id: fields.id, after: fields.after } : null;
}

export function readDid(body: unknown): { id: string; n: number; reply: string } | null {
  const fields = fieldsOf(body, ["id", "n", "reply"]);
  return fields !== null && typeof fields.id === "string" && pageId.test(fields.id) && counted(fields.n) && typeof fields.reply === "string" && answer.test(fields.reply) ? { id: fields.id, n: fields.n, reply: fields.reply } : null;
}

export function readSay(body: unknown): string | null {
  const word = fieldsOf(body, ["word"])?.word;
  return typeof word === "string" && wordOk(word) ? word : null;
}
