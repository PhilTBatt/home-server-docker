import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmod, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { googleAccountIds, googleRedirectUri, hasScope, isGoogleAccountId, type GoogleAccountId, type GoogleSettings } from "./settings.js";

export const authorizeUrl = "https://accounts.google.com/o/oauth2/v2/auth";
export const tokenHost = "oauth2.googleapis.com";
export const tokenUrl = `https://${tokenHost}/token`;
export const revokeUrl = `https://${tokenHost}/revoke`;
export const googleDir = "/google";
export const tokensFile = "tokens.json";
export const signInMs = 10 * 60 * 1000;
export const refreshEarlyMs = 60 * 1000;
export const googleMs = 8_000;
export const replyMostBytes = 2 * 1024 * 1024;
export const labelMost = 20;

export const notSignedIn = "That Google account isn't signed in: open google.html on the hub and sign in";
export const signedInAgain = "That Google account was signed in again while its sign-in was being renewed: try again";

export type GoogleLog = (line: string) => void;
export type Fetcher = typeof fetch;

export class GoogleProblem extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GoogleProblem";
    this.status = status;
  }
}

export type SavedAccount = { id: GoogleAccountId; label: string | null; refreshToken: string; scopes: string[]; signedInAt: string; refreshedAt: string | null };

export type AccountStatus = { id: GoogleAccountId; label: string | null; signedIn: boolean; scopes: string[]; missing: string[]; signedInAt: string | null; refreshedAt: string | null; problem: string | null };
export type GoogleStatus = { accounts: AccountStatus[]; signingIn: GoogleAccountId | null; redirectUri: string };

export type GoogleAuth = {
  startSignIn(id: GoogleAccountId, label: string | null, who?: string): { url: string; expiresAt: string };
  finishSignIn(answer: { code?: string; state: string; error?: string }, who?: string): Promise<{ signedIn: true; id: GoogleAccountId; scopes: string[]; missing: string[] }>;
  signOut(id: GoogleAccountId): Promise<{ signedIn: false; revoked: boolean }>;
  status(): Promise<GoogleStatus>;
  accounts(): Promise<SavedAccount[]>;
  accessToken(id: GoogleAccountId): Promise<string>;
  forgetAccess(id: GoogleAccountId): void;
};

const tokenPattern = /^[\x21-\x7E]{10,4096}$/;
const scopePattern = /^https:\/\/www\.googleapis\.com\/auth\/[a-z][a-z.]{0,60}$/;
const labelPattern = /^[A-Za-z0-9][A-Za-z0-9 '-]{0,19}$/;

export function readLabel(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const label = value.trim().replace(/ {2,}/g, " ");
  return labelPattern.test(label) ? label : undefined;
}

export function newVerifier(random: (size: number) => Buffer = randomBytes): string {
  return random(64).toString("base64url");
}

export function newState(random: (size: number) => Buffer = randomBytes): string {
  return random(24).toString("base64url");
}

export function challengeFor(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function signInUrl(settings: GoogleSettings, state: string, challenge: string): string {
  const query = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: googleRedirectUri,
    response_type: "code",
    scope: settings.scopes.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });
  return `${authorizeUrl}?${query.toString()}`;
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStamp(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

export function scopesIn(text: string): string[] {
  return [...new Set(text.split(" ").filter((part) => scopePattern.test(part)))];
}

function readAccount(value: unknown): SavedAccount | null {
  if (!isObject(value)) return null;
  const { id, label, refreshToken, scopes, signedInAt, refreshedAt } = value;
  if (!isGoogleAccountId(id)) return null;
  const readLabelled = readLabel(label);
  if (readLabelled === undefined || (label !== null && readLabelled !== label)) return null;
  if (typeof refreshToken !== "string" || !tokenPattern.test(refreshToken)) return null;
  if (!Array.isArray(scopes) || !scopes.every((scope) => typeof scope === "string" && scopePattern.test(scope))) return null;
  if (!isStamp(signedInAt)) return null;
  if (refreshedAt !== null && !isStamp(refreshedAt)) return null;
  return { id, label: readLabelled, refreshToken, scopes: scopes as string[], signedInAt, refreshedAt };
}

export function readSaved(text: string): SavedAccount[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !Array.isArray(parsed.accounts) || parsed.accounts.length > googleAccountIds.length) return null;
  const accounts = parsed.accounts.map(readAccount);
  if (accounts.some((account) => account === null)) return null;
  const read = accounts as SavedAccount[];
  return new Set(read.map((account) => account.id)).size === read.length ? read : null;
}

type Granted = { accessToken: string; expiresInSeconds: number; refreshToken: string | null; scopes: string[] | null };

export function readGrant(body: unknown): Granted | null {
  if (!isObject(body)) return null;
  const { access_token: access, expires_in: expires, refresh_token: refresh, scope, token_type: type } = body;
  if (typeof access !== "string" || !tokenPattern.test(access)) return null;
  if (typeof type === "string" && type.toLowerCase() !== "bearer") return null;
  if (typeof expires !== "number" || !Number.isInteger(expires) || expires < 60 || expires > 86_400) return null;
  if (refresh !== undefined && (typeof refresh !== "string" || !tokenPattern.test(refresh))) return null;
  return { accessToken: access, expiresInSeconds: expires, refreshToken: typeof refresh === "string" ? refresh : null, scopes: typeof scope === "string" ? scopesIn(scope) : null };
}

function wentWrong(error: unknown, ms: number, host: string): GoogleProblem {
  const name = error instanceof Error ? error.name : "";
  return name === "TimeoutError" || name === "AbortError" ? new GoogleProblem(504, `Google (${host}) didn't answer within ${ms / 1000} seconds`) : new GoogleProblem(502, `Couldn't reach Google (${host})`);
}

export async function readCapped(response: Response, ms: number, host: string): Promise<string> {
  if (Number(response.headers.get("content-length") ?? "0") > replyMostBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new GoogleProblem(502, "Google's reply was too big");
  }
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read().catch((error: unknown) => {
      throw wentWrong(error, ms, host);
    });
    if (done) break;
    size += value.byteLength;
    if (size > replyMostBytes) {
      await reader.cancel().catch(() => undefined);
      throw new GoogleProblem(502, "Google's reply was too big");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export type Answer = { status: number; body: unknown };

export async function askGoogle(fetcher: Fetcher, url: string, init: RequestInit, ms: number): Promise<Answer> {
  const host = new URL(url).hostname;
  const response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ms) }).catch((error: unknown) => {
    throw wentWrong(error, ms, host);
  });
  const text = await readCapped(response, ms, host);
  let body: unknown = null;
  if (text !== "") {
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
  }
  return { status: response.status, body };
}

export function tokenError(body: unknown): string | null {
  return isObject(body) && typeof body.error === "string" && /^[a-z_]{1,40}$/.test(body.error) ? body.error : null;
}

export function accountName(id: GoogleAccountId): string {
  return id === "a" ? "the first Google account" : "the second Google account";
}

export type AuthOptions = {
  settings: GoogleSettings;
  dir?: string;
  fetcher?: Fetcher;
  now?: () => number;
  random?: (size: number) => Buffer;
  log?: GoogleLog;
  ms?: number;
};

export function createGoogleAuth(options: AuthOptions): GoogleAuth {
  const dir = options.dir ?? googleDir;
  const file = join(dir, tokensFile);
  const fetcher = options.fetcher ?? fetch;
  const now = options.now ?? (() => Date.now());
  const random = options.random ?? randomBytes;
  const log = options.log ?? (() => undefined);
  const ms = options.ms ?? googleMs;
  const wanted = options.settings.scopes;
  let pending: { state: string; verifier: string; id: GoogleAccountId; label: string | null; expiresAt: number; who: string } | null = null;
  let saved: SavedAccount[] = [];
  let loading: Promise<void> | null = null;
  let fileProblem: string | null = null;
  const problems = new Map<GoogleAccountId, string>();
  const access = new Map<GoogleAccountId, { token: string; expiresAt: number }>();
  const refreshing = new Map<GoogleAccountId, Promise<string>>();
  const generations = new Map<GoogleAccountId, number>();
  const generationOf = (id: GoogleAccountId) => generations.get(id) ?? 0;
  const nextGeneration = (id: GoogleAccountId) => {
    generations.set(id, generationOf(id) + 1);
    refreshing.delete(id);
  };

  function load(): Promise<void> {
    loading ??= readSavedFile();
    return loading;
  }

  async function readSavedFile(): Promise<void> {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
      fileProblem = `The saved sign-ins, google/${tokensFile}, couldn't be read, so sign in again`;
      log(`google: the saved sign-ins couldn't be read (${(error as NodeJS.ErrnoException).code ?? "unknown error"})`);
      return;
    }
    const read = readSaved(text);
    if (read === null) {
      fileProblem = `The saved sign-ins, google/${tokensFile}, aren't ones the hub wrote, so sign in again`;
      log(`google: the saved sign-ins weren't valid (${Buffer.byteLength(text)} bytes)`);
      return;
    }
    saved = read;
    log(`google: ${read.length} saved sign-ins were read`);
  }

  let saving: Promise<void> = Promise.resolve();
  function save(): Promise<void> {
    const turn = saving.then(() => write(saved));
    saving = turn.catch(() => undefined);
    return turn;
  }

  async function write(next: SavedAccount[]): Promise<void> {
    const temporary = `${file}.saving`;
    try {
      await writeFile(temporary, `${JSON.stringify({ accounts: next }, null, 2)}\n`, { mode: 0o600 });
      await chmod(temporary, 0o600);
      await rename(temporary, file);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      log(`google: the sign-ins couldn't be saved (${(error as NodeJS.ErrnoException).code ?? "unknown error"})`);
      throw new GoogleProblem(500, `The sign-in couldn't be saved in google/${tokensFile}: check the google folder is there and the API may write to it`);
    }
  }

  function put(account: SavedAccount): SavedAccount[] {
    return googleAccountIds.map((id) => (id === account.id ? account : saved.find((one) => one.id === id))).filter((one): one is SavedAccount => one !== undefined);
  }

  async function tokenRequest(form: Record<string, string>): Promise<Answer> {
    return askGoogle(fetcher, tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() }, ms);
  }

  async function refresh(id: GoogleAccountId): Promise<string> {
    const current = saved.find((one) => one.id === id);
    if (current === undefined) throw new GoogleProblem(409, problems.get(id) ?? notSignedIn);
    const generation = generationOf(id);
    const started = now();
    const answer = await tokenRequest({ client_id: options.settings.clientId, client_secret: options.settings.clientSecret, grant_type: "refresh_token", refresh_token: current.refreshToken });
    const took = Math.round(now() - started);
    if (generation !== generationOf(id)) {
      const gone = !saved.some((one) => one.id === id);
      log(`google: renewing account ${id} ended after it was signed ${gone ? "out" : "in again"}, so the answer was dropped, after ${took} ms`);
      throw new GoogleProblem(409, gone ? (problems.get(id) ?? notSignedIn) : signedInAgain);
    }
    if (answer.status !== 200) {
      const error = tokenError(answer.body);
      log(`google: refreshing account ${id} was refused with ${answer.status}${error === null ? "" : ` (${error})`} after ${took} ms`);
      if (answer.status === 400 && error === "invalid_grant") {
        saved = saved.filter((one) => one.id !== id);
        access.delete(id);
        nextGeneration(id);
        const problem = `Google no longer accepts the saved sign-in for ${accountName(id)}, so it was removed: sign in again (if this keeps happening every week, the Google Cloud project's publishing status is still Testing, not In production)`;
        problems.set(id, problem);
        await save().catch(() => undefined);
        throw new GoogleProblem(409, problem);
      }
      throw new GoogleProblem(502, `Google refused to renew the sign-in (${answer.status})`);
    }
    const grant = readGrant(answer.body);
    if (grant === null) {
      log(`google: refreshing account ${id} gave a reply that wasn't a token, after ${took} ms`);
      throw new GoogleProblem(502, "Google's reply to renewing the sign-in wasn't a token");
    }
    access.set(id, { token: grant.accessToken, expiresAt: now() + grant.expiresInSeconds * 1000 });
    const latest = saved.find((one) => one.id === id);
    if (latest === undefined) throw new GoogleProblem(409, problems.get(id) ?? notSignedIn);
    const next: SavedAccount = { ...latest, refreshToken: grant.refreshToken ?? latest.refreshToken, scopes: grant.scopes ?? latest.scopes, refreshedAt: new Date(now()).toISOString() };
    saved = put(next);
    log(`google: account ${id} was renewed in ${took} ms, for ${grant.expiresInSeconds} seconds`);
    await save();
    return grant.accessToken;
  }

  function missingFrom(scopes: string[]): string[] {
    return wanted.filter((scope) => !hasScope(scopes, scope));
  }

  return {
    startSignIn(id, label, who = "") {
      const verifier = newVerifier(random);
      const state = newState(random);
      const expiresAt = now() + signInMs;
      if (pending !== null) log("google: a sign-in that was waiting was replaced by a new one");
      pending = { state, verifier, id, label, expiresAt, who };
      log(`google: a sign-in for account ${id} was started, waiting ${signInMs / 60_000} minutes`);
      return { url: signInUrl(options.settings, state, challengeFor(verifier)), expiresAt: new Date(expiresAt).toISOString() };
    },

    async finishSignIn(answer, who = "") {
      await load();
      const waiting = pending;
      if (waiting === null || !sameText(answer.state, waiting.state) || !sameText(who, waiting.who)) {
        pending = null;
        log(`google: an answer to a sign-in was refused: ${waiting === null ? "no sign-in was waiting" : !sameText(answer.state, waiting.state) ? "its state didn't match" : "it came from another login"}`);
        throw new GoogleProblem(400, "That answer isn't for the sign-in the hub is waiting for: start again from the Google page");
      }
      pending = null;
      if (now() > waiting.expiresAt) {
        log("google: an answer to a sign-in came after it expired");
        throw new GoogleProblem(400, `That sign-in was started over ${signInMs / 60_000} minutes ago: start again`);
      }
      if (answer.error !== undefined) {
        const said = /^[a-z_]{1,40}$/.test(answer.error) ? answer.error : "an error";
        log(`google: Google answered the sign-in with ${said}`);
        throw new GoogleProblem(400, `Google didn't sign in (${said}), so nothing was saved`);
      }
      if (answer.code === undefined) throw new GoogleProblem(400, "Google's answer had no code in it");
      const started = now();
      const reply = await tokenRequest({ client_id: options.settings.clientId, client_secret: options.settings.clientSecret, code: answer.code, code_verifier: waiting.verifier, grant_type: "authorization_code", redirect_uri: googleRedirectUri });
      const took = Math.round(now() - started);
      if (reply.status !== 200) {
        const error = tokenError(reply.body);
        log(`google: swapping the sign-in code was refused with ${reply.status}${error === null ? "" : ` (${error})`} after ${took} ms`);
        throw new GoogleProblem(502, `Google refused the sign-in code (${reply.status}${error === null ? "" : `, ${error}`}): check GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are the Desktop app client's, then start again`);
      }
      const grant = readGrant(reply.body);
      if (grant === null || grant.refreshToken === null) {
        log(`google: swapping the sign-in code gave a reply without the tokens, after ${took} ms`);
        throw new GoogleProblem(502, "Google's reply to the sign-in didn't have the tokens in it");
      }
      const at = new Date(now()).toISOString();
      const next: SavedAccount = { id: waiting.id, label: waiting.label, refreshToken: grant.refreshToken, scopes: grant.scopes ?? [...wanted], signedInAt: at, refreshedAt: null };
      const before = saved.find((one) => one.id === waiting.id);
      nextGeneration(waiting.id);
      saved = put(next);
      try {
        await save();
      } catch (error) {
        const current = saved.find((one) => one.id === waiting.id);
        if (current === next) saved = before === undefined ? saved.filter((one) => one.id !== waiting.id) : put(before);
        throw error;
      }
      fileProblem = null;
      problems.delete(waiting.id);
      access.set(waiting.id, { token: grant.accessToken, expiresAt: now() + grant.expiresInSeconds * 1000 });
      const missing = missingFrom(next.scopes);
      log(`google: account ${waiting.id} signed in after ${took} ms, with ${next.scopes.length} scopes${missing.length === 0 ? "" : `, ${missing.length} of those asked for missing`}`);
      return { signedIn: true, id: waiting.id, scopes: next.scopes, missing };
    },

    async signOut(id) {
      await load();
      const had = saved.find((one) => one.id === id);
      saved = saved.filter((one) => one.id !== id);
      access.delete(id);
      problems.delete(id);
      nextGeneration(id);
      if (pending?.id === id) pending = null;
      let revoked = false;
      try {
        await save();
      } finally {
        if (had !== undefined) {
          const answer = await askGoogle(fetcher, revokeUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: had.refreshToken }).toString() }, ms).catch(() => null);
          revoked = answer !== null && answer.status === 200;
          log(`google: account ${id} signed out, ${revoked ? "and Google revoked it" : `but Google didn't confirm revoking it (${answer === null ? "no answer" : answer.status})`}`);
        } else {
          log(`google: account ${id} signed out, though it wasn't signed in`);
        }
      }
      return { signedIn: false, revoked };
    },

    async status() {
      await load();
      const waiting = pending !== null && now() <= pending.expiresAt ? pending.id : null;
      const accounts = googleAccountIds.map((id): AccountStatus => {
        const one = saved.find((account) => account.id === id);
        if (one === undefined) return { id, label: null, signedIn: false, scopes: [], missing: [...wanted], signedInAt: null, refreshedAt: null, problem: problems.get(id) ?? fileProblem };
        return { id, label: one.label, signedIn: true, scopes: one.scopes, missing: missingFrom(one.scopes), signedInAt: one.signedInAt, refreshedAt: one.refreshedAt, problem: problems.get(id) ?? null };
      });
      return { accounts, signingIn: waiting, redirectUri: googleRedirectUri };
    },

    async accounts() {
      await load();
      return [...saved];
    },

    async accessToken(id) {
      await load();
      if (!saved.some((one) => one.id === id)) throw new GoogleProblem(409, problems.get(id) ?? fileProblem ?? notSignedIn);
      const known = access.get(id);
      if (known !== undefined && known.expiresAt - refreshEarlyMs > now()) return known.token;
      const going = refreshing.get(id);
      if (going !== undefined) return going;
      const next: Promise<string> = refresh(id).finally(() => {
        if (refreshing.get(id) === next) refreshing.delete(id);
      });
      refreshing.set(id, next);
      return next;
    },

    forgetAccess(id) {
      access.delete(id);
    },
  };
}
