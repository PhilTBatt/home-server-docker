import { createHash, createHmac, randomBytes } from "node:crypto";
import { open, readFile, rename, rm } from "node:fs/promises";

export const sessionCookie = "hub_session";
export const defaultSessionsFile = "/data/sessions.json";
export const mostSessions = 20;
export const sessionDays = 60;
export const sessionLifeMs = sessionDays * 24 * 60 * 60 * 1000;
export const seenWriteMs = 5 * 60 * 1000;
export const deviceWords = ["Android phone", "iPhone", "iPad", "Fire tablet", "Tablet", "Windows PC", "Mac", "Linux PC", "Xbox", "TV", "Unknown device"] as const;
export const browserWords = ["Chrome", "Edge", "Firefox", "Safari", "Samsung Internet", "Silk", "Fully Kiosk", "Home Hub app", "Other browser"] as const;
export const badStoreMessage = "the login sessions file couldn't be used, so every device logs in again";
export const tokenChangedMessage = "the hub's token isn't the one these logins were made with, so every device logs in again";
export const fingerprintLabel = "home-hub login sessions v1";

const cookiePattern = /^[A-Za-z0-9_-]{43}$/;
const keyPattern = /^[0-9a-f]{64}$/;
export const idPattern = /^[0-9a-f]{12}$/;
const labels = new Set(deviceWords.flatMap((device) => browserWords.map((browser) => `${device} \u00b7 ${browser}`)));

export type SessionEvent = "login" | "logout" | "expired" | "evicted" | "removed";
export type SessionFacts = { event: SessionEvent | "bad store" | "not saved" | "token changed"; id?: string; count: number };
export type SessionView = { id: string; label: string; createdAt: string; lastSeenAt: string; current: boolean };
export type Removal = "removed" | "unknown" | "ambiguous";

type Entry = { key: string; label: string; createdAt: number; lastSeenAt: number; savedSeenAt: number; triedSeenAt: number };

export type LoginSessions = {
  create(userAgent: string | undefined): Promise<string>;
  keyOf(cookie: string | undefined): Promise<string | null>;
  check(cookie: string | undefined): Promise<{ key: string; renew: boolean } | null>;
  live(cookie: string | undefined): Promise<boolean>;
  list(currentKey: string | null): Promise<SessionView[]>;
  remove(id: string): Promise<{ result: Removal; key: string | null }>;
  removeKey(key: string): Promise<boolean>;
  removeOthers(currentKey: string | null): Promise<number>;
};

export class SessionsNotSaved extends Error {}

export type Save = (file: string, text: string) => Promise<void>;

export async function saveAtomically(file: string, text: string): Promise<void> {
  const temporary = `${file}.${randomBytes(8).toString("hex")}.saving`;
  let made = false;
  try {
    const handle = await open(temporary, "wx", 0o600);
    made = true;
    try {
      await handle.chmod(0o600);
      await handle.writeFile(text);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    if (made) await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

export function sessionKey(cookie: string): string {
  return createHash("sha256").update(cookie).digest("hex");
}

export function tokenFingerprint(token: string): string {
  return createHmac("sha256", token).update(fingerprintLabel).digest("hex");
}

export function sessionId(key: string): string {
  return key.slice(0, 12);
}

export function labelFor(userAgent: string | undefined): string {
  const agent = (userAgent ?? "").slice(0, 512);
  const device =
    /Xbox/.test(agent) ? "Xbox"
    : /SMART-TV|SmartTV|Tizen|Web0S|webOS|BRAVIA|GoogleTV|Google TV|Android TV|AFT[A-Z]|HbbTV|CrKey|Roku/i.test(agent) ? "TV"
    : /iPad/.test(agent) ? "iPad"
    : /iPhone|iPod/.test(agent) ? "iPhone"
    : /Android[^;)]*; KF[A-Z]{2}/.test(agent) || (/Silk\//.test(agent) && !/Android/.test(agent)) ? "Fire tablet"
    : /Android/.test(agent) ? (/Mobile/.test(agent) ? "Android phone" : /; wv\)/.test(agent) && !/HomeHubApp\//.test(agent) ? "TV" : "Tablet")
    : /Windows/.test(agent) ? "Windows PC"
    : /Macintosh|Mac OS X/.test(agent) ? "Mac"
    : /Linux|X11|CrOS/.test(agent) ? "Linux PC"
    : "Unknown device";
  const browser =
    /HomeHubApp\//.test(agent) ? "Home Hub app"
    : /Fully/.test(agent) ? "Fully Kiosk"
    : /SamsungBrowser\//.test(agent) ? "Samsung Internet"
    : /Silk\//.test(agent) ? "Silk"
    : /Edg(e|A|iOS)?\//.test(agent) ? "Edge"
    : /Firefox\/|FxiOS\//.test(agent) ? "Firefox"
    : /Chrome\/|CriOS\/|Chromium\//.test(agent) ? "Chrome"
    : /Version\/[\d.]+.*Safari\//.test(agent) ? "Safari"
    : "Other browser";
  return `${device} \u00b7 ${browser}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function timeOf(value: unknown): number | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

export function readSessions(text: string): Entry[] | null {
  return readStore(text)?.entries ?? null;
}

export function readStore(text: string): { entries: Entry[]; fingerprint: string | null } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.version !== 1 || !Array.isArray(parsed.sessions) || parsed.sessions.length > mostSessions) return null;
  if (parsed.token !== undefined && (typeof parsed.token !== "string" || !keyPattern.test(parsed.token))) return null;
  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (const value of parsed.sessions) {
    if (!isObject(value)) return null;
    const { key, label } = value;
    const createdAt = timeOf(value.createdAt);
    const lastSeenAt = timeOf(value.lastSeenAt);
    if (typeof key !== "string" || !keyPattern.test(key) || seen.has(key) || typeof label !== "string" || !labels.has(label) || createdAt === null || lastSeenAt === null) return null;
    seen.add(key);
    entries.push({ key, label, createdAt, lastSeenAt, savedSeenAt: lastSeenAt, triedSeenAt: lastSeenAt });
  }
  return { entries, fingerprint: typeof parsed.token === "string" ? parsed.token : null };
}

export function createLoginSessions(options: { file?: string; now?: () => number; log?: (facts: SessionFacts, message: string) => void; save?: Save; token?: string } = {}): LoginSessions {
  const file = options.file ?? defaultSessionsFile;
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? (() => {});
  const save = options.save ?? saveAtomically;
  const fingerprint = options.token === undefined || options.token === "" ? undefined : tokenFingerprint(options.token);
  const entries = new Map<string, Entry>();
  let loading: Promise<void> | undefined;
  let saving: Promise<void> = Promise.resolve();

  function load(): Promise<void> {
    loading ??= (async () => {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
        log({ event: "bad store", count: 0 }, badStoreMessage);
        return;
      }
      const read = readStore(text);
      if (read === null) {
        log({ event: "bad store", count: 0 }, badStoreMessage);
        return;
      }
      if (fingerprint !== undefined && read.fingerprint !== fingerprint) {
        if (read.entries.length > 0) log({ event: "token changed", count: read.entries.length }, tokenChangedMessage);
        await write().catch(() => undefined);
        return;
      }
      for (const entry of read.entries) entries.set(entry.key, entry);
      sweep();
    })();
    return loading;
  }

  function sweep(): Entry[] {
    const at = now();
    const expired: Entry[] = [];
    for (const [key, entry] of entries) {
      if (at - entry.lastSeenAt > sessionLifeMs) {
        entries.delete(key);
        expired.push(entry);
      }
    }
    if (expired.length > 0) log({ event: "expired", count: expired.length }, "login sessions expired");
    return expired;
  }

  function putBack(gone: Entry[]): void {
    for (const entry of [...gone].sort((a, b) => b.lastSeenAt - a.lastSeenAt || b.createdAt - a.createdAt)) {
      if (entries.size >= mostSessions) break;
      if (!entries.has(entry.key)) entries.set(entry.key, entry);
    }
  }

  async function removing(gone: Entry[]): Promise<void> {
    try {
      await write();
    } catch (error) {
      putBack(gone);
      throw error;
    }
  }

  function write(): Promise<void> {
    const shown = [...entries.values()].map((entry) => ({ key: entry.key, label: entry.label, createdAt: new Date(entry.createdAt).toISOString(), lastSeenAt: new Date(entry.lastSeenAt).toISOString() }));
    const marks = [...entries.values()].map((entry) => [entry, entry.lastSeenAt] as const);
    const text = `${JSON.stringify({ version: 1, ...(fingerprint === undefined ? {} : { token: fingerprint }), sessions: shown }, null, 2)}\n`;
    const next = saving.then(async () => {
      try {
        await save(file, text);
      } catch {
        log({ event: "not saved", count: entries.size }, "the login sessions couldn't be saved");
        throw new SessionsNotSaved("The login sessions couldn't be saved in api/data/sessions.json: check the folder is there and the API may write to it");
      }
      for (const [entry, at] of marks) entry.savedSeenAt = Math.max(entry.savedSeenAt, at);
    });
    saving = next.catch(() => undefined);
    return next;
  }

  async function sweepAndSave(): Promise<void> {
    if (sweep().length > 0) await write().catch(() => undefined);
  }

  function newest(): Entry[] {
    return [...entries.values()].sort((a, b) => b.lastSeenAt - a.lastSeenAt || b.createdAt - a.createdAt);
  }

  async function check(cookie: string | undefined): Promise<{ key: string; renew: boolean } | null> {
    if (cookie === undefined || !cookiePattern.test(cookie)) return null;
    await load();
    const key = sessionKey(cookie);
    const entry = entries.get(key);
    if (entry === undefined) return null;
    const at = now();
    if (at - entry.lastSeenAt > sessionLifeMs) {
      entries.delete(key);
      log({ event: "expired", id: sessionId(key), count: 1 }, "login sessions expired");
      await write().catch(() => undefined);
      return null;
    }
    entry.lastSeenAt = Math.max(entry.lastSeenAt, at);
    const renew = entry.lastSeenAt - Math.max(entry.savedSeenAt, entry.triedSeenAt) >= seenWriteMs;
    if (renew) {
      entry.triedSeenAt = entry.lastSeenAt;
      void write().catch(() => undefined);
    }
    return { key, renew };
  }

  return {
    check,
    async create(userAgent) {
      await load();
      await sweepAndSave();
      const cookie = randomBytes(32).toString("base64url");
      const key = sessionKey(cookie);
      const at = now();
      const evicted: Entry[] = [];
      while (entries.size >= mostSessions) {
        const oldest = newest().at(-1) as Entry;
        entries.delete(oldest.key);
        evicted.push(oldest);
      }
      const entry: Entry = { key, label: labelFor(userAgent), createdAt: at, lastSeenAt: at, savedSeenAt: at, triedSeenAt: at };
      entries.set(key, entry);
      try {
        await write();
      } catch (error) {
        entries.delete(key);
        putBack(evicted);
        throw error;
      }
      if (evicted.length > 0) log({ event: "evicted", count: evicted.length }, "the least recently seen logins were dropped to make room");
      log({ event: "login", id: sessionId(key), count: entries.size }, "a device logged in");
      return cookie;
    },
    async keyOf(cookie) {
      return (await check(cookie))?.key ?? null;
    },
    async live(cookie) {
      if (cookie === undefined || !cookiePattern.test(cookie)) return false;
      await load();
      const entry = entries.get(sessionKey(cookie));
      return entry !== undefined && now() - entry.lastSeenAt <= sessionLifeMs;
    },
    async list(currentKey) {
      await load();
      await sweepAndSave();
      return newest().map((entry) => ({ id: sessionId(entry.key), label: entry.label, createdAt: new Date(entry.createdAt).toISOString(), lastSeenAt: new Date(entry.lastSeenAt).toISOString(), current: entry.key === currentKey }));
    },
    async remove(id) {
      await load();
      const found = idPattern.test(id) ? [...entries.values()].filter((entry) => sessionId(entry.key) === id) : [];
      if (found.length === 0) return { result: "unknown", key: null };
      if (found.length > 1) return { result: "ambiguous", key: null };
      const entry = found[0];
      entries.delete(entry.key);
      await removing([entry]);
      log({ event: "removed", id, count: 1 }, "a device was logged out");
      return { result: "removed", key: entry.key };
    },
    async removeKey(key) {
      await load();
      const entry = entries.get(key);
      if (entry === undefined) return false;
      entries.delete(key);
      await removing([entry]);
      log({ event: "logout", id: sessionId(key), count: 1 }, "a device logged out");
      return true;
    },
    async removeOthers(currentKey) {
      await load();
      const gone: Entry[] = [];
      for (const [key, entry] of [...entries]) {
        if (key === currentKey) continue;
        entries.delete(key);
        gone.push(entry);
      }
      if (gone.length > 0) await removing(gone);
      log({ event: "removed", count: gone.length }, "the other devices were logged out");
      return gone.length;
    },
  };
}
