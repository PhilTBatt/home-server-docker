import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { hubActionTools, hubNoYesTools, hubReadTools } from "./hub-tools.js";
import { mostUsing, notLooking, usingBook, usingIds, usingOf } from "./using.js";
import { createWall, hubWall, usingLingerMs, type WallExtra, type WallReport } from "./wall.js";

const plainHub = ["get_build_guide", "get_features", "get_watchers", "get_mode", "get_held_notifications", "get_chore", "get_events", "get_mission", "get_spend", "get_explanation", "get_timings", "get_phrases", "get_routines", "search_hub", "get_patterns", "get_app_opens", "get_deck", "get_page_sets", "get_wall_pin", "get_lockdown", "get_personal_data", "get_wrapped", "add_watcher", "cancel_watcher", "run_chore", "accept_pattern", "send_to_phone", "save_routine", "remove_routine", "offer_pattern", "stop_phone_ring"];

test("every tool of his is given a source here or named as only the hub, so a new one is decided on, never guessed", () => {
  for (const tool of [...hubReadTools, ...hubActionTools, ...hubNoYesTools]) {
    const id = usingOf(tool);
    assert.ok(id !== null && usingIds.includes(id), tool);
    if (tool === "get_build_guide") continue;
    assert.equal(id === "hub", plainHub.includes(tool), `${tool} is ${id}`);
  }
  assert.deepEqual([usingOf("Read"), usingOf("search_files"), usingOf("look_up"), usingOf("something_new"), usingOf("constructor")], ["notes", "notes", "web", "hub", "hub"]);
  for (const tool of notLooking) assert.equal(usingOf(tool), null, tool);
});

test("each source is there once, looking until all its tools are back, with the oldest finished one making room for a fifth", () => {
  const book = usingBook();
  book.looking("get_calendar");
  book.looking("get_bins");
  book.done("get_calendar", true);
  assert.deepEqual(book.list(), [{ id: "calendar", state: "looking" }]);
  book.done("get_bins", false);
  assert.deepEqual(book.list(), [{ id: "calendar", state: "failed" }]);
  for (const tool of ["get_forecast", "get_train_run", "get_status"]) book.looking(tool);
  assert.equal(book.looking("get_mail"), true);
  assert.deepEqual(book.list().map((one) => one.id), ["weather", "trains", "server", "mail"]);
  assert.equal(book.looking("get_sky"), false, "with four still going, a fifth isn't shown");
  assert.equal(book.list().length, mostUsing);
  assert.equal(book.dropped("get_mail"), true);
  book.done("get_forecast", true);
  book.finish();
  assert.deepEqual(book.list(), [{ id: "weather", state: "done" }]);
});

function wallFor(takes: () => readonly WallExtra[], refuse: (report: WallReport) => boolean = () => false) {
  const sent: WallReport[] = [];
  const refused: WallReport[] = [];
  const notes: string[] = [];
  const wall = createWall({
    send: async (report) => {
      if (refuse(report)) {
        refused.push(report);
        throw new Error("the hub answered 400");
      }
      sent.push(report);
      return takes();
    },
    note: (line) => void notes.push(line),
    gapMs: 0,
    heartbeatMs: 60_000,
  });
  return { wall, sent, refused, notes, last: () => sent[sent.length - 1] };
}

async function settled() {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve));
}

test("what he's looking at goes to a hub that said it takes it, by id and state only, and stays a while after his answer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { wall, last, sent } = wallFor(() => ["using", "yes"]);
  await wall.ready();
  const answer = wall.chat.answer();
  answer.looking?.("get_calendar");
  answer.looking?.("ToolSearch");
  await settled();
  assert.deepEqual(last().using, [{ id: "calendar", state: "looking" }]);
  answer.looked?.("get_calendar", true);
  answer.end(true);
  await settled();
  assert.deepEqual(last().using, [{ id: "calendar", state: "done" }]);
  t.mock.timers.tick(usingLingerMs + 1);
  await settled();
  assert.equal("using" in last(), false);
  assert.ok(sent.every((report) => (report.using ?? []).every((one) => Object.keys(one).join() === "id,state")));
  wall.close();
});

test("a long answer keeps what he looked at till he's finished saying it", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let at = 0;
  const sent: WallReport[] = [];
  const wall = createWall({ now: () => at, gapMs: 0, heartbeatMs: 60_000, send: async (report) => (sent.push(report), ["using"]) });
  const pass = async () => {
    at += usingLingerMs + 1;
    t.mock.timers.tick(usingLingerMs + 1);
    await settled();
  };
  await wall.ready();
  const answer = wall.chat.answer();
  answer.looking?.("get_forecast");
  answer.looked?.("get_forecast", true);
  let over: () => void = () => undefined;
  const said = wall.during("speaking", () => new Promise<void>((done) => (over = done)));
  answer.end(true);
  await pass();
  await pass();
  wall.chat.listening(true);
  await settled();
  assert.deepEqual([sent.at(-1)?.activity, sent.at(-1)?.using], ["speaking", [{ id: "weather", state: "done" }]]);
  over();
  await said;
  await pass();
  assert.equal("using" in (sent.at(-1) as WallReport), false);
  wall.close();
});

test("a new question starts with nothing looked at, and an old answer's late tool never shows on it", async () => {
  const { wall, last } = wallFor(() => ["using"]);
  await wall.ready();
  const old = wall.chat.answer();
  old.looking?.("get_calendar");
  const next = wall.chat.answer();
  old.looked?.("get_calendar", true);
  await settled();
  assert.equal("using" in last(), false);
  next.looking?.("get_forecast");
  old.end(true);
  await settled();
  assert.deepEqual(last().using, [{ id: "weather", state: "looking" }]);
  wall.close();
});

test("an older hub never gets a field it hasn't said it takes, so none of his reports are refused", async () => {
  const known = ["activity", "muted", "heard", "said", "lookUp", "answers"];
  const { wall, sent, refused, notes } = wallFor(() => [], (report) => Object.keys(report).some((key) => !known.includes(key)));
  const answer = wall.chat.answer();
  answer.looking?.("get_calendar");
  await answer.asking(Promise.resolve("yes"), { counts: "voice", from: "room", ms: null });
  answer.end(true);
  await settled();
  assert.ok(sent.length > 0);
  assert.deepEqual([refused, notes], [[], []]);
  wall.close();
});

test("a hub that goes back to an older version refuses one report, and gets the plain one straight after", async () => {
  let old = false;
  const { wall, last, refused, notes } = wallFor(() => (old ? [] : ["using", "yes"]), (report) => old && "using" in report);
  await wall.ready();
  const answer = wall.chat.answer();
  answer.looking?.("get_calendar");
  await settled();
  old = true;
  answer.looking?.("get_forecast");
  await settled();
  assert.equal(refused.length, 1);
  assert.deepEqual([last().activity, "using" in last(), notes], ["thinking", false, []]);
  wall.close();
});

test("a yes says how it counts, starts its time when he starts listening, and is gone once it's answered; from the phone too, which shows nothing else", async () => {
  const { wall, last } = wallFor(() => ["using", "yes"]);
  await wall.ready();
  const answer = wall.chat.answer();
  let say: (answer: string) => void = () => undefined;
  const asked = answer.asking(new Promise<string>((done) => (say = done)), { counts: "voice", from: "room", ms: null });
  await settled();
  assert.deepEqual([last().activity, last().yes], ["needs", { counts: "voice", from: "room", ms: null }]);
  answer.yesListening?.(10_000);
  await settled();
  assert.equal(last().yes?.ms, 10_000);
  say("yes");
  await asked;
  await settled();
  assert.equal("yes" in last(), false);
  const phone = wall.chat.quiet.answer();
  phone.looking?.("get_mail");
  const pending = phone.asking(new Promise<string>((done) => (say = done)), { counts: "phone", from: "phone", ms: 60_000 });
  await settled();
  assert.deepEqual([last().yes, "using" in last()], [{ counts: "phone", from: "phone", ms: 60_000 }, false]);
  say("no");
  await pending;
  wall.close();
});

test("a question's id and whether a button may answer it go only to a hub that takes them, and after a refusal the plain yes goes again without them", async () => {
  const asked = { counts: "voice", from: "room", ms: null, id: "00000000000000a1", button: true } as const;
  const older = wallFor(() => ["using", "yes"]);
  await older.wall.ready();
  const pending = older.wall.chat.answer();
  let say: (answer: string) => void = () => undefined;
  const waiting = pending.asking(new Promise<string>((done) => (say = done)), { ...asked });
  await settled();
  assert.deepEqual(older.last().yes, { counts: "voice", from: "room", ms: null });
  say("yes");
  await waiting;
  older.wall.close();
  let old = false;
  const { wall, last, refused, notes } = wallFor(() => (old ? ["using", "yes"] : ["using", "yes", "button"]), (report) => old && report.yes !== undefined && "id" in report.yes);
  await wall.ready();
  const answer = wall.chat.answer();
  const next = answer.asking(new Promise<string>((done) => (say = done)), { ...asked });
  await settled();
  assert.deepEqual(last().yes, asked);
  old = true;
  answer.yesListening?.(10_000);
  await settled();
  assert.deepEqual([refused.length, last().yes, notes], [1, { counts: "voice", from: "room", ms: 10_000 }, []]);
  say("yes");
  await next;
  wall.close();
});

test("what the hub takes is read from its answer, and only the three words he knows", async () => {
  const bodies = ['{"seq":4,"takes":["yes","using","button","more"]}', '{"seq":5}', "not json", '{"takes":"using"}'];
  const server = createServer((_request, response) => response.setHeader("content-type", "application/json").end(bodies.shift()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const send = hubWall("the-token", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const report: WallReport = { activity: "waiting", muted: null, heard: null, said: null };
  try {
    const got = [];
    for (let i = 0; i < 4; i++) got.push(await send(report, new AbortController().signal));
    assert.deepEqual(got, [["using", "yes", "button"], [], [], []]);
  } finally {
    server.close();
  }
});
