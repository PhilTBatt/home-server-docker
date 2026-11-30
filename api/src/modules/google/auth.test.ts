import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { authorizeUrl, challengeFor, createGoogleAuth, GoogleProblem, readGrant, readLabel, readSaved, revokeUrl, signInMs, signInUrl, tokensFile, tokenUrl } from "./auth.js";
import { calendarScope, googleRedirectUri, googleScopesFor, isGoogleAccountId, validGoogleClientId, validGoogleClientSecret } from "./settings.js";
import { formOf, grantReply, standInClientId, standInGoogle, standInSecret, standInSettings, type StandInHandler } from "./stand-in.js";

function counting() {
  let n = 0;
  return (size: number) => Buffer.alloc(size, ++n);
}

async function setUp(handle: StandInHandler, start = 1_000_000) {
  const dir = await mkdtemp(join(tmpdir(), "google-auth-"));
  const google = standInGoogle(handle);
  const clock = { at: start };
  const lines: string[] = [];
  const make = () => createGoogleAuth({ settings: standInSettings, dir, fetcher: google.fetcher, now: () => clock.at, random: counting(), log: (line) => lines.push(line) });
  return { dir, google, clock, lines, auth: make(), make };
}

function stateOf(url: string): string {
  return new URL(url).searchParams.get("state") ?? "";
}

function problem(status: number, message: RegExp) {
  return (error: unknown) => {
    assert.ok(error instanceof GoogleProblem, String(error));
    assert.equal(error.status, status);
    assert.match(error.message, message);
    return true;
  };
}

const refreshA = "1//refresh-token-for-a-not-real";
const refreshB = "1//refresh-token-for-b-not-real";

test("the sign-in address is Google's v2 authorize page with PKCE, offline access, consent, the loopback redirect and the calendar scope only", () => {
  const url = new URL(signInUrl(standInSettings, "the-state", "the-challenge"));
  assert.equal(`${url.origin}${url.pathname}`, authorizeUrl);
  assert.equal(authorizeUrl, "https://accounts.google.com/o/oauth2/v2/auth");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    client_id: standInClientId,
    redirect_uri: "http://127.0.0.1:8411/",
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.readonly",
    access_type: "offline",
    prompt: "consent select_account",
    state: "the-state",
    code_challenge: "the-challenge",
    code_challenge_method: "S256",
  });
  assert.equal(googleRedirectUri, "http://127.0.0.1:8411/");
  assert.deepEqual(googleScopesFor(true), [calendarScope]);
  assert.deepEqual(googleScopesFor(false), []);
  assert.equal(tokenUrl, "https://oauth2.googleapis.com/token");
  assert.equal(revokeUrl, "https://oauth2.googleapis.com/revoke");
  assert.equal(challengeFor("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("client IDs, secrets, account ids and labels are read strictly", () => {
  assert.deepEqual([validGoogleClientId(standInClientId), validGoogleClientId("abc.apps.googleusercontent.com"), validGoogleClientId(`${standInClientId}.evil.example.org`), validGoogleClientId("")], [true, false, false, false]);
  assert.deepEqual([validGoogleClientSecret(standInSecret), validGoogleClientSecret("short"), validGoogleClientSecret("has space in it here")], [true, false, false]);
  assert.deepEqual([isGoogleAccountId("a"), isGoogleAccountId("b"), isGoogleAccountId("c"), isGoogleAccountId(1)], [true, true, false, false]);
  assert.deepEqual([readLabel(undefined), readLabel(""), readLabel(" Home  life "), readLabel("Work"), readLabel("x".repeat(21)), readLabel("<b>"), readLabel(3)], [null, null, "Home life", "Work", undefined, undefined, undefined]);
});

test("a grant is read strictly and unknown scopes are dropped", () => {
  assert.deepEqual(readGrant(grantReply("ya29.access-token-x", refreshA).body), { accessToken: "ya29.access-token-x", expiresInSeconds: 3599, refreshToken: refreshA, scopes: [calendarScope] });
  assert.deepEqual(readGrant({ access_token: "ya29.access-token-x", expires_in: 3599, scope: `openid ${calendarScope} https://evil.example.org/x` })?.scopes, [calendarScope]);
  for (const bad of [null, [], { access_token: "x", expires_in: 3599 }, { access_token: "ya29.access-token-x", expires_in: "3599" }, { access_token: "ya29.access-token-x", expires_in: 3599, token_type: "mac" }, { access_token: "ya29.access-token-x", expires_in: 3599, refresh_token: 5 }]) assert.equal(readGrant(bad), null);
});

test("signing in swaps the code with the secret, verifier and redirect, saves the refresh token mode 600 per account, and logs no token, code or label", async () => {
  const { auth, google, dir, lines, clock } = await setUp((request) => (formOf(request).grant_type === "authorization_code" ? grantReply("ya29.access-a", refreshA) : { status: 500 }));
  const started = auth.startSignIn("a", "Home");
  assert.equal(started.expiresAt, new Date(clock.at + signInMs).toISOString());
  assert.equal((await auth.status()).signingIn, "a");
  const done = await auth.finishSignIn({ code: "4/the-code-not-real", state: stateOf(started.url) });
  assert.deepEqual(done, { signedIn: true, id: "a", scopes: [calendarScope], missing: [] });
  assert.equal(google.seen.length, 1);
  const asked = google.seen[0];
  assert.deepEqual([asked.method, asked.url.href, asked.redirect, asked.signal, asked.headers["content-type"]], ["POST", tokenUrl, "error", true, "application/x-www-form-urlencoded"]);
  assert.deepEqual(formOf(asked), { client_id: standInClientId, client_secret: standInSecret, code: "4/the-code-not-real", code_verifier: Buffer.alloc(64, 1).toString("base64url"), grant_type: "authorization_code", redirect_uri: googleRedirectUri });
  const file = join(dir, tokensFile);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(saved.accounts.map((one: { id: string; label: string; refreshToken: string }) => [one.id, one.label, one.refreshToken]), [["a", "Home", refreshA]]);
  assert.equal(await auth.accessToken("a"), "ya29.access-a", "the first access token is used straight away");
  const status = await auth.status();
  assert.deepEqual(status.accounts.map((one) => [one.id, one.signedIn, one.label, one.missing.length]), [["a", true, "Home", 0], ["b", false, null, 1]]);
  assert.equal(status.signingIn, null);
  const all = lines.join("\n");
  for (const secret of [refreshA, "ya29.access-a", "4/the-code-not-real", "Home", standInSecret, standInClientId, stateOf(started.url)]) assert.ok(!all.includes(secret), secret);
  assert.ok(!JSON.stringify(status).includes(refreshA), "the status never holds a token");
});

test("a second account is kept beside the first, and a re-sign-in of one replaces only it", async () => {
  let next = refreshA;
  const { auth, dir } = await setUp(() => grantReply("ya29.access", next));
  await auth.finishSignIn({ code: "4/one", state: stateOf(auth.startSignIn("a", null).url) });
  next = refreshB;
  await auth.finishSignIn({ code: "4/two", state: stateOf(auth.startSignIn("b", "Work").url) });
  next = "1//refresh-token-a-again-xx";
  await auth.finishSignIn({ code: "4/three", state: stateOf(auth.startSignIn("a", "Home").url) });
  const saved = readSaved(await readFile(join(dir, tokensFile), "utf8"));
  assert.deepEqual(saved?.map((one) => [one.id, one.label, one.refreshToken]), [["a", "Home", "1//refresh-token-a-again-xx"], ["b", "Work", refreshB]]);
});

test("an answer with the wrong state, a late one, an error or no refresh token saves nothing", async () => {
  const { auth, clock, dir, google } = await setUp(() => grantReply("ya29.access", null));
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: "nothing-waiting" }), problem(400, /isn't for the sign-in/));
  const first = auth.startSignIn("a", null);
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: "wrong-state" }), problem(400, /isn't for the sign-in/));
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(first.url) }), problem(400, /isn't for the sign-in/), "a wrong answer ends the waiting sign-in");
  const late = auth.startSignIn("a", null);
  clock.at += signInMs + 1;
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(late.url) }), problem(400, /over 10 minutes ago/));
  await assert.rejects(auth.finishSignIn({ error: "access_denied", state: stateOf(auth.startSignIn("a", null).url) }), problem(400, /access_denied/));
  await assert.rejects(auth.finishSignIn({ error: "<script>", state: stateOf(auth.startSignIn("a", null).url) }), problem(400, /\(an error\)/));
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) }), problem(502, /didn't have the tokens/));
  assert.equal(google.seen.length, 1);
  await assert.rejects(readFile(join(dir, tokensFile)), /ENOENT/);
});

test("a refused code names Google's error word only, never its description", async () => {
  const { auth } = await setUp(() => ({ status: 400, body: { error: "invalid_client", error_description: "The OAuth client secret-ish words" } }));
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) }), (error: unknown) => {
    assert.ok(error instanceof GoogleProblem);
    assert.match(error.message, /invalid_client/);
    assert.ok(!error.message.includes("secret-ish"));
    return true;
  });
});

test("a missing calendar scope is reported as missing", async () => {
  const { auth } = await setUp(() => grantReply("ya29.access", refreshA, "openid"));
  const done = await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  assert.deepEqual([done.scopes, done.missing], [[], [calendarScope]]);
});

test("the access token is renewed a minute early with the refresh token and secret, once for callers together, and kept", async () => {
  let renewals = 0;
  const { auth, google, clock, make } = await setUp((request) => {
    const form = formOf(request);
    if (form.grant_type === "authorization_code") return grantReply("ya29.first", refreshA, calendarScope, 3599);
    renewals += 1;
    return grantReply(`ya29.renewed-${renewals}`, null);
  });
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  clock.at += 3599_000 - 59_000;
  const [one, two] = await Promise.all([auth.accessToken("a"), auth.accessToken("a")]);
  assert.deepEqual([one, two, renewals], ["ya29.renewed-1", "ya29.renewed-1", 1]);
  assert.deepEqual(formOf(google.seen[1]), { client_id: standInClientId, client_secret: standInSecret, grant_type: "refresh_token", refresh_token: refreshA });
  assert.equal(await auth.accessToken("a"), "ya29.renewed-1");
  const fresh = make();
  assert.equal(await fresh.accessToken("a"), "ya29.renewed-2", "a restart reads the saved refresh token");
  await assert.rejects(fresh.accessToken("b"), problem(409, /isn't signed in/));
});

test("invalid_grant removes that account only and says why, with the Testing status hint", async () => {
  let refusing = false;
  let next = refreshA;
  const { auth, dir } = await setUp((request) => {
    if (formOf(request).grant_type === "refresh_token" && refusing) return { status: 400, body: { error: "invalid_grant" } };
    return grantReply("ya29.access", next, calendarScope, 60);
  });
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  next = refreshB;
  await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("b", null).url) });
  refusing = true;
  await assert.rejects(auth.accessToken("a"), problem(409, /no longer accepts.*Testing, not In production/));
  const saved = readSaved(await readFile(join(dir, tokensFile), "utf8"));
  assert.deepEqual(saved?.map((one) => one.id), ["b"]);
  const status = await auth.status();
  assert.match(status.accounts[0].problem ?? "", /sign in again/);
  assert.equal(status.accounts[1].signedIn, true);
});

test("signing out removes the account and asks Google to revoke its refresh token; a failed revoke still signs out", async () => {
  let revokeStatus = 200;
  const { auth, google, dir, lines } = await setUp((request) => (request.url.href === revokeUrl ? { status: revokeStatus } : grantReply("ya29.access", refreshA)));
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  assert.deepEqual(await auth.signOut("a"), { signedIn: false, revoked: true });
  const revoke = google.seen.find((one) => one.url.href === revokeUrl);
  assert.deepEqual([revoke?.method, formOf(revoke ?? google.seen[0])], ["POST", { token: refreshA }]);
  assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8")), []);
  revokeStatus = 400;
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  assert.deepEqual(await auth.signOut("a"), { signedIn: false, revoked: false });
  assert.deepEqual(await auth.signOut("b"), { signedIn: false, revoked: false });
  assert.ok(!lines.join("\n").includes(refreshA));
});

test("a saved file that isn't the hub's is refused with a plain problem, and its contents never reach the log", async () => {
  const { dir, make, lines } = await setUp(() => ({ status: 500 }));
  await writeFile(join(dir, tokensFile), JSON.stringify({ accounts: [{ id: "c", refreshToken: refreshA }] }));
  const auth = make();
  const status = await auth.status();
  assert.match(status.accounts[0].problem ?? "", /aren't ones the hub wrote/);
  assert.ok(!lines.join("\n").includes(refreshA));
  for (const bad of ["nope", "{}", JSON.stringify({ accounts: [1, 2, 3] }), JSON.stringify({ accounts: [{ id: "a", label: null, refreshToken: refreshA, scopes: [], signedInAt: "2026-11-29T00:00:00Z", refreshedAt: null }, { id: "a", label: null, refreshToken: refreshB, scopes: [], signedInAt: "2026-11-29T00:00:00Z", refreshedAt: null }] })]) assert.equal(readSaved(bad), null, bad);
});

test("a renewal that ends after a sign-out is dropped, so the account stays signed out, and one that ends after a fresh sign-in leaves the new sign-in alone", async () => {
  let release: () => void = () => undefined;
  let renewing = false;
  let next = refreshA;
  const { auth, dir, clock } = await setUp(async (request) => {
    if (request.url.href === revokeUrl) return { status: 200 };
    if (formOf(request).grant_type === "refresh_token") {
      renewing = true;
      await new Promise<void>((done) => (release = done));
      return grantReply("ya29.renewed-late", "1//refresh-token-from-the-late-renewal");
    }
    return grantReply("ya29.first", next);
  });
  const renewWhile = async (during: () => Promise<void>) => {
    renewing = false;
    clock.at += 3600_000;
    const late = auth.accessToken("a");
    while (!renewing) await new Promise((done) => setImmediate(done));
    await during();
    release();
    return { late };
  };
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  const { late } = await renewWhile(async () => {
    await auth.signOut("a");
  });
  await assert.rejects(late, problem(409, /isn't signed in/));
  assert.deepEqual(await auth.accounts(), []);
  assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8")), [], "the late renewal never writes the account back");
  await assert.rejects(auth.accessToken("a"), problem(409, /isn't signed in/));

  await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("a", "Home").url) });
  const { late: stale } = await renewWhile(async () => {
    await auth.signOut("a");
    next = refreshB;
    await auth.finishSignIn({ code: "4/z", state: stateOf(auth.startSignIn("a", "Work").url) });
  });
  await assert.rejects(stale, problem(409, /signed in again/));
  const saved = readSaved(await readFile(join(dir, tokensFile), "utf8"));
  assert.deepEqual(saved?.map((one) => [one.id, one.label, one.refreshToken]), [["a", "Work", refreshB]], "the newer sign-in is kept, not the renewal of the older one");
  assert.equal(await auth.accessToken("a"), "ya29.first");
});

test("an invalid_grant that ends after a fresh sign-in doesn't remove the new sign-in", async () => {
  let release: () => void = () => undefined;
  let renewing = false;
  let next = refreshA;
  const { auth, dir } = await setUp(async (request) => {
    if (request.url.href === revokeUrl) return { status: 200 };
    if (formOf(request).grant_type === "refresh_token") {
      renewing = true;
      await new Promise<void>((done) => (release = done));
      return { status: 400, body: { error: "invalid_grant" } };
    }
    return grantReply("ya29.first", next, calendarScope, next === refreshA ? 60 : 3599);
  });
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  const failing = auth.accessToken("a");
  while (!renewing) await new Promise((done) => setImmediate(done));
  next = refreshB;
  await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("a", null).url) });
  release();
  await assert.rejects(failing, GoogleProblem);
  assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8"))?.map((one) => one.refreshToken), [refreshB]);
  assert.equal((await auth.status()).accounts[0].problem, null);
  assert.equal(await auth.accessToken("a"), "ya29.first");
});

test("signing out still asks Google to revoke the refresh token when the file can't be saved, and then says so", async () => {
  const { auth, google, dir } = await setUp((request) => (request.url.href === revokeUrl ? { status: 200 } : grantReply("ya29.access", refreshA)));
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  await rm(dir, { recursive: true, force: true });
  await assert.rejects(auth.signOut("a"), problem(500, /couldn't be saved/));
  const revoke = google.seen.find((one) => one.url.href === revokeUrl);
  assert.deepEqual(revoke === undefined ? null : formOf(revoke), { token: refreshA });
  await assert.rejects(auth.accessToken("a"), problem(409, /isn't signed in/), "it's signed out here even so");
});

test("a sign-in is finished only by the login that started it", async () => {
  const { auth, google } = await setUp(() => grantReply("ya29.access", refreshA));
  const started = auth.startSignIn("a", null, "session-one");
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(started.url) }, "session-two"), problem(400, /isn't for the sign-in/));
  assert.equal(google.seen.length, 0);
  await assert.rejects(auth.finishSignIn({ code: "4/x", state: stateOf(started.url) }, "session-one"), problem(400, /isn't for the sign-in/), "a refused answer ends the waiting sign-in");
  const again = auth.startSignIn("a", null, "session-one");
  assert.equal((await auth.finishSignIn({ code: "4/x", state: stateOf(again.url) }, "session-one")).id, "a");
});

test("saves run one at a time and each writes the sign-ins as they are then, so two sign-outs together both succeed and leave none saved", async () => {
  let next = refreshA;
  const { auth, dir, make } = await setUp((request) => (request.url.href === revokeUrl ? { status: 200 } : grantReply("ya29.access", next)));
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
  next = refreshB;
  await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("b", null).url) });
  for (let round = 0; round < 5; round++) {
    const outs = await Promise.allSettled([auth.signOut("a"), auth.signOut("b")]);
    assert.deepEqual(outs.map((one) => one.status), ["fulfilled", "fulfilled"], String(outs.map((one) => (one.status === "rejected" ? one.reason : "")).join(" ")));
    assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8")), []);
    assert.deepEqual(await make().accounts(), []);
    next = refreshA;
    await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", null).url) });
    next = refreshB;
    await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("b", null).url) });
  }
});

test("a fresh sign-in bumps the account's sign-in count before it saves, so a renewal answered while it saves is dropped and never written over it", async () => {
  let release: () => void = () => undefined;
  let renewing = false;
  let answered = false;
  let next = refreshA;
  const dir = await mkdtemp(join(tmpdir(), "google-auth-"));
  const clock = { at: 1_000_000 };
  const google = standInGoogle(async (request) => {
    if (formOf(request).grant_type === "refresh_token") {
      renewing = true;
      await new Promise<void>((done) => (release = done));
      return grantReply("ya29.renewed-late", "1//refresh-token-from-the-late-renewal");
    }
    if (next === refreshB) answered = true;
    return grantReply("ya29.first", next);
  });
  const now = () => {
    if (answered) {
      answered = false;
      release();
    }
    return clock.at;
  };
  const make = () => createGoogleAuth({ settings: standInSettings, dir, fetcher: google.fetcher, now, random: counting() });
  const auth = make();
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", "Home").url) });
  clock.at += 3600_000;
  const late = auth.accessToken("a");
  late.catch(() => undefined);
  while (!renewing) await new Promise((done) => setImmediate(done));
  next = refreshB;
  await auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("a", "Work").url) });
  await assert.rejects(late, problem(409, /signed in again/));
  await new Promise((done) => setTimeout(done, 50));
  assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8"))?.map((one) => [one.label, one.refreshToken]), [["Work", refreshB]]);
  assert.deepEqual((await make().accounts()).map((one) => one.refreshToken), [refreshB]);
  assert.equal(await auth.accessToken("a"), "ya29.first");
});

test("a sign-in whose save fails leaves the sign-in that was there before", async () => {
  let next = refreshA;
  const { auth, dir } = await setUp(() => grantReply("ya29.access", next));
  await auth.finishSignIn({ code: "4/x", state: stateOf(auth.startSignIn("a", "Home").url) });
  await rm(dir, { recursive: true, force: true });
  next = refreshB;
  await assert.rejects(auth.finishSignIn({ code: "4/y", state: stateOf(auth.startSignIn("a", "Work").url) }), problem(500, /couldn't be saved/));
  assert.deepEqual((await auth.accounts()).map((one) => [one.label, one.refreshToken]), [["Home", refreshA]]);
  await assert.rejects(auth.finishSignIn({ code: "4/z", state: stateOf(auth.startSignIn("b", null).url) }), problem(500, /couldn't be saved/));
  assert.deepEqual((await auth.accounts()).map((one) => one.id), ["a"]);
});

test("after a restart, calls together all wait for the saved sign-ins, so none sees no accounts", async () => {
  const { auth, make } = await setUp(() => grantReply("ya29.access-a", refreshA));
  await auth.finishSignIn({ code: "4/one", state: stateOf(auth.startSignIn("a", "Home").url) });
  const restarted = make();
  const [accounts, status, token] = await Promise.all([restarted.accounts(), restarted.status(), restarted.accessToken("a")]);
  assert.deepEqual(accounts.map((one) => one.id), ["a"]);
  assert.equal(status.accounts[0].signedIn, true);
  assert.equal(token, "ya29.access-a");
});
