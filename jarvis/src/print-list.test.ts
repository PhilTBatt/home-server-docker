import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { buildWordIn } from "./build-list.js";
import { hubNoYesTools, hubReadTools, isHubAction } from "./hub-tools.js";
import { changingTools } from "./journal.js";
import { listWordIn } from "./lists.js";
import { ownTools, wayOfId } from "./phrase-ways.js";
import { phrases } from "./phrases.js";
import { onPrintWord, printAllMadeSay, printDoes, printEmptySay, printFailedSay, printFullSay, printGuestSay, printHubOffNote, printListNames, printListSaid, printLongSay, printNotFoundSay, printWordIn, printWordsMost, readPrintHeld } from "./print-list.js";
import { designReadTools, modelsReadTools, printListNoYesTools, printListReadTools } from "./print-list-tools.js";
import { bringsOthersWords } from "./look-up-tool.js";

const signal = new AbortController().signal;
const item = (id: string, text: string, done: string | null = null) => ({ id, text, at: "2026-12-14T09:00:00.000Z", note: null, done, model: null });
const held = { most: { items: 100, text: 80, note: 200, title: 80 }, items: [item("0000000a", "A hook for the hallway"), item("0000000b", "Cable clips"), item("0000000c", "Phone stand", "2026-12-15T09:00:00.000Z"), item("0000000d", "Cable tidy")] };

test("his own words for adding, reading, ticking and taking off, alone or at the end of something, by any of the list's names", () => {
  assert.deepEqual(printWordIn("Hey Jarvis, add a hook for the hallway to the print list."), { kind: "add", words: "a hook for the hallway" });
  assert.deepEqual(printWordIn("That was good. Put a Raspberry Pi case on my print list please."), { kind: "add", words: "a Raspberry Pi case" }, "as he said it, capitals kept");
  assert.deepEqual(printWordIn("pop a vase onto the 3D print list"), { kind: "add", words: "a vase" });
  assert.deepEqual(printWordIn("add a nut and bolt to the to-print list"), { kind: "add", words: "a nut and bolt" }, "and never splits one thing in two");
  for (const name of printListNames) assert.deepEqual(printWordIn(`add a vase to the ${name} list`), { kind: "add", words: "a vase" }, name);
  for (const words of ["what's on the print list?", "What is on my print list", "read me the print list", "read out the printing list", "what's left on the print list?", "what have I got on the print list"]) assert.deepEqual(printWordIn(words), { kind: "read" }, words);
  for (const words of ["tick the hook off the print list", "cross the hook off my print list", "tick off the hook on the print list", "tick off the hook from the print list", "cross off the hook from my print list", "mark the hook as printed on the print list", "mark the hook made on the print list"]) assert.deepEqual(printWordIn(words), { kind: "tick", words: "hook" }, words);
  for (const words of ["take the hook off the print list", "remove the hook from the print list", "delete the hook from my print list"]) assert.deepEqual(printWordIn(words), { kind: "remove", words: "hook" }, words);
  for (const not of ["add milk to the shopping list", "add milk to the list", "add a light for the desk to the build list", "add to the print list", "add it to the print list", "Add that to the print list.", "take it off the print list", "tick everything off the print list", "print the list", "what's printing", "clear the print list", "add a hook to the print list and tell me the time", "what's on the shopping list?"]) assert.equal(printWordIn(not), null, not);
});

test("the lists' own words never take the print list, with or without it wired, and the shopping list and the build list are as they were", () => {
  for (const name of printListNames) {
    for (const words of [`add a hook to the ${name} list`, `what's on the ${name} list`, `take the hook off the ${name} list`, `clear the ${name} list`]) assert.equal(listWordIn(words), null, words);
  }
  assert.deepEqual(listWordIn("add milk to the shopping list"), { kind: "add", list: "shopping", items: ["milk"] });
  assert.deepEqual(listWordIn("add printer paper to the shopping list"), { kind: "add", list: "shopping", items: ["printer paper"] });
  assert.deepEqual(listWordIn("put paint on the diy list"), { kind: "add", list: "diy", items: ["paint"] });
  assert.deepEqual(listWordIn("what's on my list?"), { kind: "read", list: "shopping" });
  assert.deepEqual(buildWordIn("add a light for the desk to the build list"), { kind: "add", words: "a light for the desk" });
  assert.equal(buildWordIn("add a hook to the print list"), null);
  assert.equal(printWordIn("add printer paper to the shopping list"), null);
});

test("the hub's list is read strictly and said as what's still to make: the first six, then how many more", () => {
  assert.deepEqual(readPrintHeld(held), [{ id: "0000000a", text: "A hook for the hallway", done: false }, { id: "0000000b", text: "Cable clips", done: false }, { id: "0000000c", text: "Phone stand", done: true }, { id: "0000000d", text: "Cable tidy", done: false }]);
  assert.equal(readPrintHeld({ items: [], guest: true }), "guest");
  for (const bad of [{}, { items: "x" }, { items: [{ id: "nope", text: "x", done: null }] }, { items: [{ id: "0000000a", text: 5, done: null }] }, { items: [{ id: "0000000a", text: "x", done: true }] }, { items: [null] }]) assert.equal(readPrintHeld(bad), null, JSON.stringify(bad));
  assert.deepEqual(readPrintHeld({ items: [item("0000000a", "a\u202e hook\nfor\u200b you")] }), [{ id: "0000000a", text: "a hook for you", done: false }]);
  const read = readPrintHeld(held);
  assert.ok(Array.isArray(read));
  assert.equal(printListSaid(read), "On the print list: A hook for the hallway, Cable clips and Cable tidy.");
  assert.equal(printListSaid([]), printEmptySay);
  assert.equal(printListSaid([{ id: "0000000c", text: "Phone stand", done: true }]), printAllMadeSay);
  assert.equal(printListSaid(Array.from({ length: 9 }, (_one, at) => ({ id: `0000000${at}`, text: `thing ${at}`, done: false }))), "On the print list: thing 0, thing 1, thing 2, thing 3, thing 4, thing 5, and 3 more.");
});

type Reply = { status: number; body: unknown };

async function withHub(replies: Record<string, Reply>, use: (url: string, calls: string[]) => Promise<void>): Promise<void> {
  const calls: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (part) => (body += part));
    request.on("end", () => {
      calls.push(`${request.method} ${request.url} ${request.headers.authorization} ${body}`.trim());
      const reply = replies[`${request.method} ${request.url}`] ?? { status: 500, body: { error: "not expected" } };
      response.writeHead(reply.status, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    server.close();
  }
}

test("each word goes to the hub with his own token and says what happened, in a line or two", async () => {
  await withHub({ "POST /print-list": { status: 201, body: { item: item("0000000e", "a vase"), items: 5, again: false } }, "GET /print-list": { status: 200, body: held }, "POST /print-list/0000000a/done": { status: 200, body: { item: item("0000000a", "A hook for the hallway", "2026-12-16T09:00:00.000Z") } }, "DELETE /print-list/0000000c": { status: 200, body: { removed: true } } }, async (url, calls) => {
    assert.deepEqual(await onPrintWord("his-token", { kind: "add", words: "a vase" }, signal, url), { say: "On the print list: a vase.", note: "added 1" });
    assert.deepEqual(calls, ['POST /print-list Bearer his-token {"text":"a vase"}']);
    assert.equal((await onPrintWord("his-token", { kind: "read" }, signal, url)).say, "On the print list: A hook for the hallway, Cable clips and Cable tidy.");
    assert.equal((await onPrintWord("his-token", { kind: "tick", words: "hook for the hallway" }, signal, url)).say, "Ticked as made: A hook for the hallway.");
    assert.equal(calls.at(-1), 'POST /print-list/0000000a/done Bearer his-token {"done":true}');
    assert.equal((await onPrintWord("his-token", { kind: "remove", words: "phone stand" }, signal, url)).say, "Off the print list: Phone stand.");
    assert.equal(calls.at(-1), "DELETE /print-list/0000000c Bearer his-token");
    const before = calls.length;
    assert.equal((await onPrintWord("his-token", { kind: "tick", words: "cable" }, signal, url)).say, "More than one thing on the print list matches that. Say a little more of it.");
    assert.equal((await onPrintWord("his-token", { kind: "tick", words: "phone stand" }, signal, url)).say, printNotFoundSay, "one already made isn't ticked again");
    assert.equal((await onPrintWord("his-token", { kind: "remove", words: "a shelf" }, signal, url)).say, printNotFoundSay);
    assert.equal(calls.length, before + 3, "each of those only read the list");
    assert.equal((await onPrintWord("his-token", { kind: "add", words: "x".repeat(printWordsMost + 1) }, signal, url)).say, printLongSay);
    assert.equal(calls.length, before + 3);
  });
});

test("already on it, full, guest mode, a locked or odd hub, a silent hub and no token are each said plainly", async () => {
  const guest = { status: 409, body: { error: "The hub's in guest mode, so the print list isn't changed until that's off" } };
  await withHub({ "POST /print-list": { status: 200, body: { item: item("0000000a", "a vase"), items: 1, again: true } } }, async (url) => assert.equal((await onPrintWord("t", { kind: "add", words: "a vase" }, signal, url)).say, "That's on the print list already."));
  await withHub({ "POST /print-list": { status: 409, body: { error: "The print list is full: it holds 100 things, so remove some first" } } }, async (url) => assert.equal((await onPrintWord("t", { kind: "add", words: "a vase" }, signal, url)).say, printFullSay));
  await withHub({ "POST /print-list": guest, "GET /print-list": { status: 200, body: { ...held, items: [], guest: true } } }, async (url) => {
    assert.deepEqual(await onPrintWord("t", { kind: "add", words: "a vase" }, signal, url), { say: printGuestSay });
    for (const word of [{ kind: "read" }, { kind: "tick", words: "hook" }, { kind: "remove", words: "hook" }] as const) assert.deepEqual(await onPrintWord("t", word, signal, url), { say: printGuestSay }, word.kind);
  });
  await withHub({ "GET /print-list": { status: 423, body: { error: "The hub's locked down, so the print list isn't read or changed until that's undone" } } }, async (url) => assert.deepEqual(await onPrintWord("t", { kind: "read" }, signal, url), { say: failed(printFailedSay, hubErrorWhy), note: "the hub said: The hub's locked down, so the print list isn't read or changed until that's undone" }));
  await withHub({ "GET /print-list": { status: 200, body: { lists: [] } } }, async (url) => assert.equal((await onPrintWord("t", { kind: "read" }, signal, url)).say, failed(printFailedSay, hubOddWhy)));
  await withHub({ "GET /print-list": { status: 200, body: held }, "POST /print-list/0000000b/done": guest }, async (url) => assert.deepEqual(await onPrintWord("t", { kind: "tick", words: "cable clips" }, signal, url), { say: printGuestSay }));
  assert.equal((await onPrintWord("t", { kind: "read" }, signal, "http://127.0.0.1:9")).say, failed(printFailedSay, hubSilentWhy));
  assert.deepEqual(await onPrintWord(null, { kind: "read" }, signal), { say: failed(printFailedSay, hubToolsOffWhy), note: printHubOffNote });
});

test("the phone is told what each would do, the phrases are listed with their ways, and Claude's two tools are a read and an add that needs no yes", () => {
  assert.deepEqual([printDoes({ kind: "add", words: "a vase" }), printDoes({ kind: "read" }), printDoes({ kind: "tick", words: "vase" }), printDoes({ kind: "remove", words: "vase" })], ['put "a vase" on the print list', "read your print list", "tick that as made on the print list", "take that off the print list"]);
  const mine = phrases.filter((one) => one.matcher === "printWordIn");
  assert.deepEqual(mine.map((one) => [one.id, one.kind, wayOfId(one.id)]), [["print-add", "add", "does"], ["print-read", "read", "does"], ["print-tick", "tick", "does"], ["print-remove", "remove", "does"]]);
  for (const one of mine) for (const said of one.says) assert.equal(printWordIn(said)?.kind, one.kind, said);
  assert.deepEqual([ownTools["print-add"], ownTools["print-read"]], ["add_to_print_list", "get_print_list"]);
  assert.deepEqual([printListReadTools, printListNoYesTools], [["get_print_list"], ["add_to_print_list"]]);
  assert.ok(hubReadTools.includes("get_print_list") && hubNoYesTools.includes("add_to_print_list"));
  for (const tool of [...modelsReadTools, "get_print_list", ...designReadTools]) assert.equal(bringsOthersWords(tool), true, `${tool} hands over titles or authors from a model site, so it counts as reading words from outside`);
  assert.ok(!isHubAction("add_to_print_list") && changingTools.includes("add_to_print_list"), "it's in the journal's list of changes, like adding to any list");
});
