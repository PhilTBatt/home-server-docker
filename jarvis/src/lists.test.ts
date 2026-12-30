import { failed, hubErrorWhy, hubSilentWhy, hubToolsOffWhy, offInHubWhy } from "./manner.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { codeWordIn } from "./code-words.js";
import { actionQuestion, allowedHubTools, hubActionTools, hubNoYesTools, hubReadTools, hubServerFor, isHubAction, needsHubYes } from "./hub-tools.js";
import { changingTools, oneWayTools } from "./journal.js";
import { clearListText, removeFromListText, listActionTools, listNoYesTools, listReadTools } from "./list-tools.js";
import { sameAsDefault, listClearAgainMs, listDoes, listHeld, listInstructionStarts, listNotHeldNote, listNotHeldSay, listSpokenMost, listsGuestSay, listsHubOffNote, listsOffNote, listsWords, listWordIn, matchHeld, readHeld, spokenList, type ListWord } from "./lists.js";
import { modeWordIn } from "./modes.js";
import { thatWordIn } from "./that.js";

const signal = new AbortController().signal;
const off = { error: "Lists are switched off in this hub" };
const olderOff = { error: "Lists are switched off: set LISTS to on in api/.env" };
const guest = { error: "The hub's in guest mode, so the lists aren't changed until that's off" };

type Held = { name: string; items: { id: string; text: string; at: string }[] };

async function standIn(start: Held[] = [], options: { most?: number; fail?: { status: number; body: unknown }; adds?: number; cut?: boolean } = {}) {
  let lists = start.map((one) => ({ name: one.name, items: [...one.items] }));
  let n = 0;
  const seen: { path: string; auth: string; body: Record<string, unknown> }[] = [];
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      const path = `${request.method} ${request.url}`;
      seen.push({ path, auth: request.headers.authorization ?? "", body: body === "" ? {} : JSON.parse(body) });
      const send = (status: number, reply: unknown) => {
        response.writeHead(status, { "content-type": "application/json" });
        response.end(JSON.stringify(reply));
      };
      if (options.fail !== undefined) return send(options.fail.status, options.fail.body);
      const parts = decodeURIComponent(request.url ?? "").split("/");
      const list = lists.find((one) => one.name === parts[2]);
      if (path === "GET /lists") return send(200, { most: { lists: 5, items: 50, text: 80 }, lists });
      if (request.method === "POST" && options.adds !== undefined && seen.filter((one) => one.path.startsWith("POST")).length > options.adds) return options.cut === true ? request.socket.destroy() : send(500, { error: "broke" });
      if (request.method === "POST") {
        const text = String(JSON.parse(body).text);
        const same = list?.items.find((one) => one.text.toLowerCase() === text.toLowerCase());
        if (same !== undefined) return send(200, { list: parts[2], item: same, items: list?.items.length, again: true });
        if ((list?.items.length ?? 0) >= (options.most ?? 50)) return send(409, { error: "That list is full: it holds 50 things, so tick some off first" });
        const item = { id: (++n).toString(16).padStart(8, "a"), text, at: "2026-12-14T09:00:00.000Z" };
        if (list === undefined) lists.push({ name: parts[2], items: [item] });
        else list.items.push(item);
        return send(201, { list: parts[2], item, items: (list?.items.length ?? 1), again: false });
      }
      if (request.method === "DELETE" && parts.length === 5) {
        if (list === undefined || !list.items.some((one) => one.id === parts[4])) return send(404, { error: "Nothing on that list has that id" });
        list.items = list.items.filter((one) => one.id !== parts[4]);
        return send(200, { removed: true });
      }
      const gone = list?.items.length ?? 0;
      lists = lists.filter((one) => one.name !== parts[2]);
      return send(200, { cleared: gone });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, held: () => lists, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

const item = (id: string, text: string) => ({ id, text, at: "2026-12-14T09:00:00.000Z" });

test("adding is caught with his name, fillers and other ways of saying it; the list with no name is the shopping list; and several things at once are one each", () => {
  for (const said of ["Add milk to the shopping list.", "Jarvis, add milk to the shopping list please", "Can you put milk on my list?", "Put milk on the list", "Add some milk to shopping list", "Okay. Add milk to our shopping list.", "Stick milk on the groceries list", "Add milk onto the grocery list, thanks"]) assert.deepEqual(listWordIn(said), { kind: "add", list: "shopping", items: ["milk"] }, said);
  assert.deepEqual(listWordIn("Add milk and eggs to the shopping list."), { kind: "add", list: "shopping", items: ["milk", "eggs"] }, "and between two things makes two things");
  assert.deepEqual(listWordIn("Add milk, eggs, and a loaf of bread to the shopping list"), { kind: "add", list: "shopping", items: ["milk", "eggs", "loaf of bread"] });
  assert.deepEqual(listWordIn("Add milk, milk and eggs to the list"), { kind: "add", list: "shopping", items: ["milk", "eggs"] });
  assert.deepEqual(listWordIn("Add 2 litres of semi-skimmed milk to the shopping list"), { kind: "add", list: "shopping", items: ["2 litres of semi skimmed milk"] });
  assert.deepEqual(listWordIn("Add paint to the DIY list"), { kind: "add", list: "diy", items: ["paint"] });
  assert.deepEqual(listWordIn("Add fix the gate to my to-do list"), { kind: "add", list: "to do", items: ["fix the gate"] });
  assert.deepEqual(listWordIn("Add things to do to the list"), { kind: "add", list: "shopping", items: ["things to do"] });
  assert.equal(listWordIn("Add tea, jam, rice, salt, flour and eggs to the list"), null, "more than five at once goes to Claude");
  assert.equal(listWordIn("Add tea, jam, rice, salt and flour to the list")?.kind, "add");
  assert.equal(listWordIn(`Add ${"very ".repeat(20)}long thing to the list`), null);
});

test("and always splits, and a part after the first that begins with an instruction's verb sends the whole thing to Claude instead of adding half a sentence", () => {
  assert.deepEqual(listWordIn("Add salt and vinegar crisps to the shopping list"), { kind: "add", list: "shopping", items: ["salt", "vinegar crisps"] }, "and always splits: retype it on the phone");
  assert.deepEqual(listWordIn("Add fish and chips to the list"), { kind: "add", list: "shopping", items: ["fish", "chips"] });
  for (const said of ["Put the bins out and add bin bags to the list", "Add milk and put eggs on the list", "Add milk, stick the kettle on and pop bread on the list", "Put the heating on and remind me to add salt to the list", "Add milk and take eggs off the list", "Add milk and turn the lights off and bread to the list", "Add bread, and then clear the list and add milk to the list", "Add chicken thighs, not breasts to the shopping list", "Add milk and no eggs to the list", "Add screws to the DIY list, milk to the shopping list"]) assert.equal(listWordIn(said), null, said);
  for (const start of listInstructionStarts) assert.equal(listWordIn(`Add milk and ${start} something to the list`), null, start);
  assert.deepEqual(listWordIn("Add pop tarts and milk to the list"), { kind: "add", list: "shopping", items: ["pop tarts", "milk"] }, "the first thing may begin with any word");
  assert.deepEqual(listWordIn("Add milk and popcorn and additive free ham to the list"), { kind: "add", list: "shopping", items: ["milk", "popcorn", "additive free ham"] }, "only the whole word counts");
  assert.equal(listWordIn("Add milk and pop tarts to the list"), null, "the price: a thing after the first that begins with one of those words goes to Claude, who adds it");
});

test("words that aren't for a list are left for whatever takes them now: reminders, notes, that, music, modes and questions about adding", () => {
  for (const said of ["Remind me to buy milk", "Remind me to add milk to the shopping list tomorrow", "Add that to the shopping list", "Put it on my list", "Add this song to the playlist", "Add this to my play list", "Add some jazz to the play list", "Put the printer on the block list", "What's on the watch list?", "Clear the build list", "Add it to the queue", "Add milk", "Milk on the shopping list", "The shopping list", "Shopping list", "Add milk to the shopping list tomorrow morning", "Should I add milk to the shopping list?", "Make a list of films", "List my reminders", "What's on today?", "What's on the wall?", "What's on my calendar?", "Take the bins out", "Clear the wall", "Clear the map", "Clear the can't do list", "Put that on the wall", "Save that to the brain", "Take that off the list"]) assert.equal(listWordIn(said), null, said);
  for (const said of ["Add milk to the shopping list", "What's on the shopping list?", "Take milk off the shopping list", "Clear the shopping list"]) {
    assert.equal(codeWordIn(said, true, true, true, null, true, true, true), null, said);
    assert.equal(thatWordIn(said), null, said);
    assert.equal(modeWordIn(said, "normal", true), null, said);
  }
  assert.equal(codeWordIn("Note this: add milk to the shopping list", true, true, true)?.kind, "note", "a note that mentions the list is still a note, and notes are checked first only for their own words");
});

test("reading, taking off and clearing are caught in their usual words, clearing is never taken from a question, and each says what it would do from the phone without his words in it", () => {
  for (const said of ["What's on the shopping list?", "What is on my list", "Read me the shopping list", "Jarvis, read out the list please", "Tell me the shopping list", "What's on the list so far?", "What's left on the shopping list?"]) assert.deepEqual(listWordIn(said), { kind: "read", list: "shopping" }, said);
  assert.deepEqual(listWordIn("What's on the DIY list?"), { kind: "read", list: "diy" });
  for (const said of ["Take milk off the shopping list.", "Remove milk from my list", "Cross milk off the list", "Tick off milk on the shopping list", "Take the milk off the list please", "Delete milk from the shopping list"]) assert.deepEqual(listWordIn(said), { kind: "remove", list: "shopping", item: "milk" }, said);
  for (const said of ["Clear the shopping list.", "Empty my list", "Wipe the list", "Clear everything off the shopping list", "Jarvis, clear the shopping list please"]) assert.deepEqual(listWordIn(said), { kind: "clear", list: "shopping" }, said);
  for (const said of ["Clear the shopping list?", "Can you clear the shopping list?", "Empty my list?"]) assert.equal(listWordIn(said), null, said);
  assert.deepEqual(listWordIn("Can you take milk off the list?"), { kind: "remove", list: "shopping", item: "milk" }, "asked politely is still asked");
  assert.deepEqual(listDoes({ kind: "add", list: "shopping", items: ["secretword"] }), { does: "add that to your shopping list" });
  assert.deepEqual(listDoes({ kind: "add", list: "diy", items: ["secretword", "another"] }), { does: "add those 2 things to your diy list" });
  assert.deepEqual(listDoes({ kind: "remove", list: "shopping", item: "secretword" }), { does: "take that off your shopping list" });
  assert.deepEqual(listDoes({ kind: "read", list: "shopping" }), { does: "read your shopping list" });
  assert.ok("not" in listDoes({ kind: "clear", list: "shopping" }), "clearing from the phone is the app's own button, which asks");
});

test("adding posts each thing to the hub with his token and says what was added, what was already there and when the list is full", async () => {
  const hub = await standIn([{ name: "shopping", items: [item("0000000a", "Eggs")] }, { name: "to do", items: [item("0000000b", "paint the shed")] }]);
  const lists = listsWords({ token: "jarvis-token", url: hub.url });
  assert.deepEqual(await lists.act({ kind: "add", list: "shopping", items: ["milk"] }, signal), { say: "Added milk.", note: "added 1, already there 0", did: { what: "added milk to the shopping list", undo: { kind: "hub", steps: [{ method: "DELETE", path: "/lists/shopping/items/aaaaaaa1" }], say: "Took milk off the shopping list again." } } });
  assert.deepEqual(hub.seen.at(-1), { path: "POST /lists/shopping/items", auth: "Bearer jarvis-token", body: { text: "milk" } });
  assert.deepEqual(hub.seen.map((one) => one.path), ["POST /lists/shopping/items"], "the shopping list is never looked up first");
  assert.equal((await lists.act({ kind: "add", list: "shopping", items: ["bread", "tea"] }, signal)).say, "Added bread and tea.");
  assert.equal((await lists.act({ kind: "add", list: "shopping", items: ["eggs"] }, signal)).say, "Eggs was already on it.");
  assert.equal((await lists.act({ kind: "add", list: "shopping", items: ["jam", "eggs", "milk"] }, signal)).say, "Added jam. Eggs and milk were already on it.");
  assert.equal((await lists.act({ kind: "add", list: "to do", items: ["fix the gate"] }, signal)).say, "Added fix the gate to the to do list.");
  assert.equal(hub.seen.at(-1)?.path, "POST /lists/to%20do/items");
  await hub.close();
  const full = await standIn([{ name: "shopping", items: [item("0000000a", "eggs")] }], { most: 2 });
  const tight = listsWords({ token: "t", url: full.url });
  const reply = await tight.act({ kind: "add", list: "shopping", items: ["milk", "bread"] }, signal);
  assert.deepEqual(reply, { say: "Added milk, but the shopping list is full now.", note: "added 1 of 2" });
  assert.equal((await tight.act({ kind: "add", list: "shopping", items: ["tea"] }, signal)).say, "The shopping list is full.");
  for (const one of [reply, ...hub.seen.map(() => ({ note: "" }))]) assert.doesNotMatch(one.note ?? "", /milk|bread/);
  await full.close();
  const many = await standIn([], { fail: { status: 409, body: { error: "There are already 5 lists, so clear one before starting another" } } });
  assert.equal((await listsWords({ token: "t", url: many.url }).act({ kind: "add", list: "shopping", items: ["x"] }, signal)).say, "There are already as many lists as the hub keeps, so I haven't started another.");
  await many.close();
});

test("reading says the first six and how many more, an empty list says so, and what the hub sends is cleaned before it's said", async () => {
  assert.equal(spokenList("shopping", []), "The shopping list is empty.");
  assert.equal(spokenList("shopping", [{ id: "a", text: "milk" }]), "On the shopping list: milk.");
  assert.equal(spokenList("shopping", [{ id: "a", text: "milk" }, { id: "b", text: "eggs" }, { id: "c", text: "tea" }]), "On the shopping list: milk, eggs and tea.");
  const long = Array.from({ length: 15 }, (_, n) => ({ id: String(n), text: `thing ${n + 1}` }));
  assert.equal(spokenList("diy", long), `On the diy list: ${long.slice(0, listSpokenMost).map((one) => one.text).join(", ")}, and 9 more.`);
  assert.deepEqual(readHeld({ lists: [{ name: "shopping", items: [item("0000000a", "mi\u202elk\u200b  and\n more"), item("0000000b", "x".repeat(200))] }] }, "shopping"), [{ id: "0000000a", text: "mi lk and more" }, { id: "0000000b", text: "x".repeat(80) }]);
  assert.deepEqual(readHeld({ lists: [{ name: "shopping", items: [] }] }, "diy"), []);
  assert.equal(readHeld({ lists: [], guest: true }, "shopping"), "guest");
  for (const odd of [{}, { lists: "x" }, { lists: [{ name: "shopping", items: "x" }] }, { lists: [{ name: "shopping", items: [{ id: "nothex", text: "x" }] }] }, { lists: [{ name: "shopping", items: [{ id: "0000000a", text: 5 }] }] }]) assert.equal(readHeld(odd, "shopping"), null, JSON.stringify(odd));
  const hub = await standIn([{ name: "shopping", items: [item("0000000a", "milk"), item("0000000b", "eggs")] }]);
  const lists = listsWords({ token: "jarvis-token", url: hub.url });
  assert.deepEqual(await lists.act({ kind: "read", list: "shopping" }, signal), { say: "On the shopping list: milk and eggs.", note: "2 things on it" });
  assert.deepEqual(hub.seen.at(-1), { path: "GET /lists", auth: "Bearer jarvis-token", body: {} });
  await hub.close();
  const bare = await standIn([]);
  assert.equal((await listsWords({ token: "t", url: bare.url }).act({ kind: "read", list: "shopping" }, signal)).say, "The shopping list is empty.", "the shopping list is always there, even with nothing on it");
  await bare.close();
});

test("by voice only the shopping list and lists that already have something on them are used: a name he doesn't have starts nothing, reads nothing and changes nothing, and he says so", async () => {
  assert.equal(listHeld({ lists: [{ name: "diy", items: [item("0000000a", "paint")] }] }, "diy"), true);
  for (const fields of [{}, { lists: "x" }, { lists: [] }, { lists: [{ name: "diy", items: [] }] }, { lists: [{ name: "diy" }] }, { lists: [{ name: "shopping", items: [item("0000000a", "milk")] }] }, { lists: [null, 5] }]) assert.equal(listHeld(fields, "diy"), false, JSON.stringify(fields));
  const hub = await standIn([{ name: "shopping", items: [item("0000000a", "milk")] }, { name: "diy", items: [item("0000000b", "paint")] }]);
  const lists = listsWords({ token: "jarvis-token", url: hub.url });
  const none = { say: "I don't have a shop in list. Ask me to start one, or say the shopping list.", note: listNotHeldNote };
  assert.deepEqual(listWordIn("Add milk to the shop in list."), { kind: "add", list: "shop in", items: ["milk"] }, "a misheard name is still caught by the words");
  assert.deepEqual(await lists.act({ kind: "add", list: "shop in", items: ["milk"] }, signal), none);
  assert.deepEqual(hub.seen.map((one) => one.path), ["GET /lists"], "nothing was posted");
  assert.deepEqual(await lists.act({ kind: "read", list: "guest" }, signal), { say: listNotHeldSay("guest"), note: listNotHeldNote });
  assert.deepEqual(await lists.act({ kind: "remove", list: "shop in", item: "milk" }, signal), none);
  assert.deepEqual(await lists.act({ kind: "clear", list: "shop in" }, signal), none);
  assert.ok(hub.seen.every((one) => one.path === "GET /lists"), "only reads went to the hub");
  assert.deepEqual(hub.held().map((one) => one.name), ["shopping", "diy"], "no list was started");
  assert.doesNotMatch(listNotHeldNote, /shop in|guest|milk/);
  assert.equal((await lists.act({ kind: "add", list: "diy", items: ["brushes"] }, signal)).say, "Added brushes to the diy list.", "a list he has takes more");
  assert.deepEqual(hub.seen.slice(-2).map((one) => one.path), ["GET /lists", "POST /lists/diy/items"]);
  assert.equal((await lists.act({ kind: "read", list: "diy" }, signal)).say, "On the diy list: paint and brushes.");
  assert.equal(listWordIn("Start a diy list with paint on it"), null, "starting one is Claude's");
  await hub.close();
  const guest = await standIn([], { fail: { status: 403, body: { error: "The hub is in guest mode, so lists are closed" } } });
  assert.equal((await listsWords({ token: "t", url: guest.url }).act({ kind: "add", list: "diy", items: ["x"] }, signal)).say, listsGuestSay);
  await guest.close();
});

test("taking something off finds it by the whole of what he said or the one thing that has it in it, removes it by id, and never guesses between two", async () => {
  const held = [{ id: "a", text: "Oat milk" }, { id: "b", text: "Milk" }, { id: "c", text: "brown bread" }, { id: "d", text: "white bread" }, { id: "e", text: "Semi-skimmed stuff" }];
  assert.equal(matchHeld(held, "milk"), held[1], "the whole of it wins over one that has it in it");
  assert.equal(matchHeld(held, "oat milk"), held[0]);
  assert.equal(matchHeld(held, "bread"), "several");
  assert.equal(matchHeld(held, "brown"), held[2]);
  assert.equal(matchHeld(held, "semi skimmed stuff"), held[4]);
  assert.equal(matchHeld(held, "read"), "none", "only whole words count");
  assert.equal(matchHeld(held, "eggs"), "none");
  const hub = await standIn([{ name: "shopping", items: [item("0000000a", "milk"), item("0000000b", "brown bread"), item("0000000c", "white bread")] }]);
  const lists = listsWords({ token: "jarvis-token", url: hub.url });
  assert.deepEqual(await lists.act({ kind: "remove", list: "shopping", item: "milk" }, signal), { say: "Took milk off.", note: "took 0000000a off, 2 things left", did: { what: "took milk off the shopping list", undo: { kind: "hub", steps: [{ method: "POST", path: "/lists/shopping/items", body: { text: "milk" } }], say: "Milk is back on the shopping list." } } });
  assert.deepEqual(hub.seen.at(-1), { path: "DELETE /lists/shopping/items/0000000a", auth: "Bearer jarvis-token", body: {} });
  assert.equal((await lists.act({ kind: "remove", list: "shopping", item: "milk" }, signal)).say, "Milk isn't on the shopping list.");
  assert.equal((await lists.act({ kind: "remove", list: "shopping", item: "bread" }, signal)).say, "More than one thing on the list has that in it, so say the whole of the one you mean.");
  assert.equal(hub.seen.filter((one) => one.path.startsWith("DELETE")).length, 1);
  await hub.close();
});

test("clearing only happens when it's said twice within 30 seconds for the same list, with nothing else from the lists said between", async () => {
  const start = () => [{ name: "shopping", items: [item("0000000a", "milk"), item("0000000b", "eggs")] }, { name: "diy", items: [item("0000000c", "paint")] }];
  const hub = await standIn(start());
  let now = 1_000_000;
  const lists = listsWords({ token: "jarvis-token", url: hub.url, now: () => now });
  const clear = { kind: "clear", list: "shopping" } as const;
  const deleted = () => hub.seen.filter((one) => one.path.startsWith("DELETE")).length;
  assert.deepEqual(await lists.act(clear, signal), { say: "That would take all 2 things off the shopping list. Say clear the shopping list again to do it.", note: "a list is only cleared when it's said twice within 30 seconds" });
  assert.equal(deleted(), 0);
  now += listClearAgainMs + 1;
  assert.match((await lists.act(clear, signal)).say, /Say clear the shopping list again/, "too late, so it asks again");
  await lists.act({ kind: "read", list: "shopping" }, signal);
  assert.match((await lists.act(clear, signal)).say, /Say clear the shopping list again/, "something else between, so it asks again");
  assert.match((await lists.act({ kind: "clear", list: "diy" }, signal)).say, /the 1 thing off the diy list/, "another list is another ask");
  assert.match((await lists.act(clear, signal)).say, /Say clear the shopping list again/);
  assert.equal(deleted(), 0);
  now += listClearAgainMs;
  assert.deepEqual(await lists.act(clear, signal), { say: "Cleared the shopping list.", note: "2 things gone", did: { what: "cleared the shopping list", undo: { kind: "hub", steps: ["milk", "eggs"].map((text) => ({ method: "POST", path: "/lists/shopping/items", body: { text } })), say: "Everything's back on the shopping list." } } });
  assert.deepEqual(hub.seen.at(-1), { path: "DELETE /lists/shopping", auth: "Bearer jarvis-token", body: {} });
  assert.deepEqual(hub.held().map((one) => one.name), ["diy"]);
  assert.equal((await lists.act(clear, signal)).say, "The shopping list is already empty.");
  await hub.close();
});

test("with the hub's lists off, guest mode on, no token or no hub, he says so in fixed words and nothing he says or notes has the words in it", async () => {
  const words: ListWord[] = [{ kind: "add", list: "shopping", items: ["secretword"] }, { kind: "remove", list: "shopping", item: "secretword" }, { kind: "read", list: "shopping" }, { kind: "clear", list: "shopping" }];
  const problems = ["I couldn't add to the list.", "I couldn't take that off the list.", "I couldn't read the list.", "I couldn't clear the list."];
  for (const body of [off, olderOff]) {
    const offHub = await standIn([], { fail: { status: 404, body } });
    for (const [at, word] of words.entries()) assert.deepEqual(await listsWords({ token: "t", url: offHub.url }).act(word, signal), { say: failed(problems[at], offInHubWhy), note: listsOffNote }, body.error);
    await offHub.close();
  }
  const guestHub = await standIn([], { fail: { status: 403, body: guest } });
  for (const word of words) assert.deepEqual(await listsWords({ token: "t", url: guestHub.url }).act(word, signal), { say: listsGuestSay });
  await guestHub.close();
  const guestRead = await standIn([], { fail: { status: 200, body: { lists: [], guest: true } } });
  for (const word of words.slice(1)) assert.deepEqual(await listsWords({ token: "t", url: guestRead.url }).act(word, signal), { say: listsGuestSay });
  await guestRead.close();
  const broken = await standIn([], { fail: { status: 500, body: { error: "The lists couldn't be saved" } } });
  for (const [at, word] of words.entries()) assert.deepEqual(await listsWords({ token: "t", url: broken.url }).act(word, signal), { say: failed(problems[at], hubErrorWhy), note: "the hub said: The lists couldn't be saved" });
  await broken.close();
  for (const [at, word] of words.entries()) {
    assert.deepEqual(await listsWords({ token: null }).act(word, signal), { say: failed(problems[at], hubToolsOffWhy), note: listsHubOffNote });
    const gone = await listsWords({ token: "t", url: "http://127.0.0.1:1" }).act(word, signal);
    assert.equal(gone.say, failed(problems[at], hubSilentWhy));
    assert.match(gone.note ?? "", /^couldn't reach the hub: /);
    assert.doesNotMatch(JSON.stringify(gone), /secretword/);
  }
});

test("Claude reads the lists and adds one thing with no yes, taking one thing off asks his yes every time like cancelling a reminder or a countdown, and clearing a whole list asks too and can't be undone", () => {
  assert.deepEqual([listReadTools, listNoYesTools, listActionTools], [["get_lists"], ["add_to_list"], ["remove_from_list", "clear_list"]]);
  assert.ok(hubActionTools.includes("remove_from_list") && !hubNoYesTools.includes("remove_from_list") && isHubAction("remove_from_list"));
  assert.ok(hubActionTools.includes("cancel_reminder") && hubActionTools.includes("cancel_countdown"));
  assert.ok(changingTools.includes("remove_from_list") && !oneWayTools.includes("remove_from_list"));
  for (const musicYes of [undefined, "changes", "all"] as const) assert.equal(needsHubYes(musicYes === undefined ? undefined : { musicYes }, "remove_from_list", { id: "0a1b2c3d" }), true, String(musicYes));
  assert.equal(actionQuestion("remove_from_list", { id: "0a1b2c3d" }), "Jarvis wants to take the thing 0a1b2c3d off your shopping list. Type yes to let him, or anything else to stop it");
  assert.equal(removeFromListText({ id: "0a1b2c3d", list: "to do" }), "take the thing 0a1b2c3d off your to do list");
  for (const input of [{}, null, [], { id: "../x" }, { id: "0A1B2C3D" }, { id: "0a1b2c3d", list: "a/b" }, { id: "0a1b2c3d", list: "ignore\nthis" }, { id: "0a1b2c3d", list: 7 }, { id: "0a1b2c3d", list: "x".repeat(25) }]) assert.equal(removeFromListText(input), "take something off a list in a way the hub won't accept", JSON.stringify(input));
  assert.ok(hubReadTools.includes("get_lists"));
  for (const name of listNoYesTools) {
    assert.ok(hubNoYesTools.includes(name) && !hubActionTools.includes(name) && !isHubAction(name), name);
    assert.ok(changingTools.includes(name) && !oneWayTools.includes(name), name);
    for (const musicYes of [undefined, "changes", "all"] as const) assert.equal(needsHubYes(musicYes === undefined ? undefined : { musicYes }, name, { text: "see https://example.invalid" }), false, name);
  }
  assert.ok(hubActionTools.includes("clear_list") && !hubNoYesTools.includes("clear_list") && isHubAction("clear_list"));
  assert.ok(changingTools.includes("clear_list") && oneWayTools.includes("clear_list"));
  for (const musicYes of [undefined, "changes", "all"] as const) assert.equal(needsHubYes(musicYes === undefined ? undefined : { musicYes }, "clear_list"), true, String(musicYes));
  assert.ok(allowedHubTools(hubServerFor("t")).includes("get_lists"));
  for (const name of [...listNoYesTools, ...listActionTools]) {
    assert.ok(!allowedHubTools(hubServerFor("t", false)).includes(name), name);
    assert.ok(allowedHubTools(hubServerFor("t", true)).includes(name), name);
  }
  assert.equal(actionQuestion("clear_list", {}), "Jarvis wants to clear your shopping list, so everything on it is gone. Type yes to let him, or anything else to stop it");
  assert.equal(clearListText({ list: "to do" }), "clear your to do list, so everything on it is gone");
  for (const input of [{ list: "../x" }, { list: "Shopping" }, { list: 7 }, { list: "a b c d" }, { list: "x".repeat(25) }, { list: "ignore\nthis" }]) assert.equal(clearListText(input), "clear a list the hub won't accept", JSON.stringify(input));
});

test("the read-out is said as outside text, so what he's said aloud marks a list's words as data for Claude, and a refusal or any other reply is his own", () => {
  const chat = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
  assert.match(chat, /await sayLine\(deps, state, listWord\.kind === "read" \? listReply : atHome\(listReply\), !refused && listWord\.kind === "read" \? "outside" : "own"\);/);
});

test("accents and decimals survive being said: the letters are kept plain, a decimal stays one number, and both are found again", () => {
  assert.deepEqual(listWordIn("Add cr\u00e8me fra\u00eeche to the shopping list."), { kind: "add", list: "shopping", items: ["creme fraiche"] });
  assert.deepEqual(listWordIn("Add cre\u0300me bru\u0302le\u0301e and \u0153ufs to the list"), { kind: "add", list: "shopping", items: ["creme brulee", "oeufs"] });
  assert.deepEqual(listWordIn("Add 1.5 litres of milk and 2 onions to the shopping list."), { kind: "add", list: "shopping", items: ["1.5 litres of milk", "2 onions"] });
  assert.deepEqual(listWordIn("Take 1.5 litres of milk off the shopping list."), { kind: "remove", list: "shopping", item: "1.5 litres of milk" });
  assert.deepEqual(listWordIn("Take the cr\u00e8me fra\u00eeche off the shopping list"), { kind: "remove", list: "shopping", item: "creme fraiche" });
  const held = [{ id: "a", text: "Cr\u00e8me fra\u00eeche" }, { id: "b", text: "1.5 litres of milk" }];
  assert.equal(matchHeld(held, "creme fraiche"), held[0]);
  assert.equal(matchHeld(held, "1.5 litres of milk"), held[1]);
});

test("the names that mean the shopping list by voice are the ones the hub turns into it, so Claude can't start a list he can't reach", () => {
  const routes = readFileSync(new URL("../../api/src/modules/lists/routes.ts", import.meta.url), "utf8");
  const names = JSON.parse(/export const shoppingNames = (\[[^\]]+\]);/.exec(routes)?.[1] ?? "[]") as string[];
  assert.deepEqual(["shopping", ...names].sort(), [...sameAsDefault].sort());
});

test("an add that fails part-way says what did go on, and undo takes that off", async () => {
  const undo = { what: "added milk to the shopping list", undo: { kind: "hub", steps: [{ method: "DELETE", path: "/lists/shopping/items/aaaaaaa1" }], say: "Took milk off the shopping list again." } };
  for (const [cut, why, note] of [[false, "The hub gave an error.", /^the hub said: /], [true, "The hub didn't answer.", /^couldn't reach the hub: /]] as const) {
    const hub = await standIn([], { adds: 1, cut });
    const reply = await listsWords({ token: "t", url: hub.url }).act({ kind: "add", list: "shopping", items: ["milk", "eggs", "bread"] }, signal);
    assert.equal(reply.say, `Added milk, but I couldn't add the rest. ${why}`);
    assert.deepEqual(reply.did, undo);
    assert.match(reply.note ?? "", note);
    assert.deepEqual(hub.held()[0]?.items.map((one) => one.text), ["milk"]);
    await hub.close();
    const none = await standIn([], { adds: 0, cut });
    const nothing = await listsWords({ token: "t", url: none.url }).act({ kind: "add", list: "shopping", items: ["milk", "eggs"] }, signal);
    assert.deepEqual([nothing.say, nothing.did], [`I couldn't add to the list. ${why}`, undefined]);
    await none.close();
  }
});
