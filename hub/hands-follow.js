// @ts-check

import { clamp, cropFor, hottest, levelFor, measureHand, sameHand, tileLevels, toPicture, wholeBox } from "./hands-crop.js";

/**
 * @typedef {import("./hands-crop.js").Point} Point
 * @typedef {import("./hands-crop.js").Box} Box
 * @typedef {import("./hands-crop.js").Measure} Measure
 * @typedef {import("./hands-crop.js").Picture} Picture
 * @typedef {{ box: Box, track: number | null, hide: Box[], alone: boolean, steady: boolean }} Job
 * @typedef {{ points: Point[], sure: number, right: boolean }} Found
 * @typedef {{ id: number, right: boolean, sure: number, points: Point[], size: number }} Seen
 * @typedef {{ id: number, cx: number, cy: number, size: number, vx: number, vy: number, at: number, lost: number, lean: number }} Track
 * @typedef {{ side: "left" | "right", sure: number, points: Point[] }} Hand
 * @typedef {{ v: 1, t: number, source: string, aspect: number, hands: Hand[] }} HandFrame
 * @typedef {typeof followSettings} FollowSettings
 */

export const followSettings = {
  mostHands: 2,
  loseAfter: 5,
  growPerMiss: 0.5,
  growMost: 3,
  reachHands: 1.5,
  sizeLeast: 0.4,
  sizeMost: 2.5,
  speedShare: 0.5,
  sizeShare: 0.5,
  aheadMostMs: 200,
  searchBudgetMs: 45,
  searchMost: 3,
  secondEvery: 4,
  hotRest: 6,
  leanMost: 6,
  hideHands: 1.4,
};
export const cameraSource = "camera";
export const pointLeast = -0.5;
export const pointMost = 1.5;

/**
 * @param {Picture} picture
 * @param {number} expectHand
 * @returns {Box[]}
 */
export function searchCycle(picture, expectHand) {
  const whole = wholeBox(picture);
  const levels = tileLevels(picture);
  const first = levelFor(picture, expectHand);
  const order = levels.map((_, index) => index).sort((a, b) => Number(b === first) - Number(a === first));
  /** @type {Box[]} */
  const cycle = [];
  for (const index of order) {
    if (index !== first || cycle.length > 0) cycle.push(whole);
    cycle.push(...levels[index]);
  }
  if (first >= 0) cycle.push(whole);
  return cycle;
}

/**
 * @param {number} tracks
 * @param {number} frame
 * @param {number} msPerJob
 * @param {FollowSettings} settings
 * @returns {number}
 */
export function searchCount(tracks, frame, msPerJob, settings = followSettings) {
  if (tracks >= settings.mostHands) return 0;
  if (tracks > 0) return frame % settings.secondEvery === 0 ? 1 : 0;
  if (!(msPerJob > 0)) return 1;
  return clamp(Math.floor(settings.searchBudgetMs / msPerJob), 1, settings.searchMost);
}

/**
 * @param {Track} track
 * @param {number} now
 * @param {FollowSettings} settings
 * @returns {Measure}
 */
export function predict(track, now, settings = followSettings) {
  const ahead = clamp(now - track.at, 0, settings.aheadMostMs);
  return { cx: track.cx + track.vx * ahead, cy: track.cy + track.vy * ahead, size: track.size };
}

/**
 * @param {Measure} hand
 * @param {FollowSettings} settings
 * @returns {Box}
 */
export function hideBox(hand, settings = followSettings) {
  const side = hand.size * settings.hideHands;
  return { x: Math.round(hand.cx - side / 2), y: Math.round(hand.cy - side / 2), w: Math.round(side), h: Math.round(side) };
}

/**
 * @param {Measure} hand
 * @param {Measure[]} others
 * @param {FollowSettings} settings
 * @returns {{ hide: Box[], alone: boolean }}
 */
export function othersIn(hand, others, settings = followSettings) {
  const hide = others.map((other) => hideBox(other, settings));
  const alone = hide.every((box) => hand.cx + hand.size / 2 <= box.x || hand.cx - hand.size / 2 >= box.x + box.w || hand.cy + hand.size / 2 <= box.y || hand.cy - hand.size / 2 >= box.y + box.h);
  return { hide, alone };
}

/**
 * @param {Partial<FollowSettings>} [options]
 * @returns {{ plan: (picture: Picture, now: number, msPerJob: number, heat?: Uint8Array) => Job[], take: (jobs: Job[], found: Found[][], picture: Picture, now: number) => Seen[], expect: (hand: number) => void, reset: () => void, following: () => number, ids: () => number[] }}
 */
export function createFollower(options = {}) {
  const settings = { ...followSettings, ...options };
  /** @type {Track[]} */
  let tracks = [];
  /** @type {Box[]} */
  let cycle = [];
  let cycleKey = "";
  let cursor = 0;
  let frame = 0;
  let nextId = 1;
  let expectHand = 0;
  let slot = 0;
  /** @type {number[]} */
  let recent = [];

  /**
   * @param {Picture} picture
   */
  function ensureCycle(picture) {
    const key = `${picture.width}x${picture.height}:${levelFor(picture, expectHand)}`;
    if (key === cycleKey) return;
    cycleKey = key;
    cycle = searchCycle(picture, expectHand);
    cursor = 0;
    recent = [];
  }

  return {
    plan(picture, now, msPerJob, heat) {
      ensureCycle(picture);
      frame += 1;
      const guesses = tracks.map((track) => predict(track, now, settings));
      /** @type {Job[]} */
      const jobs = tracks.map((track, index) => ({ box: cropFor(guesses[index], picture, Math.min(settings.growMost, 1 + settings.growPerMiss * track.lost)), track: track.id, steady: track.lost === 0, ...othersIn(guesses[index], guesses.filter((_, other) => other !== index), settings) }));
      const count = searchCount(tracks.length, frame, msPerJob, settings);
      const hide = guesses.map((guess) => hideBox(guess, settings));
      for (let index = 0; index < count; index += 1) {
        slot += 1;
        const hot = heat === undefined || slot % 2 === 0 ? -1 : hottest(cycle, heat, picture, (at) => recent.includes(at));
        if (hot === -1) {
          jobs.push({ box: cycle[cursor % cycle.length], track: null, hide, alone: false, steady: false });
          cursor = (cursor + 1) % cycle.length;
          continue;
        }
        recent.push(hot);
        if (recent.length > settings.hotRest) recent.shift();
        jobs.push({ box: cycle[hot], track: null, hide, alone: false, steady: false });
      }
      return jobs;
    },
    take(jobs, found, picture, now) {
      /** @type {{ points: Point[], sure: number, right: boolean, measure: Measure, used: boolean }[]} */
      const candidates = [];
      jobs.forEach((job, index) => {
        for (const one of found[index] ?? []) {
          if (one.points.length !== 21) continue;
          const points = one.points.map((point) => toPicture(point, job.box, picture));
          candidates.push({ points, sure: one.sure, right: one.right, measure: measureHand(points, picture), used: false });
        }
      });
      /** @type {Seen[]} */
      const seen = [];
      /** @type {Track[]} */
      const kept = [];
      for (const track of tracks) {
        const guess = predict(track, now, settings);
        const reach = track.size * settings.reachHands * (1 + settings.growPerMiss * track.lost);
        let best = null;
        let bestGap = Infinity;
        for (const candidate of candidates) {
          if (candidate.used) continue;
          const ratio = candidate.measure.size / track.size;
          if (ratio < settings.sizeLeast || ratio > settings.sizeMost) continue;
          const gap = Math.hypot(candidate.measure.cx - guess.cx, candidate.measure.cy - guess.cy);
          if (gap < reach && gap < bestGap) {
            best = candidate;
            bestGap = gap;
          }
        }
        if (best === null) {
          track.lost += 1;
          if (track.lost <= settings.loseAfter) kept.push(track);
          continue;
        }
        best.used = true;
        const gapMs = now - track.at;
        if (gapMs > 0) {
          track.vx += ((best.measure.cx - track.cx) / gapMs - track.vx) * settings.speedShare;
          track.vy += ((best.measure.cy - track.cy) / gapMs - track.vy) * settings.speedShare;
        }
        track.cx = best.measure.cx;
        track.cy = best.measure.cy;
        track.size += (best.measure.size - track.size) * settings.sizeShare;
        track.at = now;
        track.lost = 0;
        track.lean = clamp(track.lean + (best.right ? best.sure : -best.sure), -settings.leanMost, settings.leanMost);
        kept.push(track);
        seen.push({ id: track.id, right: track.lean >= 0, sure: best.sure, points: best.points, size: best.measure.size });
      }
      for (const candidate of candidates) {
        if (candidate.used || kept.length >= settings.mostHands) continue;
        if (kept.some((track) => sameHand(track, candidate.measure))) continue;
        const track = { id: nextId, cx: candidate.measure.cx, cy: candidate.measure.cy, size: candidate.measure.size, vx: 0, vy: 0, at: now, lost: 0, lean: candidate.right ? candidate.sure : -candidate.sure };
        nextId += 1;
        candidate.used = true;
        kept.push(track);
        seen.push({ id: track.id, right: candidate.right, sure: candidate.sure, points: candidate.points, size: candidate.measure.size });
      }
      tracks = kept.filter((track) => !kept.some((older) => older.id < track.id && sameHand(older, track)));
      return seen.filter((one) => tracks.some((track) => track.id === one.id));
    },
    expect(hand) {
      expectHand = hand > 0 ? hand : 0;
    },
    reset() {
      tracks = [];
      cursor = 0;
      frame = 0;
      recent = [];
    },
    following() {
      return tracks.length;
    },
    ids() {
      return tracks.map((track) => track.id);
    },
  };
}

/**
 * @param {Point[]} points
 * @returns {boolean}
 */
export function palmRight(points) {
  const wrist = points[0];
  const index = points[5];
  const little = points[17];
  if (wrist === undefined || index === undefined || little === undefined) return true;
  return (index[0] - wrist[0]) * (little[1] - wrist[1]) - (index[1] - wrist[1]) * (little[0] - wrist[0]) < 0;
}

/**
 * @param {{ right: boolean, sure: number, points: Point[] }[]} seen
 * @param {number} t
 * @param {Picture} picture
 * @param {string} [source]
 * @returns {HandFrame}
 */
export function cameraFrame(seen, t, picture, source = cameraSource) {
  /** @type {Hand[]} */
  const hands = seen.slice(0, 2).map((one) => ({
    side: one.right ? "right" : "left",
    sure: clamp(Number.isFinite(one.sure) ? one.sure : 0, 0, 1),
    points: one.points.map(([x, y, z]) => /** @type {Point} */ ([clamp(1 - x, pointLeast, pointMost), clamp(y, pointLeast, pointMost), Number.isFinite(z) ? clamp(z, -pointMost, pointMost) : 0])),
  }));
  return { v: 1, t, source, aspect: clamp(picture.width / picture.height, 0.2, 5), hands };
}
