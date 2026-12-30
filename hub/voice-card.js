// @ts-check
import { addFrom, clipAddress, failedWords, gettingWords, hearFrom, isVoicePage, keptOrder, lookingWords, newVoicesWords, noVoicesWords, onSlider, sliderWords, troubleSays, usedWords, useOf, voiceTile, voiceView } from "./voice-view.js";

/** @typedef {import("./voice-view.js").VoicePage} VoicePage */
/** @typedef {import("./voice-view.js").Voice} Voice */

export const voiceWaitMs = 20_000;
export const lookAgainMs = 1_000;
export const mostLooks = 20;
const oddWords = "The hub's answer wasn't what this page expects. Reload it.";
const awayWords = "Couldn't reach the hub. Check you're on the home Wi-Fi or Tailscale, then try again.";

/**
 * @param {(id: string) => HTMLElement} byId
 * @param {() => void} changed
 */
export function createVoiceCard(byId, changed) {
  const section = byId("voice-card");
  const line = byId("voice-line");
  const online = byId("voice-online");
  const used = byId("voice-used");
  const looking = byId("voice-looking");
  const trouble = byId("voice-trouble");
  const steadiness = byId("voice-steadiness");
  const slider = /** @type {HTMLInputElement} */ (byId("voice-steady"));
  const list = byId("voice-list");
  const none = byId("voice-none");
  const words = byId("voice-words");
  const wordList = byId("voice-word-list");
  const form = /** @type {HTMLFormElement} */ (byId("voice-word-form"));
  const word = /** @type {HTMLInputElement} */ (byId("voice-word"));
  const said = /** @type {HTMLInputElement} */ (byId("voice-word-sounds"));
  const hear = /** @type {HTMLButtonElement} */ (byId("voice-word-hear"));
  const wordSaid = byId("voice-word-said");
  const sound = /** @type {HTMLAudioElement} */ (byId("voice-sound"));
  /** @type {VoicePage | null} */
  let page = null;
  let waiting = false;
  let following = false;
  let pressing = false;
  let sliderSet = false;
  let acts = 0;
  /** @type {HTMLElement | null} */
  let touched = null;
  /** @type {string[]} */
  let order = [];
  /** @type {Map<string, HTMLElement>} */
  const voiceRows = new Map();
  /** @type {Map<string, HTMLElement>} */
  const wordRows = new Map();

  /**
   * @param {string} tag
   * @param {string} className
   * @param {string} text
   * @returns {HTMLElement}
   */
  function made(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  /**
   * @param {string} text
   * @param {string} about
   * @param {(button: HTMLButtonElement) => void} pressed
   * @returns {HTMLButtonElement}
   */
  function button(text, about, pressed) {
    const element = /** @type {HTMLButtonElement} */ (made("button", "", text));
    element.type = "button";
    element.setAttribute("aria-label", `${text}: ${about}`);
    element.disabled = waiting;
    element.addEventListener("click", () => pressed(element));
    return element;
  }

  function saidLine() {
    const element = made("p", "voice-said small", "");
    element.setAttribute("role", "status");
    return element;
  }

  /** @param {boolean} now */
  function wait(now) {
    waiting = now;
    for (const one of /** @type {NodeListOf<HTMLButtonElement>} */ (section.querySelectorAll("button"))) one.disabled = now;
    slider.disabled = now;
  }

  /**
   * @param {string} path
   * @param {unknown} body
   * @param {HTMLElement} says
   * @param {(reply: unknown) => Promise<string> | string} then
   */
  async function ask(path, body, says, then) {
    if (waiting) return;
    acts += 1;
    sound.pause();
    says.textContent = gettingWords;
    wait(true);
    let after = awayWords;
    try {
      const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(voiceWaitMs) });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      after = response.ok ? await then(reply) : failedWords(reply, response.status);
    } catch {
      after = awayWords;
    }
    says.textContent = after;
    acts += 1;
    wait(false);
    if (then === play) setTimeout(() => void load(), lookAgainMs);
  }

  /**
   * @param {unknown} reply
   * @returns {Promise<string>}
   */
  async function play(reply) {
    const address = clipAddress(reply);
    if (address === null) return "The hub's answer wasn't a sound. Try again.";
    sound.src = address;
    try {
      await sound.play();
      return "";
    } catch {
      return "The phone wouldn't play it. Press it once more.";
    }
  }

  /**
   * @param {unknown} reply
   * @returns {boolean}
   */
  function take(reply) {
    if (!isVoicePage(reply)) return false;
    page = reply;
    draw();
    return true;
  }

  /**
   * @param {Voice} voice
   * @param {"in use" | "moved" | "other"} use
   */
  function voiceRow(voice, use) {
    const item = made("li", "settings-row is-set", "");
    const says = saidLine();
    const asked = () => ({ voice: voice.id, steady: Number(slider.value) });
    const buttons = made("div", "voice-buttons", "");
    const playing = button("Play", voice.name, () => void ask("/api/voice/play", asked(), says, play));
    playing.dataset.voice = voice.id;
    buttons.append(playing);
    if (use === "in use") buttons.append(made("span", "pill", "In use"));
    else
      buttons.append(
        button("Use this one", voice.name, () =>
          void ask("/api/voice/use", asked(), says, (reply) => {
            if (!take(reply)) return oddWords;
            setTimeout(() => [...list.querySelectorAll("button")].find((one) => one.dataset.voice === voice.id)?.focus(), 0);
            return "";
          }),
        ),
      );
    item.append(made("p", "settings-name", voice.name));
    if (voice.about !== null) item.append(made("p", "settings-where small", voice.about));
    if (use === "moved") item.append(made("p", "settings-where small", "In use now, with the slider somewhere else. Use this one keeps it where it is."));
    item.append(buttons, says);
    return item;
  }

  /** @param {import("./voice-view.js").SaidWord} one */
  function wordRow(one) {
    const item = made("li", "settings-row is-set", "");
    const says = saidLine();
    const buttons = made("div", "voice-buttons", "");
    buttons.append(
      button("Hear it", one.word, () => void ask("/api/voice/words/play", { word: one.word }, says, play)),
      button("Remove", one.word, () => void ask("/api/voice/words/remove", { word: one.word }, says, (reply) => (take(reply) ? "" : oddWords))),
    );
    item.append(made("p", "settings-name", `${one.word}, said ${one.said}`), buttons, says);
    return item;
  }

  /**
   * @param {HTMLElement} into
   * @param {Map<string, HTMLElement>} kept
   * @param {{ key: string, make: () => HTMLElement }[]} wanted
   */
  function fill(into, kept, wanted) {
    const rows = wanted.map(({ key, make }) => {
      const row = kept.get(key) ?? make();
      kept.set(key, row);
      return row;
    });
    for (const [key, row] of kept) if (!rows.includes(row)) kept.delete(key);
    for (const one of [...into.children]) if (!rows.includes(/** @type {HTMLElement} */ (one))) one.remove();
    rows.forEach((row, at) => {
      const there = into.children[at];
      if (there === undefined) into.append(row);
      else if (there !== row) there.before(row);
    });
  }

  function drawVoices() {
    const known = page === null ? null : voiceView(page).online;
    const voices = known === null ? [] : keptOrder(order, known.voices);
    if (known !== null) order = voices.map((one) => one.id);
    fill(list, voiceRows, voices.map((voice) => {
      const use = useOf(voice.id, known?.pick ?? null, Number(slider.value));
      return { key: JSON.stringify([voice.id, voice.name, voice.about, use]), make: () => voiceRow(voice, use) };
    }));
    slider.setAttribute("aria-valuetext", sliderWords(Number(slider.value)));
  }

  let told = "";

  function draw() {
    if (page === null) return;
    const view = voiceView(page);
    const known = view.online;
    line.textContent = view.line;
    line.hidden = view.line === "";
    online.hidden = known === null;
    if (known !== null) {
      if (!sliderSet && known.pick !== null) slider.value = String(onSlider(known.pick.steady));
      sliderSet ||= known.pick !== null;
      used.textContent = usedWords(known.usage);
      trouble.textContent = troubleSays(known);
      trouble.hidden = trouble.textContent === "";
      none.textContent = noVoicesWords(known.voices, page.looking);
      none.hidden = none.textContent === "";
      steadiness.hidden = known.voices === null || known.voices.length === 0;
    }
    drawVoices();
    words.hidden = view.words === null;
    fill(wordList, wordRows, (view.words ?? []).map((one) => ({ key: JSON.stringify([one.word, one.said]), make: () => wordRow(one) })));
    section.hidden = false;
    const now = JSON.stringify(voiceTile(page));
    if (now === told) return;
    told = now;
    changed();
  }

  /** @returns {Promise<VoicePage | null>} */
  async function read() {
    try {
      const response = await fetch("/api/voice", { signal: AbortSignal.timeout(voiceWaitMs) });
      /** @type {unknown} */
      const reply = await response.json();
      return isVoicePage(reply) ? reply : null;
    } catch {
      return null;
    }
  }

  /** @param {VoicePage} reply */
  function drawStill(reply) {
    const before = touched !== null && touched.isConnected ? touched.getBoundingClientRect().top : -1;
    const held = before >= 0 && before <= window.innerHeight ? touched : null;
    page = reply;
    draw();
    const moved = held === null || !held.isConnected ? 0 : held.getBoundingClientRect().top - before;
    if (moved !== 0) window.scrollTo(0, window.scrollY + moved);
  }

  async function follow() {
    if (following) return;
    following = true;
    const had = [...order];
    looking.textContent = lookingWords;
    for (let turn = 0; turn < mostLooks; turn++) {
      await new Promise((resolve) => setTimeout(resolve, lookAgainMs));
      const before = acts;
      const reply = await read();
      if (reply === null || acts !== before || pressing) continue;
      drawStill(reply);
      if (!reply.looking) break;
    }
    looking.textContent = had.length === 0 ? "" : newVoicesWords(order.filter((id) => !had.includes(id)).length);
    following = false;
  }

  async function load() {
    const before = acts;
    const reply = await read();
    if (reply === null) return;
    if (acts === before && !pressing) drawStill(reply);
    if (reply.looking) await follow();
  }

  section.addEventListener("pointerdown", (event) => {
    pressing = true;
    touched = /** @type {HTMLElement} */ (event.target);
  });
  for (const name of ["pointerup", "pointercancel"]) document.addEventListener(name, () => (pressing = false));
  section.addEventListener("focusin", (event) => (touched = /** @type {HTMLElement} */ (event.target)));
  document.addEventListener("visibilitychange", () => {
    pressing = false;
    if (document.hidden) return;
    if (!waiting) for (const one of section.querySelectorAll(".voice-said")) one.textContent = "";
    void load();
  });
  slider.addEventListener("input", () => {
    sliderSet = true;
    drawVoices();
  });
  hear.addEventListener("click", () => {
    const asked = hearFrom(word.value, said.value);
    if ("why" in asked) wordSaid.textContent = asked.why;
    else void ask("/api/voice/words/play", asked.ask, wordSaid, play);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const asked = addFrom(word.value, said.value);
    if ("why" in asked) {
      wordSaid.textContent = asked.why;
      return;
    }
    void ask("/api/voice/words", asked.ask, wordSaid, (reply) => {
      if (!take(reply)) return oddWords;
      form.reset();
      return `Added. He says ${asked.ask.word} that way from now on.`;
    });
  });
  section.remove();

  return {
    section,
    there: () => page !== null,
    tile: () => voiceTile(page),
    load,
  };
}
