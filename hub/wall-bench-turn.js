// @ts-check

export const turnAgainMs = 3_000;

/** @typedef {{ yaw: number, pitch: number, zoom: number }} Turn */

/** @param {unknown} value @returns {(Turn & { rev: number, key: number }) | null} */
export function readTurn(value) {
  if (typeof value !== "object" || value === null) return null;
  const { rev, key, yaw, pitch, zoom } = /** @type {Record<string, unknown>} */ (value);
  if (![rev, key, yaw, pitch, zoom].every((one) => typeof one === "number" && Number.isFinite(one))) return null;
  const turn = /** @type {Turn & { rev: number, key: number }} */ ({ rev, key, yaw, pitch, zoom });
  return turn.yaw >= 0 && turn.yaw < 360 && turn.pitch >= 5 && turn.pitch <= 85 && turn.zoom >= 0.5 && turn.zoom <= 3 ? turn : null;
}

/**
 * @param {{ ask: (address: string, signal: AbortSignal) => Promise<{ status: number, body: unknown }>, wait: (run: () => void, ms: number) => void, turned: () => void, stepped: () => void, of?: string }} parts
 */
export function createBenchTurn(parts) {
  /** @type {Turn | null} */
  let turn = null;
  /** @type {AbortController | null} */
  let asking = null;
  let rev = -1;
  /** @type {number | null} */
  let key = null;

  /** @param {AbortController} mine */
  const follow = async (mine) => {
    while (asking === mine) {
      const got = await parts.ask(`/api/wall/bench/look?after=${rev}${parts.of === undefined ? "" : `&of=${parts.of}`}`, mine.signal).then(({ status, body }) => (status === 200 ? readTurn(body) : null)).catch(() => null);
      if (asking !== mine) return;
      if (got === null) {
        await new Promise((resolve) => parts.wait(() => resolve(undefined), turnAgainMs));
        continue;
      }
      const moved = got.rev !== rev;
      rev = got.rev;
      const next = { yaw: got.yaw, pitch: got.pitch, zoom: got.zoom };
      const changed = turn === null || turn.yaw !== next.yaw || turn.pitch !== next.pitch || turn.zoom !== next.zoom;
      const stepped = key !== null && (key !== got.key || (moved && !changed));
      key = got.key;
      if (changed) {
        turn = next;
        parts.turned();
      }
      if (stepped) parts.stepped();
    }
  };

  return {
    /** @param {boolean} open */
    open(open) {
      if (open === (asking !== null)) return;
      if (!open) {
        asking?.abort();
        asking = null;
        turn = null;
        key = null;
        rev = -1;
        return;
      }
      asking = new AbortController();
      void follow(asking);
    },
    turn: () => turn,
  };
}
