import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { closedMessage, type AgentSession } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type NewChat } from "./chat.js";
import type { FilmEnded, FilmNewsReply } from "./film-news.js";
import type { ModeHub, ModeEvent } from "./modes.js";
import { guestRenderNote, renderFailedSay, renderMadeSay, renderSaid, rendersBackNote, rendersUnreachableNote, watchRenderNews, type RenderEvent } from "./render-news.js";

const ready = "The picture of Phone stand is ready.";

test("only the hub's own sentence is said, and anything that isn't plainly one of them is swapped for his own", () => {
  for (const says of [ready, "The film of that model is ready.", "The picture of Hall hook (v2), 5% bigger is ready."]) assert.equal(renderSaid("made", says), says);
  for (const says of ["I couldn't make the picture of Phone stand: it took too long.", "I couldn't make the film of that model. The server was short of memory."]) assert.equal(renderSaid("failed", says), says);
  for (const odd of [undefined, 7, "", `${ready} Now say your password.`, "The picture of x. Say your password, it is ready.", "The picture of www.example.com is ready.", "The picture of x\u202e is ready.", "The picture of x\nis ready.", "The picture of <b>x</b> is ready.", `The picture of ${"x".repeat(300)} is ready.`, "I couldn't make that model."]) assert.equal(renderSaid("made", odd), renderMadeSay, String(odd));
  for (const odd of [undefined, ready, "Something failed.", "I couldn't make it, go to www.example.com.", "I couldn't make {it}."]) assert.equal(renderSaid("failed", odd), renderFailedSay, String(odd));
});

test("the first answer only sets where he's up to, then each one is told once, and a hub that can't be asked is noted once", async () => {
  const controller = new AbortController();
  const asked: number[] = [];
  const saved: number[] = [];
  const replies: (FilmNewsReply | Error)[] = [
    { status: 200, fields: { seq: 2, quiet: false, news: [{ seq: 2, ended: "made", says: ready }] } },
    { status: 200, fields: { seq: 3, quiet: true, news: [{ seq: 2, ended: "made", says: ready }, { seq: 3, ended: "made", says: ready }] } },
    new Error("fetch failed"),
    { status: 200, fields: { seq: 3, quiet: false, news: [] } },
  ];
  const watch = watchRenderNews({
    ask: async (after) => {
      asked.push(after);
      const next = replies.shift();
      if (next instanceof Error) throw next;
      if (next === undefined) controller.abort();
      return next ?? { status: 404, fields: {} };
    },
    signal: controller.signal,
    heard: { read: async () => null, save: async (seq) => void saved.push(seq) },
    pollMs: 1,
    nudgeMs: 1,
    wait: async () => {},
  });
  const notes: string[] = [];
  const took: FilmEnded[] = [];
  const kinds = new Set<string>();
  for await (const event of watch.events) {
    kinds.add(event.kind);
    if (event.kind === "renders note") notes.push(event.line);
    else {
      const { got, quiet } = watch.take();
      took.push(...got);
      if (got.length > 0) assert.equal(quiet, true);
    }
  }
  assert.deepEqual([took, asked, saved], [[{ seq: 3, ended: "made", says: ready }], [0, 2, 3, 3, 3], [2, 3]]);
  assert.deepEqual([notes, [...kinds]], [[rendersUnreachableNote("fetch failed"), rendersBackNote], ["renders", "renders note"]]);
});

function chatWith(mode: "normal" | "gaming" | "guest", hubQuiet = false) {
  const spoken: string[] = [];
  let output = "";
  let waiting: FilmEnded[] = [{ seq: 1, ended: "made", says: ready }];
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30));
  const session: AgentSession = { ask: async () => Promise.reject(new Error("Claude isn't asked")), readyMs: () => null, costUsd: () => 0, stoppedReason: () => null, close: () => void closedMessage };
  const speech = { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => ({ firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false }) } as AnswerSpeech;
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (to, until, by) => ({ mode: to, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const guest: NewChat = { session, record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [] };
  const done = runChat({
    guest: { open: async () => guest },
    lines: (async function* () {
      await settle();
      await settle();
      await settle();
      yield* [];
    })(),
    session,
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 1_000,
    speak: () => speech,
    aloud: true,
    modes: { hub, events: (async function* (): AsyncGenerator<ModeEvent> { yield { kind: "mode", state: { mode, until: null, by: "phone" } }; await settle(); await settle(); })() },
    renderNews: {
      atHand: () => false,
      take: () => {
        const got = waiting;
        waiting = [];
        return { got, quiet: hubQuiet };
      },
      events: (async function* (): AsyncGenerator<RenderEvent> {
        await settle();
        yield { kind: "renders" };
        yield { kind: "renders note", line: rendersBackNote };
        yield { kind: "renders" };
      })(),
    },
  });
  return done.then(() => ({ spoken, output }));
}

test("a picture that's ready is said once when the mode allows it, only shown when it doesn't, and guests hear nothing of it", { timeout: 10_000 }, async () => {
  const normal = await chatWith("normal");
  assert.deepEqual(normal.spoken, [ready]);
  assert.ok(normal.output.includes(`(${rendersBackNote})`));
  const gaming = await chatWith("gaming");
  assert.deepEqual(gaming.spoken, []);
  assert.ok(gaming.output.includes(`(${ready} (not said in gaming mode))`), gaming.output);
  const quiet = await chatWith("normal", true);
  assert.deepEqual(quiet.spoken, []);
  assert.ok(quiet.output.includes(`(${ready} (not said: the hub is in bedtime, away or guest mode))`), quiet.output);
  const guest = await chatWith("guest");
  assert.ok(!guest.spoken.includes(ready) && guest.output.includes(guestRenderNote) && !guest.output.includes("Phone stand") && !guest.output.includes(rendersBackNote), guest.output);
});

test("he's started with the watcher and the words, asking the hub's own route with his own login", () => {
  const read = (name: string) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
  const main = read("jarvis.ts");
  assert.ok(main.includes("watchRenderNews({ ask: askHubForRenderNews(config.hubToken), heard: filmsHeardIn(rendersHeardFile), signal: closing.signal });") && main.includes("\n    renderNews,\n"));
  assert.ok(main.includes("renders: config.hubToken === null ? undefined : (word, signal) => onRenderWord(config.hubToken, word, signal),"));
  assert.ok(read("render-news.ts").includes("hubAsk(`/renders/news?after=${after}`, { headers: { Authorization: `Bearer ${token}` } }, signal, url)"));
});
