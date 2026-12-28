// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { offline, openPage, replied } from "./page-rig.js";

const html = readFileSync(new URL("./spotify.html", import.meta.url), "utf8");
const out = { signedIn: false, scopes: null, signedInAt: null, refreshedAt: null, signingIn: false, problem: null };
const signedIn = { ...out, signedIn: true, scopes: ["a", "b"], signedInAt: "2026-12-01T09:00:00.000Z" };

/** @param {any} status @param {Record<string, any>} [replies] @param {string} [search] */
const opened = (status, replies = {}, search = "") => openPage({ html, script: "spotify.js", search, features: { spotify: true }, replies: { "/api/spotify/status": status, ...replies } });

test("Sign out is only there while the hub's signed in, and goes once it's pressed", async () => {
  const page = await opened(out);
  assert.deepEqual([page.text("spotify-message"), page.shown("spotify-sign-in"), page.shown("spotify-sign-out")], ["Not signed in to Spotify.", true, false]);
  const inNow = await opened(signedIn, { "POST /api/spotify/sign-out": { signedIn: false } });
  assert.equal(inNow.shown("spotify-sign-out"), true);
  inNow.replies["/api/spotify/status"] = out;
  await inNow.click("spotify-sign-out");
  assert.deepEqual([inNow.text("spotify-message"), inNow.shown("spotify-sign-out"), inNow.shown("spotify-sign-in")], ["Signed out of Spotify.", false, true]);
  const unread = await opened(() => replied(500, { error: "Pretend trouble" }));
  assert.deepEqual([unread.text("spotify-message"), unread.shown("spotify-sign-out")], ["Couldn't check Spotify: Pretend trouble.", false], "one it can't read isn't signed in");
});

test("the Spotify page reads what it says aloud, brings it into sight, and shows nothing it hasn't found out yet", async () => {
  assert.match(html, /<p id="spotify-message" aria-live="polite">/);
  const page = await openPage({ html, script: "spotify.js", features: offline });
  assert.deepEqual([page.text("spotify-message"), page.shown("spotify-switch"), page.shown("spotify-controls")], ["Couldn't reach the hub. Reload the page to try again.", false, false]);
  const inNow = await opened(signedIn, { "POST /api/spotify/sign-in": offline });
  assert.equal(inNow.shown("spotify-switch"), false);
  await inNow.click("spotify-sign-in");
  assert.equal(/** @type {any} */ (inNow.page).scrolledInto?.id, "spotify-message", "he's pressed a button further down");
  const out401 = await opened(() => replied(401, { error: "Unauthorized" }));
  assert.deepEqual([out401.text("spotify-message"), out401.shown("spotify-controls")], ["Couldn't check Spotify: you're not logged in to the hub: log in on the hub page first, then come back.", false]);
  const gone = await opened(() => replied(404, { error: "off" }));
  assert.deepEqual([gone.text("spotify-message"), gone.shown("spotify-controls")], ["Couldn't check Spotify: Spotify is switched off, and the Switches page says how to turn it on.", false]);
});

test("Sign out can be pressed once at a time, and says when it couldn't, or when nobody can tell", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await opened(signedIn, { "/api/spotify/dip": { dipped: true, line: "Turned down while he talks.", at: null }, "POST /api/spotify/sign-out": () => new Promise((done) => void waiting.push(done)) });
  assert.equal(page.shown("spotify-dip"), true);
  const press = async (/** @type {unknown} */ reply) => {
    await page.click("spotify-sign-out");
    assert.equal(page.byId("spotify-sign-out").disabled, true);
    waiting.pop()?.(reply);
    await page.settle();
    return [page.text("spotify-message"), page.shown("spotify-sign-out"), page.byId("spotify-sign-out").disabled];
  };
  assert.deepEqual(await press(offline), ["Couldn't reach the hub. Reload the page to see whether it signed out.", true, false]);
  const [refused, ...after] = await press(replied(500, { error: "Pretend trouble" }));
  assert.match(String(refused), /^Couldn't sign out: Pretend trouble\. Signed in to Spotify since /);
  assert.deepEqual(after, [true, false]);
  page.replies["/api/spotify/status"] = () => replied(500, { error: "More trouble" });
  assert.deepEqual(await press(replied(500, { error: "Pretend trouble" })), ["Couldn't sign out: Pretend trouble. Couldn't check Spotify: More trouble.", false, false], "it isn't said to be signed in when it can't be read");
  const last = await opened(signedIn, { "/api/spotify/dip": { dipped: true, line: "Turned down while he talks.", at: null }, "POST /api/spotify/sign-out": () => ((last.replies["/api/spotify/status"] = out), {}) });
  await last.click("spotify-sign-out");
  assert.deepEqual([last.text("spotify-message"), last.shown("spotify-dip")], ["Signed out of Spotify.", false], "with nobody signed in there's no music to turn down");
});

test("with no signal nothing on the Spotify page sticks: each button comes back, says so, and the pasted address stays", async () => {
  const page = await opened(signedIn, { "POST /api/spotify/sign-in": offline, "POST /api/spotify/callback": offline, "POST /api/spotify/sign-out": offline });
  await page.click("spotify-sign-in");
  assert.deepEqual([page.text("spotify-message"), page.byId("spotify-sign-in").disabled], ["Couldn't reach the hub, so signing in didn't start. Try again in a moment.", false]);
  const address = "https://hub.home/spotify.html?state=abc&code=def";
  page.byId("spotify-address").value = address;
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.match(page.text("spotify-message"), /^Couldn't reach the hub to finish signing in\. The address is still in the box below/);
  assert.deepEqual([page.byId("spotify-address").value, page.shown("spotify-sign-out")], [address, true], "still signed in, as far as anyone knows");
});

test("Spotify coming back with a no, or a no from the hub, says why, and that nobody's signed in", async () => {
  const page = await opened(out, { "POST /api/spotify/callback": () => replied(400, { error: "Spotify didn't sign in (access_denied), so nothing was saved" }) }, "?error=access_denied&state=abc");
  assert.equal(page.text("spotify-message"), "Couldn't sign in: Spotify didn't sign in (access_denied), so nothing was saved. Not signed in to Spotify.");
  assert.deepEqual([page.shown("spotify-sign-in"), page.shown("spotify-sign-out")], [true, false]);
});

test("coming back from Spotify with no signal keeps the address, so the sign-in can still be finished", async () => {
  const page = await opened(signedIn, { "POST /api/spotify/callback": offline }, "?code=def&state=abc");
  assert.match(page.byId("spotify-address").value, /\?code=def&state=abc$/);
  assert.deepEqual([page.shown("spotify-paste"), page.shown("spotify-sign-out")], [true, false], "the box is there to press, and nothing's said about who's signed in");
  page.replies["POST /api/spotify/callback"] = {};
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.match(page.text("spotify-message"), /^Signed in\. Signed in to Spotify since /);
  assert.equal(page.byId("spotify-address").value, "");
  page.replies["POST /api/spotify/callback"] = () => ((page.replies["/api/system/features"] = offline), {});
  page.byId("spotify-address").value = "https://hub.home/spotify.html?state=abc&code=def";
  page.byId("spotify-paste").requestSubmit();
  await page.settle();
  assert.equal(page.text("spotify-message"), "Signed in. Couldn't reach the hub. Reload the page to try again.", "the signal going just after doesn't lose that it went through");
});

test("switched off, the page says so and leads to its switch", async () => {
  const page = await openPage({ html, script: "spotify.js", features: { spotify: false }, replies: {} });
  assert.deepEqual([page.text("spotify-message"), page.shown("spotify-switch"), page.shown("spotify-controls")], ["Spotify is switched off. The Switches page has its switch, and says how to turn it on.", true, false]);
  const registry = readFileSync(new URL("../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  assert.ok(registry.includes('key: "SPOTIFY"'));
  assert.match(html, /href="switches\.html#find=SPOTIFY"/);
});
