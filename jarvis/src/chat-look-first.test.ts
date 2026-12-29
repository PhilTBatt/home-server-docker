import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { AnswerListener } from "./agent.js";
import type { CantDo } from "./cant-do.js";
import { type ChatDeps, runChat } from "./chat.js";
import { lookFirstQuestion, lookingFirstNote } from "./look-first.js";

async function* linesOf(...lines: string[]): AsyncGenerator<string> {
  for (const line of lines) yield line;
}

async function chat(line: string, replies: string[], more: Partial<ChatDeps> = {}) {
  const asked: string[] = [];
  const kept: CantDo[] = [];
  let output = "";
  await runChat({
    lines: linesOf(line),
    session: {
      ask(question: string, listener: AnswerListener = {}) {
        const text = replies[asked.length] ?? "Nothing more.";
        asked.push(question);
        listener.text?.(text);
        return Promise.resolve({ text, firstWordsMs: 1, totalMs: 2 });
      },
      readyMs: () => null,
      costUsd: () => 0,
      stoppedReason: () => null,
      close() {},
    },
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 1000,
    cantDo: { add: async (entry) => void kept.push(entry), all: async () => kept, clear: async () => {} },
    ...more,
  });
  return { asked, kept, output };
}

test("with his hub tools on, an I can't is looked into before it's shown or kept on the can't-do list", async () => {
  const { asked, kept, output } = await chat("Close the garage", ["I can't close doors.", "The garage is closed."], { lookFirst: true });
  assert.deepEqual(asked, ["Close the garage", lookFirstQuestion("")]);
  assert.match(output, /The garage is closed\./);
  assert.ok(output.includes(lookingFirstNote));
  assert.doesNotMatch(output, /I can't close doors/);
  assert.deepEqual(kept, []);
});

test("one that's still true after looking goes on the can't-do list as he said it then", async () => {
  const { kept } = await chat("Close the loft", ["I can't.", "I can't close the loft, sir."], { lookFirst: true });
  assert.deepEqual(kept.map((entry) => [entry.kind, entry.asked, entry.said]), [["cant", "Close the loft", "I can't close the loft, sir."]]);
});

test("without hub tools, or for a question his own code made up, nothing more is asked", async () => {
  assert.equal((await chat("Close the garage", ["I can't close doors."])).asked.length, 1);
  assert.equal((await chat("How could you improve?", ["You asked for the garage and I can't close doors."], { lookFirst: true })).asked.length, 1);
});

test("jarvis.ts turns it on with the hub's tools and never for a guest", () => {
  assert.match(readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8"), /lookFirst: !guest && hubOn,/);
});
