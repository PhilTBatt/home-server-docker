// @ts-check
import { clockWords, eventWords, farWords, fitted, guessedFacts, heardAt, hisAt, hisMs, hisWords, indexAt, leadWords, lengthWords, measuredFacts, nowWords, sizeWords, whenWords } from "./drive-log-words.js";

/** @typedef {import("./drive-log-words.js").Head} Head */
/** @typedef {import("./drive-log-words.js").Body} Body */
/** @typedef {import("./drive-log-words.js").Fact} Fact */

const askMostMs = 15_000;
const sureMs = 5000;
const slowMs = 500;
const filmGapMs = 1000;
const nearColour = "--warm";
const full = Math.PI * 2;
const charts = /** @type {const} */ ([
  { name: "Speed, by its own count", unit: "cm a second", at: 4, share: 0.1, line: null },
  { name: "Hub to robot and back", unit: "ms", at: 9, share: 1, line: null },
  { name: "How old the picture was", unit: "ms", at: 10, share: 1, line: 250 },
]);
const chartWide = 600;
const chartHigh = 110;

/** @param {string} id @returns {any} */
const part = (id) => document.getElementById(id);
/** @param {string} tag @param {string} [words] @param {string} [name] @returns {any} */
function made(tag, words, name) {
  const one = document.createElement(tag);
  if (words !== undefined) one.textContent = words;
  if (name !== undefined) one.className = name;
  return one;
}
/** @param {string} tag @param {Record<string, string | number>} facts */
function drawn(tag, facts) {
  const one = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(facts)) one.setAttribute(name, String(value));
  return one;
}

/** @type {Head[]} */
let heads = [];
/** @type {{ head: Head, body: Body } | null} */
let open = null;
let at = 0;
let playing = false;
let fast = false;
let drawnAt = 0;
let asked = 0;
let sure = "";
/** @type {any} */
let sureTimer = null;
/** @type {Element[]} */
let marks = [];
/** @type {Record<string, { frames: number, bytes: number }>} */
let films = {};
/** @type {[number][]} */
let frames = [];
let frameShown = -1;
let frameComing = false;

const says = (/** @type {string} */ words, again = false) => {
  part("log-says").textContent = words;
  part("log-says").hidden = words === "";
  part("log-again").hidden = !again;
};

/** @param {string} path @param {string} [method] @returns {Promise<{ status: number, body: any }>} */
async function ask(path, method = "GET") {
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), askMostMs);
  try {
    const reply = await fetch(`/api/drive${path}`, { method, cache: "no-store", signal: stop.signal });
    return { status: reply.status, body: await reply.json().catch(() => null) };
  } catch {
    return { status: 0, body: null };
  } finally {
    clearTimeout(late);
  }
}

/** @param {{ status: number, body: any }} reply */
const wrong = ({ status, body }) => (status === 0 ? "Can't reach the hub" : typeof body?.error === "string" ? body.error : "The hub couldn't say");

async function load() {
  asked += 1;
  says("Finding your drives");
  const reply = await ask("/logs");
  if (reply.status !== 200 || !Array.isArray(reply.body?.logs)) {
    shut();
    heads = [];
    films = {};
    drawList();
    return says(wrong(reply), true);
  }
  heads = reply.body.logs;
  films = reply.body.films ?? {};
  drawList();
  if (heads.length === 0) {
    shut();
    return says("No drives yet. Drive the robot, or the pretend one, for more than a second and it's kept here once drive mode's off.");
  }
  says("");
  await show(heads[0].id);
}

function drawList() {
  const list = part("log-list");
  list.hidden = heads.length === 0;
  list.replaceChildren(
    ...heads.map((head) => {
      const one = made("button", undefined, "log-pick");
      one.type = "button";
      one.dataset.id = head.id;
      one.append(made("span", whenWords(head.started), "log-pick-when"), made("span", `${head.pretend ? "Pretend" : head.robot} · ${lengthWords(head.lengthMs)} · about ${farWords(head.guessed.distanceMm)}${hisMs(head) === 0 ? "" : ` · ${hisWords(head)}`}${films[head.id] === undefined ? "" : " · video"}`, "log-soft"));
      one.addEventListener("click", () => void show(head.id));
      return one;
    }),
  );
  chosen();
  const loose = looseFilms();
  part("log-loose").hidden = loose.length === 0;
  part("log-loose-says").textContent = `${loose.length === 1 ? "1 video has" : `${loose.length} videos have`} no drive to play beside (${sizeWords(loose.reduce((sum, id) => sum + films[id].bytes, 0))})`;
}

const looseFilms = () => Object.keys(films).filter((id) => !heads.some((head) => head.id === id));

function chosen() {
  for (const one of part("log-list").children) one.setAttribute("aria-current", String(one.dataset.id === open?.head.id));
}

function shut() {
  open = null;
  playing = false;
  part("log-one").hidden = true;
}

/** @param {string} id */
async function show(id) {
  const mine = (asked += 1);
  const slow = setTimeout(() => mine === asked && says("Opening that drive"), slowMs);
  const reply = await ask(`/logs/${id}`);
  clearTimeout(slow);
  if (mine !== asked) return;
  if (reply.status !== 200 || !Array.isArray(reply.body?.body?.rows)) {
    shut();
    chosen();
    return says(wrong(reply), true);
  }
  says("");
  open = reply.body;
  if (open === null) return;
  void loadFilm(id);
  const { head, body } = open;
  at = 0;
  playing = false;
  unsure();
  part("log-one").hidden = false;
  part("log-title").textContent = whenWords(head.started);
  part("log-lead").textContent = leadWords(head);
  part("log-when").max = String(Math.ceil(head.lengthMs / 100) * 100);
  part("log-with").replaceChildren(made("option", "Nothing"), ...heads.filter((one) => one.id !== head.id && one.pretend === head.pretend).map((one) => {
    const option = made("option", `${whenWords(one.started)}, ${lengthWords(one.lengthMs)}`);
    option.value = one.id;
    return option;
  }));
  part("log-with").firstElementChild.value = "";
  part("log-with").value = "";
  drawNumbers();
  drawCharts();
  part("log-events").replaceChildren(...body.events.map((one) => {
    const row = made("li");
    const jump = made("button", undefined, "log-jump");
    jump.type = "button";
    jump.append(made("span", clockWords(one.t), "log-time"), made("span", eventWords(one, hisAt(head, body.events, one.t))));
    jump.addEventListener("click", () => seek(one.t));
    row.append(jump);
    return row;
  }));
  part("log-more").hidden = body.eventsLeftOut === 0;
  part("log-more").textContent = `And ${body.eventsLeftOut} more that weren't written down.`;
  chosen();
  draw();
}

function drawNumbers() {
  if (open === null) return;
  const other = heads.find((one) => one.id === part("log-with").value) ?? null;
  const his = [open.head, other].some((head) => head !== null && hisMs(head) > 0);
  /** @param {string} title @param {string} about @param {(head: Head) => Fact[]} facts */
  const table = (title, about, facts) => {
    const box = made("section");
    const rows = made("table");
    const theirs = other === null ? null : facts(other);
    if (theirs !== null && open !== null && other !== null) {
      const top = made("tr");
      top.append(made("td"), ...[open.head, other].map((head) => Object.assign(made("th", `${whenWords(head.started)}, ${lengthWords(head.lengthMs)}`), { scope: "col" })));
      rows.append(top);
    }
    for (const fact of facts(/** @type {{ head: Head }} */ (open).head)) {
      const row = made("tr");
      row.append(Object.assign(made("th", fact.name), { scope: "row" }), made("td", fact.says), ...(theirs === null ? [] : [made("td", theirs.find((one) => one.name === fact.name)?.says ?? "Not known")]));
      rows.append(row);
    }
    box.append(made("h3", title), made("p", about, "log-soft"), rows);
    return box;
  };
  part("log-numbers").classList.toggle("log-two", other !== null);
  part("log-numbers").replaceChildren(
    table("Measured", "Timed by the hub, or heard by the distance sensor.", (head) => measuredFacts(head, his)),
    table("Worked out", "Counted from what its wheels were told to do. It has nothing on its wheels to check, so a wheel that slips still counts.", guessedFacts),
  );
}

function drawCharts() {
  marks = [];
  if (open === null) return;
  const { head, body } = open;
  part("log-charts").replaceChildren(
    ...charts.flatMap(({ name, unit, at: column, share, line }) => {
      const values = body.rows.flatMap((row) => (row[column] === null ? [] : [Number(row[column]) * share]));
      if (values.length === 0) return [];
      const top = Math.max(1, line === null ? 0 : line * 1.2, values.reduce((a, b) => Math.max(a, b), 0));
      const box = made("figure", undefined, "log-chart");
      const picture = drawn("svg", { viewBox: `0 0 ${chartWide} ${chartHigh}`, preserveAspectRatio: "none", role: "img", "aria-label": `${name}, up to ${Math.round(top)} ${unit}` });
      const x = (/** @type {number} */ t) => ((t / Math.max(1, head.lengthMs)) * chartWide).toFixed(1);
      const y = (/** @type {number} */ value) => (chartHigh - 2 - (value / top) * (chartHigh - 6)).toFixed(1);
      let pen = "M";
      let path = "";
      for (const row of body.rows) {
        const value = row[column];
        if (value === null) pen = "M";
        else {
          path += `${pen}${x(row[0])} ${y(Number(value) * share)}`;
          pen = "L";
        }
      }
      if (line !== null) picture.append(drawn("path", { d: `M0 ${y(line)}H${chartWide}`, class: "log-line" }));
      const mark = drawn("path", { d: "M0 0", class: "log-mark" });
      marks.push(mark);
      picture.append(drawn("path", { d: path, class: "log-path" }), mark);
      picture.addEventListener("pointerdown", (event) => seek(((/** @type {PointerEvent} */ (event).clientX - picture.getBoundingClientRect().left) / picture.getBoundingClientRect().width) * head.lengthMs));
      const words = made("figcaption", name);
      words.append(made("span", `up to ${Math.round(values.reduce((a, b) => Math.max(a, b), 0))} ${unit}${line === null ? "" : `, late over ${line}`}`, "log-soft"));
      box.append(words, picture);
      return [box];
    }),
  );
}

/** @param {string} id */
async function loadFilm(id) {
  frames = [];
  frameShown = -1;
  const film = films[id];
  part("log-film").hidden = film === undefined;
  part("log-film-delete").hidden = film === undefined;
  if (film === undefined) return;
  wipe("");
  const reply = await ask(`/logs/${id}/film`);
  if (open?.head.id !== id) return;
  if (reply.status !== 200 || !Array.isArray(reply.body?.times)) return wipe(wrong(reply));
  frames = reply.body.times.map((/** @type {number} */ t) => [t]);
  drawFilm();
}

/** @param {string} words */
function wipe(words) {
  const seen = part("log-seen");
  frameShown = -1;
  seen.getContext("2d")?.clearRect(0, 0, seen.width, seen.height);
  part("log-film-says").textContent = words;
}

function drawFilm() {
  if (open === null || frames.length === 0) return;
  const n = indexAt(frames, at);
  const off = at - frames[n][0];
  if (off < -filmGapMs || off > filmGapMs) return wipe("It wasn't recording then");
  if (n === frameShown || frameComing) return;
  void showFrame(open.head.id, n);
}

/** @param {string} id @param {number} n */
async function showFrame(id, n) {
  frameComing = true;
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), askMostMs);
  let words = "";
  try {
    const reply = await fetch(`/api/drive/logs/${id}/film/${n}`, { cache: "no-store", signal: stop.signal });
    if (!reply.ok) throw new Error("no picture");
    const picture = await createImageBitmap(await reply.blob());
    if (open?.head.id === id && films[id] !== undefined) {
      const seen = part("log-seen");
      if (seen.width !== picture.width || seen.height !== picture.height) Object.assign(seen, { width: picture.width, height: picture.height });
      seen.style.aspectRatio = `${picture.width} / ${picture.height}`;
      seen.getContext("2d")?.drawImage(picture, 0, 0);
    }
    picture.close();
  } catch {
    if (open?.head.id === id) wipe("");
    words = "That picture couldn't be loaded";
  } finally {
    clearTimeout(late);
    frameComing = false;
  }
  if (open?.head.id !== id) return drawFilm();
  frameShown = n;
  part("log-film-says").textContent = words || `The camera's video, ${sizeWords(films[id]?.bytes ?? 0)}`;
  drawFilm();
}

/** @param {number} t */
function seek(t) {
  if (open === null) return;
  at = Math.min(open.head.lengthMs, Math.max(0, t));
  draw();
}

function draw() {
  if (open === null) return;
  const { head, body } = open;
  part("log-go").textContent = playing ? "Pause" : at >= head.lengthMs ? "Play again" : "Play";
  const slider = part("log-when");
  slider.value = String(Math.round(at));
  slider.setAttribute("aria-valuetext", clockWords(at));
  const index = indexAt(body.rows, at);
  part("log-now").textContent = nowWords(body.rows[index], hisAt(head, body.events, body.rows[index]?.[0] ?? 0));
  for (const mark of marks) mark.setAttribute("d", `M${((at / Math.max(1, head.lengthMs)) * chartWide).toFixed(1)} 0V${chartHigh}`);
  drawMap(index);
  drawFilm();
}

/** @param {number} index */
function drawMap(index) {
  const map = part("log-map");
  const k = map.getContext("2d");
  if (open === null || k === null) return;
  const { rows, echoes } = open.body;
  const wide = map.clientWidth || 600;
  const high = map.clientHeight || 400;
  const sharp = Math.min(3, globalThis.devicePixelRatio || 1);
  if (map.width !== Math.round(wide * sharp) || map.height !== Math.round(high * sharp)) Object.assign(map, { width: Math.round(wide * sharp), height: Math.round(high * sharp) });
  const styles = getComputedStyle(document.documentElement);
  const colour = (/** @type {string} */ name, /** @type {string} */ usual) => styles.getPropertyValue(name).trim() || usual;
  const heard = echoes.map((echo) => ({ t: echo[0], spot: heardAt(echo) }));
  const places = rows.flatMap(([, x, y]) => (x === null || y === null ? [] : [{ x, y }]));
  const { scale, put } = fitted([...places, ...heard.flatMap(({ spot }) => (spot === null ? [] : [spot]))], wide, high, 24);
  k.setTransform(sharp, 0, 0, sharp, 0, 0);
  k.clearRect(0, 0, wide, high);
  if (places.length === 0) {
    k.fillStyle = colour("--muted", "#a9b8ca");
    k.fillText("It never said where it was", 24, 32);
    return;
  }

  k.fillStyle = colour("--muted", "#a9b8ca");
  for (const { t, spot } of heard) {
    if (spot === null || t > at) continue;
    const [x, y] = put(spot.x, spot.y);
    k.globalAlpha = 0.55;
    k.fillRect(x - 2, y - 2, 4, 4);
  }

  const line = (/** @type {number} */ to, /** @type {number} */ strength) => {
    k.globalAlpha = strength;
    k.beginPath();
    let down = false;
    for (let one = 0; one <= to; one += 1) {
      const [, x, y] = rows[one];
      if (x === null || y === null) {
        down = false;
        continue;
      }
      if (down) k.lineTo(...put(x, y));
      else k.moveTo(...put(x, y));
      down = true;
    }
    k.stroke();
  };
  k.strokeStyle = colour("--accent", "#5fd4f4");
  k.lineWidth = 2;
  k.lineJoin = "round";
  line(rows.length - 1, 0.3);
  line(index, 1);

  k.globalAlpha = 1;
  k.strokeStyle = colour(nearColour, "#ff9f5a");
  for (let one = 0; one <= index; one += 1) {
    const [, x, y, , , , , , stopped] = rows[one];
    if (stopped !== "near" || rows[one - 1]?.[8] === "near" || x === null || y === null) continue;
    k.beginPath();
    k.arc(...put(x, y), 7, 0, full);
    k.stroke();
  }

  let place = index;
  while (place > 0 && rows[place][1] === null) place -= 1;
  const [, x, y, turn] = rows[place];
  if (x !== null && y !== null) {
    k.save();
    k.translate(...put(x, y));
    k.rotate(((turn ?? 0) * Math.PI) / 180);
    k.fillStyle = colour("--text", "#e4ecf5");
    k.beginPath();
    k.moveTo(0, -11);
    k.lineTo(8, 9);
    k.lineTo(0, 5);
    k.lineTo(-8, 9);
    k.closePath();
    k.fill();
    k.restore();
  }

  const metre = scale * 1000 > wide / 2 ? 100 : 1000;
  k.strokeStyle = colour("--muted", "#a9b8ca");
  k.fillStyle = k.strokeStyle;
  k.lineWidth = 1.5;
  k.beginPath();
  k.moveTo(16, high - 14);
  k.lineTo(16 + metre * scale, high - 14);
  k.stroke();
  k.font = "13px Inter, system-ui, sans-serif";
  k.fillText(metre === 1000 ? "1 m" : "10 cm", 16, high - 20);
}

/** @param {number} now */
function step(now) {
  if (!playing || open === null) return;
  at = Math.min(open.head.lengthMs, at + Math.min(250, now - drawnAt) * (fast ? 4 : 1));
  drawnAt = now;
  if (at >= open.head.lengthMs) playing = false;
  draw();
  if (playing) requestAnimationFrame(step);
}

const deletes = /** @type {const} */ ([["log-delete", "Delete this drive", ""], ["log-film-delete", "Delete the video", "/film"], ["log-loose-delete", "Delete", ""]]);

function unsure() {
  sure = "";
  clearTimeout(sureTimer);
  for (const [id, words] of deletes) part(id).textContent = words;
  part("log-wrong").hidden = true;
}

/** @param {string} button @param {string} what */
async function remove(button, what) {
  if (open === null && button !== "log-loose-delete") return;
  if (sure !== button) {
    unsure();
    sure = button;
    part(button).textContent = "Tap again to delete it for good";
    sureTimer = setTimeout(unsure, sureMs);
    return;
  }
  unsure();
  if (open === null || button === "log-loose-delete") {
    for (const id of looseFilms()) {
      const reply = await ask(`/logs/${id}/film`, "DELETE");
      if (reply.status !== 200 && reply.status !== 404) return says(wrong(reply), true);
    }
    return load();
  }
  const { id } = open.head;
  const reply = await ask(`/logs/${id}${what}`, "DELETE");
  if (reply.status !== 200 && reply.status !== 404) {
    part("log-wrong").textContent = wrong(reply);
    part("log-wrong").hidden = false;
    return;
  }
  if (what === "") return load();
  delete films[id];
  drawList();
  if (open?.head.id === id) void loadFilm(id);
}

part("log-go").addEventListener("click", () => {
  if (open === null) return;
  if (!playing && at >= open.head.lengthMs) at = 0;
  playing = !playing;
  drawnAt = performance.now();
  draw();
  if (playing) requestAnimationFrame(step);
});
part("log-fast").addEventListener("click", () => {
  fast = !fast;
  part("log-fast").setAttribute("aria-pressed", String(fast));
});
part("log-when").addEventListener("input", () => seek(Number(part("log-when").value)));
part("log-with").addEventListener("change", drawNumbers);
for (const [id, , what] of deletes) part(id).addEventListener("click", () => void remove(id, what));
part("log-again").addEventListener("click", () => void load());
window.addEventListener("resize", draw);
void load();
