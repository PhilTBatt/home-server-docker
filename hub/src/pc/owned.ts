import type { Kind, Part } from "./model.js";

export type DrawerPart = { id: string; name: string; count: number; place: string | null };
export type Match = { how: "sure" | "guess"; part: DrawerPart } | { how: "none" };
export type Named = { id: string; name: string };
export type DrawerRow<T extends Named> = { entry: DrawerPart; how: "sure" | "guess" | "none"; row: T | null };

const unseen = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Co}\p{Cn}⠀ㅤᅟᅠﾠ]/gu;

export function cleaned(text: string): string {
  return text.normalize("NFKC").replace(unseen, "").replace(/\s+/g, " ").trim();
}

function lowered(text: string): string {
  return cleaned(text).toLowerCase();
}

export const kindWords: Readonly<Record<Kind, RegExp>> = {
  cpu: /\b(cpu|processor|ryzen|athlon|core ?i[3579]|i[3579]-?\d{4,5}[a-z]*|core ultra|xeon|pentium|celeron|epyc)\b/,
  cooler: /\b(cpu cooler|cooler|heat ?sink|aio|wraith|tower cooler)\b/,
  board: /\b(motherboard|mobo|main ?board|[abhxzq]\d{3}[a-z]?m?)\b/,
  memory: /\b(ram|memory|ddr[45]|dimm|udimm)\b/,
  gpu: /\b(graphics|gpu|video card|rtx|gtx|radeon|geforce|rx ?\d{3,4}[a-z]*|arc a\d{3})\b/,
  storage: /\b(ssd|hdd|nvme|hard (drive|disk)|m\.2 (ssd|drive)|sata ssd|ironwolf|wd red|barracuda)\b/,
  psu: /\b(psu|power supply|\d{3,4} ?w(att)?)\b/,
  case: /\b(case|tower|chassis)\b/,
  fan: /\b(fans?)\b/,
};

const notKind: Readonly<Partial<Record<Kind, RegExp>>> = {
  case: /\b(fan|ssd|hdd|cooler|cpu|gpu|graphics|psu|power supply|enclosure|caddy)\b/,
  fan: /\b(cpu cooler|cooler|aio|controller|hub|splitter)\b/,
  memory: /\b(sd card|usb|flash|stick drive|ssd)\b/,
  psu: /\b(fan|cooler|laptop|charger|adapter|adaptor)\b/,
  cpu: /\b(cooler|fan)\b/,
};

const generic = new Set(["amd", "intel", "nvidia", "the", "and", "with", "for", "black", "white", "edition", "series", "gaming", "pro", "desktop", "processor", "graphics", "card", "memory", "ram", "kit", "atx", "micro", "mini", "itx", "tower", "mid", "case", "fan", "fans", "power", "supply", "pc", "cpu", "gb", "tb", "mhz", "ddr4", "ddr5", "rgb", "argb", "pwm"]);

export function tokensOf(text: string): string[] {
  return lowered(text)
    .replace(/[^a-z0-9.+]+/g, " ")
    .split(" ")
    .map((one) => one.replace(/^\.+|\.+$/g, ""))
    .filter((one) => one.length >= 2 && !generic.has(one));
}

const formOrSocket = /^(m\.2|am\d\+?|fm\d\+?|lga\d+|s?tr[x45]\d?|str\d|swrx\d|sp\d|pcie\d?(\.\d)?|sata\d|gen\d|usb\d(\.\d)?|ddr\d[a-z]?)$/;

export function modelTokens(text: string): string[] {
  return tokensOf(text).filter((one) => /\d/.test(one) && /[a-z]/.test(one) && one.length >= 3 && !/^\d+(gb|tb|mm|w|mhz|cl\d*|x\d+gb)$/.test(one) && !formOrSocket.test(one));
}

export function looksLike(kind: Kind, name: string): boolean {
  const text = lowered(name);
  return kindWords[kind].test(text) && notKind[kind]?.test(text) !== true;
}

function numbered(text: string): string[] {
  return tokensOf(text).filter((one) => /^\d{3,5}[a-z]{0,2}$/.test(one));
}

export function nameMatches(partName: string, drawerName: string): boolean {
  const drawer = new Set(tokensOf(drawerName));
  const models = modelTokens(partName);
  if (models.length > 0) return models.some((one) => drawer.has(one));
  const numbers = numbered(partName);
  return numbers.length > 0 && numbers.every((one) => drawer.has(one));
}

export function matchPart(part: Pick<Part, "kind" | "name">, drawer: readonly DrawerPart[]): Match {
  let guess: DrawerPart | null = null;
  for (const entry of drawer) {
    if (entry.count <= 0) continue;
    const kindOk = looksLike(part.kind, entry.name);
    if (nameMatches(part.name, entry.name) && (kindOk || modelTokens(part.name).some((one) => tokensOf(entry.name).includes(one)))) return { how: "sure", part: entry };
    if (kindOk && guess === null) guess = entry;
  }
  return guess === null ? { how: "none" } : { how: "guess", part: guess };
}

function placed(part: DrawerPart): string {
  const place = part.place === null ? "" : cleaned(part.place);
  return place === "" ? "" : ` (${place})`;
}

export function matchWords(match: Match): string | null {
  if (match.how === "none") return null;
  if (match.how === "sure") return `In your drawer: '${cleaned(match.part.name)}'${placed(match.part)}`;
  return `Might be in your drawer: '${cleaned(match.part.name)}'${placed(match.part)}`;
}

function score(rowName: string, drawerTokens: ReadonlySet<string>): number {
  return tokensOf(rowName).filter((one) => drawerTokens.has(one)).length;
}

export function drawerRows<T extends Named>(kind: Kind, drawer: readonly DrawerPart[], rows: readonly T[]): DrawerRow<T>[] {
  const found: DrawerRow<T>[] = [];
  for (const entry of drawer) {
    if (entry.count <= 0 || !looksLike(kind, entry.name)) continue;
    const tokens = new Set(tokensOf(entry.name));
    const wanted = modelTokens(entry.name);
    let best: { row: T; score: number; sure: boolean } | null = null;
    for (const row of rows) {
      const points = score(row.name, tokens);
      if (points < 1) continue;
      const rowTokens = new Set(tokensOf(row.name));
      const sure = wanted.length > 0 && wanted.every((one) => rowTokens.has(one)) && points >= 2;
      const rank = points + (sure ? 100 : 0);
      if (best === null || rank > best.score + (best.sure ? 100 : 0) || (rank === best.score + (best.sure ? 100 : 0) && row.name.length < best.row.name.length)) best = { row, score: points, sure };
    }
    if (best !== null && best.sure) found.push({ entry, how: "sure", row: best.row });
    else if (best !== null && best.score >= 2) found.push({ entry, how: "guess", row: best.row });
    else found.push({ entry, how: "none", row: null });
  }
  return found.slice(0, 12);
}

export function drawerWords(row: DrawerRow<Named>): string {
  const where = placed(row.entry);
  if (row.how === "sure") return `Your '${cleaned(row.entry.name)}'${where}`;
  if (row.how === "guess" && row.row !== null) return `Your '${cleaned(row.entry.name)}'${where} might be this one: a guess`;
  return `Your '${cleaned(row.entry.name)}'${where} isn't in the list: add it with what you know`;
}

export function readDrawer(value: unknown): DrawerPart[] | null {
  if (typeof value !== "object" || value === null) return null;
  const parts = (value as { parts?: unknown }).parts;
  if (!Array.isArray(parts)) return null;
  const drawer: DrawerPart[] = [];
  for (const raw of parts.slice(0, 500) as unknown[]) {
    if (typeof raw !== "object" || raw === null) continue;
    const part = raw as Record<string, unknown>;
    if (typeof part.id !== "string" || typeof part.name !== "string" || typeof part.count !== "number" || !Number.isFinite(part.count)) continue;
    const name = cleaned(part.name).slice(0, 60);
    if (name === "") continue;
    drawer.push({ id: part.id.slice(0, 16), name, count: part.count, place: typeof part.place === "string" ? cleaned(part.place).slice(0, 40) : null });
  }
  return drawer;
}

export function safeName(text: string): string {
  const name = cleaned(text).replace(/[^A-Za-z0-9 .,:+&()'/_×-]/g, " ").replace(/\s+/g, " ").replace(/^[^A-Za-z0-9]+/, "").trim().slice(0, 60).trim();
  return name === "" ? "Part" : name;
}
