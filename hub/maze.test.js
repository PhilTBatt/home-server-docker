// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { across, down, longest, makeMaze, openTo, rollFrom, shortest, stepsFrom, waysFrom } from "./maze-make.js";
import { mostSpeed, radius, rollOn, setOff, stepSeconds, wallHalf, wallsOf } from "./maze-roll.js";

const seeds = Array.from({ length: 300 }, (_, i) => (i * 2654435761) >>> 0);

test("every maze reaches every corner, its way home is about as long as any other's, and a seed always makes the same one", () => {
  for (const seed of seeds) {
    const maze = makeMaze(seed);
    const steps = stepsFrom(maze, maze.start);
    assert.ok(steps.every((far) => far >= 0), `seed ${seed} has a corner nobody can get to`);
    assert.equal(steps[maze.goal[1] * across + maze.goal[0]], maze.steps);
    assert.ok(maze.steps >= shortest && maze.steps <= longest, `seed ${seed} is ${maze.steps} long`);
    assert.equal(maze.right.filter((wall) => !wall).length + maze.below.filter((wall) => !wall).length, across * down - 1, "one way between any two places");
  }
  assert.deepEqual(makeMaze(7), makeMaze(7));
  assert.notDeepEqual(makeMaze(7), makeMaze(8));
});

test("two marbles set off level, the same way to go, clear of the walls and of each other", () => {
  for (const seed of seeds.slice(0, 60)) {
    const maze = makeMaze(seed);
    const [[dx, dy], ...more] = waysFrom(maze, maze.start);
    assert.equal(more.length, 0);
    const [one, two] = setOff(maze, 2);
    assert.ok(Math.abs((one.x - two.x) * dx + (one.y - two.y) * dy) < 1e-9, "neither is ahead");
    assert.ok(Math.hypot(one.x - two.x, one.y - two.y) >= radius * 2);
    for (const each of [one, two]) for (const part of [each.x % 1, each.y % 1]) assert.ok(part >= radius + wallHalf && part <= 1 - radius - wallHalf);
  }
});

/** @param {import("./maze-roll.js").Marble} one */
const cellOf = (one) => /** @type {[number, number]} */ ([Math.floor(one.x), Math.floor(one.y)]);

test("a marble never goes through a wall, whatever the tilt and however hard it's thrown", () => {
  for (const seed of seeds.slice(0, 12)) {
    const maze = { ...makeMaze(seed), goal: /** @type {[number, number]} */ ([-9, -9]) };
    const walls = wallsOf(maze);
    const roll = rollFrom(seed + 1);
    const [one] = setOff(maze, 1);
    let tilt = { x: 0, y: 0 };
    let was = cellOf(one);
    for (let step = 0; step < 12_000; step++) {
      if (step % 40 === 0) tilt = { x: roll() < 0.05 ? NaN : (roll() - 0.5) * 40, y: (roll() - 0.5) * 40 };
      if (step % 700 === 0) Object.assign(one, { vx: (roll() - 0.5) * 1e9, vy: (roll() - 0.5) * 1e9 });
      rollOn(one, tilt, walls, maze);
      const at = cellOf(one);
      const [dx, dy] = [at[0] - was[0], at[1] - was[1]];
      if (dx !== 0 && dy !== 0) assert.ok([[dx, 0], [0, dy]].some(([x, y]) => openTo(maze, was, [x, y]) && openTo(maze, [was[0] + x, was[1] + y], [dx - x, dy - y])), `seed ${seed} step ${step}`);
      else if (dx !== 0 || dy !== 0) assert.ok(openTo(maze, was, [dx, dy]), `seed ${seed} step ${step}: ${was} to ${at}`);
      for (const [left, top, right, bottom] of walls) assert.ok(Math.hypot(one.x - Math.max(left, Math.min(right, one.x)), one.y - Math.max(top, Math.min(bottom, one.y))) > radius - 0.02, "it's never in a wall");
      was = at;
    }
  }
  assert.ok(mostSpeed * stepSeconds < radius / 4);
});

test("a marble steered along the way home gets there, and stays", () => {
  for (const seed of seeds.slice(0, 40)) {
    const maze = makeMaze(seed);
    const walls = wallsOf(maze);
    const left = stepsFrom(maze, maze.goal);
    const [one] = setOff(maze, 1);
    let took = 0;
    for (; took < 240 * 60 && !one.home; took++) {
      const [x, y] = cellOf(one);
      const [dx, dy] = waysFrom(maze, [x, y]).find(([ax, ay]) => left[(y + ay) * across + x + ax] < left[y * across + x]) ?? [0, 0];
      const [tx, ty] = [x + dx + 0.5, y + dy + 0.5];
      rollOn(one, { x: (tx - one.x) * 1.5 - one.vx * 0.5, y: -((ty - one.y) * 1.5 - one.vy * 0.5) }, walls, maze);
    }
    assert.ok(one.home, `seed ${seed} never got home`);
    const at = { ...one };
    assert.equal(rollOn(one, { x: 1, y: 1 }, walls, maze), false);
    assert.deepEqual(one, at);
  }
});

test("a marble rolled home along either side wall counts, however it leans, as soon as it's in the last place", () => {
  for (const seed of seeds.slice(0, 80)) {
    const maze = makeMaze(seed);
    const walls = wallsOf(maze);
    const [[dx, dy]] = waysFrom(maze, maze.goal);
    for (const lean of [-0.3, -0.05, 0.05, 0.3]) {
      const side = Math.sign(lean) * 0.24;
      const one = { x: maze.goal[0] + 0.5 + dx * 0.45 + (dx === 0 ? side : 0), y: maze.goal[1] + 0.5 + dy * 0.45 + (dy === 0 ? side : 0), vx: 0, vy: 0, home: false };
      const tilt = { x: dx === 0 ? lean : -dx * 0.5, y: dy === 0 ? -lean : dy * 0.5 };
      for (let step = 0; step < 240 * 4 && !one.home; step++) rollOn(one, tilt, walls, maze);
      assert.ok(one.home, `seed ${seed} leaning ${lean} stopped ${one.x - maze.goal[0]}, ${one.y - maze.goal[1]}`);
      assert.deepEqual([one.x, one.y], [maze.goal[0] + 0.5, maze.goal[1] + 0.5], "it drops into the hole");
    }
  }
});

test("a full tilt gathers speed gently enough to steer", () => {
  const maze = makeMaze(1);
  const [one] = setOff(maze, 1);
  for (let step = 0; step < 24; step++) rollOn(one, { x: 1, y: 0 }, [], { ...maze, goal: [-9, -9] });
  assert.ok(one.vx > 0.8 && one.vx < 1.2, `${one.vx}`);
});
