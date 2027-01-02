// @ts-check
import { drawPictures, pictureIn } from "./app-picture.js";
import { problemWords } from "./calendar-card.js";
import { keptLine } from "./kept.js";
import { londonClock } from "./london.js";
import { picTile, sayOn } from "./pic-tile.js";
import { colours } from "./place-map.js";
import { lightTitle } from "./room-lights.js";

/**
 * @typedef {import("./sections.js").Route} Route
 * @typedef {import("./app-leads.js").Leads} Leads
 * @typedef {import("./app-leads.js").Need} Need
 * @typedef {import("./calendar-card.js").CalendarReply} CalendarReply
 * @typedef {import("./room-lights.js").Light} Light
 * @typedef {{ name: string, by: string, on: boolean }} Playing
 * @typedef {{ time: string, name: string, more: string, past: boolean }} DiaryRow
 * @typedef {{ leads: () => Leads, seen: (card: string) => { read: unknown, at?: string | null } | null | undefined, on: (card: string) => boolean, playing: () => Playing | null, go: (route: Route) => void, open: (tile: string, route: Route) => void, play: (button: HTMLButtonElement) => void, light: (id: string, on: boolean) => Promise<unknown>, well: () => boolean, calm: () => boolean, now?: () => number }} Deps
 */

export const lifted = ["calendar", "weather"];
export const inLeads = ["train", "bins", "deliveries"];

/** @param {string} id @returns {HTMLElement} */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * @param {string} tag
 * @param {string} name
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(tag, name, text = "") {
  const element = document.createElement(tag);
  element.className = name;
  element.textContent = text;
  if (tag === "button") /** @type {HTMLButtonElement} */ (element).type = "button";
  return element;
}

/**
 * @param {CalendarReply} reply
 * @param {number} now
 * @returns {{ rows: DiaryRow[], line: string, trouble: string }}
 */
export function diaryOf(reply, now) {
  const today = reply.days.find((day) => day.date === reply.today);
  const events = today?.events ?? [];
  const count = events.length + (today?.more ?? 0);
  const rows = events.map((event) => ({
    time: event.allDay ? "All day" : londonClock(Date.parse(event.start)),
    name: event.title ?? (event.kind === "event" ? "(No title)" : event.kind.replace(/-/g, " ")),
    more: event.allDay ? "" : (event.location ?? `until ${londonClock(Date.parse(event.end))}`),
    past: !event.allDay && Date.parse(event.end) <= now,
  }));
  const why = reply.source.why ?? reply.accounts.find((one) => one.state !== "ok")?.why ?? null;
  return { rows, line: count === 0 ? "Nothing on" : count === 1 ? "1 thing on" : `${count} things on`, trouble: why === null ? "" : problemWords(why) };
}

/**
 * @typedef {{ name: string, line: string, more: string, trouble: string, waiting: boolean, quiet: { chip: string } | null }} TodaySaid
 */

/**
 * @param {{ read: unknown } | null | undefined} seen
 * @param {number} now
 * @returns {TodaySaid}
 */
export function todayOf(seen, now) {
  const says = (/** @type {string} */ line, /** @type {Partial<TodaySaid>} */ more = {}) => ({ name: "Today", line, more: "", trouble: "", waiting: false, quiet: null, ...more });
  if (seen === undefined) return says("Loading...", { waiting: true });
  if (seen === null) return says("Couldn't read the hub");
  const reply = /** @type {CalendarReply} */ (seen.read);
  const { line, trouble } = diaryOf(reply, now);
  const today = reply.days.find((day) => day.date === reply.today);
  const events = today?.events ?? [];
  const unlisted = today?.more ?? 0;
  const ahead = events.filter((event) => event.allDay || Date.parse(event.end) > now);
  const timed = ahead.filter((event) => !event.allDay);
  const next = timed.find((event) => Date.parse(event.start) > now) ?? timed[0] ?? ahead[0];
  if (next === undefined && trouble !== "") return says(trouble);
  if (next === undefined) return unlisted > 0 ? says(line) : says(events.length === 0 ? line : "All done", { quiet: { chip: events.length === 0 ? "No plans" : "Plans done" } });
  const [only] = diaryOf({ ...reply, days: [{ date: reply.today, events: [next], more: 0 }] }, now).rows;
  const others = ahead.length - 1 + unlisted;
  const name = next.allDay ? "Today" : Date.parse(next.start) > now ? only.time : "Now";
  const unread = reply.accounts.filter((one) => one.state !== "ok");
  const which = reply.source.why === null && unread.length === 1 && unread[0].label !== null ? unread[0].label : "every calendar";
  return says(only.name, { name, more: others === 0 ? "" : `+${others} more`, trouble: trouble === "" ? "" : `Couldn't read ${which}` });
}

/**
 * @param {number} count
 * @returns {boolean[]}
 */
export function flatOnes(count) {
  return Array.from({ length: count }, (_, at) => count === 1 || count === 4 || (count > 4 && at >= 3));
}

/**
 * @param {unknown} read
 * @param {number} now
 * @returns {{ name: string, line: string, art: string } | null}
 */
export function skyOf(read, now) {
  const forecast = /** @type {any} */ (read)?.forecast;
  const from = Math.floor(now / 3_600_000) * 3_600_000;
  const hours = /** @type {any[]} */ ((forecast?.hours ?? []).filter((/** @type {any} */ hour) => Date.parse(hour.at) >= from).slice(0, 12));
  const temp = forecast?.now?.temp ?? hours[0]?.temp;
  if (typeof temp !== "number") return null;
  const wet = (/** @type {any} */ hour) => typeof hour?.rainChance === "number" && hour.rainChance >= 50;
  const sky = String(forecast.now?.sky ?? "");
  const raining = ["drizzle", "rain", "heavy-rain", "showers", "thunder", "sleet", "hail", "snow"].includes(sky) || wet(hours[0]);
  const falls = sky === "snow" ? "Snow" : sky === "sleet" ? "Sleet" : "Rain";
  const turns = hours.findIndex((hour, i) => i > 0 && wet(hour) !== raining);
  const till = turns === -1 ? "" : londonClock(Date.parse(hours[turns].at));
  const line = raining ? (till === "" ? `${falls} for hours yet` : `${falls} till ${till}`) : till === "" ? "Staying dry" : `Rain at ${till}`;
  return { name: `${Math.round(temp)}\u00b0`, line, art: raining ? "rain" : sky === "clear" && forecast.now?.day !== false ? "sun" : "cloud" };
}

/**
 * @param {unknown} read
 * @returns {Light | null}
 */
export function lampOf(read) {
  const lights = /** @type {Light[]} */ (/** @type {any} */ (read)?.lights ?? []);
  return lights.find((one) => one.role === "lamp") ?? lights[0] ?? null;
}

/** @param {Need[]} needs */
export const shorts = (needs) => needs.map((one) => one.name).join(", ");

/**
 * @param {HTMLElement} list
 * @param {Need[]} needs
 * @param {(route: Route) => void} go
 */
export function drawNeeds(list, needs, go) {
  const key = JSON.stringify(needs);
  if (list.dataset.said === key) return;
  list.dataset.said = key;
  list.replaceChildren(...needs.map((need) => {
    const row = made("li", need.bad ? "need is-bad" : "need");
    const words = made("span", "need-words");
    words.append(made("b", "need-name", need.name), " ", made("span", "need-line", need.line));
    row.append(pictureIn(need.art), words);
    const { route } = need;
    if (route === null) return row;
    const act = made("button", "need-act", need.act);
    act.setAttribute("aria-label", `${need.name}: ${need.act}`);
    act.addEventListener("click", () => go(route));
    row.append(act);
    return row;
  }));
}

/**
 * @param {HTMLElement} box
 * @param {DiaryRow[]} rows
 */
function drawRows(box, rows) {
  const key = JSON.stringify(rows);
  if (box.dataset.said === key) return;
  box.dataset.said = key;
  box.replaceChildren(...rows.map((one) => {
    const row = made("span", one.past ? "diary-row is-past" : "diary-row");
    const what = made("span", "diary-what");
    what.append(made("b", "diary-name", one.name), " ", made("span", "diary-more", one.more));
    row.append(made("span", "diary-time", one.time), " ", what);
    return row;
  }));
}

/**
 * @param {Deps} deps
 */
export function createHome(deps) {
  const now = deps.now ?? Date.now;
  const bar = byId("for-you");
  const count = byId("for-you-count");
  const said = byId("for-you-said");
  const list = byId("for-you-list");
  const grid = byId("home-now");
  const toned = { diary: colours.day, sky: colours.day, job: colours.workshop, tune: colours.media, lamp: colours.room };
  const tile = (/** @type {keyof typeof toned} */ name, /** @type {string} */ page, /** @type {string} */ title, /** @type {string} */ art, /** @type {() => void} */ press) => {
    const made = picTile({ page, name: title, art, tone: toned[name], press });
    made.classList.add(`now-${name}`);
    return made;
  };
  const say = (/** @type {HTMLElement} */ one, /** @type {string} */ name, /** @type {string} */ line, /** @type {string} */ art) => {
    const title = /** @type {HTMLElement} */ (one.querySelector(".pic-name"));
    if (title.textContent !== name) title.textContent = name;
    sayOn(one, line);
    /** @type {HTMLElement} */ (one.querySelector("canvas")).dataset.art = art;
  };

  const diary = tile("diary", "calendar", "Today", "calendar", () => deps.open("calendar", { page: "calendar", view: "calendar" }));
  const others = made("span", "now-more");
  const unread = made("span", "now-unread");
  unread.hidden = true;
  /** @type {HTMLElement} */ (diary.querySelector(".pic-words")).append(" ", unread);
  diary.append(others);
  const sky = tile("sky", "weather", "Weather", "cloud", () => deps.open("weather", { page: "weather", view: null }));
  const job = tile("job", "workshop", "The print", "printer", () => deps.go({ page: "workshop", view: "print" }));
  const song = tile("tune", "media", "", "music", () => deps.go({ page: "media", view: "listen" }));
  const play = /** @type {HTMLButtonElement} */ (made("button", "now-play"));
  play.addEventListener("click", () => deps.play(play));
  const tune = made("div", "now-song");
  tune.append(song, play);
  /** @type {boolean | null} */
  let asked = null;
  const lamp = tile("lamp", "room", "Lamp", "lampoff", () => {
    const light = lampOf(deps.seen("lights-card")?.read);
    if (light === null || !light.answering || asked !== null) return;
    const wanted = light.on !== true;
    asked = wanted;
    drawLamp();
    void deps.light(light.id, wanted).finally(() => {
      asked = null;
      drawLamp();
    });
  });
  lamp.append(made("span", "now-switch"));
  grid.replaceChildren(diary, sky, job, tune, lamp);

  function drawLamp() {
    const light = deps.on("lights-card") ? lampOf(deps.seen("lights-card")?.read) : null;
    lamp.hidden = light === null;
    if (light === null) return;
    const on = asked ?? light.on === true;
    const line = !light.answering ? "Not answering" : on ? (asked === null && light.brightness !== null ? `On, ${light.brightness}%` : "On") : "Off";
    say(lamp, lightTitle(light.name), line, on && light.answering ? "lampon" : "lampoff");
    lamp.setAttribute("aria-pressed", String(on));
    /** @type {HTMLButtonElement} */ (lamp).disabled = !light.answering;
    drawPictures(lamp);
  }

  function drawDiary() {
    const seen = deps.on("calendar-card") ? deps.seen("calendar-card") : null;
    const read = /** @type {CalendarReply | undefined} */ (seen?.read);
    const got = read === undefined ? null : diaryOf(read, now());
    const said = todayOf(seen, now());
    diary.hidden = !deps.on("calendar-card") || deps.calm();
    say(diary, said.name, said.line, "calendar");
    diary.setAttribute("aria-label", [said.name === "Today" ? "" : "Today", said.name, said.line, said.more, said.trouble].filter((one) => one !== "").join(", "));
    if (others.textContent !== said.more) others.textContent = said.more;
    unread.hidden = said.trouble === "";
    if (unread.textContent !== said.trouble) unread.textContent = said.trouble;
    const only = got !== null && got.trouble !== "" && said.trouble === "";
    diary.classList.toggle("now-wrong", only);
    const box = byId("day-diary");
    const wrong = got === null ? (seen === null && deps.on("calendar-card") ? "Couldn't load the calendar." : "") : got.trouble;
    const problem = byId("day-diary-wrong");
    problem.hidden = wrong === "";
    if (problem.textContent !== wrong) problem.textContent = wrong;
    box.hidden = wrong === "" && (got === null || got.rows.length === 0);
    drawRows(byId("day-diary-rows"), got === null ? [] : got.rows);
    byId("day-diary-fold").hidden = got === null || got.rows.length === 0;
    byId("day-diary-count").textContent = got === null ? "" : `${got.line} today`;
    byId("day-diary-next").textContent = got === null || got.rows.length === 0 ? "" : said.quiet !== null ? "All done" : only ? "" : said.name === "Today" ? said.line : `${said.name} ${said.line}`;
  }

  function drawNow() {
    drawDiary();
    const weather = deps.on("here-card") ? skyOf(deps.seen("here-card")?.read, now()) : null;
    sky.hidden = !deps.on("here-card");
    const keptAt = deps.seen("here-card")?.at;
    say(sky, weather?.name ?? "Weather", typeof keptAt === "string" ? keptLine(keptAt, now()) : weather?.line ?? (deps.seen("here-card") === undefined ? "Loading..." : deps.seen("here-card") === null ? "Couldn't read the hub" : "No forecast just now"), weather?.art ?? "cloud");
    const print = deps.leads().heads.get("print");
    job.hidden = print === undefined;
    if (print !== undefined) say(job, print.big, print.sub, "printer");
    const playing = deps.playing();
    tune.hidden = playing === null;
    if (playing !== null) {
      say(song, playing.name, playing.on ? playing.by : "Paused", "music");
      play.classList.toggle("is-on", playing.on);
      play.setAttribute("aria-label", playing.on ? "Pause" : "Play");
    }
    drawLamp();
    const there = [diary, sky, job, tune, lamp].filter((one) => !one.hidden);
    const flat = flatOnes(there.length);
    for (const [at, one] of there.entries()) for (const each of one === tune ? [tune, song] : [one]) each.classList.toggle("is-flat", flat[at]);
    grid.dataset.many = String(there.length);
    grid.hidden = there.length === 0;
  }

  const flip = (/** @type {boolean} */ open) => {
    bar.setAttribute("aria-expanded", String(open));
    list.hidden = !open;
    if (open) drawPictures(list);
  };
  bar.addEventListener("click", () => flip(list.hidden === true));

  function drawClear() {
    const { needs, asked: read } = deps.leads();
    byId("ring-clear").hidden = !read || needs.length > 0 || !deps.well();
  }

  function drawNeedsBar() {
    const { needs, known, asked: read } = deps.leads();
    bar.hidden = !read || needs.length === 0;
    count.textContent = needs.length === 0 ? "" : String(needs.length);
    said.textContent = needs.length === 0 ? "" : `for you: ${shorts(needs)}`;
    drawClear();
    bar.classList.toggle("is-bad", needs.some((one) => one.bad));
    if (needs.length === 0 || !read) flip(false);
    drawNeeds(list, needs, deps.go);
    const others = needs.filter((one) => one.kind !== "patches");
    byId("needs-card").hidden = !read || others.length + known.length === 0;
    drawNeeds(byId("needs-list"), others, deps.go);
    drawNeeds(byId("known-list"), known, deps.go);
    byId("known-heading").hidden = known.length === 0;
  }

  return {
    clear: drawClear,
    today: () => (deps.on("calendar-card") ? todayOf(deps.seen("calendar-card"), now()) : null),
    draw() {
      drawNeedsBar();
      drawNow();
      if (!list.hidden) drawPictures(list);
      drawPictures(byId("needs-card"));
    },
  };
}
