// @ts-check
import { showDip } from "./spotify-dip.js";

export const answerKey = "hub-spotify-answer";
export const signedOutSays = "Not signed in.";
export const leavingMostMs = 5_000;
const authorizeStart = "https://accounts.spotify.com/authorize?";

/**
 * @typedef {object} SignInStatus
 * @property {boolean} signedIn
 * @property {string | null} signedInAt
 * @property {boolean} [signingIn]
 * @property {string | null} problem
 */

/** @typedef {{ kind: "unread" } | { kind: "failed", why: string } | { kind: "read", status: SignInStatus }} Seen */

/**
 * @param {unknown} value
 * @returns {value is SignInStatus}
 */
export function isSignInStatus(value) {
  if (typeof value !== "object" || value === null) return false;
  const { signedIn, signedInAt, problem } = /** @type {Record<string, unknown>} */ (value);
  return typeof signedIn === "boolean" && (signedInAt === null || typeof signedInAt === "string") && (problem === null || typeof problem === "string");
}

/**
 * @param {SignInStatus} status
 * @returns {string}
 */
export function statusWords(status) {
  if (status.problem !== null) return `${status.problem}${/[.?!]$/.test(status.problem) ? "" : "."}`;
  if (!status.signedIn) return signedOutSays;
  const at = status.signedInAt === null ? Number.NaN : Date.parse(status.signedInAt);
  return Number.isNaN(at) ? "Signed in." : `Signed in since ${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.`;
}

/**
 * @param {string} search
 * @returns {{ state: string, code?: string, error?: string } | null}
 */
export function answerIn(search) {
  const query = new URLSearchParams(search);
  const [state, code, error] = [query.get("state"), query.get("code"), query.get("error")];
  if (state === null || (code === null && error === null)) return null;
  return { state, ...(code === null ? {} : { code }), ...(error === null ? {} : { error }) };
}

/**
 * @returns {string | null}
 */
export function takeAnswer() {
  try {
    const found = window.sessionStorage.getItem(answerKey);
    if (found !== null) window.sessionStorage.removeItem(answerKey);
    return found;
  } catch {
    return null;
  }
}

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function reasonOf(response) {
  if (response.status === 401) return "you're not logged in to the hub";
  if (response.status === 404) return "Spotify is switched off, and Settings says what it's waiting for";
  /** @type {{ error?: unknown, message?: unknown } | null} */
  const body = await response.json().catch(() => null);
  const said = body?.error ?? body?.message;
  return typeof said === "string" ? said : `the hub replied ${response.status}`;
}

/**
 * @param {{ sheets: { open: (sheet: HTMLDialogElement, from?: { focus: () => void } | null) => void }, changed: () => void, elsewhere: (text: string) => void }} given
 */
export function createSpotifySheet({ sheets, changed, elsewhere }) {
  const at = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const sheet = /** @type {HTMLDialogElement} */ (at("spotify-sheet"));
  const card = at("spotify-state");
  const tick = at("spotify-tick");
  const start = /** @type {HTMLButtonElement} */ (at("spotify-start"));
  const manage = /** @type {HTMLButtonElement} */ (at("spotify-manage"));
  const message = at("spotify-message");
  const signIn = /** @type {HTMLButtonElement} */ (at("spotify-sign-in"));
  const again = /** @type {HTMLButtonElement} */ (at("spotify-again"));
  const signOut = /** @type {HTMLButtonElement} */ (at("spotify-sign-out"));
  const dip = at("spotify-dip");
  const paste = /** @type {HTMLFormElement} */ (at("spotify-paste"));
  const address = /** @type {HTMLInputElement} */ (at("spotify-address"));
  const finishing = /** @type {HTMLButtonElement} */ (at("spotify-finish"));
  const back = /** @type {HTMLDetailsElement} */ (at("spotify-back"));
  /** @type {Seen} */
  let seen = { kind: "unread" };
  let turn = 0;
  let working = false;
  let ending = false;
  let leaving = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let leavingEnds;
  /** @type {Promise<void>} */
  let current = Promise.resolve();

  const words = () => (seen.kind === "read" ? statusWords(seen.status) : seen.kind === "failed" ? seen.why : "Checking...");

  function draw() {
    const signedIn = seen.kind === "read" && seen.status.signedIn;
    const signedOut = seen.kind === "read" && !seen.status.signedIn;
    const waiting = seen.kind === "read" && signedOut && seen.status.signingIn === true;
    const problem = seen.kind === "read" && seen.status.problem !== null;
    card.textContent = signedIn ? "Signed in" : waiting ? "Waiting for Spotify" : signedOut ? (problem ? "Needs signing in again" : "Not signed in") : words();
    tick.toggleAttribute("hidden", !signedIn);
    start.hidden = !signedOut || waiting;
    manage.hidden = !start.hidden || seen.kind === "unread";
    manage.textContent = signedIn ? "Manage" : waiting ? "Finish signing in" : "Open";
    signIn.hidden = signedIn;
    again.hidden = !signedIn;
    signOut.hidden = !signedIn;
    if (!signedIn) dip.hidden = true;
    for (const button of [start, signIn, again]) button.disabled = working || ending || leaving;
    signOut.disabled = working || ending;
    finishing.disabled = ending;
  }

  /**
   * @returns {Promise<boolean>}
   */
  async function read() {
    turn += 1;
    const mine = turn;
    /** @type {Seen} */
    let found;
    try {
      const response = await fetch("/api/spotify/status");
      const reply = response.ok ? await response.json().catch(() => null) : null;
      found = !response.ok ? { kind: "failed", why: `Couldn't check Spotify: ${await reasonOf(response)}.` } : isSignInStatus(reply) ? { kind: "read", status: reply } : { kind: "failed", why: "Couldn't check Spotify: the hub's answer wasn't what this page expects." };
    } catch {
      found = { kind: "failed", why: "Couldn't check Spotify: the hub couldn't be reached." };
    }
    if (mine === turn) seen = found;
    draw();
    return seen.kind === "read";
  }

  const shownButton = { focus: () => (manage.hidden ? start : manage).focus() };

  /**
   * @param {string} text
   */
  function say(text) {
    message.textContent = text;
    if (!sheet.open) sheets.open(sheet, shownButton);
    if (!sheet.open) elsewhere(text);
  }

  /**
   * @param {string} what
   */
  async function sayAfter(what) {
    await read();
    say(`${what} ${words()}`);
  }

  /**
   * @param {() => Promise<void>} work
   */
  function alone(work) {
    if (working) return current;
    working = true;
    draw();
    current = work().finally(() => {
      working = false;
      draw();
    });
    return current;
  }

  const stay = () => {
    if (!leaving) return;
    clearTimeout(leavingEnds);
    leaving = false;
    draw();
  };

  const post = (/** @type {string} */ path, /** @type {unknown} */ body = undefined) => fetch(`/api/spotify/${path}`, body === undefined ? { method: "POST" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);

  const begin = () => leaving || ending ? undefined : alone(async () => {
    const response = await post("sign-in");
    if (ending) return;
    if (response === null) return say("Couldn't reach the hub, so signing in didn't start. Try again in a moment.");
    if (!response.ok) return say(`Couldn't start signing in: ${await reasonOf(response)}.`);
    /** @type {{ url?: unknown } | null} */
    const started = await response.json().catch(() => null);
    if (typeof started?.url !== "string" || !started.url.startsWith(authorizeStart)) return say("The hub gave an address that isn't Spotify's, so it wasn't opened.");
    if (ending) return;
    leaving = true;
    leavingEnds = setTimeout(stay, leavingMostMs);
    window.location.assign(started.url);
  });

  /**
   * @param {string} search
   */
  async function finish(search) {
    if (ending) return;
    ending = true;
    draw();
    try {
      await current.catch(() => undefined);
      await alone(() => use(search));
    } finally {
      ending = false;
      draw();
    }
  }

  /**
   * @param {string} search
   */
  async function use(search) {
    const answer = answerIn(search);
    if (answer === null) return say("That address has no answer from Spotify in it.");
    say("Finishing the sign-in...");
    const response = await post("callback", answer);
    if (response === null || response.status === 401 || response.status === 403) {
      address.value = `${new URL("/spotify.html", window.location.origin)}${search}`;
      back.open = true;
      const why = response === null ? "Couldn't reach the hub to finish signing in" : `Couldn't finish signing in: ${await reasonOf(response)}`;
      return say(`${why}. The address is still in the box below: tap Finish signing in to try again.`);
    }
    if (!response.ok) return sayAfter(`Couldn't sign in: ${await reasonOf(response)}.`);
    back.open = false;
    changed();
    if (await read()) say("Signed in to Spotify.");
    else say("Signed in to Spotify, but the hub couldn't be asked again just now.");
    if (seen.kind === "read" && seen.status.signedIn) void showDip(dip, fetch);
  }

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) stay();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) stay();
  });
  start.addEventListener("click", begin);
  signIn.addEventListener("click", begin);
  again.addEventListener("click", begin);
  manage.addEventListener("click", () => {
    message.textContent = words();
    if (seen.kind === "read" && !seen.status.signedIn) back.open = true;
    sheets.open(sheet, shownButton);
    if (seen.kind === "read" && seen.status.signedIn) void showDip(dip, fetch);
  });
  signOut.addEventListener("click", () => alone(async () => {
    const response = await post("sign-out");
    if (response === null) return sayAfter("Couldn't reach the hub, so it may not have signed out.");
    if (!response.ok) return sayAfter(`Couldn't sign out: ${await reasonOf(response)}.`);
    changed();
    await read();
    say("Signed out of Spotify.");
  }));
  paste.addEventListener("submit", (event) => {
    event.preventDefault();
    if (ending) return;
    let search;
    try {
      search = new URL(address.value.trim()).search;
    } catch {
      return say("That isn't an address. Copy the whole address from the browser's address bar.");
    }
    address.value = "";
    void finish(search);
  });

  return { read, finish, signedOut: () => seen.kind === "read" && !seen.status.signedIn };
}
