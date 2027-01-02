// @ts-check
import { lineAt, usedBar } from "./health-card.js";
import { made, shape } from "./shapes.js";

/**
 * @typedef {{ id: string, name: string, mb: number, atLeast: boolean, inside: { name: string, mb: number }[] }} Part
 * @typedef {{ at: string, totalMB: number, freeMB: number, alertMB: number, parts: Part[] }} Side
 * @typedef {"memory" | "disk"} What
 * @typedef {{ memory: Side | null, disk: Side | null, measuring: { memory: boolean, disk: boolean }, why: { memory: string | null, disk: string | null } }} Use
 * @typedef {{ memoryAvailableMB: number, memoryTotalMB: number, diskAvailableGB: number, diskTotalGB: number }} Status
 * @typedef {{ id: What, name: string, total: number, free: number, side: Side | null, low: boolean }} Room
 * @typedef {{ key: string, name: string, short: string, says: string, atLeast: boolean, colour: string, clear: boolean, mb: number, part: Part | null }} Layer
 * @typedef {{ reply: unknown } | { text: string, status: number }} Got
 */

const sides = /** @type {const} */ ([{ id: "memory", name: "Memory" }, { id: "disk", name: "Disk" }]);
const askEveryMs = 60_000;
const measuringEveryMs = 4_000;
const measuringMostMs = 3 * 60_000;
const keepMs = 3 * 60_000;
const oldMs = { memory: 10 * 60_000, disk: 90 * 60_000 };
const mostInside = 20;
const named = 3;
const rowHigh = 44;
const clearHigh = 32;
const lift = 10;
const narrowPx = 380;
const diskColours = /** @type {Readonly<Record<string, string>>} */ ({ builds: "#a78bfa", films: "#6f8ff0", apps: "#63bfd0", downloads: "#d59ae0", data: "#86bf9c" });
const colours = ["#8ec5ee", "#b9c47c", "#b673b4", "#4f9f8c", "#cdbfae"];
const shorter = /** @type {Readonly<Record<string, string>>} */ ({ builds: "Old builds", films: "Films, TV", apps: "Apps", rest: "System" });

/** @param {unknown} one @returns {one is Record<string, any>} */
const isThing = (one) => typeof one === "object" && one !== null && !Array.isArray(one);
/** @param {unknown} one */
const isSize = (one) => typeof one === "number" && Number.isFinite(one) && one >= 0;
/** @param {unknown} one */
const isInside = (one) => isThing(one) && typeof one.name === "string" && isSize(one.mb);
/** @param {unknown} one */
const isPart = (one) => isThing(one) && typeof one.id === "string" && typeof one.name === "string" && isSize(one.mb) && typeof one.atLeast === "boolean" && Array.isArray(one.inside) && one.inside.every(isInside);
/** @param {unknown} one */
const isSide = (one) => one === null || (isThing(one) && typeof one.at === "string" && Number.isFinite(Date.parse(one.at)) && isSize(one.totalMB) && one.totalMB > 0 && isSize(one.freeMB) && isSize(one.alertMB) && Array.isArray(one.parts) && one.parts.every(isPart));

/**
 * @param {unknown} reply
 * @returns {reply is Use}
 */
export function isUse(reply) {
  return isThing(reply) && isSide(reply.memory) && isSide(reply.disk) && isThing(reply.measuring) && typeof reply.measuring.memory === "boolean" && typeof reply.measuring.disk === "boolean" && isThing(reply.why) && [reply.why.memory, reply.why.disk].every((why) => why === null || typeof why === "string");
}

/**
 * @param {What} id
 * @param {number} mb
 */
function headSize(id, mb) {
  return id === "disk" ? String(Math.round(mb / 1024)) : (mb / 1024).toFixed(1);
}

/**
 * @param {What} id
 * @param {number} mb
 */
export function sizeWords(id, mb) {
  return mb < (id === "disk" ? 1023.5 : 100) ? `${Math.round(mb)} MB` : `${headSize(id, mb)} GB`;
}

/** @param {number} mb */
function insideSize(mb) {
  const gb = mb / 1024;
  return mb < 1023.5 ? `${Math.round(mb)} MB` : `${gb < 9.95 ? Number(gb.toFixed(1)) : Math.round(gb)} GB`;
}

/**
 * @param {string} at
 * @param {number} now
 */
export function measuredWords(at, now) {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return "Measured just now";
  if (minutes < 60) return `Measured ${minutes} min ago`;
  return minutes < 24 * 60 ? `Measured ${Math.floor(minutes / 60)} h ago` : "Measured over a day ago";
}

/**
 * @param {Status} status
 * @param {Use | null} use
 * @returns {Room[]}
 */
export function roomsOf(status, use) {
  const plain = { memory: { total: status.memoryTotalMB, free: status.memoryAvailableMB }, disk: { total: status.diskTotalGB * 1024, free: status.diskAvailableGB * 1024 } };
  return sides.map(({ id, name }) => {
    const side = use?.[id] ?? null;
    const { total, free } = side === null ? plain[id] : { total: side.totalMB, free: Math.min(side.freeMB, side.totalMB) };
    return { id, name, total, free, side, low: free / total < 1 - lineAt[name] || (side !== null && free < side.alertMB) };
  });
}

/**
 * @param {What} id
 * @param {Side} side
 * @param {boolean} low
 * @returns {Layer[]}
 */
export function layersOf(id, side, low) {
  const free = Math.min(side.freeMB, side.totalMB);
  const above = Math.max(0, free - side.alertMB);
  const clear = (/** @type {string} */ key, /** @type {string} */ name, /** @type {string} */ says, /** @type {number} */ mb, /** @type {string} */ colour) => ({ key, name, short: name, says, atLeast: false, colour, clear: true, mb, part: null });
  const known = side.parts.filter((part) => part.mb > 0).map((part, i) => ({ key: part.id, name: part.name, short: (id === "disk" || part.id === "rest" ? shorter[part.id] : undefined) ?? part.name, says: sizeWords(id, part.mb), atLeast: part.atLeast, colour: part.id === "rest" ? "#8089a0" : (id === "disk" ? diskColours[part.id] : undefined) ?? colours[i % colours.length], clear: false, mb: part.mb, part }));
  return [
    clear("alert", "Alert", above > 0 ? `in ${sizeWords(id, above)}` : "now", Math.min(free, side.alertMB), low ? "var(--bad)" : "color-mix(in srgb, var(--bad) 62%, #0d101a)"),
    ...(above > 0 ? [clear("free", "Free above that", sizeWords(id, above), above, low ? "var(--warm)" : "rgba(201, 211, 230, 0.5)")] : []),
    ...known,
  ];
}

/**
 * @param {Layer[]} layers
 * @returns {Layer[]}
 */
export function namedAtRest(layers) {
  const parts = layers.filter((one) => !one.clear);
  const rest = parts.find((one) => one.key === "rest");
  const first = parts.filter((one) => one !== rest).slice(0, named);
  const keep = rest !== undefined && (first.length < named || rest.mb > first[0].mb) ? [...first.slice(0, named - 1), rest] : first;
  return [layers[0], ...keep];
}

/**
 * @param {number[]} wanted
 * @param {number[]} tall
 * @param {number} high
 */
export function spread(wanted, tall, high) {
  const at = [...wanted];
  for (let i = 0; i < at.length; i += 1) at[i] = Math.max(at[i], i === 0 ? 16 : at[i - 1] + tall[i - 1]);
  for (let i = at.length - 1; i >= 0; i -= 1) at[i] = Math.min(at[i], i === at.length - 1 ? high + 20 - tall[i] : at[i + 1] - tall[i]);
  return at;
}

/**
 * @param {Layer[]} layers
 * @param {{ total: number, wide: number, deep: number, gap: number, tall: number }} look
 */
function placed(layers, { total, wide, deep, gap, tall }) {
  let top = 1;
  const rows = layers.map((one) => {
    const thick = Math.max(2.5, (one.mb / total) * tall);
    const row = { one, thick, y: top + thick + deep * 2, mid: top + deep + thick / 2 };
    top += thick + gap;
    return row;
  });
  return { rows, wide, deep, high: top - gap + deep * 2 + 2 };
}

/**
 * @param {ReturnType<typeof placed>["rows"][number]} row
 * @param {{ cx: number, wide: number, deep: number, down: number }} look
 */
function slab({ one, thick, y }, { cx, wide, deep, down }) {
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ up) => `${(cx + (u - v) * wide).toFixed(1)},${(down + y - deep * 2 + (u + v) * deep - up).toFixed(1)}`;
  const group = shape("g", { class: one.clear ? "room-slab room-clear" : "room-slab" });
  group.style.setProperty("--c", one.colour);
  group.append(
    shape("polygon", { class: "room-left", points: [at(0, 1, 0), at(1, 1, 0), at(1, 1, thick), at(0, 1, thick)].join(" ") }),
    shape("polygon", { class: "room-right", points: [at(1, 0, 0), at(1, 1, 0), at(1, 1, thick), at(1, 0, thick)].join(" ") }),
    shape("polygon", { class: "room-top", points: [at(0, 0, thick), at(1, 0, thick), at(1, 1, thick), at(0, 1, thick)].join(" ") }),
  );
  return group;
}

/**
 * @param {string} colour
 * @param {string} d
 */
function leader(colour, d) {
  const line = shape("path", { class: "room-leader", d });
  line.style.setProperty("--c", colour);
  return line;
}

/** @param {Layer} one */
function amount(one) {
  const words = made("span", "room-amount");
  if (one.atLeast) words.append(made("small", "", "at least"), " ");
  words.append(one.says);
  return words;
}

/**
 * @param {Room & { side: Side }} room
 * @param {boolean} narrow
 */
function restStack(room, narrow) {
  const layers = layersOf(room.id, room.side, room.low);
  const wide = narrow ? 31 : 40;
  const cx = wide + 6;
  const { rows, deep, high } = placed(layers, { total: room.total, wide, deep: 14, gap: 13, tall: 112 });
  const edge = cx + wide;
  const box = made("span", "room-rest");
  const svg = shape("svg", { width: edge + 14, height: high.toFixed(1), viewBox: `0 0 ${edge + 14} ${high.toFixed(1)}`, "aria-hidden": "true" });
  svg.append(...[...rows].reverse().map((row) => slab(row, { cx, wide, deep, down: 0 })));
  const shown = namedAtRest(layers).flatMap((one) => rows.filter((row) => row.one === one));
  const heights = spread(shown.map((row) => row.mid), shown.map((row) => (row.one.atLeast ? 55 : 38)), high);
  const labels = shown.map(({ one, mid }, i) => {
    svg.append(leader(one.colour, `M${edge + 2} ${mid.toFixed(1)}h2l5 ${(heights[i] - mid).toFixed(1)}h3`));
    const label = made("span", "room-label");
    label.style.setProperty("--y", `${heights[i].toFixed(1)}px`);
    label.append(made("span", "room-short", one.short), amount(one));
    if (one.key === "alert" && room.low) label.classList.add(one.says === "now" ? "room-now" : "room-near");
    return label;
  });
  box.style.setProperty("--x", `${edge + 14}px`);
  box.append(svg, ...labels);
  return box;
}

/** @param {Room & { side: Side }} room */
function strip(room) {
  const box = made("span", "room-strip");
  const layers = layersOf(room.id, room.side, room.low);
  for (const one of [...layers.filter((layer) => !layer.clear), ...layers.filter((layer) => layer.clear).reverse()]) {
    const bit = made("span", one.clear ? "room-bit room-bit-clear" : "room-bit");
    bit.style.setProperty("--c", one.colour);
    bit.style.setProperty("--n", one.mb.toFixed(0));
    box.append(bit);
  }
  return box;
}

/**
 * @param {Room} room
 * @param {Layer} one
 */
function insideOf(room, one) {
  const box = made("div", "room-inside");
  box.style.setProperty("--c", one.colour);
  box.append(made("h4", "", one.name));
  const all = (one.part?.inside ?? []).filter((each) => each.mb >= 0.5);
  if (all.length === 0) {
    box.append(made("p", "", `${Math.max(1, Math.round((one.mb / room.total) * 100))}% of the ${room.name.toLowerCase()}`));
    return box;
  }
  const over = all.length > mostInside ? all.slice(mostInside - 1) : [];
  const shown = over.length === 0 ? all : [...all.slice(0, mostInside - 1), { name: `${over.length} more`, mb: over.reduce((sum, each) => sum + each.mb, 0) }];
  const list = made("ul", "");
  for (const each of shown) {
    const row = made("li", "", each.name);
    row.append(made("span", "", insideSize(each.mb)));
    list.append(row);
  }
  box.append(list);
  return box;
}

/**
 * @param {Room & { side: Side }} room
 * @param {boolean} narrow
 * @param {{ pick: (key: string) => void, measure: () => void }} go
 */
function openStack(room, narrow, go) {
  const layers = layersOf(room.id, room.side, room.low);
  const wide = narrow ? 42 : 56;
  const cx = wide + 1;
  const edge = cx + wide;
  const { rows, deep, high: tall } = placed(layers, { total: room.total, wide, deep: 20, gap: 21, tall: 134 });
  const rowsHigh = layers.reduce((sum, one) => sum + (one.clear ? clearHigh : rowHigh), 0);
  const high = Math.ceil(Math.max(tall, rowsHigh));
  const down = (high - tall) / 2;
  const box = made("div", "room-shown");
  const picture = made("div", "room-split");
  const svg = shape("svg", { width: edge + 24, height: high, viewBox: `0 0 ${edge + 24} ${high}`, "aria-hidden": "true" });
  const names = made("div", "room-names");
  /** @type {{ one: Layer, art: SVGElement, line: SVGElement, name: HTMLElement, way: (up: number) => string }[]} */
  const drawn = [];
  let y = (high - rowsHigh) / 2;
  for (const row of rows) {
    const { one } = row;
    const centre = y + (one.clear ? clearHigh : rowHigh) / 2;
    y += one.clear ? clearHigh : rowHigh;
    const way = (/** @type {number} */ up) => `M${edge + 3} ${(row.mid + down - up).toFixed(1)}h4l10 ${(centre - row.mid - down + up).toFixed(1)}h7`;
    const art = slab(row, { cx, wide, deep, down });
    const line = leader(one.colour, way(0));
    const name = made(one.clear ? "div" : "button", one.clear ? `room-name room-name-clear${room.low ? ` room-name-${one.key}` : ""}` : "room-name");
    name.append(made("span", "room-who", one.name), one.key === "alert" ? made("span", "room-amount", `under ${sizeWords(room.id, room.side.alertMB)}`) : amount(one));
    if (!one.clear) {
      name.setAttribute("type", "button");
      name.dataset.room = `who-${one.key}`;
      name.style.setProperty("--c", one.colour);
      name.addEventListener("click", () => go.pick(one.key));
      art.classList.add("room-can");
      art.addEventListener("click", () => go.pick(one.key));
    }
    names.append(name);
    drawn.push({ one, art, line, name, way });
  }
  svg.append(...[...drawn].reverse().flatMap(({ line, art }) => [line, art]));
  picture.append(svg, names);
  const inside = made("div", "room-in");
  const foot = made("div", "room-foot");
  const said = made("span", "");
  said.setAttribute("role", "status");
  const why = made("p", "room-why");
  const again = made("button", "room-again", "Measure again");
  again.setAttribute("type", "button");
  again.dataset.room = "measure";
  again.addEventListener("click", go.measure);
  foot.append(said, again);
  box.append(picture, inside, foot, why);
  return {
    box,
    /** @param {string | null} lit */
    light(lit) {
      const chosen = drawn.find(({ one }) => one.part !== null && one.key === lit) ?? null;
      for (const each of drawn) {
        const up = each === chosen;
        each.art.classList.toggle("room-up", up);
        each.line.setAttribute("d", each.way(up ? lift : 0));
        for (const part of [each.art, each.line]) part.classList.toggle("room-dim", chosen !== null && !up);
        if (!each.one.clear) each.name.setAttribute("aria-pressed", String(up));
      }
      inside.replaceChildren(...(chosen === null ? [] : [insideOf(room, chosen.one)]));
    },
    /** @param {{ words: string, measuring: boolean, why: string }} foot */
    say({ words, measuring, why: reason }) {
      if (said.textContent !== words) said.textContent = words;
      again.setAttribute("aria-disabled", String(measuring));
      why.textContent = reason;
      why.hidden = reason === "";
    },
  };
}

/** @param {Room} room */
function head(room) {
  const words = made("span", "room-head");
  words.append(made("span", "room-name-of", room.name), made("strong", "", `${headSize(room.id, room.free)} GB`), made("span", "room-of", `free of ${headSize(room.id, room.total)}`));
  if (room.side !== null) {
    const mark = shape("svg", { class: "room-mark", width: 14, height: 14, viewBox: "0 0 12 12", "aria-hidden": "true" });
    mark.append(shape("path", { d: "m2.5 4.5 3.5 3.5 3.5-3.5" }));
    words.append(mark);
  }
  return words;
}

/**
 * @param {{
 *   box: HTMLElement,
 *   ask: () => Promise<Got>,
 *   measure: (what: What) => Promise<Got>,
 *   inView: () => boolean,
 *   changed: () => void,
 * }} hub
 */
export function createRoom({ box, ask, measure, inView, changed }) {
  /** @type {Status | null} */ let status = null;
  /** @type {Use | null} */ let use = null;
  /** @type {What | null} */ let open = null;
  /** @type {string | null} */ let lit = null;
  /** @type {ReturnType<typeof openStack> | null} */ let opened = null;
  /** @type {ReturnType<typeof setTimeout> | undefined} */ let timer;
  /** @type {number | null} */ let since = null;
  /** @type {Set<What>} */ const pressed = new Set();
  /** @type {Partial<Record<What, string>>} */ const wrong = {};
  const old = { memory: made("p", "room-old"), disk: made("p", "room-old") };
  const under = made("p", "room-why");
  let key = "";
  let failed = false;
  let asking = false;
  let turn = 0;
  let readAt = 0;
  let askedAt = -askEveryMs;

  window.addEventListener("resize", () => draw());

  const late = () => since !== null && Date.now() - since >= measuringMostMs;
  const measuring = (/** @type {What} */ id) => pressed.has(id) || use?.measuring[id] === true;
  const rooms = () => (status === null ? [] : roomsOf(status, use));

  /** @param {Room[]} all */
  function missing(all) {
    const gone = all.filter((room) => room.side === null);
    if (gone.length === 0) return "";
    if (gone.some((room) => measuring(room.id))) return gone.length === 2 ? "Measuring what uses them" : "Measuring what uses it";
    if (failed) return gone.length === 2 ? "What uses them couldn't be read" : "What uses it couldn't be read";
    const whys = [...new Set(gone.map((room) => use?.why[room.id] ?? "").filter((why) => why !== ""))];
    return whys.length > 0 ? whys.join(". ") : use !== null ? "Not measured yet" : "";
  }

  function say() {
    const now = Date.now();
    const all = rooms();
    under.textContent = missing(all);
    under.hidden = under.textContent === "";
    for (const room of all) {
      const at = room.side?.at;
      old[room.id].textContent = at === undefined ? "" : measuredWords(at, now);
      old[room.id].hidden = at === undefined || now - Date.parse(at) < oldMs[room.id];
    }
    const side = open === null ? null : use?.[open] ?? null;
    if (open !== null && side !== null) opened?.say({ words: measuring(open) ? "Measuring" : wrong[open] ?? measuredWords(side.at, now), measuring: measuring(open), why: use?.why[open] ?? "" });
  }

  /** @param {boolean} [moved] */
  function draw(moved = false) {
    const all = rooms();
    const narrow = window.innerWidth < narrowPx;
    const next = JSON.stringify([all, open, narrow]);
    if (next !== key) {
      key = next;
      const held = /** @type {HTMLElement | null} */ (document.activeElement);
      const focus = held !== null && box.contains(held) ? held.dataset.room : undefined;
      build(all, narrow);
      if (moved) opened?.box.classList.add("room-comes");
      if (focus !== undefined) /** @type {HTMLElement[]} */ ([...box.querySelectorAll("[data-room]")]).find((one) => one.dataset.room === focus)?.focus({ preventScroll: true });
    }
    opened?.light(lit);
    say();
    changed();
  }

  /**
   * @param {Room[]} all
   * @param {boolean} narrow
   */
  function build(all, narrow) {
    opened = null;
    const wide = all.find((room) => room.id === open && room.side !== null);
    const none = all.every((room) => room.side === null);
    box.className = wide === undefined ? "room-pair" : "room-one";
    box.hidden = all.length === 0;
    box.replaceChildren(...all.map((room) => {
      const part = made("section", room.low ? "room-low" : "");
      const { side } = room;
      if (side === null) {
        const plain = made("div", "room-plain");
        plain.append(head(room));
        if (room.total > 0) plain.append(usedBar({ used: Math.min(1, Math.max(0, 1 - room.free / room.total)), line: lineAt[room.name] }));
        part.append(plain);
        if (!none) part.append(under);
        return part;
      }
      const full = { ...room, side };
      const button = made("button", "room-tog");
      button.setAttribute("type", "button");
      button.dataset.room = `tog-${room.id}`;
      button.setAttribute("aria-expanded", String(room === wide));
      button.setAttribute("aria-label", `${room.name}, ${headSize(room.id, room.free)} of ${headSize(room.id, room.total)} GB free${room.low ? ", low" : ""}, what uses it`);
      button.append(head(room));
      if (wide === undefined) button.append(restStack(full, narrow));
      else if (room !== wide) button.append(strip(full));
      button.addEventListener("click", () => {
        open = open === room.id ? null : room.id;
        lit = null;
        draw(true);
      });
      part.append(button);
      if (room === wide) {
        opened = openStack(full, narrow, {
          pick(which) {
            lit = lit === which ? null : which;
            opened?.light(lit);
          },
          measure: () => void press(room.id),
        });
        part.append(opened.box);
      } else part.append(old[room.id]);
      return part;
    }), ...(none && all.length > 0 ? [under] : []));
  }

  /** @param {Use | null} next */
  function take(next) {
    if (next !== null) {
      for (const { id } of sides) if (next[id]?.at !== use?.[id]?.at) delete wrong[id];
      readAt = Date.now();
    }
    use = next;
    if (use === null || !(use.measuring.memory || use.measuring.disk)) since = null;
    else since ??= Date.now();
  }

  function follow() {
    clearTimeout(timer);
    if (since === null || late()) return;
    timer = setTimeout(() => void read(), measuringEveryMs);
  }

  async function read() {
    if (asking || !inView()) return;
    asking = true;
    askedAt = Date.now();
    const mine = turn;
    const got = await ask();
    asking = false;
    if (mine !== turn) return;
    const reply = "reply" in got ? got.reply : null;
    const refused = "status" in got && got.status >= 400 && got.status < 500;
    failed = !isUse(reply) && !refused;
    if (isUse(reply)) take(reply);
    else if (refused || Date.now() - readAt >= keepMs) take(null);
    draw();
    follow();
  }

  /** @param {What} id */
  async function press(id) {
    if (measuring(id)) return;
    delete wrong[id];
    pressed.add(id);
    turn += 1;
    asking = false;
    since = Date.now();
    say();
    const mine = turn;
    const got = await measure(id);
    pressed.delete(id);
    if (mine !== turn) return;
    if ("text" in got) {
      wrong[id] = got.text;
      since = use?.measuring.memory || use?.measuring.disk ? Date.now() : null;
    } else if (isUse(got.reply)) {
      since = null;
      take(got.reply);
    }
    draw();
    if ("text" in got || isUse(got.reply)) follow();
    else await read();
  }

  return {
    /** @param {Status | null} next */
    status(next) {
      status = next;
      draw();
    },
    look() {
      if (Date.now() - readAt >= askEveryMs * 2) since = null;
      if (Date.now() - askedAt >= askEveryMs) void read();
      else follow();
    },
    forget() {
      turn += 1;
      asking = false;
      askedAt = -askEveryMs;
      failed = false;
      clearTimeout(timer);
      take(null);
      draw();
    },
    low: () => rooms().filter((room) => room.low).map((room) => room.name),
  };
}
