// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { offline, openPage, replied } from "./page-rig.js";
import { pageReplies } from "./page-replies.js";
import { answerIn, answerKey, isSignInStatus, leavingMostMs, statusWords } from "./spotify-sheet.js";

const html = readFileSync(new URL("./spotify.html", import.meta.url), "utf8");
const out = { signedIn: false, scopes: null, signedInAt: null, refreshedAt: null, signingIn: false, problem: null };
const signedIn = { ...out, signedIn: true, scopes: ["a", "b"], signedInAt: "2026-12-01T09:00:00.000Z" };
const since = "Signed in since 1 December 2026.";
const authorize = "https://accounts.spotify.com/authorize?state=abc";
const nothingOn = () => replied(409, { error: "Spotify isn't signed in" });

/** @param {Record<string, string>} [has] */
function storage(has = {}) {
  const kept = new Map(Object.entries(has));
  return { kept, getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) };
}

/** @param {any} status @param {Record<string, any>} [replies] @param {{ answer?: string, features?: Record<string, unknown>, hash?: string }} [more] */
async function listen(status, replies = {}, more = {}) {
  const sessionStorage = storage(more.answer === undefined ? {} : { [answerKey]: more.answer });
  const page = await openPage({ features: { spotify: true, ...more.features }, hash: more.hash ?? "#media/listen", replies: { "/api/spotify/status": status, "/api/spotify/playing": status === out ? nothingOn : { playing: false, item: null, device: null }, ...replies }, around: { sessionStorage } });
  return { ...page, kept: sessionStorage.kept, state: () => [page.text("spotify-state"), page.shown("spotify-start"), page.shown("spotify-manage"), page.shown("spotify-tick")] };
}

/** @param {string} search @param {any} sessionStorage */
const landed = (search, sessionStorage) => openPage({ html, script: "spotify.js", search, around: { sessionStorage } });

test("the address Spotify comes back to only passes its answer on to Listen, once, and asks the hub nothing", async () => {
  const kept = storage();
  const page = await landed("?code=def&state=abc", kept);
  assert.deepEqual([kept.getItem(answerKey), page.view.left.map(({ to, instead }) => [to, instead]), page.asks], ["?code=def&state=abc", [["/#media/listen", true]], []]);
  const none = storage();
  const plain = await landed("", none);
  assert.deepEqual([none.kept.size, plain.view.left.map((one) => one.to)], [0, ["/#media/listen"]], "an old bookmark lands on Listen too");
  assert.match(html, /<link rel="stylesheet" href="page-look\.css">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
});

test("a browser that won't keep the answer says so and stays, with the address still there to copy", async () => {
  const page = await landed("?code=def&state=abc", { getItem: () => null, setItem: () => { throw new Error("full"); } });
  assert.deepEqual(page.view.left, []);
  assert.match(page.text("spotify-message"), /^This browser wouldn't pass Spotify's answer on\. Copy this page's whole address/);
  assert.equal(page.byId("spotify-back").getAttribute("href"), "/#media/listen");
});

test("Listen says signed in with a tick and a Manage button, or not signed in with the one clear button", async () => {
  assert.deepEqual((await listen(signedIn)).state(), ["Signed in", false, true, true]);
  const page = await listen(out);
  assert.deepEqual([page.state(), page.text("spotify-now"), page.byId("spotify-card").querySelector(".try-again")], [["Not signed in", true, false, false], "", null], "being signed out isn't a fault to try again");
  const gone = await listen({ ...out, problem: "Spotify no longer accepts the saved sign-in, so it was removed: sign in again" });
  assert.deepEqual(gone.state(), ["Needs signing in again", true, false, false]);
});

test("a sign-in that Spotify never brought back can be finished from Listen, with the paste box open", async () => {
  const page = await listen({ ...out, signingIn: true });
  assert.deepEqual([page.state(), page.text("spotify-manage")], [["Waiting for Spotify", false, true, false], "Finish signing in"]);
  await page.click("spotify-manage");
  assert.deepEqual([page.byId("spotify-back").open, page.shown("spotify-sign-in")], [true, true], "or he starts again");
});

test("a status that can't be read never says he's signed out, and can still be opened", async () => {
  for (const [reply, says] of /** @type {[any, string][]} */ ([[() => replied(500, { error: "Pretend trouble" }), "Couldn't check Spotify: Pretend trouble."], [offline, "Couldn't check Spotify: the hub couldn't be reached."], [{ odd: true }, "Couldn't check Spotify: the hub's answer wasn't what this page expects."]])) {
    const page = await listen(reply);
    assert.deepEqual(page.state(), [says, false, true, false]);
    await page.click("spotify-manage");
    assert.deepEqual([page.text("spotify-message"), page.shown("spotify-sign-in"), page.shown("spotify-sign-out")], [says, true, false]);
  }
});

test("the sign-in is only asked about on Listen, not every ten seconds on Home", async () => {
  const page = await listen(signedIn, {}, { hash: "" });
  await page.pass(60_000);
  assert.equal(page.asked("/api/spotify/status"), 0);
  await page.open("media/listen");
  assert.equal(page.asked("/api/spotify/status"), 1, "asked as it's opened, however lately Home read what's playing");
  assert.equal(page.state()[0], "Signed in");
});

test("signing in from Listen goes straight to Spotify, and only to Spotify", async () => {
  const page = await listen(out, { "POST /api/spotify/sign-in": { url: authorize } });
  await page.click("spotify-start");
  assert.deepEqual(page.view.left.map((one) => one.to), [authorize]);
  const odd = await listen(out, { "POST /api/spotify/sign-in": { url: "https://accounts.spotify.com.example.org/authorize?" } });
  await odd.click("spotify-start");
  assert.deepEqual([odd.view.left, odd.text("spotify-message")], [[], "The hub gave an address that isn't Spotify's, so it wasn't opened."]);
});

test("a sign-in that can't start opens the popup and says why, and the button works again", async () => {
  const page = await listen(out, { "POST /api/spotify/sign-in": offline });
  await page.click("spotify-start");
  assert.deepEqual([page.shown("spotify-sheet"), page.text("spotify-message"), page.byId("spotify-sign-in").disabled], [true, "Couldn't reach the hub, so signing in didn't start. Try again in a moment.", false]);
  for (const [reply, says] of /** @type {[any, string][]} */ ([[() => replied(403, { error: "Guest mode is on" }), "Couldn't start signing in: Guest mode is on."], [() => replied(404, { error: "off" }), "Couldn't start signing in: Spotify is switched off, and Settings says what it's waiting for."]])) {
    page.replies["POST /api/spotify/sign-in"] = reply;
    await page.click("spotify-sign-in");
    assert.equal(page.text("spotify-message"), says);
  }
});

test("Manage shows since when, the music dip, and the two quiet buttons", async () => {
  const page = await listen(signedIn, { "/api/spotify/dip": { dipped: true, line: "Turned down while he talks.", at: null } });
  await page.click("spotify-manage");
  assert.deepEqual([page.text("spotify-message"), page.text("spotify-dip"), page.shown("spotify-sign-in"), page.shown("spotify-again"), page.shown("spotify-sign-out")], [since, "Turned down while he talks.", false, true, true]);
  assert.equal(page.byId("spotify-back").open, false);
});

test("Sign out can be pressed once at a time, and says when it couldn't, or when nobody can tell", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await listen(signedIn, { "/api/spotify/dip": { dipped: true, line: "Turned down while he talks.", at: null }, "POST /api/spotify/sign-out": () => new Promise((done) => void waiting.push(done)) });
  await page.click("spotify-manage");
  const press = async (/** @type {unknown} */ reply) => {
    page.forget();
    await page.click("spotify-sign-out");
    assert.deepEqual([page.byId("spotify-sign-out").disabled, page.byId("spotify-again").disabled], [true, true]);
    page.byId("spotify-sign-out").click();
    await page.settle();
    assert.equal(page.asked("/api/spotify/sign-out", "POST"), 1);
    waiting.pop()?.(reply);
    await page.settle();
    return [page.text("spotify-message"), page.shown("spotify-sign-out"), page.byId("spotify-sign-out").disabled];
  };
  assert.deepEqual(await press(offline), [`Couldn't reach the hub, so it may not have signed out. ${since}`, true, false]);
  assert.deepEqual(await press(replied(500, { error: "Pretend trouble" })), [`Couldn't sign out: Pretend trouble. ${since}`, true, false]);
  page.replies["/api/spotify/status"] = () => replied(500, { error: "More trouble" });
  assert.deepEqual(await press(replied(500, { error: "Pretend trouble" })), ["Couldn't sign out: Pretend trouble. Couldn't check Spotify: More trouble.", false, false], "it isn't said to be signed in when it can't be read");
  const last = await listen(signedIn, { "/api/spotify/dip": { dipped: true, line: "Turned down while he talks.", at: null }, "POST /api/spotify/sign-out": () => ((last.replies["/api/spotify/status"] = out), {}) });
  await last.click("spotify-manage");
  await last.click("spotify-sign-out");
  assert.deepEqual([last.text("spotify-message"), last.shown("spotify-dip"), last.shown("spotify-sign-in"), last.text("spotify-state")], ["Signed out of Spotify.", false, true, "Not signed in"]);
});

test("coming back from Spotify finishes the sign-in in the popup, once, and the answer isn't kept", async () => {
  let now = out;
  const page = await listen(() => now, { "POST /api/spotify/callback": () => ((now = /** @type {any} */ (signedIn)), {}) }, { answer: "?code=def&state=abc" });
  assert.deepEqual([page.shown("spotify-sheet"), page.text("spotify-message"), page.state()[0], page.kept.size], [true, "Signed in to Spotify.", "Signed in", 0]);
  assert.deepEqual(page.asks.filter((one) => one.method === "POST" && one.path === "/api/spotify/callback").map((one) => one.body), [{ state: "abc", code: "def" }]);
  await page.pass(31_000);
  assert.equal(page.asked("/api/spotify/callback", "POST"), 1);
});

test("an answer from Spotify opens Listen first when the app opened somewhere else", async () => {
  const page = await listen(out, { "POST /api/spotify/callback": {} }, { answer: "?code=def&state=abc", hash: "" });
  await page.pass(500);
  assert.deepEqual([page.shown("view-media-listen"), page.shown("spotify-sheet")], [true, true]);
});

test("Spotify coming back with a no, or a no from the hub, says why, and that nobody's signed in", async () => {
  const page = await listen(out, { "POST /api/spotify/callback": () => replied(400, { error: "Spotify didn't sign in (access_denied), so nothing was saved" }) }, { answer: "?error=access_denied&state=abc" });
  assert.equal(page.text("spotify-message"), "Couldn't sign in: Spotify didn't sign in (access_denied), so nothing was saved. Not signed in.");
  assert.deepEqual([page.shown("spotify-sign-in"), page.shown("spotify-sign-out")], [true, false]);
});

test("coming back with no signal keeps the address in the box, open, so the sign-in can still be finished", async () => {
  const page = await listen(out, { "POST /api/spotify/callback": offline }, { answer: "?code=def&state=abc" });
  assert.deepEqual([page.byId("spotify-address").value, page.byId("spotify-back").open], ["https://hub.home/spotify.html?code=def&state=abc", true]);
  assert.match(page.text("spotify-message"), /^Couldn't reach the hub to finish signing in\. The address is still in the box below/);
  page.replies["POST /api/spotify/callback"] = () => ((page.replies["/api/spotify/status"] = signedIn), {});
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.deepEqual([page.text("spotify-message"), page.byId("spotify-address").value, page.byId("spotify-back").open], ["Signed in to Spotify.", "", false]);
  page.replies["POST /api/spotify/callback"] = () => ((page.replies["/api/spotify/status"] = offline), {});
  page.byId("spotify-address").value = "https://hub.home/spotify.html?state=abc&code=def";
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.equal(page.text("spotify-message"), "Signed in to Spotify, but the hub couldn't be asked again just now.", "the signal going just after doesn't lose that it went through");
});

test("a pasted address that isn't one, or has no answer in it, says so and asks the hub nothing", async () => {
  const page = await listen(out);
  page.byId("spotify-sheet").showModal();
  for (const [typed, says] of [["hello", "That isn't an address. Copy the whole address from the browser's address bar."], ["https://hub.home/spotify.html", "That address has no answer from Spotify in it."], ["https://hub.home/spotify.html?state=abc", "That address has no answer from Spotify in it."]]) {
    page.byId("spotify-address").value = typed;
    page.byId("spotify-paste").requestSubmit();
    await page.settle();
    assert.equal(page.text("spotify-message"), says, typed);
  }
  assert.equal(page.asked("/api/spotify/callback", "POST"), 0);
});

test("with guests here the answer waits for them to go, and with Spotify switched off it's thrown away", async () => {
  const mode = (/** @type {string} */ name) => ({ .../** @type {any} */ (pageReplies()["/api/mode"]), mode: name });
  const page = await listen(out, { "/api/mode": mode("guest"), "POST /api/spotify/callback": {} }, { answer: "?code=def&state=abc", features: { modes: true } });
  await page.pass(20_000);
  assert.deepEqual([page.asked("/api/spotify/callback", "POST"), page.shown("spotify-sheet"), page.kept.size], [0, false, 1]);
  page.replies["/api/mode"] = mode("normal");
  await page.pass(60_000);
  assert.deepEqual([page.asked("/api/spotify/callback", "POST"), page.kept.size], [1, 0]);
  const off = await listen(out, {}, { answer: "?code=def&state=abc", features: { spotify: false } });
  assert.deepEqual([off.asked("/api/spotify/callback", "POST"), off.kept.size, off.shown("spotify-sheet")], [0, 0, false]);
});

test("an answer waits for the login box, and is finished once he's logged in", async () => {
  const page = await listen(out, { "/api/health": () => replied(401, { error: "Unauthorized" }), "POST /api/spotify/callback": {} }, { answer: "?code=def&state=abc" });
  await page.pass(5_000);
  assert.deepEqual([page.asked("/api/spotify/callback", "POST"), page.kept.size], [0, 1]);
  Object.assign(page.replies, { "/api/health": { ok: true }, "/api/auth/login": { ok: true } });
  page.byId("token").value = "made-up";
  page.byId("login-form").requestSubmit();
  await page.pass(2_000);
  assert.deepEqual([page.asked("/api/spotify/callback", "POST"), page.kept.size], [1, 0]);
});

test("a second tap while Spotify is opening starts nothing new, and coming Back gives the buttons back", async () => {
  const page = await listen(out, { "POST /api/spotify/sign-in": { url: authorize } });
  await page.click("spotify-start");
  await page.click("spotify-start");
  assert.deepEqual([page.asked("/api/spotify/sign-in", "POST"), page.view.left.length, page.byId("spotify-start").disabled], [1, 1, true]);
  page.view.dispatchEvent({ type: "pageshow", persisted: true });
  await page.settle();
  assert.equal(page.byId("spotify-start").disabled, false);
});

test("a sign-in that never leaves the page gives its button back after a moment, or as soon as he's back, and the paste box works all along", async () => {
  const page = await listen(out, { "POST /api/spotify/sign-in": { url: authorize }, "POST /api/spotify/callback": {} });
  const off = () => ["spotify-start", "spotify-sign-in", "spotify-finish"].map((id) => page.byId(id).disabled);
  await page.click("spotify-start");
  assert.deepEqual(off(), [true, true, false]);
  await page.pass(leavingMostMs + 100);
  assert.deepEqual(off(), [false, false, false]);
  await page.click("spotify-start");
  assert.deepEqual([page.view.left.length, off()], [2, [true, true, false]]);
  page.page.dispatchEvent({ type: "visibilitychange" });
  assert.deepEqual(off(), [false, false, false]);
  await page.click("spotify-start");
  page.byId("spotify-address").value = "https://hub.home/spotify.html?state=abc&code=def";
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.equal(page.asked("/api/spotify/callback", "POST"), 1);
});

test("an address pasted while a sign-in is still starting is used, and the page doesn't go off to Spotify under it", async () => {
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  const page = await listen(out, { "POST /api/spotify/sign-in": () => new Promise((resolve) => (answer = resolve)), "POST /api/spotify/callback": {} });
  await page.click("spotify-start");
  page.byId("spotify-address").value = "https://hub.home/spotify.html?state=abc&code=def";
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  answer({ url: authorize });
  await page.settle();
  assert.deepEqual([page.asked("/api/spotify/callback", "POST"), page.view.left, page.byId("spotify-start").disabled], [1, [], false]);
});

test("an answer the hub turned away before using it stays in the box, with why", async () => {
  for (const [reply, why] of /** @type {[any, string][]} */ ([[() => replied(403, { error: "Guest mode is on" }), "Guest mode is on"], [() => replied(401, { error: "Unauthorized" }), "you're not logged in to the hub"]])) {
    const page = await listen(out, { "POST /api/spotify/callback": reply }, { answer: "?code=def&state=abc" });
    assert.deepEqual([page.byId("spotify-address").value, page.byId("spotify-back").open], ["https://hub.home/spotify.html?code=def&state=abc", true]);
    assert.equal(page.text("spotify-message"), `Couldn't finish signing in: ${why}. The address is still in the box below: tap Finish signing in to try again.`);
  }
});

test("a sign-in Spotify takes away between the two asks is read again, not shown as signed in", async () => {
  let asks = 0;
  const page = await listen(() => (asks++ === 0 ? signedIn : out), { "/api/spotify/playing": nothingOn });
  assert.equal(page.state()[0], "Not signed in");
});

test("closing the popup after signing in puts the focus on the button that's there now", async () => {
  let now = out;
  const page = await listen(() => now, { "POST /api/spotify/callback": () => ((now = /** @type {any} */ (signedIn)), {}) }, { answer: "?code=def&state=abc" });
  page.byId("spotify-sheet").close();
  await page.settle();
  assert.equal(page.page.activeElement?.id, "spotify-manage");
});

test("a sign-in that fails once he's left Listen still says so", async () => {
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  const page = await listen(out, { "POST /api/spotify/sign-in": () => new Promise((resolve) => (answer = resolve)) });
  await page.click("spotify-start");
  await page.open("home");
  await page.pass(500);
  answer(replied(500, { error: "no" }));
  await page.settle();
  assert.equal(page.shown("spotify-sheet"), false);
  assert.match(page.text("undo-line"), /Couldn't start signing in: no\./);
});

test("the dip isn't asked about while signed out, nor anything of Spotify's while it's switched off", async () => {
  const page = await listen({ ...out, signingIn: true }, { "/api/spotify/dip": { dipped: false, line: "Quiet.", at: null } });
  await page.click("spotify-manage");
  assert.equal(page.asked("/api/spotify/dip"), 0);
  const off = await listen(out, {}, { features: { spotify: false } });
  await off.pass(31_000);
  assert.equal(off.asks.filter((one) => one.path.startsWith("/api/spotify/")).length, 0);
});

test("the words for a sign-in, and what counts as one", () => {
  assert.equal(statusWords({ ...signedIn, signedInAt: "nonsense" }), "Signed in.");
  assert.equal(statusWords({ ...out, problem: "Sign in again" }), "Sign in again.");
  for (const odd of [null, "x", {}, { signedIn: "yes", signedInAt: null, problem: null }, { signedIn: true, signedInAt: 4, problem: null }]) assert.equal(isSignInStatus(odd), false);
  assert.deepEqual(answerIn("?state=a&error=no"), { state: "a", error: "no" });
  assert.equal(answerIn("?code=a"), null);
});

test("the address the popup sends back to is written out whole, so the fit check sees the page is still used", () => {
  const sheet = readFileSync(new URL("./spotify-sheet.js", import.meta.url), "utf8");
  assert.match(sheet, /["'`(/]spotify\.html["'`?#)]/);
});
