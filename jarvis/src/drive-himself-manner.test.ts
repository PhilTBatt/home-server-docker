import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { closeMm, createManner, endPlain, grumbleSays, leadIn, mostActWords, plainDoes, setOffSays, type GrumbleKind } from "./drive-himself-manner.js";
import { goals, type EndWhy, type Thought, type Way } from "./drive-himself-think.js";

const kinds = Object.keys(grumbleSays) as GrumbleKind[];
const acts = kinds.flatMap((kind) => grumbleSays[kind]);
const whys = Object.keys(endPlain) as EndWhy[];
const does: Readonly<Record<Way, string>> = { forward: "forward a little", back: "back a little", left: "left a little", right: "right a little", stay: "stay" };

function thought(more: Partial<Thought> = {}): Thought {
  return { saw: "A sofa and a rug.", sure: "high", way: "left", much: "little", say: "I'll turn left a little to see past the sofa.", answer: "going", tell: "", ...more };
}

function acted(line: string): string[] {
  return acts.filter((act) => line.includes(act));
}

function dice(seed: number): () => number {
  let at = seed;
  return () => {
    at = (at * 16807) % 2147483647;
    return at / 2147483647;
  };
}

test("his lines are short, all different and about forty, with enough of each kind", () => {
  assert.ok(acts.length >= 38 && acts.length <= 50, `${acts.length} lines`);
  assert.equal(new Set(acts.map((line) => line.toLowerCase())).size, acts.length);
  for (const kind of kinds) assert.ok(grumbleSays[kind].length >= 5, kind);
  assert.ok(grumbleSays.forward.length >= 10, "ten moves at most in a go, and forward is the commonest");
  for (const line of acts) {
    assert.ok(line.split(/\s+/).length <= mostActWords, `too long: ${line}`);
    assert.match(line, /^[A-Z][^!<>\n]*\.$/, line);
  }
});

test("nothing he says for a laugh sounds like a warning, or like news about the way ahead", () => {
  for (const line of acts) assert.doesNotMatch(line, /\b(?:down(?:ward|wards|stairs)|stairs?|fall|crash|stuck|lost|careful|stop|stopped|dogs?|cats?|sinister|house)\b/i, line);
});

test("he never refuses, argues, delays, asks for thanks, swears, or is unkind about Phil, his home or his guests", () => {
  const wrong = /\b(?:refuse|won't|shan't|can't|cannot|don't|must I|why|later|wait a|hang on|in a (?:moment|minute)|when I'm ready|thanks?|grateful|gratitude|please|you|your|yours|Phil|sir|guests?|visitors?|mess|messy|dirty|filthy|dust|dusty|clutter|untidy|tidy|cheap|small house|lazy|idiot|fool|stupid|damn|bloody|hell|blast|bugger|crap|god|sorry|of course|certainly|very good|understood|films?)\b/i;
  for (const line of [...acts, ...Object.values(setOffSays)]) assert.doesNotMatch(line, wrong, line);
});

test("the plain words about the move come first, and the act is after them, with only Phil's own line opening in two words", () => {
  for (const way of Object.keys(does) as Way[]) {
    for (let seed = 1; seed < 60; seed++) {
      const line = createManner({ random: dice(seed) }).forMove(does[way], thought({ way, say: "On we go." }));
      const plain = plainDoes(does[way], way);
      const act = acted(line);
      assert.equal(act.length, 1, line);
      assert.ok((grumbleSays[way] as readonly string[]).includes(act[0] as string), `${line} is the right kind for ${way}`);
      assert.equal(line, `${act[0] === "As if I had nothing better to do." ? `${leadIn} ` : ""}${plain} ${act[0]}`);
    }
  }
  assert.equal(createManner({ random: () => 0 }).forMove("forward", thought({ way: "forward" })), "Very well. Forward. As if I had nothing better to do.");
  assert.equal(createManner({ random: () => 0 }).forMove("left a little", thought()), "Left, a little. The indignity.");
  assert.equal(plainDoes("<b>left</b> a little\n", "left").includes("<"), false);
  assert.equal(plainDoes("", "back"), "Back.");
});

test("setting off says what he's about to do, then one line of act", () => {
  for (const goal of goals) {
    const line = createManner({ random: dice(7) }).setOff(goal);
    assert.ok(line.startsWith(setOffSays[goal]), line);
    assert.equal(acted(line).length, 1);
  }
});

test("no line comes twice in a go, however it's rolled, and when a kind runs out he just says the move", () => {
  for (const random of [() => 0, () => 0.999999, () => 1, dice(3), dice(99)]) {
    const manner = createManner({ random });
    const said = [manner.setOff("look")];
    for (let move = 0; move < 12; move++) for (const way of Object.keys(does) as Way[]) said.push(manner.forMove(does[way], thought({ way, say: "On we go." })));
    said.push(manner.forEnd("done", ""));
    const all = said.flatMap(acted);
    assert.equal(new Set(all).size, all.length);
    assert.ok(said.includes("Left, a little."), "plain once the left ones are gone");
  }
});

test("the last line of its kind from one go isn't the one that starts the next, though the others come back", () => {
  const manner = createManner({ random: () => 0 });
  const first = manner.setOff("look");
  const left = manner.forMove(does.left, thought());
  const second = manner.setOff("look");
  assert.notEqual(second, first);
  assert.notEqual(manner.forMove(does.left, thought()), left);
  manner.setOff("look");
  assert.equal(manner.forMove(does.left, thought()), left, "two goes on it's fair game");
});

test("when the move needs his words the act is dropped altogether and only the plain words are said", () => {
  const plainly = [
    thought({ sure: "medium", saw: "I think that's a sofa." }),
    thought({ sure: "low" }),
    thought({ saw: "A cable across the floor." }),
    thought({ saw: "There's someone there." }),
    thought({ saw: "A dog by the sofa." }),
    thought({ saw: "A lit candle on the hearth." }),
    thought({ saw: "A hole in the floorboards." }),
    thought({ saw: "A baby gate." }),
    thought({ saw: "A hamster cage." }),
    thought({ say: "I'll turn left a little and keep away from it." }),
    thought({ say: "I'll turn left a little, it's tight here." }),
    thought({ say: "I'll turn left, away from the stairs." }),
    thought({ answer: "found", way: "stay", say: "I'll stay where I am." }),
    thought({ answer: "stuck", way: "stay", say: "I'll stay where I am." }),
  ];
  for (const one of plainly) {
    const line = createManner({ random: () => 0 }).forMove(does[one.way], one);
    assert.deepEqual(acted(line), [], line);
    assert.equal(line, one.say);
    assert.ok(!line.startsWith(leadIn));
  }
  const clear = { near: null, last: null };
  const done = { does: "forward a little", did: "all", why: null } as const;
  const cases = [[clear, 1], [{ near: closeMm, last: done }, 1], [{ near: closeMm - 1, last: done }, 0], [{ near: null, last: { ...done, did: "some", why: "near" } }, 0], [{ near: null, last: { ...done, did: "none", why: "near" } }, 0]] as const;
  for (const [look, count] of cases) assert.equal(acted(createManner({ random: () => 0 }).forMove(does.left, thought(), look)).length, count, JSON.stringify(look));
});

test("the plain words always say which way he's going, even when his own words leave it out", () => {
  const manner = createManner({ random: () => 0 });
  assert.equal(manner.forMove("left a little", thought({ sure: "medium", say: "I think that's a chair." })), "Left, a little. I think that's a chair.");
  assert.equal(manner.forMove("left a little", thought({ sure: "medium", say: "" })), "Left, a little.");
});

test("everything that stops him is said plainly with no act, and there's a plain sentence for every way a go can end", () => {
  const every: Record<EndWhy, true> = { found: true, done: true, "not-sure": true, asked: true, taken: true, stopped: true, guests: true, locked: true, bedtime: true, moves: true, pictures: true, day: true, time: true, same: true, "no-robot": true, "no-picture": true, slow: true, tipped: true, low: true, close: true, busy: true, lost: true, failed: true };
  assert.deepEqual([...whys].sort(), Object.keys(every).sort());
  for (const why of whys) {
    assert.match(endPlain[why], /^[A-Z][^!<>]*\.$/);
    assert.ok(endPlain[why].length <= 80, `${why}: the hub shows 120 letters and he says it in one breath`);
    if (why === "done") continue;
    const line = createManner({ random: () => 0 }).forEnd(why, "");
    assert.equal(line, endPlain[why]);
    assert.deepEqual(acted(line), []);
  }
  assert.equal(endPlain.taken, "You've got the controls, so I've stopped.");
  assert.equal(createManner({ random: () => 0 }).forEnd("taken", "Your keys are by the sofa."), endPlain.taken, "a stop is a stop, whatever he'd seen");
});

test("what he tells Phil at the end is said straight, word for word, and only a bare done gets a line", () => {
  const manner = createManner({ random: () => 0 });
  for (const why of ["found", "done", "not-sure"] as const) assert.equal(manner.forEnd(why, " Your keys are on the rug. "), "Your keys are on the rug.");
  assert.equal(manner.forEnd("found", ""), endPlain.found);
  const bare = manner.forEnd("done", "");
  assert.ok(bare.startsWith(endPlain.done));
  assert.equal(acted(bare).length, 1);
  assert.equal(setOffSays.back, "I'm heading back to where I set off.");
});

test("why he stopped is the same sentence out loud as on the screens, so they're kept the same as the hub's", async () => {
  const hub = await readFile(new URL("../../api/src/modules/drive/himself-shared.ts", import.meta.url), "utf8");
  const block = /export const endWords[^{]*\{\n([\s\S]*?)\n\};/.exec(hub)?.[1] ?? "";
  const words = Object.fromEntries([...block.matchAll(/^ {2}"?([a-z-]+)"?: "(.+)",$/gm)].map(([, why, say]) => [why, say]));
  assert.deepEqual(words, endPlain);
});
