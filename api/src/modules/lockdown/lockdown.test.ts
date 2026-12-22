import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import { createLockdown, hashPin, lockdownPath, lockedNote, mostWrongPins, pinSetNote, mostWrongUndos, pinLockoutMs, readSaved, undoAskMs, undoneNote, unsavedNote } from "./lockdown.js";

const at = new Date("2026-11-30T21:00:00.000Z");
const pin = "246810";

async function made(options: { save?: (file: string, text: string) => Promise<void> } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "lockdown-"));
  const file = lockdownPath(dir);
  const sent: Notification[] = [];
  const lines: string[] = [];
  const lockdown = createLockdown({ file, send: async (notification) => void sent.push(notification), log: (facts, line) => void lines.push(`${JSON.stringify(facts)} ${line}`), ...(options.save === undefined ? {} : { save: options.save }) });
  return { dir, file, sent, lines, lockdown };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("with no file the hub starts open, and a lock is kept in lockdown.json with mode 600 and survives a restart", async () => {
  const { file, sent, lockdown } = await made();
  await lockdown.load();
  assert.deepEqual(lockdown.view(), { locked: false, since: null, by: null, unreadable: false, pinSet: false });
  const locked = await lockdown.lock("voice", at);
  assert.deepEqual(locked, { changed: true, saved: true, view: { locked: true, since: at.toISOString(), by: "voice", unreadable: false, pinSet: false } });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { locked: true, since: at.toISOString(), by: "voice", suggested: null, pin: null });
  const again = createLockdown({ file });
  await again.load();
  assert.equal(again.locked(), true, "a restart keeps it locked");
  await settle();
  assert.deepEqual(sent, [lockedNote]);
  assert.equal(lockedNote.urgent, true, "the lockdown's own alert gets through bedtime and the lockdown");
});

test("locking twice changes nothing and sends nothing more", async () => {
  const { sent, lockdown } = await made();
  await lockdown.load();
  await lockdown.lock("phone", at);
  const second = await lockdown.lock("voice", new Date(at.getTime() + 1000));
  assert.equal(second.changed, false);
  assert.equal(second.view.by, "phone");
  await settle();
  assert.equal(sent.length, 1);
});

test("a file that can't be read or makes no sense keeps the hub locked down, and says so", async () => {
  for (const text of ["not json", "[]", '{"locked":"yes"}', '{"locked":false,"since":"never","by":null}', '{"locked":false,"since":null,"by":"jarvis"}', '{"locked":false,"since":null,"by":null,"suggested":"today"}']) {
    const { file, lockdown, lines } = await made();
    await writeFile(file, text);
    await lockdown.load();
    assert.deepEqual(lockdown.view(), { locked: true, since: null, by: null, unreadable: true, pinSet: false }, text);
    assert.match(lines.join("\n"), /stays locked down/);
  }
  const { dir, lockdown } = await made();
  const folder = join(dir, "lockdown.json");
  await writeFile(folder, "{}");
  await chmod(folder, 0o000);
  await lockdown.load();
  if (process.getuid?.() !== 0) assert.equal(lockdown.locked(), true, "unreadable for permissions");
});

test("readSaved takes only the fields the hub writes", () => {
  assert.deepEqual(readSaved('{"locked":true,"since":"2026-11-30T21:00:00.000Z","by":"phone","suggested":"2026-11-30"}'), { locked: true, since: "2026-11-30T21:00:00.000Z", by: "phone", suggested: "2026-11-30", pin: null });
  assert.deepEqual(readSaved('{"locked":false,"since":null,"by":null}'), { locked: false, since: null, by: null, suggested: null, pin: null });
});

test("a lock that can't be saved still locks the hub until a restart, and its alert says a restart would undo it", async () => {
  const { sent, lockdown } = await made({ save: async () => Promise.reject(new Error("disk full")) });
  await lockdown.load();
  const locked = await lockdown.lock("phone", at);
  assert.equal(locked.saved, false);
  assert.equal(lockdown.locked(), true);
  await settle();
  assert.equal(sent[0].message, `${lockedNote.message}${unsavedNote}`);
});

test("undo needs a fresh yes asked by the same login, once, within two minutes", async () => {
  const { sent, lockdown, file } = await made();
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("voice", at);
  assert.equal(lockdown.askUndo("login a", at) === null, false);
  const asked = lockdown.askUndo("login a", at);
  assert.ok(asked !== null && /^[0-9a-f]{32}$/.test(asked.challenge));
  assert.equal(asked.until, new Date(at.getTime() + undoAskMs).toISOString());
  assert.equal(await lockdown.undo("login b", asked.challenge, pin, at), "wrong", "another login can't use it");
  assert.equal(await lockdown.undo("login a", "0".repeat(32), pin, at), "wrong", "a wrong yes");
  assert.equal(lockdown.locked(), true);
  assert.equal(await lockdown.undo("login a", asked.challenge, pin, at), "undone");
  assert.equal(lockdown.locked(), false);
  assert.equal(JSON.parse(await readFile(file, "utf8")).locked, false);
  assert.equal(await lockdown.undo("login a", asked.challenge, pin, at), "not locked");
  await settle();
  assert.deepEqual(sent.map((one) => one.title), [pinSetNote.title, lockedNote.title, undoneNote.title]);
  assert.equal(undoneNote.urgent, true, "an undo Phil didn't do reaches him at once");
});

test("a yes runs out after two minutes, after three wrong tries, and once used; an older yes is replaced by a newer one", async () => {
  const { lockdown } = await made();
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("voice", at);
  const late = lockdown.askUndo("login a", at);
  assert.ok(late !== null);
  assert.equal(await lockdown.undo("login a", late.challenge, pin, new Date(at.getTime() + undoAskMs)), "wrong");
  const tried = lockdown.askUndo("login a", at);
  assert.ok(tried !== null);
  for (let wrong = 0; wrong < mostWrongUndos; wrong++) assert.equal(await lockdown.undo("login a", "f".repeat(32), pin, at), "wrong");
  assert.equal(await lockdown.undo("login a", tried.challenge, pin, at), "wrong", "dropped after three wrong tries");
  const older = lockdown.askUndo("login a", at);
  const newer = lockdown.askUndo("login a", at);
  assert.ok(older !== null && newer !== null);
  assert.equal(await lockdown.undo("login a", older.challenge, pin, at), "wrong");
  assert.equal(await lockdown.undo("login a", newer.challenge, pin, at), "undone");
  assert.equal(lockdown.askUndo("login a", at), null, "nothing to undo once open");
});

test("an undo that can't be saved leaves the hub locked down", async () => {
  let fail = false;
  const { lockdown } = await made({ save: async (file, text) => (fail ? Promise.reject(new Error("disk full")) : writeFile(file, text)) });
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("phone", at);
  fail = true;
  const asked = lockdown.askUndo("token cookie", at);
  assert.ok(asked !== null);
  assert.equal(await lockdown.undo("token cookie", asked.challenge, pin, at), "not saved");
  assert.equal(lockdown.locked(), true);
});

test("an unreadable file keeps it locked, and with no PIN it can't be undone from the phone: only on the server", async () => {
  const { file, lockdown } = await made();
  await writeFile(file, "nonsense");
  await lockdown.load();
  const asked = lockdown.askUndo("login a", at);
  assert.ok(asked !== null);
  assert.equal(await lockdown.undo("login a", asked.challenge, pin, at), "no pin");
  assert.equal(await lockdown.setPin(pin, null, at), "locked", "a PIN can't be set while locked");
  assert.equal(lockdown.locked(), true);
});

test("the day of the last suggestion is kept with the state, and logs hold fixed words only", async () => {
  const { file, lockdown, lines } = await made();
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  assert.equal(await lockdown.markSuggested("2026-11-30"), true);
  assert.equal(lockdown.suggestedOn(), "2026-11-30");
  assert.equal(JSON.parse(await readFile(file, "utf8")).suggested, "2026-11-30");
  await lockdown.lock("phone", at);
  const asked = lockdown.askUndo("login 0123456789ab", at);
  assert.ok(asked !== null);
  await lockdown.undo("login 0123456789ab", asked.challenge, pin, at);
  assert.doesNotMatch(lines.join("\n"), /0123456789ab|[0-9a-f]{32}/);
});

test("the undo PIN is 6 to 12 digits, kept only as a salted scrypt hash, and changing it needs the old one", async () => {
  const { file, lockdown } = await made();
  await lockdown.load();
  for (const bad of ["12345", "1234567890123", "12a456", ""]) assert.equal(await lockdown.setPin(bad, null, at), "bad pin", bad);
  assert.equal(await lockdown.setPin(pin, null, at), "set");
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.match(saved.pin.salt, /^[0-9a-f]{32}$/);
  assert.match(saved.pin.hash, /^[0-9a-f]{128}$/);
  assert.equal((await hashPin(pin, Buffer.from(saved.pin.salt, "hex"))).hash, saved.pin.hash, "scrypt of the PIN with its salt");
  assert.doesNotMatch(JSON.stringify(saved), new RegExp(pin));
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(lockdown.view().pinSet, true);
  assert.equal(await lockdown.setPin("135790", null, at), "wrong pin", "no old PIN");
  assert.equal(await lockdown.setPin("135790", "000000", at), "wrong pin");
  assert.equal(await lockdown.setPin("135790", pin, at), "set");
  const again = createLockdown({ file });
  await again.load();
  assert.equal(again.view().pinSet, true, "kept over a restart");
});

test("a wrong PIN fails the undo; five wrong PINs shut it for 15 minutes, even the right one", async () => {
  const { lockdown } = await made();
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("voice", at);
  const ask = (when = at) => {
    const asked = lockdown.askUndo("login a", when);
    assert.ok(asked !== null);
    return asked.challenge;
  };
  for (let wrong = 0; wrong < mostWrongPins; wrong++) assert.equal(await lockdown.undo("login a", ask(), "999999", at), "wrong pin");
  assert.equal(await lockdown.undo("login a", ask(), pin, at), "pin locked out");
  assert.equal(await lockdown.undo("login a", ask(new Date(at.getTime() + pinLockoutMs - 1)), pin, new Date(at.getTime() + pinLockoutMs - 1)), "pin locked out");
  assert.equal(lockdown.locked(), true);
  assert.equal(await lockdown.undo("login a", ask(new Date(at.getTime() + pinLockoutMs)), pin, new Date(at.getTime() + pinLockoutMs)), "undone");
});

test("writes go one at a time: a lock while the day's suggestion is being saved is never lost, in memory or on disk", async () => {
  let release: () => void = () => {};
  let first = true;
  const { file, lockdown } = await made({
    save: async (path, text) => {
      if (first) {
        first = false;
        await new Promise<void>((resolve) => (release = resolve));
      }
      await writeFile(path, text);
    },
  });
  await lockdown.load();
  const suggesting = lockdown.markSuggested("2026-11-30");
  await settle();
  const locking = lockdown.lock("phone", at);
  release();
  assert.equal(await suggesting, true);
  await locking;
  assert.equal(lockdown.locked(), true);
  assert.equal(lockdown.suggestedOn(), "2026-11-30");
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual([saved.locked, saved.suggested], [true, "2026-11-30"]);
  const again = createLockdown({ file });
  await again.load();
  assert.equal(again.locked(), true, "a restart finds it locked");
});

test("a lock while an undo is being saved wins: it stays locked in memory and on disk", async () => {
  let release: () => void = () => {};
  let hold = false;
  const { file, lockdown } = await made({
    save: async (path, text) => {
      if (hold) {
        hold = false;
        await new Promise<void>((resolve) => (release = resolve));
      }
      await writeFile(path, text);
    },
  });
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("voice", at);
  const asked = lockdown.askUndo("login a", at);
  assert.ok(asked !== null);
  hold = true;
  const undoing = lockdown.undo("login a", asked.challenge, pin, at);
  while (lockdown.locked()) await new Promise((resolve) => setTimeout(resolve, 5));
  const locking = lockdown.lock("phone", new Date(at.getTime() + 1000));
  release();
  assert.equal(await undoing, "undone");
  await locking;
  assert.equal(lockdown.locked(), true);
  assert.equal(JSON.parse(await readFile(file, "utf8")).locked, true);
});

test("overlapping undo guesses are checked one at a time: once five are wrong, every later one is shut, even the right PIN", async () => {
  const { lockdown } = await made();
  await lockdown.load();
  await lockdown.setPin(pin, null, at);
  await lockdown.lock("voice", at);
  const guesses: Promise<string>[] = [];
  for (let n = 0; n < 20; n++) {
    const asked = lockdown.askUndo("login a", at);
    assert.ok(asked !== null);
    guesses.push(lockdown.undo("login a", asked.challenge, n === 10 ? pin : "999999", at));
  }
  const answers = await Promise.all(guesses);
  assert.deepEqual(answers.slice(0, mostWrongPins), Array(mostWrongPins).fill("wrong pin"));
  assert.deepEqual(answers.slice(mostWrongPins), Array(20 - mostWrongPins).fill("pin locked out"));
  assert.equal(lockdown.locked(), true, "the right PIN among them doesn't get through");
});

test("setting or changing the undo PIN always sends an urgent alert, so a PIN set from someone else's login can't go unseen", async () => {
  const { lockdown, sent } = await made();
  await lockdown.load();
  assert.equal(await lockdown.setPin(pin, null, at), "set");
  await settle();
  assert.deepEqual(sent.map((one) => one.title), [pinSetNote.title]);
  assert.equal(await lockdown.setPin("135790", "000000", at), "wrong pin");
  await settle();
  assert.equal(sent.length, 1, "a refused change sends nothing");
  assert.equal(await lockdown.setPin("135790", pin, at), "set");
  await settle();
  assert.deepEqual(sent.map((one) => one.title), [pinSetNote.title, pinSetNote.title]);
  assert.equal(pinSetNote.urgent, true);
  assert.equal(pinSetNote.unbatched, true);
  assert.doesNotMatch(JSON.stringify(sent), /246810|135790/, "never the PIN itself");
});

test("locking again after a save that failed tries the save again and says what happened, with no second alert", async () => {
  const disk = { full: true, saves: 0 };
  const { lockdown, sent, file } = await made({ save: async (path, text) => (disk.full ? Promise.reject(new Error("disk full")) : (disk.saves++, writeFile(path, text))) });
  await lockdown.load();
  assert.equal((await lockdown.lock("voice", at)).saved, false);
  const again = await lockdown.lock("phone", at);
  assert.deepEqual([again.changed, again.saved, again.view.by], [false, false, "voice"], "still not saved, and it says so");
  disk.full = false;
  assert.deepEqual([(await lockdown.lock("phone", at)).saved, disk.saves], [true, 1]);
  assert.equal((JSON.parse(await readFile(file, "utf8")) as { locked: boolean }).locked, true);
  assert.deepEqual([(await lockdown.lock("phone", at)).saved, disk.saves], [true, 1], "saved once is enough");
  await settle();
  assert.equal(sent.length, 1);
});

test("what asked to be told is told the moment a lock starts, before it's saved, once per lock, and one that throws stops neither the lock nor the rest", async () => {
  let saves = 0;
  const { lockdown, lines } = await made({ save: async () => void saves++ });
  await lockdown.load();
  const told: number[] = [];
  lockdown.whenLocked?.(() => {
    throw new Error("words that mustn't be logged");
  });
  lockdown.whenLocked?.(() => void told.push(saves));
  const locking = lockdown.lock("phone", at);
  assert.deepEqual(told, [0], "told as the lock starts, not after the file is written");
  assert.equal((await locking).changed, true);
  assert.equal((await lockdown.lock("voice", at)).changed, false);
  assert.deepEqual(told, [0], "locking again tells nobody");
  assert.equal(lockdown.locked(), true);
  assert.ok(lines.some((line) => line.includes("listener failed")) && !lines.join("").includes("mustn't"));
});
