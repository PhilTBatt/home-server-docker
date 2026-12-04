export const jarvisLogs = ["answers", "look-ups", "cant-do"] as const;
export type JarvisLog = (typeof jarvisLogs)[number];
export type LogSize = { lines: number; bytes: number; oldest: string | null };
export type JarvisReport = { answers: LogSize | null; lookUps: LogSize | null; cantDo?: LogSize | null; forgot: JarvisLog[] };
export type JarvisLogDesk = {
  report(report: JarvisReport, now: Date): { forget: JarvisLog[] };
  size(log: JarvisLog): { size: LogSize | null; at: string } | null;
  ask(log: JarvisLog): void;
  asked(log: JarvisLog): boolean;
};

export const mostLines = 100_000_000;
export const mostBytes = 1024 ** 4;
const instantPattern = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCount(value: unknown, most: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most;
}

function readSize(value: unknown): LogSize | null | undefined {
  if (value === null) return null;
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "bytes,lines,oldest") return undefined;
  const { lines, bytes, oldest } = value;
  if (!isCount(lines, mostLines) || !isCount(bytes, mostBytes)) return undefined;
  if (oldest !== null && (typeof oldest !== "string" || !instantPattern.test(oldest) || !Number.isFinite(Date.parse(oldest)))) return undefined;
  return { lines, bytes, oldest: oldest as string | null };
}

export function readReport(body: unknown): JarvisReport | null {
  const keys = isObject(body) ? Object.keys(body).sort().join(",") : "";
  if (!isObject(body) || (keys !== "answers,forgot,lookUps" && keys !== "answers,cantDo,forgot,lookUps")) return null;
  const answers = readSize(body.answers);
  const lookUps = readSize(body.lookUps);
  const cantDo = "cantDo" in body ? readSize(body.cantDo) : null;
  if (answers === undefined || lookUps === undefined || cantDo === undefined || !Array.isArray(body.forgot) || body.forgot.length > jarvisLogs.length) return null;
  const forgot: JarvisLog[] = [];
  for (const one of body.forgot) {
    const log = jarvisLogs.find((name) => name === one);
    if (log === undefined || forgot.includes(log)) return null;
    forgot.push(log);
  }
  return { answers, lookUps, ...("cantDo" in body ? { cantDo } : {}), forgot };
}

export function createJarvisLogDesk(): JarvisLogDesk {
  const sizes = new Map<JarvisLog, { size: LogSize | null; at: string }>();
  const pending = new Set<JarvisLog>();
  return {
    report(report, now) {
      for (const log of report.forgot) pending.delete(log);
      const at = now.toISOString();
      sizes.set("answers", { size: report.answers, at });
      sizes.set("look-ups", { size: report.lookUps, at });
      if (report.cantDo !== undefined) sizes.set("cant-do", { size: report.cantDo, at });
      else sizes.delete("cant-do");
      return { forget: jarvisLogs.filter((log) => pending.has(log)) };
    },
    size: (log) => sizes.get(log) ?? null,
    ask(log) {
      pending.add(log);
    },
    asked: (log) => pending.has(log),
  };
}
