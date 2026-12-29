// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { times } from "./drive-shared.js";
import { createLink, createPace, eyes, readOrder, readTold, takenWords, tooSlow } from "./drive-pretend-link.js";
import { createRobot } from "./drive-pretend-robot.js";

const examples = JSON.parse(readFileSync(new URL("./drive-examples.json", import.meta.url), "utf8"));
const order = { v: 1, n: 1, on: true, go: false, drive: 0, slide: 0, spin: 0, top: 60, wheels: "two", trim: [0, 0, 0], flip: [false, false, false] };
const told = { v: 1, n: 1, want: true, wide: 640, quality: 0.55, everyMs: 80 };
const settle = async () => {
  for (let i = 0; i < 12; i += 1) await new Promise((done) => setImmediate(done));
};

/** @typedef {{ path: string, body: any, type: string, at: number, signal: AbortSignal }} Asked */
/** @typedef {{ status: number, body: unknown } | "never" | "down"} Answer */

/** @param {(asked: Asked, seen: Asked[]) => Answer | { after: number, answer: Answer }} hub */
function rig(hub) {
  let clock = 0;
  /** @type {{ at: number, run: () => void }[]} */
  const timers = [];
  /** @type {Asked[]} */
  const asked = [];
  /** @type {string[]} */
  const why = [];
  /** @type {{ eye: string, wide: number, quality: number, words: string }[]} */
  const taken = [];
  let makeMs = 5;
  let can = true;
  /** @type {(run: () => void, ms: number) => any} */
  const wait = (run, ms) => {
    const one = { at: clock + ms, run };
    timers.push(one);
    return one;
  };
  const unwait = (/** @type {any} */ one) => {
    const at = timers.indexOf(one);
    if (at >= 0) timers.splice(at, 1);
  };
  const robot = createRobot({ boot: "51d00c7a", random: () => 0.5 });
  const link = createLink({
    robot,
    now: () => clock,
    wait,
    unwait,
    random: () => 0.5,
    onStop: (words) => void why.push(words),
    take: (eye, wide, quality, words) => {
      taken.push({ eye, wide, quality, words });
      return new Promise((done) => wait(() => done(can ? new ArrayBuffer(30) : null), makeMs));
    },
    fetch: (address, init) => {
      const type = /** @type {Record<string, string>} */ (init.headers)["content-type"] ?? "";
      const one = { path: address, body: type === "application/json" ? JSON.parse(String(init.body)) : init.body, type, at: clock, signal: /** @type {AbortSignal} */ (init.signal) };
      asked.push(one);
      assert.equal(init.method, "POST");
      const got = hub(one, asked);
      const { after, answer } = typeof got === "object" && "answer" in got ? got : { after: 0, answer: got };
      return new Promise((done, fail) => {
        const cut = () => fail(new Error("cut"));
        if (one.signal.aborted) return cut();
        one.signal.addEventListener("abort", cut);
        if (answer === "never") return;
        if (answer === "down") return fail(new Error("down"));
        wait(() => done(new Response(JSON.stringify(answer.body), { status: answer.status })), after);
      });
    },
  });
  return {
    robot,
    link,
    asked,
    taken,
    why,
    cant: () => void (can = false),
    slowTo: (/** @type {number} */ ms) => (makeMs = ms),
    to: (/** @type {string} */ part) => asked.filter((one) => one.path.includes(part)),
    clock: () => clock,
    async run(/** @type {number} */ ms) {
      const until = clock + ms;
      await settle();
      while (clock < until) {
        clock += 5;
        robot.run(5);
        for (const one of timers.filter((timer) => timer.at <= clock)) {
          unwait(one);
          one.run();
        }
        await settle();
      }
    },
  };
}

/** @param {{ on?: boolean, go?: boolean, want?: boolean }} [state] */
const hubOf = (state = {}) => {
  const n = 1;
  return (/** @type {Asked} */ asked) => {
    if (asked.path === "/api/drive/robot") {
      const say = { ...order, n, on: state.on ?? true, go: state.go ?? false, drive: state.go === true ? 0.5 : 0 };
      return { after: asked.body.got === n || !say.on ? (say.on ? times.robotWaitMs : times.robotRestMs) : 0, answer: { status: 200, body: say } };
    }
    if (asked.path.endsWith("/ready")) return state.want === true ? { status: 200, body: told } : asked.body.after === 1 ? { after: times.readyWaitMs, answer: { status: 200, body: { ...told, want: false } } } : { status: 200, body: { ...told, want: false } };
    return { after: 5, answer: { status: 200, body: { ...told, want: state.want ?? false } } };
  };
};

test("it asks the way a robot does: at once with what it last obeyed, about ten times a second when nothing's new, and once a second while drive mode is off", async () => {
  const state = { on: true };
  const it = rig(hubOf(state));
  await it.run(1000);
  const robots = it.to("/robot");
  assert.deepEqual(robots.slice(0, 3).map((one) => [one.body.n, one.body.got, one.body.pretend, one.body.boot]), [[1, 0, true, "51d00c7a"], [2, 1, true, "51d00c7a"], [3, 1, true, "51d00c7a"]]);
  assert.deepEqual(Object.keys(robots[0]?.body).sort(), Object.keys(examples.report.find((/** @type {any} */ one) => one.name.startsWith("its battery")).body).sort());
  assert.ok(robots.length >= 9 && robots.length <= 13, `${robots.length} in the first second`);
  state.on = false;
  await it.run(500);
  const was = it.to("/robot").length;
  await it.run(5000);
  assert.ok(it.to("/robot").length - was <= 6, `${it.to("/robot").length - was} in five seconds`);
  it.link.stop();
});

test("a hub that answers straight away every time is never asked in a rush", async () => {
  const it = rig((asked) => ({ status: 200, body: asked.path.endsWith("/robot") ? { ...order, on: false } : told }));
  await it.run(1000);
  assert.ok(it.asked.length <= 5, String(it.asked.length));
  it.link.stop();
  const eager = rig((asked) => ({ status: 200, body: asked.path.endsWith("/robot") ? order : { ...told, want: false } }));
  await eager.run(1000);
  assert.ok(eager.to("/robot").length <= 110, String(eager.to("/robot").length));
  assert.ok(eager.to("/ready").length <= 12, String(eager.to("/ready").length));
  eager.link.stop();
});

test("the cameras say they're ready only once drive mode is steadily on with this robot, in the contract's words", async () => {
  const state = { on: false };
  const it = rig(hubOf(state));
  await it.run(3000);
  assert.equal(it.to("/cameras").length, 0, "nothing while it's off");
  state.on = true;
  await it.run(2500);
  const [robot, room] = [it.to("pretend-robot/ready"), it.to("pretend-room/ready")];
  assert.deepEqual([robot[0]?.path, room[0]?.path], ["/api/drive/cameras/pretend-robot/ready", "/api/drive/cameras/pretend-room/ready"]);
  assert.deepEqual([robot[0]?.body.after, robot[1]?.body.after, room[0]?.body.after], [-1, 1, -1]);
  assert.deepEqual([robot[0]?.body.name, robot[0]?.body.kind, room[0]?.body.name, room[0]?.body.kind], ["Robot", "pretend", "Room", "pretend"]);
  assert.match(robot[0]?.body.boot, /^[0-9a-f]{8}$/);
  assert.notEqual(robot[0]?.body.boot, room[0]?.body.boot);
  assert.deepEqual(Object.keys(robot[0]?.body).sort(), Object.keys(examples.ready.find((/** @type {{ ok: boolean }} */ one) => one.ok).body).sort());
  assert.equal(it.taken.length, 0, "and nothing's drawn until somebody looks");
  state.on = false;
  await it.run(1500);
  assert.ok([...robot, ...room].at(-1)?.signal.aborted, "they stop waiting when it goes off");
  it.link.stop();
});

test("a wanted camera sends one picture at a time as a JPEG, at the pace and size it's told, and stops when it isn't wanted", async () => {
  const state = { on: true, want: true };
  const it = rig(hubOf(state));
  await it.run(2000);
  const sent = it.to("pretend-robot/frame");
  assert.ok(sent.length >= 18 && sent.length <= 24, `${sent.length} in two seconds, at one every 80 ms`);
  assert.equal(sent[0]?.path, `/api/drive/cameras/pretend-robot/frame?boot=${it.to("pretend-robot/ready")[0]?.body.boot}`);
  assert.deepEqual([sent[0]?.type, sent[0]?.body.byteLength], ["image/jpeg", 30]);
  assert.deepEqual([it.taken[0]?.wide, it.taken[0]?.quality, it.taken[0]?.words], [640, 0.55, ""]);
  state.want = false;
  await it.run(300);
  const was = it.taken.length;
  await it.run(2000);
  assert.equal(it.taken.length, was);
  assert.equal(it.link.look().robot.wanted, false);
  it.link.stop();
});

test("when another pretend robot starts, this one stops altogether, says so once, and never fights for it", async () => {
  let gone = false;
  const inner = hubOf({ on: true, want: true });
  const it = rig((asked) => (gone && asked.path.includes("pretend-room") ? { status: 410, body: { error: "Another camera has that name now" } } : inner(asked)));
  await it.run(1000);
  gone = true;
  await it.run(500);
  assert.deepEqual(it.why, [takenWords]);
  const was = it.asked.length;
  await it.run(3000);
  assert.equal(it.asked.length, was);
  it.link.stop();
  assert.equal(it.why.length, 1);
});

test("it claims the robot's camera first, so two starting together can't take one each, but a dead one doesn't hold the room's up", async () => {
  const inner = hubOf({ on: true });
  const it = rig((asked) => (asked.path.includes("pretend-robot") ? "never" : inner(asked)));
  await it.run(1000);
  assert.deepEqual([it.to("pretend-robot/ready").length, it.to("pretend-room").length], [1, 0]);
  it.link.trouble({ dead: true });
  await it.run(200);
  assert.ok(it.to("pretend-room/ready").length > 0);
  it.link.stop();
});

test("stopped from outside, it lets go of everything it had open and says nothing", async () => {
  const it = rig(() => "never");
  await it.run(200);
  assert.equal(it.asked[0]?.signal.aborted, false);
  it.link.stop();
  assert.equal(it.asked[0]?.signal.aborted, true);
  await it.run(5000);
  assert.equal(it.asked.length, 1);
  assert.deepEqual(it.why, []);
});

test("a lost signal lets nothing through either way, the robot stops itself, and it carries on after", async () => {
  const it = rig(hubOf({ on: true, go: true, want: true }));
  await it.run(1000);
  assert.equal(it.robot.body.moving(), true);
  it.link.trouble({ lost: true });
  await it.run(100);
  const was = it.asked.length;
  await it.run(700);
  assert.equal(it.asked.length, was);
  assert.equal(it.robot.stopped(), "quiet");
  assert.equal(it.robot.body.moving(), false);
  it.link.trouble({ lost: false });
  await it.run(600);
  assert.ok(it.asked.length > was + 3);
  assert.equal(it.robot.body.moving(), true);
  it.link.stop();
});

test("a go that took over half a second to arrive isn't obeyed, as on the real robot, and is asked for again at once", async () => {
  let after = 600;
  const it = rig(() => ({ after, answer: { status: 200, body: { ...order, n: 7, go: true, drive: 0.5 } } }));
  await it.run(1900);
  assert.deepEqual([it.robot.body.gone(), it.asked.length >= 4, it.asked.at(-1)?.body.got], [0, true, 0]);
  after = 100;
  await it.run(1500);
  assert.ok(it.robot.body.gone() > 10);
  it.link.stop();
});

test("a slow signal makes each round trip about a fifth of a second longer, and it still drives", async () => {
  const it = rig(hubOf({ on: true, go: true }));
  await it.run(1000);
  it.link.trouble({ slow: true });
  await it.run(500);
  const was = it.to("/robot").length;
  let quiet = 0;
  for (let i = 0; i < 60; i += 1) {
    await it.run(50);
    if (it.robot.stopped() === "quiet") quiet += 1;
  }
  const each = 3000 / (it.to("/robot").length - was);
  assert.ok(each > 260 && each < 360, `${Math.round(each)} ms between asks`);
  assert.equal(quiet, 0);
  it.link.stop();
});

test("a dead camera is only the robot's: the room's carries on, and it comes back", async () => {
  const it = rig(hubOf({ on: true, want: true }));
  await it.run(500);
  it.link.trouble({ dead: true });
  await it.run(200);
  const [robot, room] = [it.to("pretend-robot").length, it.to("pretend-room").length];
  await it.run(1000);
  assert.equal(it.to("pretend-robot").length, robot);
  assert.ok(it.to("pretend-room").length > room + 5);
  assert.equal(it.link.look().dead, true);
  it.link.trouble({ dead: false });
  await it.run(500);
  assert.ok(it.to("pretend-robot").length > robot + 3);
  it.link.stop();
});

test("each thing the hub can refuse is said in plain words, asked again gently, and never moves the robot", async () => {
  /** @type {[Answer, string][]} */
  const says = [
    [{ status: 423, body: { error: "The hub is locked down" } }, "The hub is locked down"],
    [{ status: 401, body: { error: "x" } }, "This device isn't logged in to the hub"],
    [{ status: 502, body: null }, "Can't reach the hub"],
    [{ status: 500, body: { error: 5 } }, "The hub said no (500)"],
    ["down", "Can't reach the hub"],
    [{ status: 200, body: { ...order, extra: 1 } }, "The hub's answer made no sense, so the robot's staying still"],
  ];
  for (const [answer, words] of says) {
    const it = rig(() => answer);
    await it.run(4000);
    assert.equal(it.link.look().problem, words);
    assert.ok(it.asked.length <= 5, `${words}: asked ${it.asked.length} times in four seconds`);
    assert.equal(it.robot.body.gone(), 0);
    it.link.stop();
  }
});

test("on a device that can't draw, the robot still drives and the hub's asked gently whether pictures are still wanted", async () => {
  const state = { on: true, go: true, want: true };
  const it = rig(hubOf(state));
  it.cant();
  await it.run(4000);
  assert.equal(it.robot.body.moving(), true);
  assert.equal(it.to("/frame").length, 0);
  assert.ok(it.to("pretend-robot/ready").length >= 3 && it.to("pretend-robot/ready").length <= 6);
  state.want = false;
  await it.run(1500);
  assert.equal(it.link.look().robot.wanted, false);
  it.link.stop();
});

test("a camera the hub has forgotten, after a restart say, just says it's ready again", async () => {
  const inner = hubOf({ on: true, want: true });
  let forgot = false;
  const it = rig((asked) => (forgot && asked.path.includes("frame") ? { status: 409, body: { error: "Say you're ready first" } } : inner(asked)));
  await it.run(500);
  const was = it.to("pretend-robot/ready").length;
  forgot = true;
  await it.run(300);
  forgot = false;
  await it.run(500);
  assert.ok(it.to("pretend-robot/ready").length > was);
  assert.deepEqual(it.why, []);
  it.link.stop();
});

test("an order that's wrong in any way isn't one", () => {
  assert.deepEqual(readOrder(order), order);
  const wrong = [null, [], "on", { ...order, v: 2 }, { ...order, extra: 1 }, { ...order, go: "yes" }, { ...order, drive: 1.5 }, { ...order, drive: null }, { ...order, wheels: "four" }, { ...order, top: 140 }, { ...order, trim: [0, 0] }, { ...order, trim: [0, 0, 500] }, { ...order, flip: [0, 0, 0] }, { ...order, n: -1 }];
  for (const one of wrong) assert.equal(readOrder(one), null, JSON.stringify(one));
  const { spin: _, ...short } = order;
  assert.equal(readOrder(short), null);
});

test("nor is a camera's answer: no size or pace that could hurt the device", () => {
  assert.deepEqual(readTold(told), told);
  for (const one of [null, { ...told, wide: 100000 }, { ...told, wide: 640.5 }, { ...told, quality: 0 }, { ...told, everyMs: -1 }, { ...told, everyMs: 1e9 }, { ...told, want: 1 }, { ...told, more: 1 }]) assert.equal(readTold(one), null, JSON.stringify(one));
});

test("a device too slow for both says so on the room's picture, keeps the robot's going first, and takes it back when it speeds up", async () => {
  const it = rig(hubOf({ on: true, want: true }));
  it.slowTo(120);
  await it.run(9000);
  assert.equal(it.link.look().slow, true);
  const last = it.taken.slice(-12);
  assert.ok(last.filter((one) => one.eye === "robot").length > last.filter((one) => one.eye === "room").length * 2);
  assert.ok(last.every((one) => (one.words !== "") === (one.eye === "room")));
  it.slowTo(20);
  await it.run(12000);
  assert.equal(it.link.look().slow, false);
  assert.equal(it.taken.at(-1)?.words, "");
  it.link.stop();
});

test("one camera alone is never called too slow, and the first few pictures don't count", () => {
  let clock = 0;
  const pace = createPace(() => clock);
  pace.wanted("robot", true);
  for (let i = 0; i < 20; i += 1) {
    clock += 400;
    pace.made("robot", 390);
    pace.went("robot");
  }
  assert.equal(pace.slow(), false);
  assert.equal(pace.of("robot").aSecond, 2.8);
  assert.equal(pace.of("robot").makeMs, 390);
  const quick = createPace(() => clock);
  quick.wanted("robot", true);
  quick.wanted("room", true);
  for (const eye of /** @type {const} */ (["robot", "room"])) {
    for (let i = 0; i < tooSlow.leaveOut; i += 1) quick.made(eye, 2000);
    quick.made(eye, 10);
  }
  clock += tooSlow.forMs + 1;
  assert.equal(quick.slow(), false);
  assert.deepEqual(Object.values(eyes).map((one) => one.id), ["pretend-robot", "pretend-room"]);
});
