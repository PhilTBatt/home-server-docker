import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { createChores, readResult } from "../chores/chores.js";
import { bluetoothEnds, bluetoothWhys, createBluetooth, isBluetoothJob, lastKeptMs, noNameSaid, readBluetooth, readStep, shownName, type BluetoothView, type PadHeard, type PadService } from "./bluetooth.js";

const near = { id: "0123456789ab", name: "Example Pad", connected: true };
const whole = { at: "2026-12-25T09:00:00Z", on: true, needs: [], pads: [near] };

type Step = { step: string; said?: string | null; name?: string | null; found?: number; others?: number; again?: boolean };

async function server(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "bluetooth-"));
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const state = { at: Date.now(), heard: [] as PadHeard[], service: "on" as PadService, turns: 0, turn: async (_n: number) => undefined as void };
  let count = 0;
  const lines: string[] = [];
  const note = (fields: Record<string, unknown>, message: string) => void lines.push(JSON.stringify([fields, message]));
  const bluetooth = createBluetooth({
    dir,
    chores: createChores({ dir, jobs: isBluetoothJob, makeId: () => (++count).toString(16).padStart(16, "0"), log: { info: note, warn: note } }),
    heard: () => state.heard,
    service: () => state.service,
    now: () => new Date(state.at),
    sleep: async () => {
      state.at += 1_000;
      await state.turn(++state.turns);
    },
    log: { info: note, warn: note },
  });
  const write = (name: string, body: unknown) => writeFile(join(dir, "results", name), JSON.stringify(body));
  const waiting = async () => (await readdir(join(dir, "requests"))).filter((name) => name.endsWith(".job"));
  const runner = {
    async pick(): Promise<{ id: string; job: string } | null> {
      const [name] = await waiting();
      if (name === undefined) return null;
      const job = (await readFile(join(dir, "requests", name), "utf8")).trim();
      await rm(join(dir, "requests", name));
      const id = name.slice(0, 16);
      await write(`${id}.json`, { id, job, state: "running", startedAt: new Date(state.at).toISOString().replace(/\.\d{3}Z$/, "Z"), limitSeconds: 300 });
      return { id, job };
    },
    step: (id: string, one: Step) => write("bluetooth-step.json", { id, said: null, name: null, pad: null, found: 0, others: 0, again: false, ...one }),
    says: (one: object) => write("bluetooth.json", { ...whole, ...one }),
    end: (id: string, job: string, exit = 0) => write(`${id}.json`, { id, job, state: "done", exit, timedOut: false, seconds: 1, limitSeconds: 300 }),
    refuse: (id: string, why: string) => write(`${id}.json`, { id, state: "refused", why }),
  };
  const once = (what: (id: string, job: string) => Promise<void>) => {
    state.turn = async () => {
      const got = await runner.pick();
      if (got !== null) await what(got.id, got.job);
    };
  };
  const done = async (asked: unknown) => {
    assert.ok(!("refused" in (asked as object)), JSON.stringify(asked));
    await bluetooth.settled();
    return bluetooth.view();
  };
  return { dir, state, bluetooth, runner, once, done, lines, waiting };
}

test("the hub asks the runner for these jobs and no other, and never with anything a person or a device said in it", () => {
  for (const job of ["bluetooth-look", "bluetooth-on", "bluetooth-pair", "bluetooth-forget-0123456789ab"]) assert.ok(isBluetoothJob(job), job);
  for (const job of ["bluetooth", "bluetooth-off", "bluetooth-forget", "bluetooth-forget-", "bluetooth-forget-0123456789AB", "bluetooth-forget-0123456789abc", "bluetooth-forget-00:00:5e:00:53:a1", "bluetooth-pair x", "xbluetooth-pair", "rebuild-api"]) assert.ok(!isBluetoothJob(job), job);
  const id = "0123456789abcdef";
  assert.equal(readResult(id, JSON.stringify({ id, job: "bluetooth-pair", state: "running" }))?.job, "bluetooth-pair", "so a chore that's refused meanwhile can say what's running");
});

test("only what the runner writes, in its own shape, is believed, and a name that hides an address is never passed on", () => {
  assert.deepEqual(readBluetooth(JSON.stringify({ ...whole, needs: ["lines", "switch", "<b>"], address: "00:00:5E:00:53:A1" })), { ...whole, needs: ["switch", "lines"] });
  for (const odd of ["", "[]", "null", JSON.stringify({ ...whole, at: "today" }), JSON.stringify({ ...whole, on: "yes" }), JSON.stringify({ ...whole, pads: "none" }), JSON.stringify({ ...whole, pads: [null] }), JSON.stringify({ ...whole, pads: [near, near] }), JSON.stringify({ ...whole, pads: [{ ...near, id: "00:00:5E:00:53:A1" }] }), JSON.stringify({ ...whole, pads: [{ ...near, connected: 1 }] }), `${JSON.stringify(whole)}${" ".repeat(8_192)}`]) assert.equal(readBluetooth(odd), null, odd.slice(0, 80));
  for (const name of ["00:00:5E:00:53:A1", "00-00-5e-00-53-a1", "Pad 00005E0053A1", "00 00 5E 00 53 A1", "", null, 7, "\u202e\u0007"]) assert.equal(shownName(name), noNameSaid, String(name));
  assert.equal(shownName(" Example\u202e  Pad\n"), "Example Pad");
  assert.equal(shownName("x".repeat(200)).length, 40);
  const step = { id: "0123456789abcdef", step: "ended", said: "paired", name: "Example Pad", pad: near.id, found: 2, others: 3, again: true };
  assert.deepEqual(readStep(JSON.stringify(step), step.id), { step: "ended", said: "paired", name: "Example Pad", found: 2, others: 3, again: true });
  assert.equal(readStep(JSON.stringify(step), "fedcba9876543210"), null, "another request's steps aren't this one's");
  for (const odd of [{ ...step, step: "dancing" }, { ...step, found: -1 }, { ...step, others: "3" }]) assert.equal(readStep(JSON.stringify(odd), step.id), null, JSON.stringify(odd));
  assert.equal(readStep(JSON.stringify({ ...step, said: "<b>" }), step.id)?.said, null);
});

test("pairing is followed step by step, and it's called working only once the hub has heard that controller", async (t) => {
  const { bluetooth, runner, state, once, lines } = await server(t);
  assert.deepEqual(await bluetooth.view(), { at: null, on: null, needs: [], pads: [], service: "on", doing: null, last: null }, "until the runner has looked the hub claims nothing");
  state.heard = [{ name: "By cable", at: null, connected: true }];
  const seen: string[] = [];
  const note = async () => void seen.push(JSON.stringify((await bluetooth.view()).doing));
  once(async (id, job) => {
    assert.equal(job, "bluetooth-pair");
    await runner.step(id, { step: "looking", others: 4 });
    state.turn = async () => {
      await note();
      await runner.step(id, { step: "pairing", others: 4 });
      state.turn = async () => {
        await note();
        await runner.says({});
        await runner.step(id, { step: "ended", said: "paired", name: "Example Pad", found: 1, others: 4 });
        await runner.end(id, job);
      };
    };
  });
  const asked = await bluetooth.ask("pair");
  assert.deepEqual("refused" in asked ? null : asked.doing, { what: "pair", step: "asked", seconds: 0, others: 0 });
  assert.deepEqual(await bluetooth.ask("on"), { refused: bluetoothWhys.going, status: 409 });
  assert.deepEqual(await bluetooth.ask("pair"), { refused: bluetoothWhys.going, status: 409 });
  assert.equal("refused" in (await bluetooth.ask("look")), false, "a page that only wants to look is shown what's going on");
  await bluetooth.settled();
  assert.deepEqual(seen, ['{"what":"pair","step":"looking","seconds":2,"others":4}', '{"what":"pair","step":"pairing","seconds":3,"others":4}']);
  const heard = async () => (await bluetooth.view()).last?.heard;
  const now = await bluetooth.view();
  assert.deepEqual([now.doing, now.pads, now.last], [null, [near], { what: "pair", said: "paired", name: "Example Pad", found: 1, others: 4, again: false, at: new Date(state.at).toISOString(), heard: false }]);
  const after = new Date(state.at + 5_000).toISOString();
  state.heard = [{ name: "By cable", at: after, connected: true }];
  assert.equal(await heard(), false, "a press on one that was plugged in all along says nothing about the new one");
  state.heard = [{ name: "Example Pad", at: new Date(state.at - 5_000).toISOString(), connected: true }];
  assert.equal(await heard(), false, "nor does one from before it was paired");
  state.heard = [{ name: "example-pad", at: after, connected: true }];
  assert.equal(await heard(), true);
  state.heard = [{ name: "What Linux calls it", at: after, connected: true }];
  assert.equal(await heard(), true, "one that wasn't here before counts, whatever name it comes through under");
  state.heard = [{ name: null, at: after, connected: false }];
  assert.equal(await heard(), true, "and so does one that gives no name");
  state.at += lastKeptMs + 1;
  assert.equal((await bluetooth.view()).last, null, "how it went is forgotten after a while");
  assert.doesNotMatch(lines.join("\n"), /Example|cable/i, "no name is logged");
});

test("each way it can end is told apart, and one that never answers is never taken for one that worked", async (t) => {
  const { bluetooth, runner, state, once, done } = await server(t);
  const ends = async (what: Parameters<typeof bluetooth.ask>[0], how: (id: string, job: string) => Promise<void>, id?: string): Promise<BluetoothView["last"]> => {
    once(how);
    return (await done(await bluetooth.ask(what, id))).last;
  };
  for (const said of bluetoothEnds) {
    const last = await ends("pair", async (id, job) => {
      await runner.step(id, { step: "ended", said, name: null, others: 2, again: said === "forgotten" });
      await runner.end(id, job, said === "paired" ? 0 : 77);
    });
    assert.deepEqual([last?.said, last?.name, last?.others, last?.again, last?.heard], [said, null, 2, said === "forgotten", false]);
  }
  assert.equal((await ends("pair", (id, job) => runner.end(id, job, 1)))?.said, "failed", "one that stopped without a word");
  assert.equal((await ends("pair", (id) => runner.refuse(id, "that job isn't on the runner's list")))?.said, "old");
  assert.equal((await ends("pair", (id) => runner.refuse(id, "chores are switched off: api/.env doesn't say CHORES=on")))?.said, "failed");
  const taken: string[] = [];
  assert.equal((await ends("pair", async (id) => void taken.push(id)))?.said, "slow", "the runner took it and never finished");
  for (const id of taken) await runner.end(id, "bluetooth-pair");
  state.at += 10 * 60_000;
  state.turn = async () => undefined;
  assert.equal((await done(await bluetooth.ask("pair"))).last?.said, "asleep", "nothing picked it up");
  state.at = Date.now();
  assert.equal((await ends("look", (id) => runner.refuse(id, "that job isn't on the runner's list")))?.said, "old", "a look that couldn't be made says so");
  assert.equal(await ends("look", async (id, job) => {
    await runner.says({ on: false, needs: ["switch"], pads: [] });
    await runner.end(id, job);
  }), null, "and the next good one takes that away");
  const now = await bluetooth.view();
  assert.deepEqual([now.on, now.needs, now.pads], [false, ["switch"], []]);
  const forgot = await ends("forget", async (id, job) => {
    assert.equal(job, `bluetooth-forget-${near.id}`);
    await runner.step(id, { step: "ended", said: "away", name: "Example Pad" });
    await runner.end(id, job);
  }, near.id);
  assert.deepEqual([forgot?.what, forgot?.said, forgot?.name], ["forget", "away", "Example Pad"]);
  assert.equal(await ends("look", (id, job) => runner.end(id, job)).then((last) => last?.said), "away", "a look afterwards leaves how it went on the page");
});

test("Forget takes only an id of the hub's own making, and a busy or missing runner is said without leaving anything behind", async (t) => {
  const { dir, bluetooth, waiting } = await server(t);
  for (const id of [undefined, "", "00:00:5E:00:53:A1", "0123456789AB", "../../etc", "0123456789ab;id"]) assert.deepEqual(await bluetooth.ask("forget", id), { refused: bluetoothWhys.id, status: 404 });
  assert.deepEqual(await waiting(), []);
  await writeFile(join(dir, "requests", "aaaaaaaaaaaaaaaa.job"), "rebuild-api\n");
  assert.deepEqual(await bluetooth.ask("pair"), { refused: bluetoothWhys.busy, status: 409 });
  assert.equal((await bluetooth.view()).doing, null, "and it can be asked again");
  await rm(join(dir, "requests"), { recursive: true });
  const refused = await bluetooth.ask("pair");
  assert.deepEqual(["refused" in refused ? refused.status : null, (await bluetooth.view()).doing], [500, null]);
});
