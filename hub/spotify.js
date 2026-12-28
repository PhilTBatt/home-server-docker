// @ts-check
import { endAsks } from "./ask-ends.js";
import { openGaveUp } from "./open-retry.js";
import { showDip } from "./spotify-dip.js";

/**
 * @typedef {object} SignInStatus
 * @property {boolean} signedIn
 * @property {string[] | null} scopes
 * @property {string | null} signedInAt
 * @property {string | null} refreshedAt
 * @property {boolean} signingIn
 * @property {string | null} problem
 */

/**
 * @typedef {object} ApiError
 * @property {string} [error]
 * @property {string} [message]
 */

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`No element with id "${id}"`);
  }
  return element;
}

endAsks(globalThis);
const message = byId("spotify-message");
const controls = byId("spotify-controls");
const signInButton = /** @type {HTMLButtonElement} */ (byId("spotify-sign-in"));
const signOutButton = /** @type {HTMLButtonElement} */ (byId("spotify-sign-out"));
const switchLink = byId("spotify-switch");
const pasteForm = /** @type {HTMLFormElement} */ (byId("spotify-paste"));
const addressInput = /** @type {HTMLInputElement} */ (byId("spotify-address"));
const dipLine = byId("spotify-dip");
const offSays = "Spotify is switched off. The Switches page has its switch, and says how to turn it on.";

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function reasonOf(response) {
  if (response.status === 401) return "you're not logged in to the hub: log in on the hub page first, then come back";
  if (response.status === 404) return "Spotify is switched off, and the Switches page says how to turn it on";
  /** @type {ApiError | null} */
  const body = await response.json().catch(() => null);
  return body?.error ?? body?.message ?? `the API replied ${response.status}`;
}

/**
 * @param {SignInStatus} status
 * @returns {string}
 */
function statusText(status) {
  if (status.problem !== null) return status.problem;
  if (!status.signedIn) return "Not signed in to Spotify.";
  const since = status.signedInAt === null ? "" : ` since ${new Date(status.signedInAt).toLocaleString()}`;
  return `Signed in to Spotify${since}, with ${status.scopes?.length ?? 0} permissions.`;
}

/**
 * @param {string} text
 */
function say(text) {
  message.textContent = text;
  message.scrollIntoView({ block: "nearest" });
}

function unreached() {
  message.textContent = openGaveUp;
}

/**
 * @param {boolean} signedIn
 */
function showControls(signedIn) {
  controls.hidden = false;
  signOutButton.hidden = !signedIn;
  if (!signedIn) dipLine.hidden = true;
}

async function loadStatus() {
  const features = await fetch("/api/system/features");
  if (!features.ok) {
    message.textContent = `Couldn't check Spotify: ${await reasonOf(features)}.`;
    controls.hidden = true;
    return;
  }
  /** @type {{ spotify?: boolean } | null} */
  const on = await features.json().catch(() => null);
  switchLink.hidden = on?.spotify === true;
  if (on?.spotify !== true) {
    message.textContent = offSays;
    controls.hidden = true;
    return;
  }
  const response = await fetch("/api/spotify/status");
  if (!response.ok) {
    message.textContent = `Couldn't check Spotify: ${await reasonOf(response)}.`;
    showControls(false);
    controls.hidden = response.status === 401 || response.status === 404;
    return;
  }
  /** @type {SignInStatus} */
  const status = await response.json();
  message.textContent = statusText(status);
  showControls(status.signedIn);
  if (status.signedIn) void showDip(dipLine, fetch);
}

/**
 * @param {string} what
 */
async function afterFailing(what) {
  await loadStatus().catch(unreached);
  say(`${what} ${message.textContent}`);
}

/**
 * @param {URL} address
 */
async function finish(address) {
  const state = address.searchParams.get("state");
  const code = address.searchParams.get("code");
  const error = address.searchParams.get("error");
  if (state === null || (code === null && error === null)) {
    say("That address has no answer from Spotify in it.");
    return;
  }
  say("Finishing the sign-in...");
  /** @type {Record<string, string>} */
  const body = { state };
  if (code !== null) body.code = code;
  if (error !== null) body.error = error;
  const response = await fetch("/api/spotify/callback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (response === null) {
    addressInput.value = address.href;
    controls.hidden = false;
    say("Couldn't reach the hub to finish signing in. The address is still in the box below: press Finish signing in to try again.");
    return;
  }
  if (!response.ok) return afterFailing(`Couldn't sign in: ${await reasonOf(response)}.`);
  await loadStatus().catch(unreached);
  say(`Signed in. ${message.textContent}`);
}

signInButton.addEventListener("click", async () => {
  signInButton.disabled = true;
  const response = await fetch("/api/spotify/sign-in", { method: "POST" }).catch(() => null);
  if (response === null) {
    say("Couldn't reach the hub, so signing in didn't start. Try again in a moment.");
  } else if (response.ok) {
    /** @type {{ url: string }} */
    const started = await response.json();
    if (started.url.startsWith("https://accounts.spotify.com/authorize?")) {
      window.location.assign(started.url);
      return;
    }
    say("The hub gave an address that isn't Spotify's, so it wasn't opened.");
  } else {
    say(`Couldn't start signing in: ${await reasonOf(response)}.`);
  }
  signInButton.disabled = false;
});

pasteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  let pasted;
  try {
    pasted = new URL(addressInput.value.trim());
  } catch {
    say("That isn't an address. Copy the whole address from the browser's address bar.");
    return;
  }
  addressInput.value = "";
  await finish(pasted);
});

signOutButton.addEventListener("click", async () => {
  signOutButton.disabled = true;
  const response = await fetch("/api/spotify/sign-out", { method: "POST" }).catch(() => null);
  if (response === null) say("Couldn't reach the hub. Reload the page to see whether it signed out.");
  else if (!response.ok) await afterFailing(`Couldn't sign out: ${await reasonOf(response)}.`);
  else {
    await loadStatus().catch(unreached);
    say("Signed out of Spotify.");
  }
  signOutButton.disabled = false;
});

const answer = new URLSearchParams(window.location.search);
if (answer.has("state")) {
  const address = new URL(`${window.location.pathname}${window.location.search}`, window.location.origin);
  window.history.replaceState(null, "", window.location.pathname);
  void finish(address).catch(unreached);
} else {
  void loadStatus().catch(unreached);
}
