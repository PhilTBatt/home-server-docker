import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { saveAtomically } from "../auth/sessions.js";
import { failedBecause, failures, failureShownMs, filmLostMs, FilmsFileBad, FilmsNotSaved, filmSays, filmsFile, filmSilentMs, filmWaitMs, filmWorkMs, freshName, mostMade, mostReads, notAbleBecause, openedLatelyMs, printOfFilm, readAsk, readSent, readFilmsFile, usual, type FilmsDesk, type Read } from "./films.js";
import { openDesign, setUp, t0 } from "./films-kit.js";
import { explainerPersonal } from "./privacy.js";
import { builtInLines } from "./lines.js";
import { mostExplanations } from "./store.js";
import { example, exampleDesign } from "./test-kit.js";

const minute = 60_000;
const day = 24 * 60 * minute;

async function started(desk: FilmsDesk, asking: Partial<{ what: "new" | "change" | "design"; ask: string; film: string | null }> = {}, at = t0): Promise<string> {
  const asked = await desk.ask({ what: "new", ask: "how a door handle works", film: null, ...asking }, at);
  assert.ok("work" in asked, JSON.stringify(asked));
  assert.equal(desk.take(at)?.work, asked.work);
  return asked.work;
}

function printed(read: Read): string {
  assert.ok(typeof read === "object" && read.read, JSON.stringify(read));
  return read.print;
}

async function made(desk: FilmsDesk, asking: Parameters<typeof started>[1] = {}, name = "Example handle", at = t0): Promise<string> {
  const work = await started(desk, asking, at);
  const kept = await desk.keep(work, printed(desk.read(work, example(name), at)), at);
  assert.ok(typeof kept === "object", String(kept));
  await desk.settled();
  return kept.film;
}

test("a film is counted on the disk before it's held, a restart doesn't give it back, and the day is London's", async () => {
  const order: string[] = [];
  const first = await setUp({ most: 2, saveFilms: async (file, text) => {
    const { open, day: counted } = JSON.parse(text) as { open: { work: string } | null; day: { count: number } };
    order.push(`${counted.count} ${open === null ? "none" : "open"} ${(await first.desk.stop(t0)) ? "held" : "not held"}`);
    await saveAtomically(file, text);
  } });
  const asked = await first.desk.ask({ what: "new", ask: "how a door handle works", film: null }, t0);
  assert.deepEqual(order, ["1 open not held"], "written first, and only then is there a film to stop");
  assert.ok("work" in asked);
  assert.deepEqual([asked.what, asked.of, asked.usd, asked.most, asked.minutes, asked.left], ["new", null, usual.new.usd, 3, usual.new.minutes, 1]);
  assert.deepEqual([(await first.onDisk()).day, (await first.onDisk()).open], [{ date: "2026-12-29", count: 1 }, { work: asked.work, what: "new", ask: "how a door handle works", at: "2026-12-29T14:00:00.000Z" }]);
  const second = await setUp({ dir: first.dir, most: 2 });
  assert.equal((await second.desk.view(t0)).today, 1);
  assert.ok("work" in (await second.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0)));
  second.desk.stop(t0);
  const third = await setUp({ dir: first.dir, most: 2 });
  assert.deepEqual(await third.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0 + minute), { refused: "day" });
  const summer = await setUp({ most: 1 });
  await started(summer.desk, {}, Date.parse("2026-07-01T22:30:00.000Z"));
  summer.desk.stop(t0);
  assert.deepEqual(await summer.desk.ask({ what: "new", ask: "how a tap works", film: null }, Date.parse("2026-07-01T22:59:00.000Z")), { refused: "day" });
  assert.ok("work" in (await summer.desk.ask({ what: "new", ask: "how a tap works", film: null }, Date.parse("2026-07-01T23:01:00.000Z"))), "it's gone midnight in London, and not yet by UTC");
});

test("a count that can't be written starts nothing", async () => {
  const { desk } = await setUp({ saveFilms: async () => { throw new Error("ENOSPC"); } });
  await assert.rejects(desk.ask({ what: "new", ask: "how a door handle works", film: null }, t0), FilmsNotSaved);
  assert.equal(desk.take(t0), null);
  const view = await desk.view(t0);
  assert.deepEqual([view.work, view.today], [null, 0]);
  const odd = await setUp();
  await assert.rejects(odd.desk.ask({ what: "new", ask: "<b>", film: null }, t0), FilmsNotSaved, "nothing's written that couldn't be read back");
  assert.deepEqual([odd.desk.take(t0), await odd.desk.damaged()], [null, false]);
});

test("a file that can't be read starts nothing, keeps every saved film quiet and is left as it is until it's put right", async () => {
  const good = await setUp();
  const id = await made(good.desk);
  const whole = await readFile(good.file, "utf8");
  for (const text of ["{ not json", "{}", whole.replace('"v":1', '"v":2'), whole.replace('"opened":null', '"opened":"yes"'), whole.replace('"count":1', '"count":-1'), whole.replace('"seq"', '"more":1,"seq"')]) {
    await writeFile(good.file, text);
    const { desk, file, notes } = await setUp({ dir: good.dir });
    await assert.rejects(desk.ask({ what: "new", ask: "how a door handle works", film: null }, t0), FilmsFileBad, text);
    assert.deepEqual([await desk.silence(id), await desk.silence("0000000f"), await desk.silence("lock"), await desk.damaged()], ["unknown", "unknown", null, true], text);
    await assert.rejects(desk.opened(id, t0, true), FilmsFileBad);
    await assert.rejects(desk.copying(id, async () => assert.fail("a copy it can't mark isn't made")), FilmsFileBad);
    assert.equal(await readFile(file, "utf8"), text);
    assert.equal(notes.filter((one) => one.facts.event === "bad file").length, 1, "said once");
    await writeFile(file, whole);
    assert.deepEqual([await desk.silence(id), await desk.silence("0000000f"), await desk.damaged()], ["unopened", null, false], "and it's read again once it's put right");
  }
  assert.equal(filmsFile, "/data/explainer-films.json");
  assert.equal((await stat(good.file)).mode & 0o777, 0o600);
});

test("what's kept is the hub's own copy of the last film it read, and it's marked before it's saved", async () => {
  const order: string[] = [];
  const { desk, onDisk, store } = await setUp({
    save: async (file, text) => {
      order.push(`film ${Object.keys((await onDisk()).made).length}`);
      await saveAtomically(file, text);
    },
    saveFilms: async (file, text) => {
      order.push(`marks ${Object.keys((JSON.parse(text) as { made: object }).made).length}`);
      await saveAtomically(file, text);
    },
  });
  const work = await started(desk);
  assert.equal(await desk.keep(work, "0".repeat(32), t0), "not good", "nothing's been read yet");
  const sent = example("Example one");
  const first = printed(desk.read(work, sent, t0));
  assert.equal(first, printOfFilm(example("Example one")));
  assert.equal(await desk.keep(work, "0".repeat(32), t0), "not good", "somebody else's print");
  printed(desk.read(work, example("Example two"), t0));
  assert.equal(await desk.keep(work, first, t0), "not good", "the one before isn't the last");
  const again = printed(desk.read(work, example("Example one"), t0));
  assert.deepEqual(desk.read(work, { ...example("Example one"), from: { ready: "lock" } }, t0), { read: false, problem: "'from' has to be { design } and nothing else: the whole design goes in the film, and a ready-made one can't be named." });
  assert.equal(await desk.keep(work, again, t0), "not good", "one that couldn't be read was sent since");
  assert.deepEqual(await store.list(), []);
  const last = printed(desk.read(work, sent, t0));
  sent.name = "Example changed since";
  order.length = 0;
  const kept = await desk.keep(work, last, t0);
  await desk.settled();
  assert.ok(typeof kept === "object");
  assert.deepEqual(order, ["marks 1", "film 1", "marks 1"]);
  assert.deepEqual((await store.get(kept.film))?.explanation, example("Example one"));
  assert.deepEqual([(await desk.marks())[kept.film], await desk.silence(kept.film)], [{ at: "2026-12-29T14:00:00.000Z", ask: "how a door handle works", what: "new", of: "how a door handle works", opened: null }, "unopened"]);
  assert.equal(await desk.keep(work, last, t0), "over", "once");
  assert.deepEqual((await desk.view(t0)).last, { seq: (await onDisk()).seq, what: "new", ask: "how a door handle works", ended: "made", says: "Your film about how a door handle works is ready, in Explainers.", film: kept.film, at: "2026-12-29T14:00:00.000Z" });
});

test("a film is read by the strict reader and nothing in it can name a ready-made machine or a model", () => {
  assert.deepEqual(readSent(example()), { film: example() });
  for (const from of [{ ready: "lock" }, { ready: "lock", design: exampleDesign() }, { design: exampleDesign(), model: "example-model" }, {}]) assert.match((readSent({ ...example(), from }) as { problem: string }).problem, /^'from' has to be \{ design \}/, JSON.stringify(from).slice(0, 40));
  for (const film of [null, [], "a film", {}, { ...example(), code: "run()" }, { ...example(), name: "<script>" }, { ...example(), moments: [] }, { ...example(), from: "lock" }]) assert.ok("problem" in readSent(film), JSON.stringify(film).slice(0, 60));
});

test("a film that turns out to be unreadable on the way in is refused whole", async () => {
  const { desk } = await setUp();
  const work = await started(desk);
  const read = desk.read(work, { ...example(), moments: "none" }, t0);
  assert.ok(typeof read === "object" && !read.read && /moments/.test(read.problem));
  assert.equal(await desk.keep(work, printOfFilm(example()), t0), "not good");
});

test("a change makes a new film with a name of its own, never touches the one it came from, and carries the first words along", async () => {
  const { desk, store } = await setUp({ most: 10 });
  const first = await made(desk);
  const before = await store.get(first);
  const asked = await desk.ask({ what: "change", ask: "make it slower", film: null }, t0 + minute);
  assert.ok("work" in asked);
  assert.deepEqual([asked.what, asked.of, asked.usd, asked.minutes], ["change", "how a door handle works", usual.change.usd, usual.change.minutes]);
  const taken = desk.take(t0 + minute);
  assert.deepEqual([taken?.film, taken?.design], [example("Example handle"), null], "he's given the whole film to change");
  const kept = await desk.keep(asked.work, printed(desk.read(asked.work, example("Example handle", ["Example slower words."]), t0 + minute)), t0 + minute);
  assert.ok(typeof kept === "object" && kept.film !== first);
  assert.deepEqual([(await store.get(kept.film))?.name, (await store.get(kept.film))?.rev, await store.get(first)], ["Example handle 2", 1, before]);
  const again = await made(desk, { what: "change", ask: "and quieter" }, "Example handle 2", t0 + 2 * minute);
  assert.equal((await store.get(again))?.name, "Example handle 3");
  const view = await desk.view(t0);
  assert.equal(view.last?.says, "Your changed film about how a door handle works is ready, in Explainers.", "the change of a change still says what it was first asked for with");
  assert.deepEqual([(await desk.marks())[again].of, (await desk.marks())[again].ask], ["how a door handle works", "and quieter"]);
  assert.deepEqual([freshName("Example", ["Example", "Example 2"]), freshName("Example 2", ["Example 2"]), freshName("x".repeat(60), ["x".repeat(60)])], ["Example 3", "Example 2 2", `${"x".repeat(58)} 2`]);
});

test("the film to change is the one the phone names, or the one opened in the last half hour, or the last one Jarvis made", async () => {
  const { desk, store } = await setUp({ most: 10 });
  assert.deepEqual(await desk.ask({ what: "change", ask: "make it slower", film: null }, t0), { refused: "nothing to change" });
  const own = (await store.add(example("Example of his own", ["His own words."]), new Date(t0))).id;
  assert.deepEqual(await desk.ask({ what: "change", ask: "make it slower", film: null }, t0), { refused: "nothing to change" }, "one that's his own and hasn't been opened isn't guessed at");
  assert.deepEqual(await desk.ask({ what: "change", ask: "make it slower", film: "0000000f" }, t0), { refused: "no film" });
  assert.equal((await desk.view(t0)).today, 0, "and none of those is counted");
  const pick = async (film: string | null, at: number) => {
    const asked = await desk.ask({ what: "change", ask: "make it slower", film }, at);
    assert.ok("work" in asked);
    const name = desk.take(at)?.film?.name;
    desk.stop(at);
    await desk.settled();
    return [name, asked.of];
  };
  await made(desk);
  assert.deepEqual(await pick(null, t0), ["Example handle", "how a door handle works"]);
  await desk.opened(own, t0, true);
  assert.deepEqual(await pick(null, t0 + openedLatelyMs), ["Example of his own", "Example of his own"]);
  assert.deepEqual([(await desk.news(0, t0 + openedLatelyMs)).atHand, (await desk.news(0, t0 + openedLatelyMs + 1)).atHand], [true, false]);
  assert.deepEqual(await pick(null, t0 + openedLatelyMs + 1), ["Example handle", "how a door handle works"]);
  assert.deepEqual(await pick(own, t0 + openedLatelyMs + 1), ["Example of his own", "Example of his own"]);
  const drawn = (await store.add({ ...example("Example with a model"), from: { design: exampleDesign(), model: "example-model" } }, new Date(t0))).id;
  await desk.ask({ what: "change", ask: "make it slower", film: drawn }, t0);
  assert.deepEqual(desk.take(t0)?.film?.from, { design: exampleDesign() }, "he's given one he could send back");
  desk.stop(t0);
  await store.remove(drawn);
  const changed = await made(desk, { what: "change", ask: "make it slower", film: own }, "Example of his own", t0 + minute);
  assert.equal((await desk.view(t0)).last?.says, "Your changed film is ready, in Explainers.");
  assert.equal((await desk.marks())[changed].of, null);
  await store.remove(own);
  assert.equal((await desk.news(0, t0)).atHand, false, "one that's gone isn't at hand");
});

test("the design that's open goes to him with nothing private in it, and none open or an empty one starts nothing", async () => {
  const { desk, mode } = await setUp();
  assert.deepEqual(await desk.ask({ what: "design", ask: "how my lock works", film: null }, t0), { refused: "no design" });
  mode.open = { ...openDesign(), design: { ...openDesign().design, parts: [] } };
  assert.deepEqual(await desk.ask({ what: "design", ask: "how my lock works", film: null }, t0), { refused: "no design" });
  mode.open = openDesign();
  assert.ok("work" in (await desk.ask({ what: "design", ask: "how my lock works", film: null }, t0)));
  const taken = desk.take(t0);
  assert.deepEqual([taken?.film, taken?.design], [null, exampleDesign()]);
  assert.doesNotMatch(JSON.stringify(taken), /private|Example does/);
});

test("words that were already in the film or the design it started from aren't judged again, and every new one still is", async () => {
  const { desk, mode, store } = await setUp({ most: 10 });
  const sources = [{ title: "How the pins and the key go together (an example maker's own manual)", url: "https://files.example.org/manual.pdf" }];
  const address = "Look it up at www.example.org if you like.";
  for (const [name, lines] of [["My lock", builtInLines.lock], ["What Jarvis does", builtInLines.hub]] as const) {
    const film = { ...example(name, Object.values(lines)), sources };
    const { id } = await store.add(film, new Date(t0));
    const work = await started(desk, { what: "change", ask: "make it slower", film: id });
    const slower = { ...film, moments: film.moments.map((one, at) => (at === 2 ? { ...one, say: "A new line, said more slowly." } : one)) };
    const refused = async (changed: object, why: RegExp) => {
      const checked = desk.read(work, { ...slower, ...changed }, t0);
      assert.ok(typeof checked === "object" && !checked.read && why.test(checked.problem), JSON.stringify(checked).slice(0, 200));
    };
    await refused({ moments: slower.moments.map((one, at) => (at === 2 ? { ...one, say: address } : one)) }, /^Moment 3, .* address/);
    await refused({ moments: slower.moments.map((one, at) => (at === 2 ? { ...one, say: "I am Jarvis, and I say so." } : one)) }, /^Moment 3, .* talks as/);
    await refused({ sources: [{ ...sources[0], url: "https://elsewhere.example.org/manual.pdf" }] }, /^Source 1 /);
    await refused({ sources: [{ ...sources[0], title: "Another title" }] }, /^Source 1 /);
    const kept = await desk.keep(work, printed(desk.read(work, slower, t0)), t0);
    assert.ok(typeof kept === "object", `${name}: ${String(kept)}`);
    assert.deepEqual([(await store.get(kept.film))?.name, (await store.get(kept.film))?.explanation.sources], [`${name} 2`, sources]);
    await desk.settled();
  }
  const design = { ...exampleDesign(), parts: ["My bracket", "Phil's hook"].map((name, at) => ({ ...exampleDesign().parts[0], id: at === 0 ? "arm" : "hook", name })) };
  mode.open = { ...openDesign(), design };
  const work = await started(desk, { what: "design", ask: "how my bracket works" });
  const film = { ...example("How a bracket holds"), from: { design } };
  for (const [changed, why] of [[{ moments: [{ ...film.moments[0], say: address }] }, /^Moment 1, .* address/], [{ from: { design: { ...design, parts: [{ ...design.parts[0], name: "My shelf" }] } } }, /^The part 'arm': its name talks as/]] as const) {
    const checked = desk.read(work, { ...film, ...changed }, t0);
    assert.ok(typeof checked === "object" && !checked.read && why.test(checked.problem), JSON.stringify(checked).slice(0, 200));
  }
  assert.ok(typeof (await desk.keep(work, printed(desk.read(work, film, t0)), t0)) === "object");
  await desk.settled();
  const plain = await started(desk);
  const checked = desk.read(plain, film, t0);
  assert.ok(typeof checked === "object" && !checked.read && /its name talks as/.test(checked.problem), "a new film gets nothing for free");
});

test("guests or a lockdown arriving part way end it and leave nothing for him to post to", async () => {
  for (const closed of ["guest", "locked"] as const) {
    const { desk, mode, store } = await setUp();
    const work = await started(desk);
    const print = printed(desk.read(work, example(), t0));
    mode.closed = closed;
    desk.sweep(t0 + 1);
    mode.closed = null;
    assert.deepEqual([desk.step(work, "drawing", 1, t0 + 2), desk.read(work, example(), t0 + 2), await desk.keep(work, print, t0 + 2), desk.fail(work, "claude-failed", t0 + 2)], [false, "over", "over", false]);
    const { last } = await desk.view(t0);
    assert.deepEqual([last?.ended, last?.film, await store.list()], [closed, null, []]);
    mode.closed = closed;
    assert.deepEqual([await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0 + 3), (await desk.view(t0)).today], [{ refused: closed }, 1]);
  }
  const late = await setUp({ saveFilms: async (file, text) => {
    late.mode.closed = "guest";
    await saveAtomically(file, text);
  } });
  assert.deepEqual([await late.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0), late.desk.take(t0)], [{ refused: "guest" }, null], "guests who came while it was being counted");
});

test("guests who come between the last reading and keeping it mean it isn't kept", async () => {
  const { desk, mode, store } = await setUp();
  const work = await started(desk);
  const print = printed(desk.read(work, example(), t0));
  mode.closed = "guest";
  assert.equal(await desk.keep(work, print, t0), "over");
  assert.deepEqual([await store.list(), await desk.marks()], [[], {}]);
});

test("one at a time, even two asked for in the same breath, and one that's stopped frees the desk and isn't told", async () => {
  const { desk } = await setUp({ most: 5 });
  const both = await Promise.all([desk.ask({ what: "new", ask: "how a tap works", film: null }, t0), desk.ask({ what: "new", ask: "how a hinge works", film: null }, t0)]);
  assert.deepEqual(both.map((one) => ("refused" in one ? one.refused : "asked")), ["asked", "busy"]);
  assert.equal((await desk.view(t0)).today, 1);
  assert.deepEqual(await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0), { refused: "busy" });
  const work = desk.take(t0)?.work ?? "";
  const print = printed(desk.read(work, example(), t0));
  assert.equal(desk.stop(t0), true);
  assert.deepEqual([desk.read(work, example(), t0), await desk.keep(work, print, t0), desk.stop(t0)], ["over", "over", false]);
  assert.deepEqual([(await desk.view(t0)).last?.ended, (await desk.news(0, t0)).news], ["stopped", []]);
  assert.ok("work" in (await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0)));
});

test("nobody picking it up, going quiet and taking too long each end it", async () => {
  const { desk } = await setUp({ most: 10 });
  const ended = async () => (await desk.view(t0)).last?.ended;
  await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0);
  desk.sweep(t0 + filmWaitMs - 1);
  assert.ok((await desk.view(t0)).work !== null);
  desk.sweep(t0 + filmWaitMs);
  assert.equal(await ended(), "no-jarvis");
  const quiet = await started(desk);
  assert.equal(desk.step(quiet, "looking up", 1, t0 + filmSilentMs - 1), true);
  assert.ok(typeof desk.read(quiet, example(), t0 + 2 * filmSilentMs - 2) === "object", "each word from him starts the wait again");
  assert.equal(desk.step(quiet, "drawing", 1, t0 + 3 * filmSilentMs - 3), true);
  assert.equal(desk.step(quiet, "drawing", 1, t0 + 4 * filmSilentMs - 3), false);
  assert.equal(await ended(), "cut-off");
  const slow = await started(desk);
  for (let at = 0; at < filmWorkMs; at += filmSilentMs - 1) assert.equal(desk.step(slow, "checking", 1, t0 + at), true);
  assert.deepEqual([desk.step(slow, "checking", 1, t0 + filmWorkMs), await ended()], [false, "too-slow"]);
});

test("when he comes back for more while a film's his and he's said nothing about it for half a minute, it's over, and the next can be asked for", async () => {
  const { desk } = await setUp();
  const work = await started(desk);
  assert.equal(desk.take(t0 + filmLostMs), null);
  assert.equal(desk.step(work, "drawing", 1, t0 + filmLostMs), true, "a film he's just taken isn't lost");
  desk.sweep(t0 + 3 * filmLostMs);
  assert.ok((await desk.view(t0)).work !== null, "nor is one he's only quiet about");
  assert.equal(desk.take(t0 + 2 * filmLostMs + 1), null);
  assert.deepEqual([(await desk.view(t0)).work, (await desk.view(t0)).last?.ended], [null, "cut-off"]);
  assert.ok("work" in (await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0 + 2 * filmLostMs + 2)));
});

test("one that failed or was stopped is shown for a day and no longer, and one that was made stays", async () => {
  const { desk } = await setUp({ most: 5 });
  const shown = async (at: number) => (await desk.view(at)).last?.ended ?? null;
  desk.fail(await started(desk), "claude-failed", t0);
  assert.deepEqual([await shown(t0 + failureShownMs - 1), await shown(t0 + failureShownMs)], ["claude-failed", null]);
  await started(desk);
  desk.stop(t0);
  assert.deepEqual([await shown(t0 + failureShownMs - 1), await shown(t0 + failureShownMs)], ["stopped", null]);
  await made(desk);
  assert.equal(await shown(t0 + 9 * failureShownMs), "made");
});

test("what a film usually costs is never said to be more than the most it can", async () => {
  const low = await setUp({ usd: 1 });
  assert.deepEqual((await low.desk.view(t0)).usual, { new: { usd: 1, minutes: usual.new.minutes }, change: usual.change });
  const asked = await low.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0);
  assert.ok("work" in asked && asked.usd === 1 && asked.most === 1);
  assert.deepEqual((await (await setUp({ usd: 5 })).desk.view(t0)).usual, usual);
});

test("a film is read twelve times at most", async () => {
  const { desk } = await setUp();
  const work = await started(desk);
  for (let n = 0; n < mostReads; n += 1) assert.ok(typeof desk.read(work, n % 2 === 0 ? example() : "a film", t0) === "object");
  assert.deepEqual([desk.read(work, example(), t0), mostReads], ["too many", 12]);
});

test("until he has what he checks a film with nothing is asked for or counted, one that's waiting stays put, and he's told why it ended", async () => {
  const { desk } = await setUp();
  assert.equal((await desk.view(t0)).able, true, "until he's said");
  desk.able(false);
  assert.deepEqual([await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0), (await desk.view(t0)).today, (await desk.view(t0)).able], [{ refused: "not able" }, 0, false]);
  desk.able(true);
  await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0);
  desk.able(false);
  assert.equal(desk.take(t0), null);
  assert.equal(await Promise.race([desk.waitForWork(40, new AbortController().signal).then(() => "asked again"), new Promise((resolve) => setTimeout(() => resolve("waited"), 15))]), "waited", "and he doesn't ask again and again meanwhile");
  desk.sweep(t0 + filmWaitMs);
  const { last } = await desk.view(t0);
  assert.deepEqual([last?.ended, last?.says], ["no-jarvis", `There's no film about how a tap works: ${notAbleBecause}.`]);
  assert.match(last?.says ?? "", /^[A-Za-z0-9 ,.':()$-]+$/);
  desk.able(true);
  assert.ok("work" in (await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0)));
  assert.ok(desk.take(t0) !== null);
});

test("thirty saved films are full when it's asked for, and when it's time to save it, and nothing is left behind", async () => {
  const { desk, onDisk, store } = await setUp({ most: 5 });
  for (let n = 1; n < mostExplanations; n += 1) await store.add(example(`Example ${n}`), new Date(t0));
  const work = await started(desk);
  const print = printed(desk.read(work, example(), t0));
  await store.add(example("Example last"), new Date(t0));
  assert.equal(await desk.keep(work, print, t0), "no room");
  const { last } = await desk.view(t0);
  assert.deepEqual([last?.ended, last?.says, (await store.list()).length, (await onDisk()).made], ["no-room", `There's no film about how a door handle works: ${failedBecause["no-room"]}.`, mostExplanations, {}]);
  assert.deepEqual([await desk.ask({ what: "new", ask: "how a tap works", film: null }, t0), (await desk.view(t0)).today], [{ refused: "full" }, 1]);
});

test("a disk that won't take the film ends it honestly with no mark left", async () => {
  let broken = false;
  const { desk, store } = await setUp({ save: async (file, text) => {
    if (broken) throw new Error("ENOSPC");
    await saveAtomically(file, text);
  } });
  const work = await started(desk);
  const print = printed(desk.read(work, example(), t0));
  broken = true;
  assert.equal(await desk.keep(work, print, t0), "not saved");
  const { last } = await desk.view(t0);
  assert.deepEqual([last?.ended, last?.says, await store.list(), await desk.marks()], ["no-room", "There's no film about how a door handle works: it was made, but the hub couldn't save it.", [], {}]);
});

test("the hub going down half way is told once, as cut off, and the film before it is still marked", async () => {
  const first = await setUp({ most: 5 });
  const id = await made(first.desk);
  const seq = (await first.desk.news(0, t0)).seq;
  const work = await started(first.desk, { ask: "how a tap works" });
  const second = await setUp({ dir: first.dir, most: 5 });
  assert.deepEqual([second.desk.step(work, "drawing", 1, t0), await second.desk.silence(id)], [false, "unopened"]);
  const news = await second.desk.news(seq, t0);
  assert.deepEqual(news, { seq: seq + 1, quiet: false, atHand: false, news: [{ seq: seq + 1, ended: "failed", what: "new", ask: "how a tap works", says: "There's no film about how a tap works: I was cut off half way, so there's nothing to show for it." }] });
  assert.deepEqual([(await second.onDisk()).open, (await second.desk.view(t0)).today], [null, 2]);
  const third = await setUp({ dir: first.dir, most: 5 });
  assert.deepEqual(await third.desk.news(seq + 1, t0), { seq: seq + 1, quiet: false, atHand: false, news: [] });
});

test("the news keeps the last five, says when he wants quiet, and each ending has its own plain sentence", async () => {
  const { desk, mode } = await setUp({ most: 10 });
  const from = (await desk.news(0, t0)).seq;
  for (let n = 0; n < 6; n += 1) desk.fail(await started(desk, { ask: `how example ${n} works` }), "claude-failed", t0);
  mode.quiet = true;
  const news = await desk.news(0, t0);
  assert.deepEqual([news.quiet, news.seq, news.news.map((one) => one.ask)], [true, from + 6, [1, 2, 3, 4, 5].map((n) => `how example ${n} works`)]);
  assert.deepEqual((await desk.news(from + 5, t0)).news.map((one) => one.seq), [from + 6]);
  const plain = /^[A-Za-z0-9 ,.':()$-]+$/;
  for (const ended of ["made", ...failures] as const) {
    for (const what of ["new", "change", "design"] as const) {
      for (const ask of ["how a tap works", "x".repeat(300), "how a café works", "how does a tap work?", "Phil’s tap"]) {
        const says = filmSays({ what, ask, of: ask }, ended);
        assert.ok(plain.test(says) && says.length <= 400, `${ended} ${what} ${says}`);
      }
    }
  }
  const says = (what: "new" | "change" | "design", ask: string, of: string | null = ask) => filmSays({ what, ask, of }, "made");
  assert.deepEqual([says("new", "how does a tap work?"), says("new", "how a café works"), says("change", "make it slower", "how a tap works"), says("change", "make it slower", null), says("design", "how my lock works")], ["Your film about how does a tap work is ready, in Explainers.", "Your new film is ready, in Explainers.", "Your changed film about how a tap works is ready, in Explainers.", "Your changed film is ready, in Explainers.", "Your film about your design is ready, in Explainers."]);
  assert.equal(filmSays({ what: "change", ask: "make it slower", of: null }, "guest"), "There's no changed film: guests arrived, so I stopped.");
});

test("a film he made stays quiet until it's opened, a copy of it does too, and removing it drops its mark", async () => {
  const { desk, onDisk, store } = await setUp({ most: 5 });
  const id = await made(desk);
  const copy = await desk.copying(id, (mark) => store.copy(id, new Date(t0), mark));
  assert.ok(copy !== null);
  assert.deepEqual([await desk.silence(id), await desk.silence(copy.id), (await onDisk()).made[copy.id]], ["unopened", "unopened", (await onDisk()).made[id]]);
  await desk.opened(id, t0 + minute, true);
  await desk.opened(id, t0 + 2 * minute, true);
  assert.deepEqual([await desk.silence(id), await desk.silence(copy.id), (await onDisk()).made[id].opened, (await onDisk()).watched], [null, "unopened", "2026-12-29T14:01:00.000Z", { id, at: "2026-12-29T14:02:00.000Z" }]);
  const own = await store.add(example("Example of his own"), new Date(t0));
  const twin = await desk.copying(own.id, (mark) => store.copy(own.id, new Date(t0), mark));
  assert.deepEqual([await desk.silence(own.id), await desk.silence(twin?.id ?? ""), Object.keys(await desk.marks()).length], [null, null, 2], "and one of his own never was");
  await store.remove(id);
  await store.remove(copy.id);
  assert.deepEqual([(await onDisk()).made, (await onDisk()).watched, (await onDisk()).last?.film], [{}, null, null]);
});

test("a mark goes only when its film is removed or forgotten, so films that come back from a backup are still quiet", async () => {
  for (const left of ["gone", "empty"] as const) {
    const first = await setUp({ most: 5 });
    const one = await made(first.desk);
    const two = await made(first.desk, { ask: "how a tap works" }, "Example tap");
    const films = await readFile(first.storeFile, "utf8");
    if (left === "gone") await rm(first.storeFile);
    else await writeFile(first.storeFile, '{"v":1,"explanations":[]}\n');
    const second = await setUp({ dir: first.dir, most: 5 });
    const own = await second.store.add(example("Example of his own"), new Date(t0), "0000000f");
    await second.store.copy(own.id, new Date(t0));
    await second.store.remove(own.id);
    assert.deepEqual(Object.keys((await second.onDisk()).made).sort(), [one, two].sort(), left);
    await writeFile(first.storeFile, films);
    const third = await setUp({ dir: first.dir, most: 5 });
    assert.deepEqual([await third.desk.silence(one), await third.desk.silence(two)], ["unopened", "unopened"], left);
    await third.store.remove(one);
    assert.deepEqual(Object.keys((await third.onDisk()).made), [two], "one he removes is let go");
    await explainerPersonal(third.store, third.storeFile, undefined, third.desk, third.file).forget?.(new Date(t0));
    assert.deepEqual((await third.onDisk()).made, {}, "and Forget lets go of them all");
  }
});

test("a film that finishes saving while everything's being forgotten keeps its mark, so it's still quiet", async () => {
  const between = await setUp({ most: 5 });
  await made(between.desk);
  await between.store.forget();
  const id = await made(between.desk, { ask: "how a tap works" }, "Example tap");
  await between.desk.forget(t0);
  assert.deepEqual([(await between.store.list()).map((one) => one.id), await between.desk.silence(id), Object.keys((await between.onDisk()).made)], [[id], "unopened", [id]]);
  for (const turns of [0, 1, 5, 20, 60]) {
    const { desk, file, onDisk, store, storeFile } = await setUp({ most: 5 });
    const old = await made(desk);
    const work = await started(desk, { ask: "how a tap works" });
    const keeping = desk.keep(work, printed(desk.read(work, example("Example tap"), t0)), t0);
    for (let n = 0; n < turns; n += 1) await new Promise((resolve) => setImmediate(resolve));
    await explainerPersonal(store, storeFile, undefined, desk, file).forget?.(new Date(t0));
    await keeping;
    await desk.settled();
    for (const one of await store.list()) assert.equal(await desk.silence(one.id), "unopened", `after ${turns} turns`);
    assert.equal(Object.hasOwn((await onDisk()).made, old), false, "and the one that was forgotten has none");
  }
});

test("a hub that stops once a film's saved but before its ending is never says it was cut off", async () => {
  let full = false;
  const first = await setUp({
    save: async (file, text) => {
      await saveAtomically(file, text);
      full = true;
    },
    saveFilms: async (file, text) => {
      if (full) throw new Error("ENOSPC");
      await saveAtomically(file, text);
    },
  });
  const id = await made(first.desk);
  assert.equal((await first.onDisk()).last, null, "its ending never reached the disk");
  const second = await setUp({ dir: first.dir });
  const view = await second.desk.view(t0);
  assert.deepEqual([view.last, view.today, (await second.desk.news(0, t0)).news, (await second.store.list()).map((one) => one.id), await second.desk.silence(id)], [null, 1, [], [id], "unopened"]);
});

test("marks with no film are kept up to a limit, and only the oldest of those makes way for a new one", async () => {
  const first = await setUp({ most: 5 });
  const id = await made(first.desk);
  const now = await first.onDisk();
  const lost = Object.fromEntries(Array.from({ length: mostMade - 1 }, (_, n) => [(0xa0000000 + n).toString(16), { ...now.made[id], at: new Date(t0 + (n + 1) * minute).toISOString(), ask: "é".repeat(300), of: "é".repeat(300) }]));
  await writeFile(first.file, JSON.stringify({ ...now, made: { ...now.made, ...lost } }));
  const second = await setUp({ dir: first.dir, most: 5 });
  const copy = await second.desk.copying(id, (mark) => second.store.copy(id, new Date(t0), (to) => mark(to)));
  const { made: marks } = await second.onDisk();
  assert.deepEqual([Object.keys(marks).length, Object.hasOwn(marks, "a0000000"), Object.hasOwn(marks, "a0000001"), await second.desk.silence(id), await second.desk.silence(copy?.id ?? "")], [mostMade, false, true, "unopened", "unopened"]);
});

test("a copy is marked before it's saved, and one that can't be saved leaves no mark", async () => {
  let broken = false;
  const seen: number[] = [];
  const { desk, onDisk, store } = await setUp({ save: async (file, text) => {
    seen.push(Object.keys((await onDisk()).made).length);
    if (broken) throw new Error("ENOSPC");
    await saveAtomically(file, text);
  } });
  const id = await made(desk);
  await desk.copying(id, (mark) => store.copy(id, new Date(t0), mark));
  assert.deepEqual(seen, [1, 2]);
  broken = true;
  await assert.rejects(desk.copying(id, (mark) => store.copy(id, new Date(t0), mark)));
  assert.deepEqual([seen, Object.keys((await onDisk()).made).length], [[1, 2, 3], 2]);
});

test("an ask typed as a whole sentence is cut to the thing itself, and ordinary characters are taken", async () => {
  const cut = {
    "make me a film about how a door handle works": "how a door handle works",
    "Please can you make us a short little explainer on taps please": "taps",
    "Could you please create an animation showing how a tap works, please?": "how a tap works",
    "do a film of a hinge": "a hinge",
    "how a tap works please": "how a tap works",
    "make me a film about it": "make me a film about it",
    "make it slower": "make it slower",
    "make the second bit about the spring clearer": "make the second bit about the spring clearer",
    "how a film camera works": "how a film camera works",
    "make me a film about make me a film about taps": "make me a film about taps",
    "how a £2 lock — the cheap sort – works…": "how a £2 lock - the cheap sort - works...",
  };
  assert.deepEqual(Object.fromEntries(Object.keys(cut).map((ask) => [ask, readAsk(ask)])), cut);
  const { desk, onDisk } = await setUp();
  await made(desk, { ask: readAsk("make me a film about make me a film about taps") ?? "" });
  assert.equal(readFilmsFile(JSON.stringify(await onDisk()))?.last?.says, "Your film about make me a film about taps is ready, in Explainers.", "and what it left still reads back from the disk");
  assert.equal(filmSays({ what: "new", ask: readAsk("make me a film about how a door handle works") ?? "", of: null }, "made"), "Your film about how a door handle works is ready, in Explainers.");
});

test("the words asked with are plain ones, and the file on disk reads back the same", async () => {
  assert.deepEqual(["  how   a tap\nworks ", "how a tap works?", "Phil’s café tap", "ab", "x".repeat(301), "<b>tap</b>", "tap\u200b works", "tap \u3164 works", "https://example.com/tap_1", 7, null].map(readAsk), ["how a tap works", "how a tap works?", "Phil’s café tap", null, null, null, null, null, null, null, null]);
  const { desk, file, onDisk } = await setUp();
  await made(desk);
  assert.deepEqual(readFilmsFile(await readFile(file, "utf8")), await onDisk());
});

test("forgetting takes the films, their marks and the words asked with, keeps the day's count, and a damaged file counts as a day used up", async () => {
  const { desk, file, onDisk, store, storeFile } = await setUp({ most: 5 });
  const personal = explainerPersonal(store, storeFile, undefined, desk, file);
  await made(desk);
  const counted = await personal.count(new Date(t0));
  assert.equal(counted.bytes, (await stat(file)).size + (await stat(storeFile)).size);
  const work = await started(desk, { ask: "how a tap works" });
  await personal.forget?.(new Date(t0));
  assert.equal(desk.read(work, example(), t0), "over");
  const left = await onDisk();
  assert.deepEqual([left.made, left.news, left.last, left.open, left.watched, left.day.count, await store.list()], [{}, [], null, null, null, 2, []]);
  assert.doesNotMatch(await readFile(file, "utf8"), /handle|tap/);
  const none = await setUp();
  await none.desk.forget(t0);
  await assert.rejects(stat(none.file), "with nothing to forget it writes nothing");
  const dir = await mkdtemp(join(tmpdir(), "explainer-films-bad-"));
  await writeFile(join(dir, "explainer-films.json"), "{ not json");
  const bad = await setUp({ dir });
  await bad.desk.forget(t0);
  assert.deepEqual([await bad.desk.damaged(), await bad.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0)], [false, { refused: "day" }]);
  assert.ok("work" in (await bad.desk.ask({ what: "new", ask: "how a tap works", film: null }, t0 + day)));
});
