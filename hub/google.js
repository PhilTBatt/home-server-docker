// @ts-check
import { openGaveUp } from "./open-retry.js";

/**
 * @typedef {object} AccountStatus
 * @property {"a" | "b"} id
 * @property {string | null} label
 * @property {boolean} signedIn
 * @property {string[]} scopes
 * @property {string[]} missing
 * @property {string | null} signedInAt
 * @property {string | null} problem
 */

/**
 * @typedef {object} GoogleStatus
 * @property {AccountStatus[]} accounts
 * @property {"a" | "b" | null} signingIn
 * @property {string} redirectUri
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

const message = byId("google-message");
const controls = byId("google-controls");
const accountList = byId("google-accounts");
const redirect = byId("google-redirect");
const startForm = /** @type {HTMLFormElement} */ (byId("google-start"));
const accountChoice = /** @type {HTMLSelectElement} */ (byId("google-account"));
const labelInput = /** @type {HTMLInputElement} */ (byId("google-label"));
const pasteForm = /** @type {HTMLFormElement} */ (byId("google-paste"));
const addressInput = /** @type {HTMLInputElement} */ (byId("google-address"));

/**
 * @param {Response} response
 * @returns {Promise<string>}
 */
async function reasonOf(response) {
  if (response.status === 401) return "you're not logged in to the hub: log in on the hub page first, then come back";
  if (response.status === 404) return "Google sign-in is switched off (GOOGLE_CALENDAR, GMAIL or LIBRARY_YOUTUBE_SUBS in api/.env)";
  /** @type {{ error?: string, message?: string } | null} */
  const body = await response.json().catch(() => null);
  return body?.error ?? body?.message ?? `the API replied ${response.status}`;
}

const seesHeaders = "https://www.googleapis.com/auth/gmail.metadata";
const readsAndSends = "https://www.googleapis.com/auth/gmail.modify";
const olderReads = "https://www.googleapis.com/auth/gmail.readonly";
const youtube = "https://www.googleapis.com/auth/youtube.readonly";

/**
 * @param {AccountStatus} account
 * @returns {string}
 */
export function accountLine(account) {
  const name = account.label ?? (account.id === "a" ? "First account" : "Second account");
  if (!account.signedIn) return `${name}: not signed in${account.problem === null ? "" : `. ${account.problem}`}`;
  const since = account.signedInAt === null ? "" : ` since ${new Date(account.signedInAt).toLocaleDateString()}`;
  const without = account.missing.filter((scope) => scope !== readsAndSends);
  const noGmail = without.includes(seesHeaders);
  const wideGmail = account.scopes.includes(olderReads);
  const noYoutube = without.includes(youtube);
  const missing = without.length === 0 ? "" : noGmail && wideGmail ? ", but with the older, wider Gmail permission: sign out, then sign in again and tick every box" : noGmail && without.length === 1 ? ", but without Gmail: sign out, then sign in again and tick every box" : noYoutube && without.length === 1 ? ", but without YouTube: sign out, then sign in again and tick every box" : `, but without ${without.length === 1 ? "one permission" : `${without.length} permissions`} the hub asks for: sign out, then sign in again and tick every box`;
  return `${name}: signed in${since}${missing}`;
}

/**
 * @param {AccountStatus} account
 * @returns {string}
 */
export function gmailLine(account) {
  if (!account.signedIn) return "";
  const narrow = account.scopes.includes(seesHeaders);
  const wide = account.scopes.includes(readsAndSends);
  const more = "read, archive and send, but never delete for good";
  const steps = `press Sign out here, choose ${account.id === "a" ? "First account" : "Second account"} below, press Sign in with Google and tick every box`;
  if (wide && !narrow) return `Gmail: this lets the hub ${more}.`;
  if (!wide && !account.missing.includes(readsAndSends)) return narrow ? "Gmail: this lets the hub see who wrote and the subject, nothing more." : "";
  return `Gmail: ${narrow ? "this only lets the hub see who wrote and the subject" : "nothing the hub can use yet"}. To let it ${more}, ${steps}.`;
}

/**
 * @param {AccountStatus} account
 * @returns {HTMLLIElement}
 */
function accountItem(account) {
  const item = document.createElement("li");
  const words = document.createElement("div");
  const line = document.createElement("span");
  line.textContent = accountLine(account);
  words.append(line);
  const gmail = gmailLine(account);
  if (gmail !== "") {
    const note = document.createElement("p");
    note.className = "small";
    note.textContent = gmail;
    words.append(note);
  }
  item.append(words);
  if (account.signedIn) {
    const out = document.createElement("button");
    out.type = "button";
    out.textContent = "Sign out";
    out.addEventListener("click", async () => {
      out.disabled = true;
      const response = await fetch("/api/google/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: account.id }) });
      if (response.ok) {
        /** @type {{ revoked: boolean }} */
        const done = await response.json();
        await loadStatus();
        message.textContent = done.revoked ? "Signed out, and Google took back the hub's access." : "Signed out here. Google didn't confirm, so also remove the hub under Third-party apps in your Google account.";
      } else {
        message.textContent = `Couldn't sign out: ${await reasonOf(response)}.`;
        out.disabled = false;
      }
    });
    item.append(out);
  }
  return item;
}

function unreached() {
  message.textContent = openGaveUp;
}

async function loadStatus() {
  const response = await fetch("/api/google/accounts");
  if (!response.ok) {
    message.textContent = `Couldn't check the Google sign-in: ${await reasonOf(response)}.`;
    controls.hidden = true;
    return;
  }
  /** @type {GoogleStatus} */
  const status = await response.json();
  const count = status.accounts.filter((one) => one.signedIn).length;
  message.textContent = count === 0 ? "No Google account is signed in." : `${count === 1 ? "One Google account is" : "Both Google accounts are"} signed in.`;
  accountList.replaceChildren(...status.accounts.map(accountItem));
  redirect.textContent = status.redirectUri;
  controls.hidden = false;
}

startForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = /** @type {HTMLButtonElement} */ (startForm.querySelector("button"));
  button.disabled = true;
  const response = await fetch("/api/google/sign-in", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: accountChoice.value, label: labelInput.value.trim() }) });
  if (response.ok) {
    /** @type {{ url: string }} */
    const started = await response.json();
    if (started.url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")) {
      window.location.assign(started.url);
      return;
    }
    message.textContent = "The hub gave an address that isn't Google's, so it wasn't opened.";
  } else {
    message.textContent = `Couldn't start signing in: ${await reasonOf(response)}.`;
  }
  button.disabled = false;
});

pasteForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  /** @type {URL} */
  let pasted;
  try {
    pasted = new URL(addressInput.value.trim());
  } catch {
    message.textContent = "That isn't an address. Copy the whole address from the browser's address bar.";
    return;
  }
  addressInput.value = "";
  const state = pasted.searchParams.get("state");
  const code = pasted.searchParams.get("code");
  const error = pasted.searchParams.get("error");
  if (state === null || (code === null && error === null)) {
    message.textContent = "That address has no answer from Google in it.";
    return;
  }
  message.textContent = "Finishing the sign-in...";
  /** @type {Record<string, string>} */
  const body = { state };
  if (code !== null) body.code = code;
  if (error !== null) body.error = error;
  const response = await fetch("/api/google/callback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (response.ok) {
    await loadStatus();
    message.textContent = `Signed in. ${message.textContent}`;
  } else {
    message.textContent = `Couldn't sign in: ${await reasonOf(response)}.`;
  }
});

void loadStatus().catch(unreached);
