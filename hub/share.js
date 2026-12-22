// @ts-check
import { sharedError, sharedFrom, sharedPreview, showSharedOnWall } from "./shared-card.js";
import { fileSizeWords, keptWords, sharedFileState, sharedFromWords, sharedOtherWords, sharedRefusedWords, takeSharedFile, sendSharedFile, forgetSharedFile } from "./share-file.js";

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

const message = byId("share-message");
const form = byId("share-form");
const print = /** @type {HTMLInputElement} */ (byId("share-print"));
const keepButton = /** @type {HTMLButtonElement} */ (byId("share-keep"));
const wallButton = /** @type {HTMLButtonElement} */ (byId("share-wall"));

const fileState = sharedFileState(window.location.search);
const asked = sharedFrom(window.location.search);
window.history.replaceState(null, "", window.location.pathname);
const preview = asked === null ? null : sharedPreview(asked);

/**
 * @param {boolean} onWall
 */
async function send(onWall) {
  if (preview === null) return;
  keepButton.disabled = true;
  wallButton.disabled = true;
  message.textContent = "Sending it to the hub...";
  try {
    const response = await fetch("/api/shared", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: preview.title, text: preview.text, url: preview.url, print: print.checked }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      message.textContent = `Couldn't keep it: ${sharedError(reply, response.status)}.`;
      keepButton.disabled = false;
      wallButton.disabled = false;
      return;
    }
    form.hidden = true;
    message.textContent = onWall ? `Kept. ${await showSharedOnWall()}` : "Kept. It's on the hub page under Shared things.";
  } catch {
    message.textContent = "Couldn't reach the hub. It wasn't kept: share it again when you're back on the home network or Tailscale.";
    keepButton.disabled = false;
    wallButton.disabled = false;
  }
}

async function startFile() {
  if (fileState !== "file") {
    message.textContent = fileState === "big" ? "That file is over 100 MB, which is more than the hub takes for one model." : fileState === "other" ? sharedOtherWords : fileState === "refused" ? sharedRefusedWords : "The file didn't reach Home Hub. Share it again.";
    return;
  }
  const taken = await takeSharedFile(caches);
  if (taken === null) {
    message.textContent = "The file didn't reach Home Hub. Share it again.";
    return;
  }
  if (taken.kind === null) {
    await forgetSharedFile(caches);
    message.textContent = sharedOtherWords;
    return;
  }
  const box = byId("share-file");
  const keep = /** @type {HTMLButtonElement} */ (byId("share-file-keep"));
  byId("share-file-name").textContent = taken.name;
  byId("share-file-about").textContent = `${taken.kind === "stl" ? "An STL model" : "A 3MF model"}, ${fileSizeWords(taken.blob.size)}`;
  byId("share-file-from").textContent = sharedFromWords;
  message.textContent = "Keep this model on the hub?";
  box.hidden = false;
  keep.addEventListener("click", async () => {
    keep.disabled = true;
    message.textContent = "Sending it to the hub...";
    const sent = await sendSharedFile(taken, fetch);
    if (!sent.ok) {
      message.textContent = sent.status === 401 ? "Log in to Home Hub first, then share it again." : `Couldn't keep it: ${sent.words}.`;
      keep.disabled = false;
      return;
    }
    await forgetSharedFile(caches);
    box.hidden = true;
    byId("share-file-done").hidden = false;
    message.textContent = keptWords(sent.title, sent.printer);
  });
}

async function start() {
  if (fileState !== null) return startFile();
  if (preview === null || (preview.title === "" && preview.text === "" && preview.url === "")) {
    message.textContent = "Nothing was shared. In another app, tap Share and pick Home Hub.";
    return;
  }
  const response = await fetch("/api/system/features");
  if (response.status === 401) {
    message.textContent = "Log in to Home Hub first, then share it again.";
    return;
  }
  /** @type {{ shared?: boolean } | null} */
  const features = response.ok ? await response.json().catch(() => null) : null;
  if (features?.shared !== true) {
    message.textContent = "Sharing to the hub is switched off (SHARED in api/.env), so nothing was kept.";
    return;
  }
  byId("share-title").textContent = preview.title;
  byId("share-title").hidden = preview.title === "";
  byId("share-text").textContent = preview.text;
  byId("share-text").hidden = preview.text === "";
  byId("share-site").textContent = preview.host === "" ? "" : `From ${preview.host}`;
  byId("share-site").hidden = preview.host === "";
  message.textContent = "Keep this on the hub?";
  form.hidden = false;
}

keepButton.addEventListener("click", () => void send(false));
wallButton.addEventListener("click", () => void send(true));
void start().catch(() => {
  message.textContent = "Couldn't reach the hub. It wasn't kept: share it again when you're back on the home network or Tailscale.";
});
