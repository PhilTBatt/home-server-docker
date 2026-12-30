// @ts-check
import { times } from "./drive-shared.js";
import { handPath } from "./nunchuk-guide.js";
import { isNunchuk } from "./pad-sticks.js";

const sticksFile = "./drive-sticks.js";
const drawnPath = "/api/air-moves/drawn";
const sendMostMs = 1000;
const drawnMostMs = 3000;
const noMs = 60_000;
const shut = [401, 403, 404, 423];

export function nunchukPlugged() {
  return [...(navigator.getGamepads?.() ?? [])].some((pad) => pad !== null && pad.connected !== false && isNunchuk(pad.id));
}

/** @param {{ came?: (set: string) => void, refused?: (status: number) => void, at?: () => "app" | "app-wall" | "studio", moves?: (moves: unknown) => void, looks?: (look: unknown) => void, drew?: (answer: any) => void }} [tell] */
export function passNunchuk({ came = () => undefined, refused = () => undefined, at: place, moves = () => undefined, looks = () => undefined, drew = () => undefined } = {}) {
  /** @type {Promise<ReturnType<typeof import("./drive-sticks.js").createSticks> | null> | null} */
  let coming = null;
  let quietUntil = 0;
  let asked = 0;
  let set = "";
  /** @type {number | null} */
  let sight = null;

  /** @type {import("./drive-sticks.js").HandSticks | null} */
  let unsaid = null;

  /** @param {import("./drive-sticks.js").HandSticks} one @returns {Promise<any>} */
  const hand = async (one) => {
    if (one.extra === undefined && !one.go && Date.now() < quietUntil) {
      unsaid = one;
      return {};
    }
    const before = one.extra === undefined ? null : unsaid;
    unsaid = null;
    if (before !== null) await say(before);
    return say(one);
  };

  /** @param {import("./drive-sticks.js").HandSticks} one @returns {Promise<any>} */
  const say = async (one) => {
    const at = (asked += 1);
    const reply = await fetch(handPath, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(place === undefined ? one : { ...one, at: place() }), keepalive: true, signal: AbortSignal.timeout(sendMostMs) });
    const behind = reply.headers.get("x-sight-ms");
    if (at === asked) sight = behind === null ? null : Number(behind);
    if (shut.includes(reply.status)) {
      if (Date.now() >= quietUntil) refused(reply.status);
      quietUntil = Date.now() + noMs;
      return {};
    }
    if (!reply.ok) return null;
    quietUntil = 0;
    const got = await reply.json();
    if (got.set !== set) {
      set = got.set;
      came(set);
    }
    if (got.look !== undefined) looks(got.look);
    if (got.app !== undefined) moves(got.app);
    return got;
  };

  /** @param {import("./drive-sticks.js").Drawn} move */
  const drawn = async (move) => {
    const body = JSON.stringify({ v: 1, boot: move.boot, n: move.n, from: "nunchuk", every: move.every, felt: move.felt });
    /** @type {unknown} */
    let answer = null;
    for (let left = 2; left > 0; left -= 1) {
      try {
        const reply = await fetch(drawnPath, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, signal: AbortSignal.timeout(drawnMostMs) });
        if (reply.status >= 500) continue;
        if (reply.status === 404) return;
        if (reply.ok) answer = await reply.json();
        break;
      } catch {
        continue;
      }
    }
    drew(answer);
  };

  const look = async () => {
    const there = nunchukPlugged();
    if (there) coming ??= import(sticksFile).then((file) => file.createSticks({ send: hand, hand, drawn, only: true, ageMs: () => sight ?? times.pictureForgetMs }), () => null);
    const sticks = await coming;
    if (nunchukPlugged()) sticks?.start();
    else sticks?.stop();
    if (sticks === null) coming = null;
    if (!nunchukPlugged()) set = "";
    came(set);
  };
  for (const type of ["gamepadconnected", "gamepaddisconnected"]) window.addEventListener(type, () => void look());
  if (nunchukPlugged()) void look();
}
