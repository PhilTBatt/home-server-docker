// @ts-check
import { canvasOf, fetchArt, sharpNow, stillAt } from "./app-picture.js";
import { headTabs } from "./app-leads.js";
import { keptLine } from "./kept.js";
import { onTheWay } from "./leave-card.js";
import { clockMinutes, londonMinutes } from "./london.js";
import { moves } from "./motion.js";
import { colours, pictures } from "./place-map.js";
import { pageOf } from "./sections.js";
import { boardsAt, trainStateText } from "./train-rows.js";
import { endOf, lineFrom, start, tripAt } from "./train-line.js";

/**
 * @typedef {import("./app-leads.js").Leads} Leads
 * @typedef {import("./sections.js").TabId} TabId
 * @typedef {{ kick: string, big: string, sub: string, facts: [string, string][], bad: boolean, art: string }} Said
 * @typedef {{ leads: () => Leads, view: () => string | null, seen: (card: string) => { read: unknown, at?: string | null } | null | undefined, playing: () => { name: string, by: string, on: boolean } | null, messages: () => number | null, on?: (card: string) => boolean, now?: () => number }} Deps
 */

export const low = 142;
export const lowOnItsSide = 96;
export const wordsFrom = 10;
export const high = 430;
export const actionWide = 48;
export const drawEveryMs = 50;
export const sleepsAfterMs = 20_000;

const dateWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
const subs = /** @type {Readonly<Record<string, string>>} */ ({ media: "Films, shows, music and downloads", workshop: "Print it, wire it, build it", more: "How the server and your apps are doing", settings: "What's switched on" });
export const artOfTab = /** @type {Readonly<Record<string, string>>} */ ({ train: "train", outside: "home", server: "server", print: "printer", next: "calendar" });

/**
 * @param {number} words
 * @param {boolean} onItsSide
 * @returns {number}
 */
export function lowFor(words, onItsSide) {
  return Math.max(onItsSide ? lowOnItsSide : low, Math.ceil(words) + wordsFrom);
}

/**
 * @param {unknown} read
 * @param {number} now
 * @returns {{ kick: string, big: string, sub: string, facts: [string, string][] } | null}
 */
export function trainSaid(read, now) {
  const { to, legs, leave } = /** @type {{ to?: string, legs?: import("./train-rows.js").Leg[], leave?: import("./leave-card.js").LeaveView | null }} */ (read ?? {});
  const leg = legs?.find((one) => !one.cancelled) ?? legs?.[0];
  if (leg === undefined || to === undefined) return null;
  const how = [boardsAt(leg)?.toLowerCase(), trainStateText(leg).text.toLowerCase()].filter((one) => one !== undefined).join(", ");
  const later = /** @type {[string, string][]} */ ((legs ?? []).filter((one) => one !== leg).slice(0, 2).map((one, i) => [i === 0 ? "After that" : "Then", one.cancelled ? `${one.leaves}, cancelled` : one.leaves]));
  const left = leave?.state === "waiting" && leave.leaveAt !== null && !leg.cancelled ? clockMinutes(leave.leaveAt) - now : null;
  if (left !== null && left > 0 && left <= 90) return { kick: "Leave in", big: `${left} min`, sub: `For the ${leave?.train ?? leg.leaves} to ${to}, ${how}.`, facts: [["Leave by", String(leave?.leaveAt)], ...later] };
  if (leave && onTheWay(leave, now)) return { kick: "On your way", big: leg.leaves, sub: `To ${to}, ${how}.`, facts: later };
  if (leave?.state === "sent") return { kick: "Your train", big: "Time to go", sub: `For the ${leave.train ?? leg.leaves} to ${to}, ${how}.`, facts: later };
  return { kick: "Next train", big: leg.leaves, sub: `To ${to}, ${how}.`, facts: later };
}

const roomNames = [["lights-card", "lights"], ["scenes-card", "scenes"], ["door-card", "the door"], ["sensors-card", "sensors"], ["gadgets-card", "gadgets"], ["guide-card", "build walk-throughs"]];

/**
 * @param {(card: string) => boolean} on
 * @returns {string}
 */
export function roomSub(on) {
  const names = roomNames.filter(([card]) => on(card)).map(([, name]) => name);
  const words = names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * @param {TabId} id
 * @param {Deps} deps
 * @returns {Said}
 */
export function saidFor(id, deps) {
  const leads = deps.leads();
  const page = pageOf(id);
  const plain = { kick: "", big: page?.name ?? "", sub: subs[id] ?? page?.about ?? "", facts: /** @type {[string, string][]} */ ([]), bad: false, art: pictures[id] };
  if (id === "home") {
    const train = leads.opens === "train" ? trainOf(deps) : null;
    const head = leads.heads.get(leads.opens);
    if (train !== null) return { ...train, bad: false, art: "train" };
    const kick = dateWords.format((deps.now ?? Date.now)());
    if (head === undefined) return { ...plain, kick, big: "Home Hub", sub: "" };
    const isTime = /^\d{1,2}:\d{2}/.test(head.big);
    return { kick: isTime ? head.kick : kick, big: head.big, sub: isTime ? head.sub : `${head.kick}. ${head.sub}`, facts: head.facts, bad: head.bad, art: head.art ?? (head.bad && leads.opens === "server" ? "serverbad" : (artOfTab[leads.opens] ?? "home")) };
  }
  if (id === "jarvis" && deps.view() === "inbox" && leads.asked) {
    const { needs, known } = leads;
    return { ...plain, kick: "Inbox", big: needs.length === 0 ? "All clear" : `${needs.length} for you`, sub: elseWords(known.length, deps.messages()), bad: needs.some((one) => one.bad), art: "inbox" };
  }
  if (id === "jarvis") return { ...plain, kick: "Ask Jarvis", big: "Anything here", sub: "Hold the button to talk, or pick something to say." };
  if (id === "media") {
    const playing = deps.playing();
    if (playing !== null) return { ...plain, kick: playing.on ? "Now playing" : "Paused", big: playing.name, sub: playing.by };
    return plain;
  }
  if (id === "room") {
    const lead = leads.leads.get("room");
    const quiet = deps.on === undefined ? plain : { ...plain, sub: roomSub(deps.on) || plain.sub };
    return lead === undefined || lead.says === "" ? quiet : { ...quiet, kick: "Your room", big: lead.says, sub: leads.lights === "" ? quiet.sub : `Lights: ${leads.lights.toLowerCase()}` };
  }
  const train = id === "travel" ? trainOf(deps) : null;
  if (train !== null) return { ...train, bad: false, art: pictures.travel };
  const head = leads.heads.get(headTabs[id] ?? "");
  if (head === undefined) return plain;
  if (id === "day") return { ...head, kick: head.kick, big: head.name === "" ? head.big : head.name, sub: `${head.name === "" || head.big === head.name ? "" : `${head.big}. `}${head.sub}`, art: pictures.day };
  return { ...head, art: id === "more" && head.bad ? "serverbad" : pictures[id] };
}

/**
 * @param {number} known
 * @param {number | null} messages
 * @returns {string}
 */
export function elseWords(known, messages) {
  const parts = [messages === null || messages === 0 ? "" : `${messages} message${messages === 1 ? "" : "s"}`, known === 0 ? "" : `${known} good to know`].filter((one) => one !== "");
  if (parts.length > 0) return `And ${parts.join(", ")}.`;
  return messages === null ? "" : "Nothing else to know.";
}

/** @param {Deps} deps */
function trainOf(deps) {
  const now = (deps.now ?? Date.now)();
  const seen = deps.seen("train-card");
  const said = trainSaid(seen?.read, londonMinutes(now));
  return said === null || typeof seen?.at !== "string" ? said : { ...said, sub: `${keptLine(seen.at, now)}. ${said.sub}` };
}

/**
 * @param {string} name
 * @param {string} [tag]
 * @returns {HTMLElement}
 */
function made(name, tag = "span") {
  const element = document.createElement(tag);
  element.className = name;
  return element;
}

/**
 * @param {Deps} deps
 */
export function createTops(deps) {
  const now = deps.now ?? Date.now;
  /** @type {typeof import("./app-track.js") | null} */
  let track = null;
  /** @type {typeof import("./app-thumbs.js") | null} */
  let art = null;
  /** @type {TabId | null} */
  let showing = null;
  let time = stillAt;
  let last = 0;
  let woke = 0;
  let running = false;
  let due = true;

  const heads = new Map([.../** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("[data-top]"))].map((node) => {
    const id = /** @type {TabId} */ (node.dataset.top);
    const title = /** @type {HTMLElement} */ (node.querySelector("h1"));
    const canvas = canvasOf(1, 1);
    canvas.className = "top-scene";
    canvas.setAttribute("aria-hidden", "true");
    const press = /** @type {HTMLButtonElement} */ (made("top-press", "button"));
    press.type = "button";
    press.setAttribute("aria-expanded", "false");
    press.setAttribute("aria-label", `${title.textContent}: open the picture`);
    const [words, kick, big, sub, facts, grip] = [made("top-said", "div"), made("top-kick"), made("top-big"), made("top-sub"), made("top-facts", "div"), made("top-grip")];
    grip.setAttribute("aria-hidden", "true");
    title.className = "unseen";
    words.append(kick, big, sub);
    node.prepend(canvas, press, words);
    node.append(facts, grip);
    node.style.setProperty("--tone", colours[id]);
    const head = { id, node, canvas, press, words, low, kick, big, sub, facts, open: false, p: 0, said: /** @type {Said | null} */ (null), handle: /** @type {HTMLElement | null} */ (null), hint: /** @type {HTMLElement | null} */ (null), x: start, held: false, away: { x: 0, y: 0, ux: 1, uy: 0 }, line: /** @type {import("./train-line.js").Line | null} */ (null) };
    press.addEventListener("click", () => set(head, !head.open));
    if (id === "travel") wireTrain(head);
    return /** @type {const} */ ([id, head]);
  }));

  /** @typedef {NonNullable<ReturnType<typeof heads.get>>} Head */

  /** @param {any} head */
  function wireTrain(head) {
    const handle = made("top-train", "div");
    handle.setAttribute("role", "slider");
    handle.setAttribute("aria-label", "The train. Drag it along the line");
    handle.setAttribute("aria-valuemin", "0");
    handle.setAttribute("aria-valuemax", "100");
    handle.dataset.keep = "";
    handle.tabIndex = -1;
    const hint = made("top-hint");
    hint.textContent = "Drag the train";
    head.node.append(handle, hint);
    Object.assign(head, { handle, hint });
    /** @type {{ id: number, x: number, y: number, from: number } | null} */
    let grabbed = null;
    const go = (/** @type {number} */ to) => {
      if (head.line === null) return;
      head.x = Math.max(start, Math.min(endOf(head.line), to));
      hint.hidden = true;
      tell(head);
      wake();
    };
    handle.addEventListener("pointerdown", (event) => {
      grabbed = { id: event.pointerId, x: event.clientX, y: event.clientY, from: head.x };
      head.held = true;
      handle.setPointerCapture(event.pointerId);
      wake();
    });
    handle.addEventListener("pointermove", (event) => {
      if (grabbed?.id !== event.pointerId) return;
      const { ux, uy } = head.away;
      go(grabbed.from + ((event.clientX - grabbed.x) * ux + (event.clientY - grabbed.y) * uy) / Math.max(1, ux * ux + uy * uy));
    });
    for (const name of ["pointerup", "pointercancel"]) handle.addEventListener(name, () => {
      grabbed = null;
      head.held = false;
      wake();
    });
    handle.addEventListener("keydown", (event) => {
      const by = /** @type {Record<string, number>} */ ({ ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25 })[event.key];
      if (by === undefined) return;
      event.preventDefault();
      go(head.x + by);
    });
  }

  /** @param {any} head */
  function tell(head) {
    const said = saidFor(head.id, deps);
    head.said = said;
    due = true;
    const moved = head.line !== null && head.x > start + 0.1 ? tripAt(head.line, head.x) : null;
    const words = moved ?? said;
    for (const part of /** @type {const} */ (["kick", "big", "sub"])) if (head[part].textContent !== words[part]) head[part].textContent = words[part];
    head.big.classList.toggle("is-long", words.big.length > 16);
    head.node.classList.toggle("is-bad", said.bad && moved === null);
    const facts = JSON.stringify(said.facts);
    if (head.facts.dataset.said !== facts) {
      head.facts.dataset.said = facts;
      head.facts.replaceChildren(...said.facts.map(([name, says]) => {
        const fact = made("top-fact");
        const [value, under] = [made("top-value", "b"), made("top-name")];
        value.textContent = says;
        under.textContent = name;
        fact.append(value, " ", under);
        return fact;
      }));
    }
    fit(head);
    head.facts.hidden = said.facts.length === 0 || head.line !== null;
    if (head.handle !== null && head.line !== null) {
      head.handle.setAttribute("aria-valuenow", String(Math.round(((head.x - start) / (endOf(head.line) - start)) * 100)));
      head.handle.setAttribute("aria-valuetext", `${words.kick}, ${words.big}`);
    }
  }

  /** @param {any} head */
  function fit(head) {
    const words = head.words.offsetHeight;
    if (head.open || !(words > 0)) return;
    head.low = lowFor(words, typeof window.matchMedia === "function" && window.matchMedia("(max-height: 500px)").matches);
    if (head.p === 0) head.node.style.setProperty("--high", `${head.low}px`);
  }

  /** @param {any} head */
  function paint(head) {
    fit(head);
    const low = head.low;
    const tall = low + (high - low) * head.p;
    head.node.style.setProperty("--high", `${tall.toFixed(1)}px`);
    const wide = head.node.clientWidth;
    if (!(wide > 0) || art === null) return;
    if (head.id === showing) due = false;
    const sharp = sharpNow();
    if (head.line !== null && track !== null) {
      const away = track.drawTrack(head.canvas, head.line, { wide, tall, low, high, sharp, p: head.p, x: head.x + (head.held || !moves() ? 0 : 0.06 * Math.sin(time)), held: head.held });
      if (away !== null) head.away = away;
      head.handle.style.transform = `translate3d(${(head.away.x - 48).toFixed(1)}px, ${(head.away.y - 40).toFixed(1)}px, 0)`;
      return;
    }
    const mix = (/** @type {number} */ a, /** @type {number} */ b) => a + (b - a) * head.p;
    const beside = head.node.querySelector(".page-action:not([hidden], .ws-new-at)") === null ? 0 : actionWide;
    const foot = head.said !== null && head.said.facts.length > 0 ? 78 : 16;
    art.drawPicture(head.canvas, head.said?.art ?? pictures[head.id], { t: time, wide, tall, sharp, sway: 0.05 * Math.sin(time * 0.3), box: { left: mix(wide * 0.54, 20), top: mix(6, 116), wide: mix(wide * 0.44 - beside, wide - 40), tall: mix(low - 14, high - 116 - foot) } });
  }

  /** @param {any} head @param {boolean} open */
  function set(head, open) {
    const was = head.open;
    head.open = open;
    head.press.setAttribute("aria-expanded", String(open));
    head.node.classList.toggle("is-open", open);
    if (head.handle !== null) {
      head.handle.tabIndex = open && head.line !== null ? 0 : -1;
      head.handle.classList.toggle("is-there", open && head.line !== null);
    }
    if (!open) head.x = start;
    if (!moves()) head.p = open ? 1 : 0;
    tell(head);
    if (open === was) draw();
    else wake();
  }

  function step(/** @type {number} */ at) {
    const head = showing === null ? undefined : heads.get(showing);
    if (head === undefined || document.hidden) return void (running = false);
    const between = Math.min(0.05, Math.max(0, (at - last) / 1000));
    const goal = head.open ? 1 : 0;
    const busy = head.p !== goal || head.held;
    if (due || busy || at - last >= drawEveryMs) {
      last = at;
      if (moves()) time += between;
      if (head.p !== goal) {
        head.p += (goal - head.p) * Math.min(1, between * 14);
        if (Math.abs(goal - head.p) < 0.004) head.p = goal;
      }
      if (window.scrollY < head.low + (high - head.low) * head.p) paint(head);
    }
    if (head.p !== goal || head.held || (head.open && moves() && performance.now() - woke < sleepsAfterMs)) requestAnimationFrame(step);
    else running = false;
  }

  function wake() {
    woke = performance.now();
    draw();
  }

  function draw() {
    if (running || showing === null || typeof requestAnimationFrame !== "function") return;
    void fetchArt().then((got) => {
      art = got;
      if (running || art === null) return;
      running = true;
      last = performance.now() - drawEveryMs;
      requestAnimationFrame(step);
    });
  }

  /** @param {TabId} id */
  function fill(id) {
    const head = heads.get(id);
    if (head === undefined) return;
    if (id === "travel") {
      head.line = lineFrom(deps.seen("train-card")?.read, londonMinutes(now()));
      if (head.line !== null && track === null) void import("./app-track.js").then((got) => {
        track = got;
        due = true;
        draw();
      }, () => undefined);
      if (head.open) set(head, true);
    }
    tell(head);
  }

  document.addEventListener("pointerdown", wake, { passive: true });
  document.addEventListener("scroll", wake, { passive: true });
  document.addEventListener("visibilitychange", wake);
  if (typeof ResizeObserver === "function") new ResizeObserver(wake).observe(document.documentElement);

  return {
    /** @param {string} page */
    shown(page) {
      const was = showing === null ? undefined : heads.get(showing);
      showing = heads.has(/** @type {TabId} */ (page)) ? /** @type {TabId} */ (page) : null;
      if (was !== undefined && was.id !== showing && was.open) {
        set(was, false);
        was.p = 0;
        was.node.style.setProperty("--high", `${was.low}px`);
      }
      if (showing === null) return;
      fill(showing);
      wake();
    },
    /** @param {string} page */
    ready(page) {
      const head = heads.get(/** @type {TabId} */ (page));
      if (head === undefined) return;
      fill(head.id);
      if (art !== null) paint(head);
    },
    drew() {
      if (showing === null) return;
      fill(showing);
      draw();
    },
  };
}
