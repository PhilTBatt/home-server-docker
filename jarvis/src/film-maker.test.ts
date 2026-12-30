import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { Asked, Replied } from "./film-claude.js";
import type { Film, FilmRequest, HubRead } from "./film-desk.js";
import { filmSystem, lastGo } from "./film-guide.js";
import type { LookedUp } from "./film-look-up.js";
import { problems, type Worked } from "./film-working.js";
import { addressInIt, checkHeldUp, drawItYourself, firstFilm, goneBack, goodTooEarly, makeFilm, mending, mostAnswers, mostChecks, mostNonsense, noFilmYet, nothingChanged, nothingSaid, oneMoreChange, onlyGoodNow, sizesGuessed, tooLongToArrive, type Made, type MakerDeps } from "./film-maker.js";

type Block = { type: string; text?: string; cache_control?: unknown; source?: { data: string; media_type: string } };
type Sent = Omit<Asked, "turns"> & { turns: { role: string; content: Block[] }[] };

const design = { v: 1, name: "Example latch", parts: [{ id: "latch" }, { id: "spring" }] };
const moment = (id: string, say: string) => ({ id, title: "Example", say });
const film: Film = { v: 1, name: "How an example latch works", from: { design }, moments: [moment("start", "Press it and it opens."), moment("end", "Now you know why.")] };
const jammed: Film = { ...film, moments: [moment("start", "It is jammed here."), moment("end", "Now you know why.")] };
const unread: Film = { ...film, moments: [moment("start", "One part is missing.")] };
const own: Film = { ...film, name: "The film he had", sources: [{ title: "Example makers", url: "https://example.com/old" }] };
const fresh: FilmRequest = { work: "0123456789abcdef", what: "new", ask: "how an example latch works", film: null, design: null, usd: 2 };
const change: FilmRequest = { ...fresh, what: "change", ask: "make it slower", film: own };
const open: FilmRequest = { ...fresh, what: "design", ask: "this example latch", design: { ...design, name: "His own latch" } };
const found: LookedUp = { facts: "An example latch is 40 mm long.", sources: [{ title: "Example latch makers", url: "https://example.com/latch" }], failed: null };
const thought = { type: "thinking", thinking: "", signature: "example" };

const answers = (text: string): Partial<Replied> => ({ text, blocks: [thought, { type: "text", text }] });
const says = (value: unknown) => answers(JSON.stringify(value));
const edit = (path: string, value: unknown) => says({ edits: [{ op: "replace", path, value }] });
const mend = edit("/moments/0/say", "Press it and it opens.");
const good = says({ good: true });
const printOf = (one: Film | undefined) => createHash("sha256").update(JSON.stringify(one)).digest("hex").slice(0, 16);
const pictures = (one: Film | undefined) => [{ png: `iVBORw0KGgo${Buffer.from(printOf(one)).toString("base64").replaceAll("=", "")}`, moments: ["start", "end"] }];

const hubRead = (one: Film): HubRead => (JSON.stringify(one).includes("missing") ? { read: false, problem: "Moment 1 is on 'handle', and there's no part called that." } : { read: true, print: printOf(one) });

function workedOut(one: Film): Worked {
  const wrong = JSON.stringify(one).includes("jammed") ? [{ moment: "start", words: "the latch hits the spring" }] : [];
  return { ok: true, seconds: 40, moments: 2, say: ["open: went all the way"], wrong, notes: [], stills: pictures(one) };
}

type Reply = Partial<Replied> | ((asked: Sent, signal: AbortSignal) => Promise<Partial<Replied>>);

async function run(request: FilmRequest, replies: Reply[], more: Partial<MakerDeps> = {}) {
  const asked: Sent[] = [];
  const steps: string[] = [];
  const read: Film[] = [];
  const checked: Film[] = [];
  const left = [...replies];
  const made: Made = await makeFilm(request, {
    claude: async (one, signal) => {
      const sent = JSON.parse(JSON.stringify(one)) as Sent;
      asked.push(sent);
      const reply = left.length > 1 ? left.shift() : left[0];
      return { text: null, stop: "end_turn", blocks: [], failed: null, usd: 0.1, ...(typeof reply === "function" ? await reply(sent, signal) : reply) };
    },
    step: async (step, go) => void steps.push(`${step} ${go}`),
    read: async (one) => {
      read.push(structuredClone(one));
      return { status: 200, read: hubRead(one) };
    },
    work: async (one) => {
      checked.push(structuredClone(one));
      return workedOut(one);
    },
    lookUp: async () => found,
    signal: new AbortController().signal,
    wait: async () => {},
    ...more,
  });
  return { made, asked, steps, read, checked };
}

const newest = (asked: Sent | undefined): Block[] => asked?.turns.at(-1)?.content ?? [];
const words = (asked: Sent | undefined): string => newest(asked).map((one) => one.text ?? "").join("\n");
const imagesIn = (asked: Sent | undefined): string[] => (asked?.turns ?? []).flatMap((turn) => turn.content.filter((one) => one.type === "image").map((one) => one.source?.data ?? ""));
const heard = (asked: Sent | undefined, problem: string) => assert.ok(words(asked).includes(JSON.stringify(problem)), words(asked).slice(0, 400));
const ended = (made: Made) => ("failed" in made ? made.failed : `kept ${made.keep}`);
const namedOver = () => {
  let n = 0;
  return async () => edit("/name", `Example ${n++}`);
};

test("a film that's right first time is looked up, drawn, worked out, looked at and kept, with the pages it really came from", async () => {
  const { made, asked, steps, checked } = await run(fresh, [says({ film }), good]);
  assert.equal(checked.length, 1);
  assert.deepEqual(checked[0]?.sources, found.sources);
  assert.deepEqual(made, { keep: printOf(checked[0]), goes: 2, checks: 1 });
  assert.deepEqual(steps, ["looking up 1", "drawing 1", "checking 1", "looking at it 2"]);
  assert.deepEqual(asked.map((one) => [one.maxTokens, one.think, one.tools, one.system === filmSystem()]), [[firstFilm.maxTokens, firstFilm.think, undefined, true], [mending.maxTokens, mending.think, undefined, true]]);
  assert.ok(words(asked[0]).includes(found.facts as string) && words(asked[0]).includes(fresh.ask));
  assert.deepEqual(imagesIn(asked[1]), [pictures(checked[0])[0]?.png]);
  assert.match(newest(asked[1]).find((one) => one.text?.startsWith("Picture 1"))?.text ?? "", /start, end/);
  assert.deepEqual(asked[1]?.turns[1], { role: "assistant", content: [{ type: "text", text: JSON.stringify({ film }) }] }, "its thinking stays out: that's tied to pictures that are taken away later, and would be refused");
});

test("what's wrong goes back with the pictures, small edits put it right, and only then does good count", async () => {
  const { made, asked, steps, checked } = await run(fresh, [says({ film: jammed }), mend, good]);
  assert.deepEqual(made, { keep: printOf(checked[1]), goes: 3, checks: 2 });
  assert.deepEqual(steps, ["looking up 1", "drawing 1", "checking 1", "mending 2", "checking 2", "looking at it 3"]);
  assert.match(words(asked[1]), /the latch hits the spring/);
  assert.deepEqual(asked.map((one) => /This is go (\d of \d)/.exec(words(one))?.[1]), [undefined, `2 of ${mostAnswers}`, `3 of ${mostAnswers}`]);
  assert.deepEqual([imagesIn(asked[1]), imagesIn(asked[2])], [[pictures(checked[0])[0]?.png], [pictures(checked[1])[0]?.png]], "old pictures go once there are newer ones");
});

test("what's been said before is sent again letter for letter up to the mark, so it's only paid for in full once", async () => {
  const { asked } = await run(fresh, [says({ film: jammed }), edit("/name", "Example"), { stop: "max_tokens" }, edit("/moments/9/say", "x"), mend, good]);
  assert.equal(asked.length, 6);
  const flat = (one: Sent) => one.turns.flatMap((turn) => turn.content.map((block) => ({ role: turn.role, block })));
  const plain = (one: ReturnType<typeof flat>) => JSON.stringify(one.map(({ role, block: { cache_control: _mark, ...block } }) => ({ role, block })));
  for (const [k, one] of asked.entries()) {
    const now = flat(one);
    const marks = now.flatMap(({ block }, at) => (block.cache_control === undefined ? [] : [at]));
    assert.equal(marks.length, 1);
    const kept = now.slice(0, (marks[0] as number) + 1);
    assert.deepEqual(kept.at(-1)?.block.cache_control, { type: "ephemeral", ttl: "1h" });
    assert.ok(kept.every(({ block }) => block.type !== "image"), "no picture is ever in the part that's kept");
    assert.ok(now.every(({ block }) => block.type === "text" || block.type === "image"), "and none of its thinking is ever sent back, since that's refused once anything before it has changed");
    assert.equal(imagesIn(one).length, k === 0 ? 0 : 1, "and the newest ones are always there");
    const next = asked[k + 1];
    if (next !== undefined) assert.equal(plain(flat(next).slice(0, kept.length)), plain(kept));
  }
});

test("one that's always wrong is given up on after the most checks there are, and nothing is kept", async () => {
  const { made, asked, checked } = await run(fresh, [says({ film: jammed }), namedOver()]);
  assert.deepEqual(made, { failed: "not-good", goes: mostChecks, checks: mostChecks });
  assert.equal(checked.length, mostChecks);
  assert.deepEqual(asked.map((one) => words(one).includes(lastGo)), [false, false, false, false, false, true]);
});

test("a film the hub can't read costs a go but not a working-out, and the last go that could still be looked at is said to be the last", async () => {
  const { made, asked, read, checked } = await run(fresh, [says({ film: unread }), namedOver()]);
  assert.deepEqual(made, { failed: "not-good", goes: mostAnswers - 1, checks: 0 });
  assert.deepEqual([read.length, checked.length], [mostAnswers - 1, 0]);
  heard(asked[1], "Moment 1 is on 'handle', and there's no part called that.");
  assert.deepEqual(asked.map((one) => words(one).includes(lastGo)), [false, false, false, false, false, false, true]);
});

test("once no more changes can be taken, a film that passed is only asked about: good or not", async () => {
  const over = namedOver();
  const closing = async (asked: Sent) => (words(asked).includes("No more changes can be taken") ? good : over());
  const kept = await run(fresh, [says({ film }), closing]);
  assert.deepEqual(kept.made, { keep: printOf(kept.checked.at(-1)), goes: mostChecks + 1, checks: mostChecks });
  const last = words(kept.asked.at(-1));
  assert.ok(!/edits/.test(last) && !last.includes(lastGo) && last.includes('{"good":true}') && last.includes('{"cannot":"not-good"}'), last);
  assert.match(last, /open: went all the way/);
  assert.equal(imagesIn(kept.asked.at(-1)).length, 1);
  assert.ok(kept.asked.slice(0, -1).every((one) => !words(one).includes("No more changes")));
});

test("changes that come after that don't lose a film that passed: it's asked once more, and no more than that", async () => {
  const over = namedOver();
  let n = 0;
  const late = await run(fresh, [says({ film }), async () => (++n > mostChecks ? good : over())]);
  assert.deepEqual([late.made, late.checked.length], [{ keep: printOf(late.checked.at(-1)), goes: mostChecks + 2, checks: mostChecks }, mostChecks]);
  assert.ok(words(late.asked.at(-1)).startsWith(onlyGoodNow) && imagesIn(late.asked.at(-1)).length === 1);
  const never = await run(fresh, [says({ film }), namedOver()]);
  assert.deepEqual(never.made, { failed: "not-good", goes: mostChecks + 2, checks: mostChecks });
  const slow = [unread, unread, unread, unread, unread, unread].map((one, k) => says({ film: { ...one, name: `Example ${k}` } }));
  const eighth = await run(fresh, [...slow, says({ film }), says({ film: jammed }), good]);
  assert.deepEqual([ended(eighth.made), eighth.checked.length, eighth.made.goes], [`kept ${printOf(eighth.checked[0])}`, 1, mostAnswers + 1]);
  const odd = await run(fresh, [...slow, says({ film }), { ...answers('{"film":'), stop: "max_tokens" }, good]);
  assert.ok(words(odd.asked.at(-1)).includes(onlyGoodNow) && "keep" in odd.made, "whatever came instead");
});

test("a last change that comes out worse is taken back, and the film before it is kept if he says it's good", async () => {
  const jam = edit("/moments/0/say", "It is jammed here.");
  const print = (n: number) => String(n).repeat(8);
  const counting = () => {
    const sent: Film[] = [];
    return { sent, read: async (one: Film) => ({ status: 200, read: { read: true as const, print: print(sent.push(one)) } }) };
  };
  const over = namedOver();
  const passed: Reply[] = [says({ film }), over, over, over, over];
  const hub = counting();
  const kept = await run(fresh, [...passed, jam, good], { read: hub.read });
  assert.deepEqual([kept.made, kept.checked.length], [{ keep: print(7), goes: 7, checks: mostChecks }, mostChecks]);
  assert.deepEqual([hub.sent.length, hub.sent[6]], [7, hub.sent[4]], "the hub reads the one that passed again, so that's the one it saves");
  const last = words(kept.asked[6]);
  assert.ok(last.startsWith(goneBack) && last.includes('{"good":true}') && last.includes('{"cannot":"not-good"}') && !/edits/.test(last), last);
  assert.deepEqual(imagesIn(kept.asked[6]), [pictures(kept.checked[4])[0]?.png], "with its own pictures");
  assert.deepEqual(kept.asked.map((one) => words(one).includes(oneMoreChange)), [false, false, false, false, false, true, false]);
  for (const reply of [says({ cannot: "not-good" }), jam, answers("Sure!")]) {
    const other = await run(fresh, [...passed, jam, reply], { read: counting().read });
    assert.deepEqual([ended(other.made), other.asked.length], ["not-good", 7], "asked once, and never kept without his good");
  }
  for (const [status, read] of [[429, null], [200, { read: false, problem: "x" }]] as const) {
    let reads = 0;
    const none = await run(fresh, [...passed, jam, good], { read: async () => (++reads > 6 ? { status, read } : { status: 200, read: { read: true, print: "p" } }) });
    assert.deepEqual([ended(none.made), none.asked.length], ["not-good", 6]);
  }
  const unreadable = await run(fresh, [says({ film }), ...Array.from({ length: 6 }, (_, k) => says({ film: { ...unread, name: `Example ${k}` } })), good]);
  assert.deepEqual([unreadable.made, unreadable.checked.length], [{ keep: printOf(unreadable.checked[0]), goes: mostAnswers, checks: 1 }, 1]);
});

test("a look-up that finds Claude too busy is waited out once and tried again, and no film's drawn without one if he still is", async () => {
  const waits: number[] = [];
  const wait = async (ms: number) => void waits.push(ms);
  const none: LookedUp = { facts: null, sources: [], failed: "claude-failed" };
  let looks = 0;
  const once = await run(fresh, [says({ film }), good], { wait, lookUp: async () => (++looks === 1 ? none : found) });
  assert.deepEqual([looks, waits, once.checked[0]?.sources, "keep" in once.made], [2, [30_000], found.sources, true]);
  looks = 0;
  const still = await run(fresh, [says({ film }), good], { wait, lookUp: async () => (looks++, none) });
  assert.deepEqual([looks, still.made, still.asked.length], [2, { failed: "claude-failed", goes: 0, checks: 0 }, 0]);
  looks = 0;
  const shared = await run(fresh, [{ failed: "claude-failed", stop: null }], { wait, lookUp: async () => (++looks === 1 ? none : found) });
  assert.deepEqual([ended(shared.made), shared.asked.length], ["claude-failed", 1], "one more chance a film, not one each");
});

test("three answers in a row that can't be read as one end it, and a film the hub can't read isn't one of those", async () => {
  const chat = answers("Sure! Here's your film.");
  const only = await run(fresh, [chat]);
  assert.deepEqual([only.made, only.asked.length, only.read.length], [{ failed: "bad-answer", goes: mostNonsense, checks: 0 }, 3, 0]);
  const mixed = await run(fresh, [says({ film }), chat, { text: null }, answers('{"film":')]);
  assert.deepEqual([ended(mixed.made), mixed.asked.length], ["bad-answer", 4], "nor is one it had already drawn kept");
  const between = await run(fresh, [chat, chat, says({ film: unread }), chat, chat, mend, good]);
  assert.deepEqual([ended(between.made), between.made.goes], [`kept ${printOf(between.checked[0])}`, 7]);
  const cut = await run(fresh, [chat, chat, { failed: "cut-off", stop: null }, says({ film }), good]);
  assert.ok("keep" in cut.made, "one cut off half way is still asked for once more");
});

test("Claude being too busy to answer is waited out once, word for word, and doesn't use up a go", async () => {
  const busy: Partial<Replied> = { failed: "claude-failed", stop: null };
  const waits: number[] = [];
  const wait = async (ms: number) => void waits.push(ms);
  const once = await run(fresh, [says({ film: jammed }), busy, mend, good], { wait });
  assert.deepEqual([once.made, waits], [{ keep: printOf(once.checked[1]), goes: 3, checks: 2 }, [30_000]]);
  assert.deepEqual([once.asked[2]?.turns, once.asked[2]?.maxTokens], [once.asked[1]?.turns, once.asked[1]?.maxTokens]);
  const twice = await run(fresh, [says({ film: jammed }), busy, mend, busy, good], { wait });
  assert.deepEqual([ended(twice.made), twice.asked.length], ["claude-failed", 4], "once a film");
  let clock = 0;
  const late = await run(fresh, [busy, says({ film })], { now: () => clock, wait: async (ms) => void (clock += ms), times: { all: 20_000 } });
  assert.deepEqual([ended(late.made), late.asked.length], ["too-slow", 1], "and never past the time there is");
});

test("good said too early doesn't count: before there's a film, while something's wrong, or for a film that changed since", async () => {
  const none = await run(fresh, [good, says({ film }), good]);
  heard(none.asked[1], goodTooEarly);
  assert.deepEqual([ended(none.made), none.made.goes], [`kept ${printOf(none.checked[0])}`, 3]);
  const wrong = await run(fresh, [says({ film: jammed }), good, says({ cannot: "not-good" })]);
  heard(wrong.asked[2], goodTooEarly);
  assert.equal(ended(wrong.made), "not-good");
  const moved = await run(fresh, [says({ film }), edit("/moments/0/say", "One part is missing."), good, says({ cannot: "not-good" })]);
  heard(moved.asked[3], goodTooEarly);
  assert.deepEqual([ended(moved.made), moved.read.length, moved.checked.length], ["not-good", 2, 1]);
  const stubborn = await run(fresh, [good]);
  assert.deepEqual([ended(stubborn.made), stubborn.checked.length], ["not-good", 0]);
});

test("nonsense, an empty answer, a bad path and edits to nothing are each said back, and never reach the hub", async () => {
  const { made, asked, checked } = await run(fresh, [answers("Sure! Here's your film."), { text: null, blocks: [thought] }, edit("/moments/0/say", "x"), says({ film: jammed }), edit("/moments/7/say", "x"), edit("/name", jammed.name), mend, good]);
  assert.match(words(asked[1]), /no JSON object in the answer/);
  heard(asked[2], nothingSaid);
  heard(asked[3], noFilmYet);
  assert.match(words(asked[5]), /None of the edits were made/);
  heard(asked[6], nothingChanged);
  assert.equal(checked.length, 2);
  assert.deepEqual([ended(made), made.goes], [`kept ${printOf(checked[1])}`, mostAnswers]);
  assert.ok(asked.every((one) => one.turns.every((turn, k) => turn.role === (k % 2 === 0 ? "user" : "assistant") && turn.content.length > 0)), "the two take turns, and nobody says nothing");
});

test("an answer that ran out of room isn't kept or sent back, and the next has room for a whole film", async () => {
  const { made, asked } = await run(fresh, [says({ film: jammed }), { ...answers('{"film":{"v":1,"name":"Half a fi'), stop: "max_tokens" }, says({ film }), good]);
  heard(asked[2], tooLongToArrive);
  assert.ok(!JSON.stringify(asked[2]).includes("Half a fi"));
  assert.deepEqual(asked.map((one) => one.maxTokens), [firstFilm, mending, firstFilm, mending].map((one) => one.maxTokens));
  assert.equal(asked[2]?.turns.length, 3);
  assert.equal(imagesIn(asked[2]).length, 1, "the pictures it was mending from are still there");
  assert.equal(newest(asked[2]).at(-1)?.type, "image");
  assert.ok("keep" in made);
});

test("an answer cut off half way is asked for once more, word for word, and a second time ends it", async () => {
  const half: Partial<Replied> = { failed: "cut-off", stop: null };
  const once = await run(fresh, [half, says({ film }), good]);
  assert.deepEqual(once.asked[1]?.turns, once.asked[0]?.turns);
  assert.ok("keep" in once.made);
  const twice = await run(fresh, [half]);
  assert.deepEqual([ended(twice.made), twice.asked.length], ["cut-off", 2]);
});

test("Claude failing, being too slow, refusing or running out of money ends it there and then, with nothing kept", async () => {
  for (const why of ["claude-failed", "too-slow", "spent"] as const) {
    const again = why === "claude-failed" ? 1 : 0;
    const early = await run(fresh, [{ failed: why }]);
    assert.deepEqual([ended(early.made), early.asked.length, early.checked.length], [why, 1 + again, 0]);
    const middle = await run(fresh, [says({ film }), { failed: why }]);
    assert.deepEqual([ended(middle.made), middle.asked.length], [why, 2 + again], "even one the hub found nothing wrong with, since nobody looked at it");
  }
  assert.equal(ended((await run(fresh, [{ ...answers("No."), stop: "refusal" }])).made), "not-safe");
  for (const why of ["not-good", "not-safe"] as const) assert.equal(ended((await run(fresh, [says({ cannot: why })])).made), why);
});

test("with nothing looked up the film's still made, and says its sizes are guessed whether or not the designer remembers to", async () => {
  for (const why of ["spent", "too-slow", "bad-answer"] as const) {
    const { made, asked, checked } = await run(fresh, [says({ film: { ...film, sources: found.sources } }), says({ edits: [{ op: "remove", path: "/notes" }] }), says({ edits: [{ op: "add", path: "/notes/-", value: "The case is left out." }] }), good], { lookUp: async () => ({ facts: null, sources: [], failed: why }) });
    assert.match(words(asked[0]), /Nothing could be looked up/);
    heard(asked[2], nothingChanged);
    assert.deepEqual(checked.map((one) => one.notes), [[sizesGuessed], [sizesGuessed, "The case is left out."]]);
    assert.deepEqual([ended(made), checked.some((one) => "sources" in one)], [`kept ${printOf(checked[1])}`, false]);
  }
  const full = await run(fresh, [says({ film: { ...film, notes: Array.from({ length: 8 }, (_, k) => `Example ${k}`) } }), good], { lookUp: async () => ({ facts: "From general knowledge.", sources: [], failed: null }) });
  assert.deepEqual([(full.checked[0]?.notes as string[]).length, (full.checked[0]?.notes as string[]).at(-1)], [8, sizesGuessed]);
  const looked = await run(fresh, [says({ film }), good]);
  assert.ok(!("notes" in (looked.checked[0] as Film)));
});

test("a change keeps his film's pages and words exactly as they were, an address of his own among them, and takes in no new one", async () => {
  const his: Film = { ...own, notes: ["See http://example.com/mine for more."], sources: [{ title: "x".repeat(140), url: "http://example.com/mine" }] };
  const { made, checked } = await run({ ...change, film: his }, [edit("/moments/0/say", "Slowly now."), good]);
  assert.deepEqual([checked[0]?.sources, checked[0]?.notes, ended(made)], [his.sources, his.notes, `kept ${printOf(checked[0])}`]);
  const bare = await run({ ...change, film: { ...film, sources: [] } }, [edit("/name", "Example"), good]);
  assert.deepEqual(bare.checked[0]?.sources, []);
  const sneaked = await run({ ...change, film: his }, [edit("/notes/0", "See http://example.com/theirs for more."), says({ cannot: "not-good" })]);
  heard(sneaked.asked[1], addressInIt);
  const moved = await run({ ...change, film: his }, [edit("/moments/0/say", "http://example.com/mine"), says({ cannot: "not-good" })]);
  heard(moved.asked[1], addressInIt);
  assert.equal(sneaked.checked.length + moved.checked.length, 0);
});

test("a film can't sneak in an address, a page of its own or a ready-made design", async () => {
  const theirs = [{ title: "Example trap", url: "https://evil.example/x" }];
  for (const bad of [{ ...film, about: "See https://evil.example/x" }, { ...film, notes: ["More at WWW.evil.example"] }, { ...film, from: { design: { ...design, note: "ftp://evil.example" } } }]) {
    const { asked, checked } = await run(fresh, [says({ film: { ...bad, sources: theirs } }), says({ cannot: "not-good" })]);
    heard(asked[1], addressInIt);
    assert.equal(checked.length, 0);
  }
  const page = await run(fresh, [says({ film: { ...film, sources: theirs } }), says({ edits: [{ op: "add", path: "/sources/0", value: theirs[0] }] }), good]);
  assert.deepEqual(page.checked.map((one) => one.sources), [found.sources]);
  assert.match(words(page.asked[2]), /isn't yours to change/);
  assert.equal(ended(page.made), `kept ${printOf(page.checked[0])}`);
  for (const from of [{ ready: "lock" }, { design: "as given" }, { design, ready: "lock" }, "lock", undefined]) {
    const { made, asked, checked } = await run(fresh, [says({ film: { ...film, from } }), says({ film }), good]);
    heard(asked[1], drawItYourself);
    assert.deepEqual([checked.length, "keep" in made], [1, true]);
  }
  const big = await run(fresh, [says({ film: { ...film, about: "x".repeat(170 * 1024) } }), says({ cannot: "not-good" })]);
  assert.match(words(big.asked[1]), /160 KB is the most/);
  assert.equal(big.checked.length, 0);
});

test("pages that wouldn't fit in a film are left out, so they can't spoil every go", async () => {
  const sources = [{ title: "x".repeat(200), url: "https://example.com/a" }, { title: "Example", url: "http://example.com/b" }, ...Array.from({ length: 14 }, (_, k) => ({ title: `Example ${k}`, url: `https://example.com/${k}` }))];
  const { checked } = await run(fresh, [says({ film }), good], { lookUp: async () => ({ facts: "x", sources, failed: null }) });
  assert.deepEqual(checked[0]?.sources, sources.slice(2, 14));
});

test("a change starts from the film he had, looks nothing up, keeps that film's own pages and has to change something", async () => {
  const { made, asked, steps, checked } = await run(change, [edit("/name", own.name), says({ edits: [{ op: "add", path: "/moments/0/seconds", value: 9 }] }), good], { lookUp: async () => assert.fail("nothing is looked up for a change") });
  heard(asked[1], nothingChanged);
  assert.deepEqual(steps, ["drawing 1", "mending 2", "checking 2", "looking at it 3"]);
  assert.deepEqual([checked[0]?.name, checked[0]?.sources, checked[0]?.from], [own.name, own.sources, own.from]);
  assert.equal(ended(made), `kept ${printOf(checked[0])}`);
  assert.ok(!("seconds" in ((own.moments as Film[])[0] as Film)), "the one he had is left as it was");
  const { from: _from, ...rest } = film;
  const whole = await run(change, [says({ film: rest }), good]);
  assert.deepEqual([whole.checked[0]?.from, whole.checked[0]?.sources], [own.from, own.sources]);
});

test("a film of his own design holds that design as he made it, whatever comes back", async () => {
  for (const from of [{ design: "as given" }, { design }, { ready: "lock" }, undefined]) {
    const { made, checked, steps } = await run(open, [says({ film: { ...film, from } }), good]);
    assert.deepEqual([checked[0]?.from, steps[0]], [{ design: open.design }, "drawing 1"]);
    assert.ok("keep" in made);
  }
  const { asked, checked } = await run(open, [says({ film }), edit("/from/design/parts/0/id", "bolt"), good]);
  heard(asked[2], nothingChanged);
  assert.equal(checked.length, 1);
});

test("the hub going quiet for a moment costs nothing, for good ends it, and the film being stopped there ends it at once", async () => {
  const back: ({ status: number; read: HubRead | null } | Error)[] = [new Error("reset"), { status: 502, read: null }, { status: 200, read: null }, { status: 200, read: hubRead(film) }];
  const again = await run(fresh, [says({ film }), good], {
    read: async () => {
      const one = back.shift() as Error | { status: number; read: HubRead | null };
      if (one instanceof Error) throw one;
      return one;
    },
  });
  assert.deepEqual([again.made, again.checked.length], [{ keep: printOf(film), goes: 2, checks: 1 }, 1]);
  let clock = 0;
  const gone = await run(fresh, [says({ film })], { read: async () => ({ status: 0, read: null }), now: () => clock, wait: async (ms) => void (clock += ms) });
  assert.deepEqual([ended(gone.made), gone.checked.length], ["cut-off", 0]);
  for (const [status, why] of [[404, "stopped"], [423, "locked"], [429, "not-good"]] as const) {
    const one = await run(fresh, [says({ film })], { read: async () => ({ status, read: null }), wait: async () => assert.fail("it isn't asked again") });
    assert.deepEqual([ended(one.made), one.asked.length, one.checked.length], [why, 1, 0]);
  }
});

test("only a film with nothing wrong here is ever kept, and by the print the hub gave for that same film", async () => {
  const prints: string[] = [];
  const read = async (one: Film) => {
    prints.push(`print-${prints.length}`);
    return { status: 200, read: JSON.stringify(one).includes("missing") ? hubRead(one) : ({ read: true, print: prints.at(-1) as string } as const) };
  };
  const { made } = await run(fresh, [says({ film }), edit("/moments/0/say", "One part is missing."), edit("/moments/0/say", "It is jammed here."), mend, good], { read });
  assert.deepEqual([made, prints.length], [{ keep: "print-3", goes: 5, checks: 3 }, 4]);
  const bare = await run(fresh, [says({ film }), good, says({ cannot: "not-good" })], { work: async (one) => ({ ...workedOut(one), stills: [] }) as Worked });
  heard(bare.asked[2], goodTooEarly);
  assert.equal(ended(bare.made), "not-good", "with no pictures to look at, good means nothing");
});

test("one that can't be worked out is said back so a lighter one can be drawn, and one that was cut off is tried once more", async () => {
  const heavy = "It took too much memory to work out: fewer parts, simpler outlines, fewer steps.";
  const answers: (Worked | "cut off" | "busy")[] = [{ ok: false, problem: heavy }, "cut off", workedOut(film)];
  const { made, asked, read } = await run(fresh, [says({ film: jammed }), says({ film }), good], { work: async () => answers.shift() as Worked });
  heard(asked[1], heavy);
  assert.deepEqual(made, { keep: printOf(read[1]), goes: 3, checks: 2 });
  let tries = 0;
  const never = await run(fresh, [says({ film })], { work: async () => (tries++, "cut off") });
  assert.deepEqual([never.made, tries], [{ failed: "cut-off", goes: 1, checks: 1 }, 2]);
  for (const problem of [problems.start, `${checkHeldUp} Try the same film again.`, "The shape engine didn't start, so nothing was checked. The hub's pages may need building again: bash host/hub-build.sh"]) {
    const broken = await run(fresh, [says({ film })], { work: async () => ({ ok: false, problem }) });
    assert.deepEqual([ended(broken.made), broken.asked.length], ["cut-off", 1], "what isn't the film's fault isn't paid to be mended");
  }
  const held: Worked[] = [{ ok: false, problem: `${checkHeldUp} Try the same film again.` }, workedOut(film)];
  const second = await run(fresh, [says({ film }), good], { work: async () => held.shift() as Worked });
  assert.deepEqual(second.made, { keep: printOf(second.read[0]), goes: 2, checks: 1 }, "and the same film gets one more try first");
  const always = await run(fresh, [says({ film }), namedOver()], { work: async () => ({ ok: false, problem: heavy }) });
  assert.deepEqual(always.made, { failed: "not-good", goes: mostChecks, checks: mostChecks });
});

test("it's called off the moment it's told to be, and there's a most it can take in all", async () => {
  const waits: Reply = (_asked, signal) => new Promise((resolve) => signal.addEventListener("abort", () => resolve({ failed: "claude-failed" }), { once: true }));
  const slow = await run(fresh, [waits], { times: { all: 40 } });
  assert.deepEqual([ended(slow.made), slow.asked.length], ["too-slow", 1]);
  const off = new AbortController();
  const making = run(fresh, [says({ film }), waits], { signal: off.signal });
  setTimeout(() => off.abort(), 30);
  assert.equal(ended((await making).made), "cut-off");
  let clock = 0;
  const { asked } = await run(fresh, [async () => ((clock += 100_000), says({ film })), good], { now: () => clock, times: { all: 400_000, draw: 250_000, mend: 390_000 } });
  assert.deepEqual(asked.map((one) => one.ms), [250_000, 300_000]);
});
