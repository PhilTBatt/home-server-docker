import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentSession, AnswerListener } from "./agent.js";
import { refusesIn } from "./cant-do.js";
import { askLookingFirst, createDenialHold, lookFirstQuestion, looksWith } from "./look-first.js";
import type { Answer, AnswerStats } from "./timing.js";

const stats = (more: Partial<AnswerStats> = {}): AnswerStats => ({ rounds: 1, toolUses: 0, inputTokens: 100, cacheWriteTokens: 10, cacheReadTokens: 50, outputTokens: 5, costUsd: 0.001, earlierThinkingBlocks: 0, recovered: false, largestRequestTokens: 100, lastRequestTokens: 100, refusedTools: [], spokeFirst: null, retried: false, ...more });

type Step = { text?: string; tool?: string; fails?: string; result?: string; stats?: AnswerStats | null };

function fake(...turns: Step[][]) {
  const asked: string[] = [];
  let stopped: string | null = null;
  const session: Pick<AgentSession, "ask" | "stoppedReason"> = {
    async ask(question: string, listener: AnswerListener = {}): Promise<Answer> {
      const steps = turns[asked.length] ?? [];
      asked.push(question);
      let text = "";
      let given: AnswerStats | null = stats();
      for (const step of steps) {
        if (step.tool !== undefined) {
          listener.tool?.(step.tool, {});
          text = "";
        }
        for (const piece of step.text?.match(/[\s\S]{1,3}/g) ?? []) listener.text?.(piece);
        text += step.text ?? step.result ?? "";
        if (step.stats !== undefined) given = step.stats;
        if (step.fails !== undefined) throw new Error(step.fails);
      }
      return { text, firstWordsMs: 200, totalMs: 1000, ...(given === null ? {} : { stats: given }) };
    },
    stoppedReason: () => stopped,
  };
  return { session, asked, stop: () => (stopped = "closed") };
}

async function run(turns: Step[][], listener: AnswerListener = {}) {
  const one = fake(...turns);
  let heard = "";
  let notes = 0;
  const answer = await askLookingFirst(one.session, "Close the garage", { ...listener, text: (delta) => void (heard += delta) }, () => void notes++);
  return { answer, heard, notes, asked: one.asked };
}

test("an I can't said without looking is never heard: he's sent to look, and what he finds is the answer", async () => {
  const { answer, heard, notes, asked } = await run([[{ text: "Sorry, sir, I can't close doors from here. That's on the garage panel." }], [{ tool: "ToolSearch" }, { tool: "mcp__hub__close_door" }, { text: "The garage door is closed." }]]);
  assert.equal(heard, "The garage door is closed.");
  assert.equal(answer.text, "The garage door is closed.");
  assert.equal(notes, 1);
  assert.deepEqual(asked, ["Close the garage", lookFirstQuestion("")]);
  assert.equal(answer.stats?.lookedFirst, true);
  assert.deepEqual([answer.stats?.rounds, answer.stats?.inputTokens, answer.stats?.costUsd, answer.totalMs, answer.firstWordsMs], [2, 200, 0.002, 2000, 1200]);
});

test("he's sent once only, so a true I can't is said the second time", async () => {
  const { heard, asked } = await run([[{ text: "I can't do that." }], [{ text: "I can't open the loft, sir." }]]);
  assert.equal(heard, "I can't open the loft, sir.");
  assert.equal(asked.length, 2);
});

test("an I can't after looking stands, and searching his notes isn't looking", async () => {
  for (const tool of ["ToolSearch", "mcp__hub__get_doors"]) {
    const { heard, asked, answer } = await run([[{ tool }, { text: "I can't close that one." }]]);
    assert.equal(heard, "I can't close that one.");
    assert.equal(asked.length, 1, tool);
    assert.equal(answer.stats?.lookedFirst, undefined);
  }
  for (const tool of ["Grep", "Read", "Glob"]) {
    const { heard, asked } = await run([[{ text: "Let me check my notes. " }, { tool }, { text: "I can't close that one." }], [{ text: "Closed it." }]]);
    assert.equal(asked.length, 2, tool);
    assert.equal(heard, "Let me check my notes. Closed it.");
  }
  assert.equal(looksWith("search_files"), false);
});

test("what was heard before the I can't is kept, and he's told what it was", async () => {
  const { heard, asked } = await run([[{ text: "The \"side\" door is open. I can't close it from here." }], [{ text: "I've closed it for you." }]]);
  assert.equal(heard, "The \"side\" door is open. I've closed it for you.");
  assert.match(asked[1], /All he has heard of that answer is "The 'side' door is open\.", so carry on from there and never say it again\./);
});

test("every other answer comes through whole, with nothing more asked", async () => {
  for (const text of ["It's 21 degrees, sir. I think that's warm. I can't say more.", "I can't wait to see it. Good luck.", "I turned it off.", "Sorry, sir, that was me", "I", "There's one bin out tonight.", "I don't have any trains after ten to show you, sir.", ""]) {
    const { heard, asked, notes } = await run([[{ text }]]);
    assert.equal(heard, text);
    assert.equal(asked.length, 1, text);
    assert.equal(notes, 0);
  }
});

test("once he's answered, saying what he can't see or tell stands, and only an I can't do it sends him to look", async () => {
  for (const text of ["It's probably the wheel. I can't see your wiring from here.", "Yes, four is plenty. I can't tell what the remote takes.", "No. I can't judge all of it, but you've kept on top of today.", "It looks fine. I cannot really say why it stopped.", "I think so. I can't say.", "It's idle. I can't work out why it stopped."]) {
    const { heard, asked } = await run([[{ text }]]);
    assert.equal(heard, text);
    assert.equal(asked.length, 1, text);
  }
  for (const text of ["It's open. I can't close it from here.", "I can't see that on the calendar.", "It's off. I can't see it, and I can't turn it on.", "No. I can't tell if the door's shut.", "I'm not sure. I can't see your calendar from here.", "Let me check. I can't see your downloads.", "It's on. I can't tell the speaker to stop.", "It's on. I can't say it in the kitchen.", "It's Monday. I can't see or change your calendar.", "It's off. I can't see a way to do that.", "It's far. I can't work out the route for you."]) assert.equal((await run([[{ text }], [{ text: "Done." }]])).asked.length, 2, text);
});

test("ordinary words are never held back", () => {
  const hold = createDenialHold();
  assert.equal(hold.push("The kitchen "), "The kitchen ");
  assert.equal(hold.push("light is on, and i"), "light is on, and ");
  assert.equal(hold.push("t's bright"), "it's bright");
  assert.equal(hold.push(". I ca"), ". ");
  assert.equal(hold.push("n see it"), "I can see it");
});

test("each way of saying it is caught, and a figure of speech isn't", async () => {
  for (const said of ["I can’t do that.", "I cannot do that.", "I'm not able to do that.", "I'm afraid I'm unable to do that.", "Unfortunately I don't have a way to do that.", "I don't have access to that.", "There's no way for me to do that.", "That's not something I can do."]) {
    const { heard, asked } = await run([[{ text: said }], [{ text: "Done." }]]);
    assert.equal(asked.length, 2, said);
    assert.equal(heard, "Done.", said);
  }
  for (const said of ["I can't recommend it enough.", "I can't help but agree.", "I can't judge that one.", "I can't vouch for it.", "I can close it."]) assert.equal(refusesIn(said), false, said);
  assert.equal(refusesIn("I can't wait, and I can't open it."), true);
});

test("a second look that fails before doing anything leaves the first answer, and one that had started says it failed", async () => {
  const { heard, answer } = await run([[{ text: "I can't do that." }], [{ fails: "The API replied 529: busy" }]]);
  assert.equal(heard, "I can't do that.");
  assert.equal(answer.text, "I can't do that.");
  await assert.rejects(run([[{ text: "I can't do that." }], [{ tool: "close_door", fails: "The API replied 529: busy" }]]), /529/);
});

test("a second look with nothing to say leaves the first answer", async () => {
  const { heard, answer } = await run([[{ text: "I can't do that." }], []]);
  assert.equal(heard, "I can't do that.");
  assert.equal(answer.text, "I can't do that.");
});

test("a chat that was closed isn't asked again, nor is he while guests are coming", async () => {
  const closed = fake([{ text: "I can't do that." }], [{ text: "Done." }]);
  closed.stop();
  await askLookingFirst(closed.session, "x", {});
  assert.equal(closed.asked.length, 1);
  const { heard, asked } = await run([[{ text: "I can't do that." }], [{ text: "Done." }]], { readsOnly: () => true });
  assert.equal(asked.length, 1);
  assert.equal(heard, "I can't do that.");
});

test("an answer that came without its words one by one is judged too", async () => {
  const { answer, asked } = await run([[{ result: "I can't do that." }], [{ result: "Done." }]]);
  assert.equal(asked.length, 2);
  assert.equal(answer.text, "Done.");
});

test("a first try started again is judged from its new words", async () => {
  let asks = 0;
  let heard = "";
  let restarts = 0;
  const session = {
    stoppedReason: () => null,
    async ask(_question: string, listener: AnswerListener = {}): Promise<Answer> {
      asks++;
      listener.text?.("I can't do that. ");
      listener.restart?.();
      listener.text?.("It's done.");
      return { text: "It's done.", firstWordsMs: 1, totalMs: 2 };
    },
  };
  await askLookingFirst(session, "x", { text: (delta) => void (heard += delta), restart: () => void restarts++ });
  assert.deepEqual([asks, heard, restarts], [1, "It's done.", 1]);
});

test("the note keeps his yes and his rules, and never asks for a made-up reason", () => {
  const note = lookFirstQuestion("");
  assert.match(note, /asking him wherever it needs his yes/);
  assert.match(note, /one of your rules is why, say so/);
  assert.match(note, /no reason or place you haven't checked/);
  assert.match(note, /He has heard none of that answer/);
  assert.match(note, /or reads what you said you can't see/);
  assert.match(note, /and the command if one of the few you may give for the server does it/);
  assert.match(note, /just answer him, kindly if he's tired or worried/);
});

test("once the second look has done something, the old I can't is never said", async () => {
  const { heard, answer } = await run([[{ text: "I can't close the garage." }], [{ tool: "ToolSearch" }, { tool: "mcp__hub__close_door" }]]);
  assert.equal(heard, "");
  assert.equal(answer.text, "");
  assert.equal((await run([[{ text: "I can't close the garage." }], [{ tool: "ToolSearch" }, { text: "\n" }]])).heard, "I can't close the garage.");
});

test("words that aren't his own, in tap answers or a draft, are never taken for his I can't", async () => {
  for (const text of ["Can you make football on Friday? [[answers: yes | I can't | maybe]]", "Try this: \"Hi Joe, I can't make it. Sorry. I can't.\" Shall I send it?", "Try “I can't make it.” Is that right?"]) {
    const { heard, asked } = await run([[{ text }]]);
    assert.equal(heard, text);
    assert.equal(asked.length, 1, text);
  }
});

test("a second look that has to start again says what was heard before again, since it was cleared", async () => {
  let asks = 0;
  let heard = "";
  const session = {
    stoppedReason: () => null,
    async ask(_question: string, listener: AnswerListener = {}): Promise<Answer> {
      asks++;
      if (asks === 1) listener.text?.("The side door is open. I can't close it.");
      else {
        listener.retry?.();
        listener.text?.("I've closed it.");
      }
      return { text: "", firstWordsMs: 1, totalMs: 2 };
    },
  };
  await askLookingFirst(session, "x", { text: (delta) => void (heard += delta), retry: () => void (heard = "") });
  assert.equal(heard, "The side door is open. I've closed it.");
});

test("a short no before the I can't goes with it, and comes straight through before anything else", async () => {
  for (const said of ["No, sir. I can't close doors.", "I'm afraid not, sir. I can't close doors.", "Sorry. I can't.", "Sorry, sir, but I can't close doors."]) assert.equal((await run([[{ text: said }], [{ text: "It's closed." }]])).heard, "It's closed.", said);
  for (const said of ["No, sir. It's dry.", "No.", "I'm afraid so."]) assert.equal((await run([[{ text: said }]])).heard, said);
  const hold = createDenialHold();
  assert.equal(hold.push("No, it's"), "No, it's");
  assert.equal(createDenialHold().push("Now, sir"), "Now, sir");
});

test("an I can't said on the way to a tool isn't heard, unless it's all he says", async () => {
  assert.equal((await run([[{ text: "I can't close doors. Let me check my notes." }, { tool: "Grep" }, { text: "I can't close it." }], [{ text: "Closed." }]])).heard, "Closed.");
  assert.equal((await run([[{ text: "I can't close doors directly." }, { tool: "ToolSearch" }, { text: "Closed." }]])).heard, "Closed.");
  assert.equal((await run([[{ text: "I can't see it." }, { tool: "ToolSearch" }]])).heard, "I can't see it.");
});

test("a second look that failed is still marked in his log, with the time it was heard", async () => {
  const { answer } = await run([[{ text: "I can't do that." }], [{ fails: "The API replied 529: busy" }]]);
  assert.equal(answer.stats?.lookedFirst, true);
  assert.ok(answer.totalMs >= 1000);
  assert.equal(answer.firstWordsMs, answer.totalMs);
});
