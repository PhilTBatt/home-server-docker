// @ts-check

import { itemBox, pointerIdleMs, wordsRoom } from "./wall-cards.js";
import { createHandFeed, createHands, frameOffset, handsOn, handsTree, heldReach, keepHeldIn, nearOf, nearShown, pageSections, pickOf, restAfterMs, sideClass, slotOrder, spotOfTransform } from "./wall-hands.js";
import { isHandsDrawer } from "./wall-preact.js";
import { spunSlots } from "./wall-wand.js";

/**
 * @typedef {import("./wall-hands.js").Box} Box
 * @typedef {import("./wall-hands.js").Spot} Spot
 * @typedef {import("./wall-hands.js").Zoom} Zoom
 * @typedef {import("./wall-hands.js").Effect} Effect
 * @typedef {import("./wall-hands.js").HandGesture} HandGesture
 * @typedef {import("./wall-hands.js").HandsTree} HandsTree
 * @typedef {import("./wall-hands.js").HandsView} HandsView
 * @typedef {import("./wall-hands.js").HeldWords} HeldWords
 * @typedef {{ kind: string, key: string, box: Box }} Reached
 * @typedef {HandGesture | { kind: "aim", x: number, y: number }} Signal
 * @typedef {(signal: Signal, now: number) => boolean} Divert
 * @typedef {{ observe: (element: Element) => void, unobserve: (element: Element) => void, disconnect: () => void }} Watcher
 * @typedef {{ count: number, ring: import("./wall-hands.js").Ring, order: { element: HTMLElement, index: number }[], clear: boolean }} Spun
 * @typedef {{ layer: HTMLElement, stage: HTMLElement, items: HTMLElement, card: HTMLElement, picture: () => unknown, views: () => unknown, loaded: () => unknown, still: () => boolean, shown: () => boolean, reached: () => Reached | null, boxes: () => Reached[], opened: () => string | null, room: () => { ring: import("./wall-hands.js").Ring | null, count: number, zoomable: boolean }, privateNow: () => string[], spin: () => { spin: number, busy: boolean }, zoom: () => Zoom | null, openItem: (key: string) => void, closePage: () => void, setSpin: (spin: number) => void, setZoom: (zoom: Zoom | null) => void, raf?: (run: (stamp?: number) => void) => number, clock?: () => number, later?: (run: () => void, ms: number) => unknown, watch?: ((run: () => void) => Watcher) | null }} HandsOptions
 */

export const flownClearMs = 1_300;
export const idleSlackMs = 80;
export const wakePulseMs = 650;
export const heldPageScale = 0.94;
export const lostAfterMs = 550;
export const missPulseMs = 600;
export const zoomLayers = ["map-zoom", "nw-zoom"];
export const zoomedClass = "hd-zoomed";

/**
 * @param {string} transform
 * @returns {boolean}
 */
export function zoomedBy(transform) {
  return transform.includes("scale(");
}

/**
 * @param {HTMLElement} stage
 * @param {(run: () => void) => { observe: (element: Element, how: MutationObserverInit) => void, disconnect: () => void }} [watch]
 * @returns {() => void}
 */
export function watchZoom(stage, watch = (run) => new MutationObserver(run)) {
  /** @type {HTMLElement[]} */
  const layers = [];
  for (const id of zoomLayers) {
    const one = stage.querySelector(`#${id}`);
    if (one instanceof HTMLElement) layers.push(one);
  }
  const sync = () => {
    for (const one of layers) one.parentElement?.classList.toggle(zoomedClass, zoomedBy(one.style.transform));
  };
  const watcher = watch(sync);
  for (const one of layers) watcher.observe(one, { attributes: true, attributeFilter: ["style"] });
  sync();
  return () => watcher.disconnect();
}

/**
 * @param {Document} doc
 * @param {HandsTree} tree
 * @returns {HTMLElement}
 */
function built(doc, tree) {
  const one = doc.createElement(tree.tag);
  one.className = tree.class;
  if (tree.style !== undefined) Object.assign(one.style, tree.style);
  if (tree.text !== undefined) one.textContent = tree.text;
  if (tree.children !== undefined) one.append(...tree.children.map((child) => built(doc, child)));
  return one;
}

/**
 * @param {HTMLElement} parent
 * @param {string} name
 * @returns {HTMLElement | null}
 */
function childOf(parent, name) {
  for (const one of parent.children) if (one instanceof HTMLElement && one.classList.contains(name)) return one;
  return null;
}

/**
 * @param {HandsOptions} options
 */
export function startHands(options) {
  const raf = options.raf ?? ((run) => requestAnimationFrame(run));
  const clock = options.clock ?? (() => Date.now());
  const later = options.later ?? ((run, ms) => setTimeout(run, ms));
  const feed = createHandFeed();
  const hands = createHands();
  const doc = options.layer.ownerDocument;
  let waiting = false;
  let live = false;
  let shownKey = "";
  let spread = "";
  /** @type {Divert | null} */
  let divert = null;
  /** @type {Map<string, { element: HTMLElement, value: string }>} */
  const near = new Map();
  /** @type {HTMLElement | null} */
  let lifted = null;
  /** @type {HeldWords | null} */
  let words = null;
  /** @type {HTMLElement | null} */
  let pageBox = null;
  /** @type {HTMLElement | null} */
  let flown = null;
  let turned = false;
  let busy = false;
  let quiet = true;
  /** @type {{ light: HTMLElement | null, held: HTMLElement | null, wrap: HTMLElement | null }} */
  let parts = { light: null, held: null, wrap: null };
  let due = 0;
  let checking = false;
  let awake = false;
  /** @type {number | null} */
  let offset = null;
  let pulse = 0;
  /** @type {HTMLElement | null} */
  let picked = null;
  /** @type {import("./wall-hands.js").Reach | null} */
  let reach = null;
  let heardAt = -Infinity;
  let lost = false;
  let paused = false;
  let lostChecking = false;
  let missPulse = 0;
  /** @type {{ element: HTMLElement, box: Box | null } | null} */
  let sized = null;
  /** @type {Watcher | null} */
  let watcher = null;
  /** @type {Spun | null} */
  let spun = null;
  /** @type {number | null} */
  let owed = null;
  let spinSeen = false;
  /** @type {HTMLElement | null} */
  let trail = null;
  /** @type {Spot | null} */
  let aimed = null;

  /**
   * @param {boolean} on
   */
  const setLost = (on) => {
    if (lost === on) return;
    lost = on;
    options.layer.classList.toggle("hd-lost", on);
  };

  /**
   * @param {boolean} on
   */
  const setPaused = (on) => {
    if (paused === on) return;
    paused = on;
    options.layer.classList.toggle("hd-paused", on);
  };

  const lostCheck = () => {
    lostChecking = false;
    if (!live || !awake) return;
    const left = heardAt + lostAfterMs - clock();
    if (left > 5) {
      lostChecking = true;
      later(lostCheck, left);
    } else setLost(true);
  };

  const heard = () => {
    heardAt = clock();
    setLost(false);
    if (lostChecking) return;
    lostChecking = true;
    later(lostCheck, lostAfterMs);
  };

  const missed = () => {
    missPulse++;
    const mine = missPulse;
    options.layer.classList.remove("hd-missing");
    void options.layer.offsetWidth;
    options.layer.classList.add("hd-missing");
    later(() => {
      if (missPulse === mine) options.layer.classList.remove("hd-missing");
    }, missPulseMs);
  };

  /**
   * @param {string} key
   * @returns {HTMLElement | null}
   */
  const itemOf = (key) => {
    for (const one of options.items.children) if (one instanceof HTMLElement && one.dataset.key === key) return one;
    return null;
  };

  /**
   * @returns {HTMLElement | null}
   */
  const openBox = () => {
    if (options.opened() === null) return null;
    if (!options.card.hidden) return options.card;
    for (const one of options.stage.children) if (one instanceof HTMLElement && !one.hidden && one.tagName === "SECTION" && pageSections.includes(one.id)) return one;
    return null;
  };

  /**
   * @param {HTMLElement} element
   */
  const freed = (element) => {
    element.classList.remove("hd-held-page");
    element.style.transform = "";
    element.style.opacity = "";
    element.style.scale = "";
  };

  const unfly = () => {
    if (flown === null) return;
    freed(flown);
    flown = null;
  };

  /**
   * @param {HTMLElement} element
   * @returns {Box}
   */
  const measure = (element) => ({ left: element.offsetLeft, top: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight });

  /**
   * @returns {Watcher | null}
   */
  const watcherNow = () => {
    if (watcher !== null) return watcher;
    const make = options.watch !== undefined ? options.watch : typeof ResizeObserver === "function" ? (/** @type {() => void} */ run) => new ResizeObserver(run) : null;
    if (make === null) return null;
    watcher = make(() => {
      if (sized !== null) sized.box = measure(sized.element);
    });
    return watcher;
  };

  /**
   * @param {HTMLElement} element
   * @returns {Box}
   */
  const boxOf = (element) => {
    if (sized !== null && sized.element === element && sized.box !== null) return sized.box;
    const box = measure(element);
    const watching = watcherNow();
    if (watching === null) return box;
    if (sized !== null && sized.element !== element) watching.unobserve(sized.element);
    if (sized === null || sized.element !== element) watching.observe(element);
    sized = { element, box };
    return box;
  };

  /**
   * @param {number} spin
   * @returns {Spun | null}
   */
  const orbitOf = (spin) => {
    const around = options.room();
    if (around.ring === null || spin === 0 || !(around.count > 0)) return null;
    /** @type {HTMLElement[]} */
    const elements = [];
    for (const one of options.items.children) if (one instanceof HTMLElement && !one.classList.contains("gone") && !one.classList.contains("hidden")) elements.push(one);
    const order = slotOrder(spunSlots(around.count, around.ring, spin), elements.map((one) => spotOfTransform(one.style.transform)));
    if (order === null) return null;
    const orbit = { count: around.count, ring: around.ring, order: elements.flatMap((element, i) => (order[i] >= 0 ? [{ element, index: order[i] }] : [])), clear: false };
    orbit.clear = clearOf(orbit, spin);
    return orbit;
  };

  /**
   * @param {Spun} orbit
   * @param {number} spin
   * @returns {boolean}
   */
  const clearOf = (orbit, spin) => {
    if (options.room().count !== orbit.count) return false;
    if (aimed === null || !options.shown()) return true;
    const boxes = spunSlots(orbit.count, orbit.ring, spin).map((slot, i) => ({ key: String(i), box: itemBox(slot.x, slot.y, slot.side) }));
    return nearOf(aimed, boxes).length === 0;
  };

  /**
   * @param {Spun} orbit
   * @param {number} spin
   */
  const turnItems = (orbit, spin) => {
    const slots = spunSlots(orbit.count, orbit.ring, spin);
    for (const { element, index } of orbit.order) {
      const slot = slots[index];
      const side = sideClass(slot.side);
      if (!element.classList.contains(side)) {
        element.classList.remove("left", "right", "top-side", "bottom-side");
        element.classList.add(side);
      }
      const room = `${wordsRoom(slot.x, slot.side)}px`;
      if (element.style.getPropertyValue("--words-room") !== room) element.style.setProperty("--words-room", room);
      const target = `translate(${slot.x}px, ${slot.y}px)`;
      if (element.style.transform !== target) element.style.transform = target;
    }
  };

  /**
   * @param {number} spin
   */
  const spinTo = (spin) => {
    spinSeen = true;
    if (spun !== null && spun.clear && spin !== 0 && clearOf(spun, spin)) {
      turnItems(spun, spin);
      owed = spin;
      return;
    }
    owed = null;
    options.setSpin(spin);
    spun = orbitOf(spin);
  };

  const settleSpin = () => {
    const last = owed;
    owed = null;
    spun = null;
    if (last !== null) options.setSpin(last);
  };

  /**
   * @returns {import("./wall-hands.js").Room}
   */
  const room = () => {
    const reached = options.reached();
    const around = options.room();
    const opened = options.opened();
    const element = reached !== null && reached.kind === "item" ? itemOf(reached.key) : null;
    const box = opened === null ? null : openBox();
    const turn = options.spin();
    return {
      shown: options.shown(),
      reached,
      anchor: element === null ? null : spotOfTransform(element.style.transform),
      page: opened === null || box === null ? null : { id: opened, box: boxOf(box) },
      zoomable: around.zoomable,
      zoom: options.zoom(),
      ring: around.ring,
      count: around.count,
      spin: turn.spin,
      privateNow: options.privateNow(),
    };
  };

  /**
   * @param {HTMLElement} element
   * @returns {HeldWords}
   */
  const wordsOf = (element) => {
    const text = (/** @type {string} */ name) => element.querySelector(name)?.textContent ?? "";
    const note = element.querySelector(".item-note");
    const side = element.classList.contains("left") ? "left" : element.classList.contains("right") ? "right" : element.classList.contains("top-side") ? "top" : "bottom";
    return { label: text(".item-label"), value: text(".item-value"), note: text(".item-note"), side, tone: note?.classList.contains("bad") ? "bad" : note?.classList.contains("good") ? "good" : "" };
  };

  const unpick = () => {
    picked?.classList.remove("hd-pick");
    picked = null;
  };

  /**
   * @param {boolean} free
   */
  const pick = (free) => {
    const key = pickOf(options.reached(), free, options.privateNow());
    const element = key === null ? null : itemOf(key);
    if (element === picked) return;
    unpick();
    picked = element;
    picked?.classList.add("hd-pick");
  };

  const wakeUp = () => {
    awake = true;
    pulse++;
    const mine = pulse;
    doc.body.classList.remove("hd-asleep");
    options.layer.classList.add("hd-waking");
    later(() => {
      if (pulse === mine) options.layer.classList.remove("hd-waking");
    }, wakePulseMs);
  };

  const sleep = () => {
    if (!awake) return;
    awake = false;
    pulse++;
    setLost(false);
    setPaused(false);
    unpick();
    clearNear();
    hands.lose();
    options.layer.classList.remove("hd-waking");
    doc.body.classList.add("hd-asleep");
  };

  const clearNear = () => {
    for (const one of near.values()) {
      one.element.classList.remove("hd-near");
      one.element.style.removeProperty("--hd-near");
    }
    near.clear();
  };

  /**
   * @param {Spot} spot
   */
  const feel = (spot) => {
    if (hands.mode() !== "idle" || !options.shown()) {
      clearNear();
      return;
    }
    const found = options.opened() !== null && !options.card.hidden ? [] : nearOf(spot, options.boxes().filter((one) => one.kind === "item"));
    for (const [key, one] of near) {
      if (found.some((other) => other.key === key)) continue;
      one.element.classList.remove("hd-near");
      one.element.style.removeProperty("--hd-near");
      near.delete(key);
    }
    for (const one of found) {
      const known = near.get(one.key);
      const element = known?.element ?? itemOf(one.key);
      if (element === null) continue;
      if (known === undefined) element.classList.add("hd-near");
      const value = nearShown(one.near);
      if (known?.value !== value) element.style.setProperty("--hd-near", value);
      near.set(one.key, { element, value });
    }
  };

  const draw = () => {
    const pose = hands.pose();
    if (pose.item !== null && (lifted === null || lifted.dataset.key !== pose.item.key)) {
      lifted?.classList.remove("hd-lifted");
      lifted = itemOf(pose.item.key);
      lifted?.classList.add("hd-lifted");
      words = lifted === null ? null : wordsOf(lifted);
    } else if (pose.item === null && lifted !== null) {
      lifted.classList.remove("hd-lifted");
      lifted = null;
      words = null;
    }
    const held = hands.heldPage();
    if (pose.page !== null && pageBox === null) {
      unfly();
      pageBox = openBox();
      pageBox?.classList.add("hd-held-page");
    } else if (pose.page === null && pageBox !== null) {
      if (flown !== pageBox) freed(pageBox);
      pageBox = null;
    }
    /** @type {HandsView} */
    const view = { look: hands.look(), held: pose.item === null ? null : words, wrap: pose.page !== null && held !== null ? held.box : null };
    const key = JSON.stringify(view);
    if (key !== shownKey) {
      shownKey = key;
      const views = options.views();
      if (isHandsDrawer(views)) views.drawHands(options.layer, view);
      else {
        const loaded = options.loaded();
        if (isHandsDrawer(loaded)) loaded.forgetHands(options.layer);
        options.layer.replaceChildren(...handsTree(view).map((tree) => built(doc, tree)));
      }
      parts = { light: childOf(options.layer, "hd-light"), held: childOf(options.layer, "hd-held"), wrap: childOf(options.layer, "hd-wrap") };
      spread = "";
      const block = parts.held?.querySelector(".hd-words");
      reach = view.held === null || !(block instanceof HTMLElement) ? null : heldReach(view.held.side, block.offsetWidth, block.offsetHeight);
    }
    if (parts.light !== null) {
      parts.light.style.transform = `translate(${pose.light.x.toFixed(1)}px, ${pose.light.y.toFixed(1)}px)`;
      const wide = pose.light.spread.toFixed(2);
      if (wide !== spread) {
        spread = wide;
        parts.light.style.setProperty("--hd-spread", wide);
      }
    }
    if (parts.held !== null && pose.item !== null) {
      const at = reach === null ? pose.item : keepHeldIn(pose.item, pose.item.scale, reach);
      parts.held.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) rotate(${pose.item.tilt.toFixed(2)}deg) scale(${pose.item.scale.toFixed(3)})`;
      parts.held.style.opacity = pose.item.opacity.toFixed(2);
    }
    if (pose.page !== null) {
      const moved = `translate(${pose.page.dx.toFixed(1)}px, ${pose.page.dy.toFixed(1)}px) rotate(${pose.page.turn.toFixed(2)}deg)`;
      const faded = pose.page.opacity.toFixed(2);
      const shrink = hands.mode() === "holding-page" ? String(heldPageScale) : "1";
      for (const one of [pageBox, parts.wrap]) {
        if (one === null) continue;
        one.style.transform = moved;
        one.style.opacity = faded;
        if (one.style.scale !== shrink) one.style.scale = shrink;
      }
    }
    options.layer.hidden = !options.shown();
    if (options.layer.hidden) sleep();
    if (hands.mode() !== "idle") unpick();
    const now = hands.mode() !== "idle" || pose.item !== null || pose.page !== null;
    if (now !== busy) {
      busy = now;
      doc.body.classList.toggle("hd-busy", busy);
    }
  };

  /**
   * @param {Effect[]} effects
   */
  const apply = (effects) => {
    for (const effect of effects) {
      if (effect.kind === "open") options.openItem(effect.key);
      else if (effect.kind === "spin") {
        if (!turned) options.items.classList.add("hd-turning");
        turned = true;
        spinTo(effect.spin);
      } else if (effect.kind === "zoom") options.setZoom(effect.zoom);
      else if (effect.kind === "miss") missed();
      else if (effect.kind === "close") {
        const gone = pageBox;
        if (gone !== null) {
          gone.style.opacity = "0";
          flown = gone;
        }
        options.closePage();
        if (gone !== null && gone.hidden) unfly();
        else if (gone !== null) later(() => (flown === gone ? unfly() : undefined), flownClearMs);
      }
    }
  };

  /**
   * @param {number} now
   */
  const putDown = (now) => {
    quiet = true;
    /** @type {HandGesture} */
    const rest = { seq: -1, kind: "rest" };
    if (divert !== null) divert(rest, now);
    apply(hands.act(rest, now, room()));
  };

  /**
   * @param {number} [stamp]
   */
  const tick = (stamp) => {
    waiting = false;
    if (!live) return;
    const now = clock();
    if (!quiet && now - hands.inputAt() > restAfterMs) putDown(now);
    const turn = options.spin();
    if (typeof stamp === "number") offset = frameOffset(offset, now - stamp);
    const shown = typeof stamp === "number" && offset !== null ? stamp + offset : now;
    const out = hands.frame(shown, { opened: options.opened(), still: options.still(), spinBusy: turn.busy });
    spinSeen = false;
    apply(out.effects);
    if (owed !== null && (!spinSeen || !out.moving)) settleSpin();
    draw();
    if (out.moving) wake();
    else if (turned) {
      turned = false;
      options.items.classList.remove("hd-turning");
    }
  };

  const wake = () => {
    if (waiting) return;
    waiting = true;
    raf(tick);
  };

  const fire = () => {
    checking = false;
    if (!live) return;
    const left = due - clock();
    if (left > 5) {
      checking = true;
      later(fire, left);
    } else wake();
  };

  /**
   * @param {number} ms
   */
  const check = (ms) => {
    due = Math.max(due, clock() + ms);
    if (checking) return;
    checking = true;
    later(fire, ms);
  };

  const stop = () => {
    if (!live) return;
    live = false;
    clearNear();
    unpick();
    awake = false;
    pulse++;
    missPulse++;
    reach = null;
    setLost(false);
    setPaused(false);
    options.layer.classList.remove("hd-waking", "hd-missing");
    lifted?.classList.remove("hd-lifted");
    lifted = null;
    words = null;
    if (pageBox !== null) freed(pageBox);
    pageBox = null;
    unfly();
    settleSpin();
    aimed = null;
    if (turned) options.items.classList.remove("hd-turning");
    turned = false;
    watcher?.disconnect();
    watcher = null;
    sized = null;
    if (trail !== null) trail.hidden = false;
    trail = null;
    shownKey = "";
    parts = { light: null, held: null, wrap: null };
    const loaded = options.loaded();
    if (isHandsDrawer(loaded)) loaded.forgetHands(options.layer);
    options.layer.replaceChildren();
    options.layer.hidden = true;
    busy = false;
    doc.body.classList.remove("hd-on", "hd-busy", "hd-asleep");
  };

  return {
    /**
     * @param {unknown} answer
     * @param {number} now
     */
    take(answer, now) {
      const on = handsOn(options.picture());
      const taken = feed.take(answer, on);
      if (!on) {
        stop();
        return;
      }
      if (taken === null) return;
      if (!live) {
        live = true;
        doc.body.classList.add("hd-on");
        trail = childOf(options.stage, "trail");
        if (trail !== null) trail.hidden = true;
      }
      if (taken.spot !== null) aimed = taken.spot;
      if (owed !== null && (taken.fresh.length > 0 || spun === null || !clearOf(spun, owed))) settleSpin();
      if (flown !== null && options.opened() !== null && !flown.hidden) unfly();
      if (taken.spot !== null) {
        if (!awake && options.shown()) wakeUp();
        hands.aim(taken.spot, now);
        if (divert !== null) divert({ kind: "aim", x: taken.spot.x, y: taken.spot.y }, now);
        check(pointerIdleMs + idleSlackMs);
      }
      for (const gesture of taken.fresh) {
        if (gesture.kind === "pause" || gesture.kind === "resume") {
          setPaused(gesture.kind === "pause" && awake);
          continue;
        }
        setPaused(false);
        if (divert !== null && divert(gesture, now)) continue;
        apply(hands.act(gesture, now, room()));
      }
      if (!taken.active && (hands.busy() || !quiet)) putDown(now);
      else if (taken.spot !== null || taken.fresh.length > 0) quiet = false;
      if (!taken.active || taken.fresh.some((one) => one.kind === "rest")) sleep();
      else if (awake && (taken.spot !== null || taken.fresh.length > 0)) heard();
      if (taken.spot !== null && awake) feel(taken.spot);
      else if (taken.spot !== null || taken.fresh.length > 0) clearNear();
      if (awake && taken.spot !== null) pick(hands.mode() === "idle" && !hands.busy() && !paused && options.shown());
      else if (taken.fresh.length > 0) unpick();
      if (!quiet) check(restAfterMs + idleSlackMs);
      wake();
    },
    /**
     * @param {Divert | null} run
     */
    divert(run) {
      divert = run;
    },
    /** @returns {boolean} */
    live: () => live,
    /** @returns {import("./wall-hands.js").Mode} */
    mode: () => hands.mode(),
  };
}
