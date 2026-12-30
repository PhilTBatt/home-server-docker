// @ts-check

import { kindWords } from "./wall-devices.js";
import { readHouseMap } from "./wall-house.js";
import { boxOf, cellAt, devicesHelp, hiddenNames, houseSummary, mostRoomName, nameRows, nameSpots, nearestCell, rectFrom, roomProblem, roomsBody, roomsHelp, spotOf, trayEmptyWords, withRoom, withoutRoom } from "./house-edit.js";

/**
 * @typedef {import("./wall-house.js").HouseMapPage} HouseMapPage
 * @typedef {import("./house-edit.js").Room} Room
 * @typedef {{ kind: "draw", pointer: number, start: import("./house-edit.js").Cell | null, index: number | null, moved: boolean } | { kind: "move", pointer: number, id: string, moved: boolean, x: number, y: number, offX: number, offY: number } | { kind: "tray", pointer: number, id: string, moved: boolean, x: number, y: number } | { kind: "drop", pointer: number }} Drag
 * @typedef {{ load: () => Promise<void | false | null>, busy: () => boolean }} HouseCard
 */

export const phoneLabelRows = nameRows;

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function byId(id) {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`Missing #${id}`);
  return element;
}

/**
 * @param {string} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElement}
 */
function made(tag, className, text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

/**
 * @param {unknown} value
 * @returns {string}
 */
function errorOf(value) {
  return typeof value === "object" && value !== null && typeof (/** @type {{ error?: unknown }} */ (value).error) === "string" ? String(/** @type {{ error: string }} */ (value).error) : "";
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDamaged(value) {
  return typeof value === "object" && value !== null && /** @type {{ damaged?: unknown }} */ (value).damaged === true && errorOf(value) !== "";
}

/** @returns {HouseCard} */
export function createHouseCard() {
  const card = byId("house-map");
  const summary = byId("house-map-summary");
  const plan = byId("house-map-plan");
  const roomsButton = /** @type {HTMLButtonElement} */ (byId("house-map-rooms-mode"));
  const devicesButton = /** @type {HTMLButtonElement} */ (byId("house-map-devices-mode"));
  const form = /** @type {HTMLFormElement} */ (byId("house-map-room-form"));
  const nameInput = /** @type {HTMLInputElement} */ (byId("house-map-room-name"));
  const cancelButton = /** @type {HTMLButtonElement} */ (byId("house-map-room-cancel"));
  const deleteButton = /** @type {HTMLButtonElement} */ (byId("house-map-room-delete"));
  const takeOffButton = /** @type {HTMLButtonElement} */ (byId("house-map-take-off"));
  const help = byId("house-map-help");
  const tray = byId("house-map-tray");
  const status = byId("house-map-status");
  const ghost = made("div", "hc-ghost");
  ghost.hidden = true;
  document.body.append(ghost);
  nameInput.maxLength = mostRoomName;

  /** @type {HouseMapPage | null} */
  let page = null;
  /** @type {"rooms" | "devices"} */
  let mode = "devices";
  /** @type {{ rect: Omit<Room, "name">, replacing: number | null } | null} */
  let draft = null;
  /** @type {string | null} */
  let picked = null;
  /** @type {string | null} */
  let selected = null;
  /** @type {Drag | null} */
  let drag = null;
  let busy = false;
  const editing = () => busy || drag !== null || draft !== null || picked !== null;

  /** @returns {Room[]} */
  const rooms = () => (page?.rooms ?? []).map((room) => ({ name: room.name, x: room.x, y: room.y, width: room.width, height: room.height }));

  /**
   * @param {PointerEvent} event
   * @returns {{ x: number, y: number, width: number, height: number }}
   */
  const inPlan = (event) => {
    const box = plan.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top, width: box.width, height: box.height };
  };

  const drawDraft = () => {
    const shown = plan.querySelector(".hc-draft");
    if (!(shown instanceof HTMLElement)) return;
    shown.hidden = draft === null;
    if (draft !== null) Object.assign(shown.style, boxOf(draft.rect));
  };

  const draw = () => {
    if (page === null) return;
    summary.textContent = houseSummary(page);
    roomsButton.setAttribute("aria-pressed", String(mode === "rooms"));
    devicesButton.setAttribute("aria-pressed", String(mode === "devices"));
    plan.classList.toggle("hc-drawing", mode === "rooms");
    const names = nameSpots(page.placed, page.rooms, plan.getBoundingClientRect().width);
    help.textContent = mode === "rooms" ? roomsHelp : `${devicesHelp}${hiddenNames(names.filter((one) => one === null).length)}`;
    const draftBox = made("div", "hc-draft");
    draftBox.hidden = true;
    plan.replaceChildren(
      ...page.rooms.map((room, index) => {
        const one = made("div", `hc-room${draft?.replacing === index ? " hc-selected" : ""}`);
        one.dataset.index = String(index);
        Object.assign(one.style, boxOf(room));
        one.append(made("span", "hc-room-name", room.name));
        return one;
      }),
      draftBox,
      ...page.placed.map((device, i) => {
        const one = made("div", `hc-dot hc-${device.online === true ? "on" : device.online === false ? "off" : "unknown"}${selected === device.id ? " hc-selected" : ""}`);
        one.dataset.id = device.id;
        Object.assign(one.style, spotOf(device));
        one.append(made("span", "hc-pip"));
        const spot = names[i];
        if (spot !== null) {
          const label = made("span", `hc-label${spot.up ? " hc-up" : ""}`);
          label.append(...spot.lines.map((line) => made("span", "hc-label-line", line)));
          Object.assign(label.style, { left: `${spot.left}px`, ...(spot.top === null ? {} : { top: `${spot.top}px`, bottom: "auto" }) });
          one.append(label);
        }
        return one;
      }),
    );
    drawDraft();
    const chosen = page.placed.find((device) => device.id === selected);
    takeOffButton.hidden = mode !== "devices" || chosen === undefined;
    if (chosen !== undefined) takeOffButton.textContent = `Take ${chosen.name} off the map`;
    tray.hidden = mode !== "devices";
    tray.replaceChildren(
      ...(page.waiting.length === 0 ? [made("li", "small", trayEmptyWords(page))] : page.waiting.map((device) => {
        const one = made("li", `hc-wait${device.found !== null ? " hc-found" : ""}${picked === device.id ? " hc-picked" : ""}`);
        one.dataset.id = device.id;
        const handle = made("span", "hc-handle", "Drag");
        handle.setAttribute("aria-hidden", "true");
        const words = made("div", "hc-wait-words");
        words.append(made("strong", "", device.name), made("span", "small", ` ${kindWords[device.kind]}${device.online === true ? ", here now" : ""}`));
        if (device.found !== null) words.append(made("p", "small hc-found-line", `Found by the explorer. ${device.found}`));
        one.append(handle, words);
        return one;
      })),
      ...(page.more > 0 ? [made("li", "small", `and ${page.more} more: place some to see them.`)] : []),
    );
    form.hidden = draft === null || mode !== "rooms";
    deleteButton.hidden = draft?.replacing === null || draft === null;
  };

  /**
   * @param {string} method
   * @param {string} url
   * @param {unknown} body
   * @param {string} done
   * @returns {Promise<void>}
   */
  const send = async (method, url, body, done) => {
    if (busy) return;
    busy = true;
    status.textContent = "Saving...";
    try {
      const response = await fetch(url, body === undefined ? { method } : { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) {
        const reply = await response.json().catch(() => null);
        status.textContent = `Couldn't save: ${errorOf(reply) || `the API replied ${response.status}`}.`;
        return;
      }
      status.textContent = done;
      draft = null;
      picked = null;
      selected = null;
      busy = false;
      await load();
    } catch {
      status.textContent = "Couldn't reach the API.";
    } finally {
      busy = false;
      draw();
    }
  };

  /**
   * @param {string} id
   * @param {import("./house-edit.js").Cell} cell
   */
  const place = (id, cell) => send("PUT", `/api/house-map/devices/${encodeURIComponent(id)}`, { x: cell.x, y: cell.y }, "Placed.");

  /** @param {string} id */
  const takeOff = (id) => send("DELETE", `/api/house-map/devices/${encodeURIComponent(id)}`, undefined, "Taken off the map.");

  /** @param {Room[]} next */
  const saveRooms = (next) => send("PUT", "/api/house-map/rooms", roomsBody(next), "Rooms saved.");

  async function load() {
    /** @type {Response} */
    let response;
    /** @type {unknown} */
    let reply;
    try {
      response = await fetch("/api/house-map");
      reply = await response.json().catch(() => null);
    } catch {
      summary.textContent = "Couldn't reach the API.";
      return false;
    }
    if (editing()) return null;
    if (response.status === 404) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    if (!response.ok && isDamaged(reply)) {
      summary.textContent = `${errorOf(reply)}.${page === null ? "" : " This is the map as it was last read."}`;
      return false;
    }
    const read = response.ok ? readHouseMap(reply) : null;
    if (read === null) {
      page = null;
      plan.replaceChildren();
      tray.replaceChildren();
      summary.textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load the house map: ${errorOf(reply) || `the API replied ${response.status}`}.`;
      return false;
    }
    page = read.page;
    draw();
  }

  /** @param {"rooms" | "devices"} next */
  const setMode = (next) => {
    mode = next;
    draft = null;
    picked = null;
    selected = null;
    status.textContent = "";
    draw();
  };
  roomsButton.addEventListener("click", () => setMode("rooms"));
  devicesButton.addEventListener("click", () => setMode("devices"));
  cancelButton.addEventListener("click", () => {
    draft = null;
    status.textContent = "";
    draw();
  });
  deleteButton.addEventListener("click", () => {
    if (draft === null || draft.replacing === null) return;
    void saveRooms(withoutRoom(rooms(), draft.replacing));
  });
  takeOffButton.addEventListener("click", () => {
    if (selected !== null) void takeOff(selected);
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (draft === null) return;
    const room = { ...draft.rect, name: nameInput.value };
    const problem = roomProblem(rooms(), room, draft.replacing);
    if (problem !== "") {
      status.textContent = problem;
      return;
    }
    void saveRooms(withRoom(rooms(), room, draft.replacing));
  });

  plan.addEventListener("pointerdown", (event) => {
    if (page === null || busy || drag !== null) return;
    const at = inPlan(event);
    const target = event.target instanceof Element ? event.target : null;
    if (mode === "rooms") {
      const room = target?.closest(".hc-room");
      const index = room instanceof HTMLElement && room.dataset.index !== undefined ? Number(room.dataset.index) : null;
      drag = { kind: "draw", pointer: event.pointerId, start: cellAt(at.x, at.y, at.width, at.height), index, moved: false };
    } else {
      const dot = target?.closest(".hc-dot");
      if (dot instanceof HTMLElement && dot.dataset.id !== undefined) drag = { kind: "move", pointer: event.pointerId, id: dot.dataset.id, moved: false, x: at.x, y: at.y, offX: at.x - (parseFloat(dot.style.left) / 100) * at.width, offY: at.y - (parseFloat(dot.style.top) / 100) * at.height };
      else if (picked !== null) drag = { kind: "drop", pointer: event.pointerId };
      else return;
    }
    plan.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  plan.addEventListener("pointermove", (event) => {
    if (drag === null || drag.pointer !== event.pointerId) return;
    const at = inPlan(event);
    if (drag.kind === "draw" && drag.start !== null) {
      const cell = nearestCell(at.x, at.y, at.width, at.height);
      if (cell.x === drag.start.x && cell.y === drag.start.y && !drag.moved) return;
      drag.moved = true;
      draft = { rect: rectFrom(drag.start, cell), replacing: null };
      form.hidden = true;
      drawDraft();
    }
    if (drag.kind === "move") {
      if (!drag.moved && Math.hypot(at.x - drag.x, at.y - drag.y) < 8) return;
      drag.moved = true;
      const dot = plan.querySelector(`.hc-dot[data-id="${drag.id}"]`);
      if (dot instanceof HTMLElement) Object.assign(dot.style, { left: `${((at.x - drag.offX) / at.width) * 100}%`, top: `${((at.y - drag.offY) / at.height) * 100}%` });
    }
  });

  plan.addEventListener("pointerup", (event) => {
    if (drag === null || drag.pointer !== event.pointerId) return;
    const one = drag;
    drag = null;
    const at = inPlan(event);
    const cell = cellAt(at.x, at.y, at.width, at.height);
    if (one.kind === "draw") {
      if (one.moved && draft !== null) {
        nameInput.value = "";
        const problem = draft.rect.width < 2 || draft.rect.height < 2 ? "A room is at least 2 squares each way: drag a bigger box." : "";
        status.textContent = problem;
        if (problem !== "") draft = null;
        draw();
        if (draft !== null) nameInput.focus();
        return;
      }
      if (one.index !== null && page !== null) {
        const room = page.rooms[one.index];
        draft = { rect: { x: room.x, y: room.y, width: room.width, height: room.height }, replacing: one.index };
        nameInput.value = room.name;
        status.textContent = "";
        draw();
        return;
      }
      return;
    }
    if (one.kind === "move") {
      if (!one.moved) {
        selected = selected === one.id ? null : one.id;
        draw();
        return;
      }
      if (cell === null) void takeOff(one.id);
      else void place(one.id, cellAt(at.x - one.offX, at.y - one.offY, at.width, at.height) ?? cell);
      return;
    }
    if (one.kind === "drop" && picked !== null && cell !== null) void place(picked, cell);
  });

  plan.addEventListener("pointercancel", () => {
    drag = null;
    draw();
  });

  tray.addEventListener("pointerdown", (event) => {
    if (page === null || busy || drag !== null) return;
    const target = event.target instanceof Element ? event.target : null;
    const item = target?.closest(".hc-wait");
    if (!(item instanceof HTMLElement) || item.dataset.id === undefined) return;
    drag = { kind: "tray", pointer: event.pointerId, id: item.dataset.id, moved: false, x: event.clientX, y: event.clientY };
    if (event.pointerType === "mouse" || target?.closest(".hc-handle") !== null) {
      item.setPointerCapture(event.pointerId);
      event.preventDefault();
    }
  });

  tray.addEventListener("pointermove", (event) => {
    if (drag === null || drag.kind !== "tray" || drag.pointer !== event.pointerId) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 8) return;
    drag.moved = true;
    const name = page?.waiting.find((device) => device.id === (drag?.kind === "tray" ? drag.id : ""))?.name ?? "";
    ghost.textContent = name;
    ghost.hidden = false;
    Object.assign(ghost.style, { left: `${event.clientX}px`, top: `${event.clientY}px` });
  });

  tray.addEventListener("pointerup", (event) => {
    if (drag === null || drag.kind !== "tray" || drag.pointer !== event.pointerId) return;
    const one = drag;
    drag = null;
    ghost.hidden = true;
    if (!one.moved) {
      picked = picked === one.id ? null : one.id;
      status.textContent = picked === null ? "" : "Now tap the plan where it goes.";
      draw();
      return;
    }
    const box = plan.getBoundingClientRect();
    const cell = cellAt(event.clientX - box.left, event.clientY - box.top, box.width, box.height);
    if (cell !== null) void place(one.id, cell);
  });

  tray.addEventListener("pointercancel", () => {
    drag = null;
    ghost.hidden = true;
  });

  return { load, busy: editing };
}
