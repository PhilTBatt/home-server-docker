// @ts-check
import { groups, tries } from "./tries.js";

/**
 * @typedef {"tv" | "phone"} Which
 * @typedef {typeof tries[number]} Try
 * @typedef {{ tv: string, phone: string, putOnWall: (pageId: string) => unknown, askJarvis?: (words: string) => unknown }} Frames
 */

const sizes = { tv: { width: 1920, height: 1080 }, phone: { width: 390, height: 844 } };
const names = { tv: "The TV", phone: "The phone" };
const narrowPx = 720;
const barPx = 56;
const startLine = "Both screens work, and they talk to each other. Click anything, or try one of these.";
const startLineNarrow = "Everything works, so tap anything, or try one of the ideas below.";
const waitLine = "Pick one of these now and it opens as soon as the hub has started.";
const icons = { tv: "M2.5 4h15v9.5h-15zM7 16.5h6", phone: "M6 2.5h8v15H6zM9 15h2" };

/** @param {string} id @returns {any} */
const part = (id) => document.getElementById(`sh-${id}`);

/**
 * @param {string} tag
 * @param {string} [text]
 * @param {string} [name]
 * @returns {any}
 */
function made(tag, text = "", name = "") {
  const element = document.createElement(tag);
  element.textContent = text;
  if (name !== "") element.className = name;
  if (tag === "button") element.setAttribute("type", "button");
  return element;
}

/** @param {Which} which */
function icon(which) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", which === "tv" ? "on the TV" : "on the phone");
  path.setAttribute("d", icons[which]);
  svg.append(path);
  return svg;
}

/**
 * @param {string} path
 * @param {string} phone
 * @returns {string}
 */
export function addressOf(path, phone) {
  return path.startsWith("/#") ? `${phone.split("#")[0]}${path.slice(1)}` : path;
}

/**
 * @param {number} width
 * @param {number} height
 * @param {number} top
 * @returns {{ tv: { width: number, height: number }, phone: { width: number, height: number }, wide: number }}
 */
export function roomFor(width, height, top) {
  const gap = 32;
  const edge = width <= 1100 ? 24 : 32;
  const space = width - 2 * edge - gap;
  const tvFrame = 16;
  const phoneFrame = 18;
  const under = width > 1240 ? 246 : 0;
  const most = width > 1240 ? Math.min(960, Math.max(620, height - top - 20)) : Math.min(844, height - top);
  const aspect = sizes.phone.width / sizes.phone.height;
  const ratio = sizes.tv.width / sizes.tv.height;
  const tall = under === 0 ? Math.min(most, Math.max(440, (space - tvFrame - phoneFrame) / (ratio * 0.62 + aspect))) : most;
  const phoneHigh = tall - phoneFrame;
  const phoneWide = phoneHigh * aspect;
  const tvWide = Math.min(space - phoneWide - phoneFrame - tvFrame, under === 0 ? Infinity : (tall - under - tvFrame) * ratio);
  return { tv: { width: tvWide, height: tvWide / ratio }, phone: { width: phoneWide, height: phoneHigh }, wide: tvWide + tvFrame + gap + phoneWide + phoneFrame };
}

/** @param {{ onRestart?: () => unknown }} [given] */
export function createShell({ onRestart } = {}) {
  const stage = part("stage");
  const line = part("line");
  const status = part("status");
  const ask = part("ask");
  const words = part("ask-words");
  const back = part("back");
  const around = [part("top"), part("bar"), part("tries"), part("real")];
  /** @type {{ tv: any, phone: any }} */
  const boxes = { tv: part("tv"), phone: part("phone") };
  /** @type {{ tv: any, phone: any }} */
  const glass = { tv: part("tv-glass"), phone: part("phone-glass") };
  /** @type {{ tv: HTMLIFrameElement | null, phone: HTMLIFrameElement | null }} */
  const live = { tv: null, phone: null };
  /** @type {{ frames: Frames | null, picked: Try | null, big: Which | null, from: HTMLElement | null, turn: number, narrow: boolean | null }} */
  const now = { frames: null, picked: null, big: null, from: null, turn: 0, narrow: null };
  const buttons = new Map();

  const narrow = () => window.innerWidth < narrowPx;
  const say = (/** @type {string} */ text) => {
    line.textContent = text;
    part("big-line").textContent = now.big === "tv" && narrow() && window.innerHeight > window.innerWidth ? "Turn your phone sideways" : now.picked === null ? names[now.big ?? "tv"] : text;
  };
  const usual = () => {
    if (now.picked !== null || stage.dataset.state === "failed") return;
    say(stage.dataset.state === "starting" ? waitLine : narrow() ? startLineNarrow : startLine);
  };

  for (const group of groups) {
    const box = made("div", "", "sh-group");
    box.style.setProperty("--own", group.tone);
    box.append(made("h3", group.name));
    for (const one of group.tries) {
      const button = made("button");
      button.setAttribute("aria-pressed", "false");
      button.append(made("span", one.title), icon(one.frame));
      button.addEventListener("click", () => void pick(one.id));
      buttons.set(one.id, button);
      box.append(button);
    }
    part("tries").append(box);
  }

  /** @param {Which} which @param {number} width @param {number} height @param {{ real?: boolean, turned?: boolean }} [how] */
  function fit(which, width, height, { real = false, turned = false } = {}) {
    const wide = Math.floor(width);
    const high = Math.floor(height);
    glass[which].style.width = `${wide}px`;
    glass[which].style.height = `${high}px`;
    const frame = live[which];
    if (frame === null) return;
    const size = real ? { width: wide, height: high } : sizes[which];
    const scale = turned ? Math.min(wide / size.height, high / size.width) : Math.max(wide / size.width, high / size.height);
    frame.style.width = `${size.width}px`;
    frame.style.height = `${size.height}px`;
    frame.style.transform = turned ? `translateX(${size.height * scale}px) rotate(90deg) scale(${scale})` : real ? "none" : `scale(${scale})`;
  }

  function layOut() {
    const width = document.documentElement.clientWidth;
    const height = window.innerHeight;
    const small = narrow();
    if (now.narrow !== small) {
      now.narrow = small;
      glass[small ? /** @type {Which} */ (stage.dataset.shown) : "tv"].append(status);
      usual();
    }
    if (small) {
      const inside = width - 34;
      fit("tv", inside, (inside * 9) / 16);
      fit("phone", inside, Math.max(400, Math.min(640, height * 0.58)), { real: true });
      document.documentElement.style.removeProperty("--wide");
    } else {
      const room = roomFor(width, height, part("top").offsetHeight);
      fit("tv", room.tv.width, room.tv.height);
      fit("phone", room.phone.width, room.phone.height);
      document.documentElement.style.setProperty("--wide", `${Math.round(room.wide)}px`);
      const spread = width > 1240 ? room.tv.width + 16 : room.wide;
      part("bar").style.width = `${Math.round(spread)}px`;
      part("tries").style.width = `${Math.round(spread)}px`;
    }
    if (small) for (const one of ["bar", "tries"]) part(one).style.width = "";
    if (now.big === null) return;
    const high = height - barPx;
    if (now.big === "phone" && small) return fit("phone", width, high, { real: true });
    if (now.big === "tv" && small && high > width) {
      const scale = Math.min(width / sizes.tv.height, high / sizes.tv.width);
      return fit("tv", sizes.tv.height * scale, sizes.tv.width * scale, { turned: true });
    }
    const size = sizes[now.big];
    const scale = Math.min(width / size.width, high / size.height);
    fit(now.big, size.width * scale, size.height * scale);
  }

  /** @param {Which} which */
  function show(which) {
    stage.dataset.shown = which;
    part("show-tv").setAttribute("aria-pressed", String(which === "tv"));
    part("show-phone").setAttribute("aria-pressed", String(which === "phone"));
    if (narrow()) glass[which].append(status);
  }

  /** @param {Which} which */
  function grow(which) {
    if (live[which] === null) return;
    now.big = which;
    now.from = /** @type {HTMLElement | null} */ (document.activeElement);
    boxes[which].classList.add("is-big");
    document.documentElement.classList.add("sh-held");
    for (const one of [...around, boxes[which === "tv" ? "phone" : "tv"]]) one.inert = true;
    say(line.textContent);
    back.setAttribute("aria-label", `Close the big ${which === "tv" ? "TV" : "phone"}`);
    part("big").hidden = false;
    layOut();
    back.focus();
  }

  function shrink() {
    if (now.big === null) return;
    boxes[now.big].classList.remove("is-big");
    document.documentElement.classList.remove("sh-held");
    for (const one of [...around, boxes.tv, boxes.phone]) one.inert = false;
    part("big").hidden = true;
    now.big = null;
    layOut();
    now.from?.focus();
  }

  /** @param {Try | null} one */
  function mark(one) {
    now.picked = one;
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === one?.id));
    stage.dataset.picked = one?.frame ?? "";
    if (one === null) document.documentElement.style.removeProperty("--tone");
    else document.documentElement.style.setProperty("--tone", one.tone);
    ask.hidden = one?.ask === undefined || now.frames?.askJarvis === undefined;
    offer(one?.ask ?? []);
  }

  /** @param {readonly string[]} ideas */
  function offer(ideas) {
    part("ask-ideas").replaceChildren(...ideas.map((idea) => {
      const button = made("button", idea);
      button.addEventListener("click", () => void askHim(idea));
      return button;
    }));
  }

  /** @param {Which} which @param {string} address */
  function go(which, address) {
    const frame = live[which];
    if (frame === null) return;
    const to = new URL(address, location.href);
    try {
      const at = frame.contentWindow?.location;
      if (which === "tv" && at?.pathname === to.pathname) return;
      if (at !== undefined && at.href !== "about:blank") return at.assign(to.href);
    } catch {
      frame.src = to.href;
      return;
    }
    frame.src = to.href;
  }

  /** @param {string} id */
  async function pick(id) {
    const one = tries.find((each) => each.id === id);
    if (one === undefined || stage.dataset.state === "failed") return;
    const turn = ++now.turn;
    mark(one);
    const silent = one.ask !== undefined && now.frames !== null && now.frames.askJarvis === undefined;
    say(now.frames === null ? `${one.title} opens as soon as the hub has started.` : silent ? "He's the hub's voice assistant. These are the things you can say to him." : one.line);
    show(one.frame);
    if (narrow()) stage.scrollIntoView({ block: "start" });
    if (now.frames === null) return;
    go(one.frame, addressOf(one.path, now.frames.phone));
    if (one.frame === "tv") live.tv?.focus();
    if (one.wall === undefined) return;
    try {
      await now.frames.putOnWall(one.wall);
    } catch {
      if (turn === now.turn) say("The TV didn't change that time. Try it again.");
    }
  }

  /** @param {string} text */
  async function askHim(text) {
    const said = text.trim();
    if (said === "" || now.frames?.askJarvis === undefined) return;
    const turn = ++now.turn;
    words.value = said;
    part("ask-go").disabled = true;
    say("Jarvis is thinking.");
    let answer = "He didn't answer that time. Ask him again.";
    let taps = now.picked?.ask ?? [];
    try {
      const got = await now.frames.askJarvis(said);
      const reply = typeof got === "string" ? got : typeof got === "object" && got !== null && "text" in got ? String(got.text) : "";
      answer = reply === "" ? "Done." : reply;
      if (typeof got === "object" && got !== null && "taps" in got && Array.isArray(got.taps) && got.taps.length > 0) taps = got.taps.map(String);
    } catch {}
    part("ask-go").disabled = false;
    if (turn !== now.turn) return;
    say(answer);
    offer(taps);
  }

  function clear() {
    shrink();
    for (const which of /** @type {const} */ (["tv", "phone"])) {
      live[which]?.remove();
      live[which] = null;
    }
    now.frames = null;
    status.hidden = false;
    part("big-tv").disabled = true;
    part("big-phone").disabled = true;
    for (const button of buttons.values()) button.disabled = false;
  }

  /** @param {string} text @param {number} part0 */
  function progress(text, part0) {
    if (stage.dataset.state !== "starting") {
      clear();
      stage.dataset.state = "starting";
    }
    const share = Math.min(1, Math.max(0, Number.isFinite(part0) ? part0 : 0));
    part("status-title").textContent = "Starting the hub";
    if (part("status-text").textContent !== text) part("status-text").textContent = text;
    part("status-help").hidden = true;
    part("retry").hidden = true;
    part("track").style.setProperty("--part", String(share));
    part("track").setAttribute("aria-valuenow", String(Math.round(share * 100)));
  }

  /** @param {Frames} frames */
  function ready(frames) {
    clear();
    now.frames = frames;
    for (const which of /** @type {const} */ (["tv", "phone"])) {
      const frame = document.createElement("iframe");
      frame.title = names[which];
      frame.src = frames[which];
      frame.allow = "fullscreen";
      frame.addEventListener("load", () => {
        try {
          frame.contentWindow?.addEventListener("keydown", (event) => {
            if (event.key === "Escape") shrink();
          });
        } catch {}
      });
      live[which] = frame;
      glass[which].prepend(frame);
    }
    stage.dataset.state = "ready";
    status.hidden = true;
    part("big-tv").disabled = false;
    part("big-phone").disabled = false;
    layOut();
    usual();
    if (now.picked !== null) void pick(now.picked.id);
  }

  /** @param {string} text @param {{ title?: string, help?: boolean }} [how] */
  function failed(text, { title = "The hub couldn't start here", help = true } = {}) {
    clear();
    mark(null);
    stage.dataset.state = "failed";
    part("status-title").textContent = title;
    part("status-text").textContent = text;
    part("status-help").hidden = !help;
    part("retry").hidden = false;
    for (const button of buttons.values()) button.disabled = true;
    say("You can still see the code, and read about it below.");
  }

  async function restart() {
    now.turn += 1;
    mark(null);
    clear();
    stage.dataset.state = "starting";
    progress("Clearing it out", 0);
    usual();
    words.value = "";
    window.scrollTo({ top: 0 });
    try {
      await onRestart?.();
    } catch {
      failed("It wouldn't start again. Reload the page to have another go.");
    }
  }

  part("again").addEventListener("click", () => void restart());
  part("retry").addEventListener("click", () => void restart());
  part("show-tv").addEventListener("click", () => show("tv"));
  part("show-phone").addEventListener("click", () => show("phone"));
  part("big-tv").addEventListener("click", () => grow("tv"));
  part("big-phone").addEventListener("click", () => grow("phone"));
  back.addEventListener("click", shrink);
  ask.addEventListener("submit", (/** @type {Event} */ event) => {
    event.preventDefault();
    void askHim(words.value);
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") shrink();
  });
  window.addEventListener("resize", layOut);
  document.fonts?.ready.then(layOut).catch(() => {});
  clear();
  layOut();

  return { progress, ready, failed, pick };
}
