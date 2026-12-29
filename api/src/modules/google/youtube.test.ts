import assert from "node:assert/strict";
import { test } from "node:test";
import type { GoogleAuth, SavedAccount } from "./auth.js";
import { calendarScope, gmailScope, googleScopesFor, youtubeScope, type GoogleAccountId } from "./settings.js";
import { standInGoogle, type StandInHandler } from "./stand-in.js";
import { addYoutube, createSubscriptions, noYoutubeAccount, readSubscribed, subscribedMost, subscriptionsAddress, subscriptionsFailedKeepMs, subscriptionsKeepMs, youtubeApiOff } from "./youtube.js";

const start = Date.parse("2026-11-30T20:00:00Z");
const channel = (letter: string) => `UC${letter.repeat(22)}`;
const subscribed = (...ids: string[]) => ({ items: ids.map((id) => ({ snippet: { title: "A made-up channel", resourceId: { kind: "youtube#channel", channelId: id } } })) });

function account(id: GoogleAccountId, scopes = [calendarScope, youtubeScope], signedInAt = "2026-11-29T00:00:00.000Z"): SavedAccount {
  return { id, label: id === "a" ? "Home" : "Work", refreshToken: "1//not-real-refresh", scopes, signedInAt, refreshedAt: null };
}

function fakeAuth(list: () => SavedAccount[]) {
  const forgot: string[] = [];
  const asked: string[] = [];
  const auth: GoogleAuth = {
    startSignIn: () => ({ url: "", expiresAt: "" }),
    finishSignIn: async () => {
      throw new Error("not here");
    },
    signOut: async () => ({ signedIn: false, revoked: false }),
    status: async () => ({ accounts: [], signingIn: null, redirectUri: "" }),
    accounts: async () => list(),
    accessToken: async (id) => (asked.push(id), forgot.includes(id) ? `ya29.token-${id}-renewed` : `ya29.token-${id}`),
    forgetAccess: (id) => {
      forgot.push(id);
    },
  };
  return { auth, forgot, asked };
}

function byToken(answers: Record<string, { status: number; body?: unknown }>): StandInHandler {
  return (request) => answers[(request.headers.authorization ?? "").replace("Bearer ", "")] ?? { status: 401 };
}

test("the sign-in asks youtube.readonly only with LIBRARY_YOUTUBE_SUBS, after the calendar's and Gmail's", () => {
  assert.equal(youtubeScope, "https://www.googleapis.com/auth/youtube.readonly");
  assert.deepEqual(googleScopesFor(false, false, true), [youtubeScope]);
  assert.deepEqual(googleScopesFor(true, true, true), [calendarScope, gmailScope, youtubeScope]);
  assert.deepEqual(googleScopesFor(true, true), [calendarScope, gmailScope]);
});

test("the subscriptions are one call per account: mine, up to 25, only the channel ids asked for", () => {
  const url = new URL(subscriptionsAddress());
  assert.equal(url.origin + url.pathname, "https://www.googleapis.com/youtube/v3/subscriptions");
  assert.deepEqual([...url.searchParams], [["part", "snippet"], ["mine", "true"], ["maxResults", String(subscribedMost)], ["fields", "items/snippet/resourceId"]]);
  assert.equal(subscribedMost, 25);
});

test("only proper channel ids are kept from a reply, each once, and a reply that isn't a list is refused", () => {
  const body = { items: [...subscribed(channel("a"), channel("a"), channel("b")).items, { snippet: { resourceId: { kind: "youtube#playlist", channelId: channel("c") } } }, { snippet: { resourceId: { kind: "youtube#channel", channelId: "UC../../x" } } }, "junk", { snippet: null }] };
  assert.deepEqual(readSubscribed(body), [channel("a"), channel("b")]);
  assert.deepEqual(readSubscribed({}), []);
  assert.equal(readSubscribed({ items: "nope" }), null);
  assert.equal(readSubscribed(null), null);
  assert.equal(readSubscribed(subscribed(...Array.from({ length: 40 }, (_, i) => `UC${String(i).padStart(22, "x")}`)))?.length, subscribedMost);
});

test("both accounts' subscriptions are read with their own sign-in, joined without repeats, and the log holds ids and counts only", async () => {
  const accounts = [account("a"), account("b")];
  const { auth } = fakeAuth(() => accounts);
  const google = standInGoogle(byToken({ "ya29.token-a": { status: 200, body: subscribed(channel("a"), channel("b")) }, "ya29.token-b": { status: 200, body: subscribed(channel("b"), channel("c")) } }));
  const lines: string[] = [];
  const subs = createSubscriptions({ auth, fetcher: google.fetcher, now: () => start, log: (line) => void lines.push(line) });
  const read = await subs.read();
  assert.deepEqual(read.source, { state: "ok", why: null });
  assert.deepEqual(read.channels, [channel("a"), channel("b"), channel("c")]);
  assert.deepEqual(read.accounts.map((one) => [one.id, one.state, one.channels]), [["a", "ok", 2], ["b", "ok", 2]]);
  assert.equal(read.at, new Date(start).toISOString());
  assert.ok(google.seen.every((one) => one.method === "GET" && one.redirect === "error" && one.signal && one.url.searchParams.get("mine") === "true"));
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.match(line, /^google: read 2 YouTube subscriptions for account [ab] in \d+ ms$/);
    assert.ok(!line.includes("ya29") && !line.includes("UC"));
  }
});

test("the two accounts' channels are taken in turn, so a long first list doesn't leave the second out", async () => {
  const accounts = [account("a"), account("b")];
  const { auth } = fakeAuth(() => accounts);
  const google = standInGoogle(byToken({ "ya29.token-a": { status: 200, body: subscribed(channel("a"), channel("b"), channel("c")) }, "ya29.token-b": { status: 200, body: subscribed(channel("d"), channel("a"), channel("e")) } }));
  const read = await createSubscriptions({ auth, fetcher: google.fetcher, now: () => start, log: () => undefined }).read();
  assert.deepEqual(read.channels, [channel("a"), channel("d"), channel("b"), channel("c"), channel("e")]);
});

test("an account signed in without YouTube isn't asked and says to sign in again, and with nobody signed in it says so", async () => {
  const accounts = [account("a", [calendarScope]), account("b")];
  const { auth, asked } = fakeAuth(() => accounts);
  const google = standInGoogle(byToken({ "ya29.token-b": { status: 200, body: subscribed(channel("d")) } }));
  const read = await createSubscriptions({ auth, fetcher: google.fetcher, now: () => start }).read();
  assert.deepEqual(asked, ["b"]);
  assert.deepEqual(read.accounts[0], { id: "a", label: "Home", state: "no-access", why: `The first Google account was signed in without YouTube: ${addYoutube}`, channels: 0 });
  assert.equal(read.source.state, "ok");
  assert.deepEqual(read.channels, [channel("d")]);
  const nobody = await createSubscriptions({ auth: fakeAuth(() => []).auth, fetcher: google.fetcher, now: () => start }).read();
  assert.deepEqual(nobody.source, { state: "failed", why: noYoutubeAccount });
  assert.deepEqual(nobody.channels, []);
});

test("a 401 renews the sign-in once; the API switched off, a used-up quota, a refusal and an account with no channel each say what to do", async () => {
  const accounts = [account("a")];
  const renew = fakeAuth(() => accounts);
  const renewed = standInGoogle(byToken({ "ya29.token-a-renewed": { status: 200, body: subscribed(channel("e")) } }));
  const read = await createSubscriptions({ auth: renew.auth, fetcher: renewed.fetcher, now: () => start }).read();
  assert.deepEqual([renew.forgot, read.channels, renewed.seen.length], [["a"], [channel("e")], 2]);
  const cases: [{ status: number; body?: unknown }, string, string][] = [
    [{ status: 403, body: { error: { errors: [{ reason: "accessNotConfigured" }] } } }, "failed", youtubeApiOff],
    [{ status: 403, body: { error: { errors: [{ reason: "quotaExceeded" }] } } }, "failed", "YouTube's daily quota for the hub's Google Cloud project is used up"],
    [{ status: 403, body: { error: { errors: [{ reason: "insufficientPermissions" }] } } }, "no-access", `Google refused to share the first Google account's YouTube subscriptions: ${addYoutube}`],
    [{ status: 404, body: { error: { errors: [{ reason: "subscriberNotFound" }] } } }, "failed", "The first Google account has no YouTube channel, so it has no subscriptions to read"],
    [{ status: 500 }, "failed", "YouTube answered 500"],
    [{ status: 200, body: { items: "nope" } }, "failed", "YouTube's reply wasn't a list of subscriptions"],
  ];
  for (const [reply, state, why] of cases) {
    const google = standInGoogle(() => reply);
    const one = await createSubscriptions({ auth: fakeAuth(() => accounts).auth, fetcher: google.fetcher, now: () => start }).read();
    assert.deepEqual([one.source, one.accounts[0].state, one.accounts[0].why, one.channels], [{ state: "failed", why }, state, why, []], why);
  }
});

test("the subscriptions are kept an hour (five minutes after a failure), and read again at once when an account signs in again", async () => {
  let accounts = [account("a")];
  const { auth } = fakeAuth(() => accounts);
  let reply: { status: number; body?: unknown } = { status: 200, body: subscribed(channel("a")) };
  const google = standInGoogle(() => reply);
  const clock = { at: start };
  const subs = createSubscriptions({ auth, fetcher: google.fetcher, now: () => clock.at });
  await subs.read();
  clock.at += subscriptionsKeepMs - 1;
  await subs.read();
  assert.equal(google.seen.length, 1);
  clock.at += 1;
  reply = { status: 500 };
  assert.equal((await subs.read()).source.state, "failed");
  assert.equal(google.seen.length, 2);
  clock.at += subscriptionsFailedKeepMs - 1;
  await subs.read();
  assert.equal(google.seen.length, 2);
  reply = { status: 200, body: subscribed(channel("b")) };
  accounts = [account("a", [calendarScope, youtubeScope], "2026-11-30T19:00:00.000Z")];
  assert.deepEqual((await subs.read()).channels, [channel("b")]);
  assert.equal(google.seen.length, 3);
  subs.forget?.();
  await subs.read();
  assert.equal(google.seen.length, 4);
});

test("the token for YouTube's own calls is the first account that has YouTube, and none without one", async () => {
  const both = fakeAuth(() => [account("a", [calendarScope]), account("b")]);
  assert.equal(await createSubscriptions({ auth: both.auth }).token(), "ya29.token-b");
  assert.equal(await createSubscriptions({ auth: fakeAuth(() => [account("a", [gmailScope])]).auth }).token(), null);
});

test("an account signed in without YouTube doesn't shorten the hour, since asking again can't help until it signs in again", async () => {
  const { auth } = fakeAuth(() => [account("a"), account("b", [calendarScope])]);
  const google = standInGoogle(() => ({ status: 200, body: subscribed(channel("a")) }));
  const clock = { at: start };
  const subs = createSubscriptions({ auth, fetcher: google.fetcher, now: () => clock.at });
  await subs.read();
  clock.at += subscriptionsKeepMs - 1;
  await subs.read();
  assert.equal(google.seen.length, 1);
});

test("a read asked for after an account signs out doesn't wait for the read still going for the accounts before, so that account's channels aren't in it", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const answers = byToken({ "ya29.token-a": { status: 200, body: subscribed(channel("a")) }, "ya29.token-b": { status: 200, body: subscribed(channel("b")) } });
  const google = standInGoogle(async (request) => {
    if ((request.headers.authorization ?? "").endsWith("token-b")) await gate;
    return answers(request);
  });
  let list = [account("a"), account("b")];
  const subs = createSubscriptions({ auth: fakeAuth(() => list).auth, fetcher: google.fetcher, now: () => start });
  const before = subs.read();
  await new Promise((resolve) => setTimeout(resolve, 20));
  list = [account("a")];
  const after = await Promise.race([subs.read(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 500))]);
  release();
  assert.deepEqual(after?.channels, [channel("a")], "it didn't wait for the older read");
  assert.deepEqual((await before).channels, [channel("a"), channel("b")]);
  assert.deepEqual((await subs.read()).channels, [channel("a")], "and the older read, ending later, isn't what the next ask gets");
});
