// @ts-check
import { replied } from "./page-rig.js";

/** @param {number} turns @param {number} [size] @returns {[number, number, number][]} */
export const shapeOf = (turns, size = 60) => Array.from({ length: 24 }, (_one, at) => {
  const round = (at / 23) * Math.PI * 2 * turns;
  return [Math.round(size * Math.sin(round)), Math.round(size * 0.5 * Math.sin(round * 2)), Math.round(size * Math.cos(round) * Math.sin((at / 23) * Math.PI))];
});

const words = /** @type {Record<string, string>} */ ({ "lights-switch": "Lights on or off", home: "Home", close: "Back", "open-page": "Open a page" });

/** @param {{ id: string, name: string, move?: string, takes?: number, turns?: number }[]} [kept] */
export function airHub(kept = []) {
  let next = kept.length;
  /** @type {any} */
  const view = {
    moves: kept.map(({ id, name, move, takes = 5, turns = 1 }) => ({ id, name, does: move === undefined ? null : { move }, words: words[move ?? ""] ?? "Does nothing", takes: takes === 0 ? {} : { nunchuk: takes }, ready: takes >= 5, shape: takes === 0 ? null : shapeOf(turns) })),
    needs: 5, mostTakes: 12, mostMoves: 12, lesson: null, alike: [], last: null,
  };
  let drawnAt = 0;
  const now = () => structuredClone({ ...view, last: view.last === null ? null : { ...view.last, agoMs: Date.now() - drawnAt } });
  /** @param {any} move @param {number} takes */
  const setTakes = (move, takes) => Object.assign(move, { takes: takes === 0 ? {} : { nunchuk: takes }, ready: takes >= view.needs, shape: takes === 0 ? null : (move.shape ?? shapeOf(1.5)) });
  const says = (/** @type {number} */ taken) => (taken === 0 ? "" : taken < view.needs ? `Got it. ${view.needs - taken} more` : "Got it. That's enough");

  /** @param {{ method: string, path: string, body: any }} ask */
  const answer = ({ method, path, body }) => {
    const [, , , id, what] = path.split("/");
    const move = view.moves.find((/** @type {any} */ one) => one.id === id);
    if (method === "GET") return now();
    if (id === undefined) {
      if (view.moves.some((/** @type {any} */ one) => one.name === body.name)) return replied(409, { error: "There's already a move called that." });
      view.moves.push({ id: `m${(next += 1)}`, name: body.name, does: body.does, words: words[body.does?.move] ?? "Does nothing", takes: {}, ready: false, shape: null });
      return now();
    }
    if (move === undefined) return replied(404, { error: "That move's gone." });
    if (method === "PUT") Object.assign(move, body, body.does === undefined ? {} : { words: words[body.does?.move] ?? "Does nothing" });
    else if (method === "DELETE") view.moves = view.moves.filter((/** @type {any} */ one) => one !== move);
    else if (what === "lesson") view.lesson = body.on ? { id, taken: move.takes.nunchuk ?? 0, needs: view.needs, endsInMs: 120_000, said: says(move.takes.nunchuk ?? 0) } : null;
    else {
      setTakes(move, body.what === "all" ? 0 : (move.takes.nunchuk ?? 0) - 1);
      if (view.lesson !== null) Object.assign(view.lesson, { taken: move.takes.nunchuk ?? 0, said: says(move.takes.nunchuk ?? 0) });
    }
    return now();
  };

  /** @param {{ did?: string, ok?: boolean, said?: string, move?: string | null }} [as] */
  const draw = (as = {}) => {
    drawnAt = Date.now();
    const { lesson } = view;
    if (lesson !== null && as.did === undefined) {
      const move = view.moves.find((/** @type {any} */ one) => one.id === lesson.id);
      setTakes(move, (move.takes.nunchuk ?? 0) + 1);
      Object.assign(lesson, { taken: move.takes.nunchuk, said: says(move.takes.nunchuk) });
      view.last = { did: "taught", ok: true, said: lesson.said, move: lesson.id, felt: shapeOf(1.5, 90) };
    } else view.last = { did: "ran", ok: true, said: "Circle: Lights off", move: "m1", felt: shapeOf(1, 90), ...as };
    const { did, ok, said, move } = view.last;
    return { did, ok, said, move };
  };
  return { view, answer, draw };
}

/** @param {ReturnType<typeof airHub>["answer"]} answer @param {readonly string[]} [ids] @returns {Record<string, unknown>} */
export function airReplies(answer, ids = ["m1", "m2", "m3", "m4", "m5", "m6"]) {
  const base = "/api/air-moves";
  return Object.fromEntries([`GET ${base}`, `POST ${base}`, ...ids.flatMap((id) => [`PUT ${base}/${id}`, `DELETE ${base}/${id}`, `POST ${base}/${id}/lesson`, `POST ${base}/${id}/forget`])].map((key) => [key, answer]));
}
