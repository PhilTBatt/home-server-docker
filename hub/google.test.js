// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mock, test } from "node:test";
import { offline, openPage, replied } from "./page-rig.js";

class FakeElement {
  constructor(tag = "div") {
    this.tag = tag;
    this.textContent = "";
    this.className = "";
    this.hidden = false;
    this.disabled = false;
    this.type = "";
    this.value = "";
    /** @type {FakeElement[]} */
    this.children = [];
    /** @type {Record<string, (event?: unknown) => unknown>} */
    this.heard = {};
  }
  /** @param {FakeElement[]} added */
  append(...added) {
    this.children.push(...added);
  }
  /** @param {FakeElement[]} added */
  replaceChildren(...added) {
    this.children = added;
  }
  /** @param {string} name @param {(event?: unknown) => unknown} listener */
  addEventListener(name, listener) {
    this.heard[name] = listener;
  }
  scrollIntoView() {}
  /** @returns {string[]} */
  words() {
    return [...(this.textContent === "" ? [] : [this.textContent]), ...this.children.flatMap((one) => one.words())];
  }
}

const calendar = "https://www.googleapis.com/auth/calendar.readonly";
const narrow = "https://www.googleapis.com/auth/gmail.metadata";
const wide = "https://www.googleapis.com/auth/gmail.modify";
const older = "https://www.googleapis.com/auth/gmail.readonly";
const youtube = "https://www.googleapis.com/auth/youtube.readonly";

/** @type {Map<string, FakeElement>} */
const elements = new Map();
/** @param {string} id */
const byId = (id) => {
  const known = elements.get(id) ?? new FakeElement();
  elements.set(id, known);
  return known;
};
/** @type {{ method: string, path: string, body: unknown }[]} */
const asked = [];
/** @type {import("./google.js").AccountStatus[]} */
let accounts = [];

/** @param {"a" | "b"} id @param {string[]} scopes @param {string[]} missing */
const signedIn = (id, scopes, missing) => ({ id, label: null, signedIn: true, scopes, missing, signedInAt: "2026-12-01T09:00:00.000Z", problem: null });
/** @param {"a" | "b"} id */
const signedOut = (id) => ({ id, label: null, signedIn: false, scopes: [], missing: [calendar], signedInAt: null, problem: null });

Object.assign(globalThis, {
  document: { getElementById: byId, createElement: (/** @type {string} */ tag) => new FakeElement(tag) },
  fetch: async (/** @type {string} */ path, /** @type {RequestInit | undefined} */ init) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    asked.push({ method: init?.method ?? "GET", path, body });
    if (path === "/api/google/sign-out") {
      accounts = accounts.map((one) => (one.id === body.account ? signedOut(one.id) : one));
      return Response.json({ signedIn: false, revoked: true });
    }
    return Response.json({ accounts, signingIn: null, redirectUri: "http://127.0.0.1:8411/" });
  },
});

mock.timers.enable({ apis: ["setTimeout"] });
accounts = [signedIn("a", [calendar, narrow], [wide]), signedIn("b", [calendar, wide], [])];
const { accountLine, gmailLine, offSays } = await import("./google.js");

test("each account on the Google page says what its Gmail permission lets the hub do, and what to press for the wider one", () => {
  const more = "read, archive and send, but never delete for good";
  assert.equal(gmailLine(signedIn("a", [calendar, wide], [])), `Gmail: this lets the hub ${more}.`);
  assert.equal(gmailLine(signedIn("a", [calendar, narrow], [])), "Gmail: this lets the hub see who wrote and the subject, nothing more.", "with the email reader off nothing asks him to sign in again");
  assert.equal(gmailLine(signedIn("b", [calendar, narrow], [wide])), `Gmail: this only lets the hub see who wrote and the subject. To let it ${more}, press Sign out here, choose Second account below, press Sign in with Google and tick every box.`);
  assert.match(gmailLine(signedIn("a", [narrow, wide], [])), /^Gmail: this only lets the hub see who wrote and the subject\. To let it .*choose First account below/, "Google holds one with both to the narrower");
  for (const scopes of [[calendar], [calendar, older]]) assert.match(gmailLine(signedIn("a", scopes, [wide])), /^Gmail: nothing the hub can use yet\. To let it read/);
  assert.equal(gmailLine(signedIn("a", [calendar], [])), "", "nothing about Gmail while it's switched off");
  assert.equal(gmailLine(signedOut("a")), "");
});

test("the line above it is as it was for everything else that's missing", () => {
  const line = (/** @type {string[]} */ scopes, /** @type {string[]} */ missing) => accountLine(signedIn("a", scopes, missing)).replace(/ since [^,]*/, "");
  const again = "sign out, then sign in again and tick every box";
  assert.equal(line([calendar, wide], []), "First account: signed in");
  assert.equal(line([calendar, narrow], [wide]), "First account: signed in");
  assert.equal(line([calendar], [narrow]), `First account: signed in, but without Gmail: ${again}`);
  assert.equal(line([calendar, older], [narrow]), `First account: signed in, but with the older, wider Gmail permission: ${again}`);
  assert.equal(line([calendar], [youtube]), `First account: signed in, but without YouTube: ${again}`);
  assert.equal(line([calendar], [youtube, wide]), `First account: signed in, but without YouTube: ${again}`);
  assert.equal(line([], [calendar]), `First account: signed in, but without one permission the hub asks for: ${again}`);
  assert.equal(line([], [calendar, narrow]), `First account: signed in, but without 2 permissions the hub asks for: ${again}`);
  assert.equal(accountLine(signedOut("b")), "Second account: not signed in");
});

test("the page lists both, and signing one out leaves the other signed in", async () => {
  await new Promise((resolve) => setImmediate(resolve));
  const list = byId("google-accounts");
  assert.deepEqual(list.children.map((one) => one.words().at(-1)), ["Sign out", "Sign out"]);
  assert.ok(list.children[0].words().some((words) => /press Sign out here, choose First account below/.test(words)));
  assert.equal(byId("google-message").textContent, "Both Google accounts are signed in.");
  await list.children[0].children.at(-1)?.heard.click();
  assert.deepEqual(asked.filter((one) => one.method === "POST"), [{ method: "POST", path: "/api/google/sign-out", body: { account: "a" } }]);
  assert.match(list.children[0].words()[0], /^First account: not signed in/);
  assert.ok(list.children[1].words().includes("Gmail: this lets the hub read, archive and send, but never delete for good."));
  assert.equal(byId("google-message").textContent, "Signed out, and Google took back the hub's access.");
});

/** @param {Record<string, any>} replies */
const opened = (replies) => openPage({ html: readFileSync(new URL("./google.html", import.meta.url), "utf8"), script: "google.js", replies: { "/api/google/accounts": { accounts: [signedIn("a", [calendar], []), signedOut("b")], signingIn: null, redirectUri: "http://127.0.0.1:8411/" }, ...replies } });
/** @param {any} page @param {string} form */
const press = async (page, form) => {
  page.byId(form).requestSubmit();
  await page.settle();
};

test("with no signal nothing on the Google page sticks: each button comes back, says so, and the pasted address stays", async () => {
  const page = await opened({ "POST /api/google/sign-in": offline, "POST /api/google/callback": offline, "POST /api/google/sign-out": offline });
  await press(page, "google-start");
  assert.deepEqual([page.text("google-message"), page.byId("google-start").querySelector("button").disabled], ["Couldn't reach the hub, so signing in didn't start. Try again in a moment.", false]);
  const address = "http://127.0.0.1:8411/?state=abc&code=def";
  page.byId("google-address").value = address;
  await press(page, "google-paste");
  assert.deepEqual([page.text("google-message"), page.byId("google-address").value], ["Couldn't reach the hub to finish signing in. The address is still in the box: press Finish signing in to try again.", address]);
  const out = page.byId("google-accounts").querySelector("button");
  out.click();
  await page.settle();
  assert.deepEqual([page.text("google-message"), out.disabled], ["Couldn't reach the hub. Reload the page to see whether it signed out.", false]);
  assert.equal(/** @type {any} */ (page.page).scrolledInto?.id, "google-message", "he's pressed a button further down");
  assert.match(readFileSync(new URL("./google.html", import.meta.url), "utf8"), /<p id="google-message" aria-live="polite">/);
  const gone = () => ((page.replies["/api/google/accounts"] = offline), { revoked: true });
  Object.assign(page.replies, { "POST /api/google/sign-out": gone, "POST /api/google/callback": gone });
  out.click();
  await page.settle();
  assert.equal(page.text("google-message"), "Signed out, and Google took back the hub's access.", "the signal going just after doesn't lose that it went through");
  await press(page, "google-paste");
  assert.equal(page.text("google-message"), "Signed in. Couldn't reach the hub. Reload the page to try again.");
});

test("a sign-in Google or the hub turns down says why and who's signed in, and one that went through empties the box", async () => {
  const page = await opened({ "POST /api/google/callback": () => replied(400, { error: "Google didn't sign in (access_denied), so nothing was saved" }) });
  page.byId("google-address").value = "http://127.0.0.1:8411/?state=abc&error=access_denied";
  await press(page, "google-paste");
  assert.equal(page.text("google-message"), "Couldn't sign in: Google didn't sign in (access_denied), so nothing was saved. One Google account is signed in.");
  page.replies["POST /api/google/callback"] = {};
  page.byId("google-address").value = "http://127.0.0.1:8411/?state=abc&code=def";
  await press(page, "google-paste");
  assert.deepEqual([page.text("google-message"), page.byId("google-address").value], ["Signed in. One Google account is signed in.", ""]);
});

test("Finish signing in pressed twice sends the address once, so the second never says it couldn't sign in when the first did", async () => {
  /** @type {((reply: unknown) => void)[]} */
  const waiting = [];
  const page = await opened({ "POST /api/google/callback": () => new Promise((done) => void waiting.push(done)) });
  page.byId("google-address").value = "http://127.0.0.1:8411/?state=abc&code=def";
  await press(page, "google-paste");
  await press(page, "google-paste");
  assert.deepEqual([waiting.length, page.text("google-message")], [1, "Finishing the sign-in..."]);
  waiting[0]({});
  await page.settle();
  assert.deepEqual([page.text("google-message"), page.byId("google-paste").querySelector("button").disabled], ["Signed in. One Google account is signed in.", false]);
});

test("switched off, the Google page says what to set, where, and to restart the hub, by the names the hub reads", async () => {
  const page = await opened({ "/api/google/accounts": () => replied(404, { error: "off" }) });
  assert.deepEqual([page.text("google-message"), page.shown("google-controls")], [offSays, false]);
  assert.doesNotMatch(offSays, /\.env/);
  const config = readFileSync(new URL("../api/src/config.ts", import.meta.url), "utf8");
  for (const name of offSays.match(/[A-Z]+(?:_[A-Z]+)+|GMAIL/g) ?? []) assert.ok(config.includes(`"${name}"`), name);
});
