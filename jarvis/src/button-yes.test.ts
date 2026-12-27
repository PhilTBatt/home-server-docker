import assert from "node:assert/strict";
import { test } from "node:test";
import { createButtonYes, orPressed, type PressOutcome } from "./button-yes.js";

const never = new AbortController().signal;

function rig(options: { open?: () => boolean; takes?: () => boolean | Promise<boolean> } = {}) {
  let made = 0;
  const yes = createButtonYes({ asks: () => options.open?.() === false }, () => `question-${++made}`);
  const told: PressOutcome[] = [];
  const press = (what: "yes" | "no", id: string) => yes.press(what, id, async (outcome) => (told.push(outcome), options.takes?.() ?? true));
  return { yes, told, press };
}

const waiting = (signal: AbortSignal) => new Promise<string | null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true }));

test("a press answers only the question it names, once: another question's, one that's gone and a second press are each told they're late", async () => {
  const { yes, told, press } = rig();
  const first = yes.open("scan_library", {});
  const second = yes.open("set_scene", {});
  assert.notEqual(first.id, second.id);
  await press("yes", "question-9");
  assert.deepEqual(told, ["late"]);
  await press("yes", first.id);
  assert.equal(await first.pressed, "yes");
  await press("no", first.id);
  assert.deepEqual(told, ["late", "done", "late"]);
  await second.shut();
  await press("yes", second.id);
  assert.deepEqual(told, ["late", "done", "late", "late"]);
});

test("his own list is checked again at the press, whatever the hub thought: a yes to a door is refused, a no to one is taken, and outside words read since shut it", async () => {
  let open = true;
  const { yes, told, press } = rig({ open: () => open });
  const door = yes.open("open_door", {});
  assert.equal(door.may(), false);
  await press("yes", door.id);
  assert.deepEqual(told, ["refused"]);
  await press("no", door.id);
  assert.deepEqual([told, await door.pressed], [["refused", "done"], "no"]);
  const scan = yes.open("scan_library", {});
  assert.equal(scan.may(), true);
  open = false;
  await press("yes", scan.id);
  assert.deepEqual([scan.may(), told.at(-1)], [false, "refused"]);
  const none = createButtonYes(undefined).open("scan_library", {});
  assert.equal(none.may(), false, "with nothing watching what was read, never");
  assert.match(none.id, /^[0-9a-f]{16}$/);
});

test("he tells the hub first and does nothing it dropped, so a press the pad was told had gone can be made again", async () => {
  const answers = [false, true];
  const { yes, press } = rig({ takes: () => answers.shift() === true });
  const question = yes.open("scan_library", {});
  let answered: string | null = null;
  void question.pressed.then((given) => (answered = given));
  await press("yes", question.id);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(answered, null);
  await press("yes", question.id);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(answered, "yes");
  const lost = rig({ takes: () => Promise.reject(new Error("the hub has gone")) });
  const other = lost.yes.open("scan_library", {});
  await lost.press("yes", other.id);
  assert.equal(await other.shut(), null);
});

test("a press ends the listening and the typed prompt, says so once, and the other way round a spoken or typed answer shuts the question to buttons", async () => {
  const { yes, told, press } = rig();
  const question = yes.open("scan_library", {});
  let asked: AbortSignal | null = null;
  const notes: string[] = [];
  const answer = orPressed(question, never, (signal) => ((asked = signal), waiting(signal)), () => void notes.push("pressed"));
  await press("yes", question.id);
  assert.deepEqual([await answer, (asked as AbortSignal | null)?.aborted, notes], ["yes", true, ["pressed"]]);
  const next = yes.open("scan_library", {});
  assert.equal(await orPressed(next, never, async () => "no", () => void notes.push("pressed")), "no");
  await press("yes", next.id);
  assert.deepEqual([told, notes], [["done", "late"], ["pressed"]]);
  assert.equal(await orPressed(undefined, never, async () => "yes", () => void notes.push("pressed")), "yes");
  await assert.rejects(orPressed(yes.open("scan_library", {}), never, async () => Promise.reject(new Error("no prompt")), () => undefined), /no prompt/);
});

test("the first answer wins even while the hub is being told: a no typed a moment after his press doesn't undo it, and one the hub dropped leaves the typed answer standing", async () => {
  for (const [took, want] of [[true, "yes"], [false, "no"]] as const) {
    let settle: (took: boolean) => void = () => undefined;
    const { yes, press } = rig({ takes: () => new Promise<boolean>((resolve) => (settle = resolve)) });
    const question = yes.open("scan_library", {});
    let type: (answer: string) => void = () => undefined;
    const answer = orPressed(question, never, () => new Promise((resolve) => (type = resolve)), () => undefined);
    const pressing = press("yes", question.id);
    type("no");
    await new Promise((resolve) => setImmediate(resolve));
    settle(took);
    await pressing;
    assert.equal(await answer, want);
  }
});

test("a second press while the first is still being told is late, so two can't answer one question", async () => {
  let settle: (took: boolean) => void = () => undefined;
  const { yes, told, press } = rig({ takes: (): boolean | Promise<boolean> => (told.length === 1 ? new Promise<boolean>((resolve) => (settle = resolve)) : true) });
  const question = yes.open("scan_library", {});
  const first = press("yes", question.id);
  await press("no", question.id);
  assert.deepEqual(told, ["done", "late"]);
  settle(true);
  await first;
  assert.equal(await question.pressed, "yes");
});

test("a chat that's stopped takes its question with it, and a press on it is late", async () => {
  const { yes, told, press } = rig();
  const stop = new AbortController();
  const question = yes.open("scan_library", {});
  const answer = orPressed(question, stop.signal, waiting, () => assert.fail("nobody pressed"));
  stop.abort();
  assert.equal(await answer, null);
  await press("yes", question.id);
  assert.deepEqual(told, ["late"]);
});
