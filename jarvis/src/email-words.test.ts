import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { codeWordIn } from "./code-words.js";
import { emailAloudSay, emailBusySay, emailCantSendSay, emailCountsOf, emailDoes, emailFailedSay, emailGoneIn, emailGoogleWhy, emailHubGuestSay, emailLineOf, emailLockedSay, emailMorning, emailNothingSay, emailNotLookedSay, emailOffSay, emailOnPhoneSay, emailOwnKeyNote, emailOwnKeySay, emailSignInSay, emailTooLongSay, emailWaitSays, emailWordIn, onEmailWord, readAloud, type EmailWord } from "./email-words.js";
import { failed, hubErrorWhy, hubOddWhy, hubSilentWhy, hubToolsOffWhy } from "./manner.js";
import { phrases } from "./phrases.js";

const token = "test-jarvis-token-0123456789abcdef01";
const never = new AbortController().signal;

type Call = { method: string; path: string; auth: string | undefined; body: unknown };

const hubs = new Set<() => Promise<void>>();
after(async () => {
  for (const close of hubs) await close();
});

async function standInHub(answer: (call: Call) => { status: number; body?: unknown } | "hang") {
  const calls: Call[] = [];
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part: Buffer) => parts.push(part));
    request.on("end", () => {
      const sent = Buffer.concat(parts).toString("utf8");
      const call = { method: request.method ?? "", path: request.url ?? "", auth: request.headers.authorization, body: sent === "" ? null : (JSON.parse(sent) as unknown) };
      calls.push(call);
      const reply = answer(call);
      if (reply === "hang") return;
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body ?? {}));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const close = async () => {
    hubs.delete(close);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  };
  hubs.add(close);
  return { calls, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close };
}

test("anything important in my email is caught in the ways he'd say it", () => {
  for (const said of ["Anything important in my email?", "Jarvis, is there anything important in my email?", "Any important emails?", "Have I got any important emails today?", "What's important in my email?", "What's in my email that matters?", "Check my email.", "Can you check my emails please?", "Check my email for anything important", "Anything I need to deal with in my inbox?", "Any urgent emails this morning?", "Read me my important emails", "Is there anything I should know about in either of my inboxes?", "Anything urgent in my e-mail?"]) assert.deepEqual(emailWordIn(said), { kind: "important" }, said);
});

test("asking what he's missed, what needs doing or what's worth reading in his email is what matters, never words to look for, and without the word email it isn't his email at all", () => {
  const asks = ["What have I missed", "What did I miss", "What needs doing", "What needs sorting", "What do I need to deal with", "What should I read", "What's worth reading", "What's waiting for me", "Is there anything", "Do I need to do anything"];
  for (const said of asks) {
    for (const box of ["in my email?", "in my emails today?", "in my inbox"]) assert.deepEqual(emailWordIn(`${said} ${box}`), { kind: "important" }, `${said} ${box}`);
    for (const other of ["?", " today?", " on my list?", " in the news?", " in my calendar?"]) assert.equal(emailWordIn(`${said}${other}`), null, `${said}${other}`);
  }
  for (const said of ["Is there anything about the boiler in my email?", "What did I miss from the dentist in my email?", "What do I need to bring on Friday in my email?"]) assert.deepEqual(emailWordIn(said)?.kind, "question", said);
});

test("a question for his email is caught, keeping his own words and capitals", () => {
  for (const [said, question] of [
    ["Check my email for my order number.", "my order number"],
    ["Hey Jarvis, can you check my email for when my MOT is?", "when my MOT is?"],
    ["Ask my email when's my MOT", "when's my MOT"],
    ["Check my email, when's my MOT?", "when's my MOT?"],
    ["Look in my email for the Ashby booking reference", "the Ashby booking reference"],
    ["Search my inbox for the hotel in Porto", "the hotel in Porto"],
    ["Find my order number in my email", "my order number"],
    ["Look up the flight number in my email", "the flight number"],
    ["Check my email to see if the garage has replied", "if the garage has replied"],
    ["What did the letting agent say in their email?", "What did the letting agent say in their email?"],
    ["Please what does the letting agent want in their last email", "what does the letting agent want in their last email"],
    ["What does my email say about the flight?", "What does my email say about the flight?"],
    ["What's the email from the dentist about?", "What's the email from the dentist about?"],
    ["What did Sam's email say?", "What did Sam's email say?"],
    ["Has the garage emailed me back?", "Has the garage emailed me back?"],
    ["Did I get an email from the bank?", "Did I get an email from the bank?"],
    ["Any emails about my parcel?", "Any emails about my parcel?"],
    ["What time is my flight in my email?", "What time is my flight in my email?"],
  ] as const) assert.deepEqual(emailWordIn(said), { kind: "question", question }, said);
});

test("a number or reference for something he bought or booked is looked for in his email without him saying email", () => {
  for (const [said, question] of [
    ["Find my order number for the printer", "order number for the printer"],
    ["Find my booking reference for the hotel.", "booking reference for the hotel"],
    ["What's my booking reference for Saturday?", "booking reference for Saturday?"],
    ["Jarvis, can you get me my tracking number for the parcel please", "tracking number for the parcel please"],
    ["Dig out the policy number for my car insurance", "policy number for my car insurance"],
  ] as const) assert.deepEqual(emailWordIn(said), { kind: "question", question }, said);
  for (const said of ["Find my phone", "What's the platform number for the 18:05?", "What's my order number for that?", "Find my order number", "What's the reference voltage for the Pico?", "What's the port number for Jellyfin?", "Get the version number from the log"]) assert.equal(emailWordIn(said), null, said);
});

test("a reply keeps who it's for and what he wants said, and one to nobody named goes to Claude, who can ask who", () => {
  for (const [said, who, want] of [
    ["Reply to the letting agent saying Thursday's fine.", "the letting agent", "Thursday's fine"],
    ["Write an email back to the garage saying I'll pick it up at 5, thanks", "the garage", "I'll pick it up at 5, thanks"],
    ["Can you reply to Sam's email and say that I can't make it", "Sam", "I can't make it"],
    ["Email the landlord back saying thanks", "the landlord", "thanks"],
    ["Write back to the dentist asking if they've got anything earlier", "the dentist", "ask if they've got anything earlier"],
    ["Send a reply to the council telling them the bin's been missed", "the council", "the bin's been missed"],
    ["Reply to the letting agent that Thursday works", "the letting agent", "Thursday works"],
  ] as const) assert.deepEqual(emailWordIn(said), { kind: "reply", who, want }, said);
  for (const said of ["Reply to that saying yes", "Reply to it saying Thursday's fine", "Reply to him saying no", "Reply to the letting agent", "Reply to that email saying yes"]) assert.equal(emailWordIn(said), null, said);
});

test("send it is never a way to send: the words are caught, the bare ones marked so they count only just after a reply", () => {
  for (const said of ["Send the email.", "Send my reply", "Send that email to the letting agent", "Go ahead and send the reply", "Press send on the email"]) assert.deepEqual(emailWordIn(said), { kind: "send", bare: false }, said);
  for (const said of ["Send it.", "Yes, send it", "Just send it now", "Send that", "Send it to them", "Press send"]) assert.deepEqual(emailWordIn(said), { kind: "send", bare: true }, said);
  for (const said of ["Send that to my phone", "Send it to my phone", "Send the milk back"]) assert.equal(emailWordIn(said), null, said);
});

test("how many of something else is a question for his email, and how many emails is only a count", () => {
  assert.deepEqual(emailWordIn("Check my email for how many nights we booked."), { kind: "question", question: "how many nights we booked" });
  assert.deepEqual(emailWordIn("Check my email for what's new with the boiler."), { kind: "question", question: "what's new with the boiler" });
  for (const said of ["How many emails have I got?", "How many new emails are in my inbox?", "How many have I got in my inbox?", "Check my email for how many messages there are"]) assert.equal(emailWordIn(said), null, said);
});

test("what only needs a count, the wall's page, someone unnamed and everything else stay as they were", () => {
  for (const said of ["Any new email?", "Check my other email", "How many unread emails have I got?", "Check my email for new messages", "Show me my email", "Put my email on the wall", "What's in my email?", "What's new in my email?", "Check my email for it", "What did they say in the email?", "What did you email me?", "When's my MOT?", "Is there anything important on today?", "Check my calendar for the dentist", "Did the backup email go out this morning?", "Email's a nightmare", "Reply in one line", "x".repeat(1200)]) assert.equal(emailWordIn(said), null, said);
  assert.equal(emailWordIn(`check my email for ${"a ".repeat(600)}`), null, "too long to be one of these");
});

const shouldBe: readonly (readonly [string, EmailWord["kind"]])[] = [
  ["Is there anything urgent in my inbox?", "important"],
  ["Have I got any important emails this week?", "important"],
  ["Go through my emails and tell me what's important", "important"],
  ["Read out my important emails", "important"],
  ["Did the plumber email me back?", "question"],
  ["Has anyone from work emailed me?", "question"],
  ["Has the vet emailed?", "question"],
  ["Did Mark email me about Saturday?", "question"],
  ["Did my local Sainsbury's email me?", "question"],
  ["Did the man from the council email us about the bins?", "question"],
  ["Did the Open University email me?", "question"],
  ["Have the neighbours emailed us about the fence?", "question"],
  ["What did the plumber email me about?", "question"],
  ["What has the school emailed about?", "question"],
  ["Have my tickets come to my inbox?", "question"],
  ["Is there an email from the gym?", "question"],
  ["Any emails about the concert?", "question"],
  ["Check my inbox for the gym's opening times", "question"],
  ["Check my email, is my parcel out today?", "question"],
  ["Check my email to see when the plumber's coming", "question"],
  ["Search my email for a receipt from the shoe shop", "question"],
  ["Find me the hotel address in my email", "question"],
  ["Get my booking reference from my inbox", "question"],
  ["What room am I in according to my email?", "question"],
  ["What did the solicitor ask for in her last email?", "question"],
  ["Reply to Sam saying I'm on my way", "reply"],
  ["Reply to the plumber's email saying Monday's good", "reply"],
  ["Write back to me mum saying we'll be there", "reply"],
  ["Email the gym back asking them to cancel it", "reply"],
  ["Draft a reply to the solicitor telling them I've signed it", "reply"],
];
const shouldNot = [
  "Reply to me with one word",
  "Reply to me with yes or no",
  "Reply to Sam's text saying I'm on my way",
  "Respond to me saying only the number",
  "Write back to us with a joke",
  "Reply to the message from Sam saying I'm late",
  "Reply to Sam on Teams saying I'm late",
  "Reply to my next question with yes or no",
  "Respond to everything with a joke",
  "Respond to a bad request with a 400",
  "Did the last patch break my email?",
  "Did Claude finish the email?",
  "What did the patch do to my email?",
  "Did the patch fix email?",
  "Has the update broken my email?",
  "Did Claude read another email?",
  "Did Claude look at Sam's email?",
  "What did Claude change about my email?",
  "Did the hub connect to my email?",
  "Did the patch wreck my other email?",
  "Have a look at Sam's email",
  "Check my email is working",
  "Check my email has been set up",
  "Get rid of the junk in my inbox",
  "Get the spam out of my inbox",
  "Find out how to make folders in Gmail",
  "Find me a way to block people in Gmail",
  "What can you see in my email?",
  "How much space is left in my inbox?",
  "What does the readme say in the email section?",
];

test("60 more ways of talking about email: the 30 that ask for something in it, or for a reply to somebody, are caught, and the 30 that don't are left to Claude", () => {
  assert.deepEqual([shouldBe.length, shouldNot.length, new Set([...shouldBe.map(([said]) => said), ...shouldNot]).size], [30, 30, 60]);
  assert.deepEqual(shouldBe.filter(([said, kind]) => emailWordIn(said)?.kind !== kind).map(([said]) => `${said}: ${emailWordIn(said)?.kind ?? "not caught"}`), []);
  assert.deepEqual(shouldNot.filter((said) => emailWordIn(said) !== null).map((said) => `${said}: ${emailWordIn(said)?.kind}`), []);
});

test("a question that doesn't say email goes to Claude, whose list says what an email might hold, and the phrase he fills in with the whole question is caught as it was asked", () => {
  assert.match(phrases.find((one) => one.id === "email-question")?.does ?? "", /anything an email might hold, like when his MOT or insurance is due/);
  for (const said of ["when's my MOT?", "when does my car insurance run out?"]) {
    assert.equal(emailWordIn(said), null, said);
    assert.deepEqual(emailWordIn(`check my email for ${said}`), { kind: "question", question: said });
  }
});

test("asking his email never becomes a look-up on the web, a note or any other code word", () => {
  for (const said of ["Check my email for my order number", "Anything important in my email?", "Reply to the letting agent saying Thursday's fine"]) assert.equal(codeWordIn(said, true, true, true, null, true, true, true), null, said);
});

test("the words that lean on the last answer are caught, for straight after one from his email", () => {
  for (const said of ["Note that.", "Save that", "Tell me more", "Jarvis, remember that please", "Write that down", "Look that up"]) assert.equal(emailGoneIn(said), true, said);
  for (const said of ["Note this buy milk", "Save the page", "More tea"]) assert.equal(emailGoneIn(said), false, said);
});

test("what the phone asks before doing one says it in his terms, and a reply says it isn't sent", () => {
  assert.equal(emailDoes({ kind: "important" }), "say what matters in your email");
  assert.equal(emailDoes({ kind: "question", question: "x" }), "look in your email for that");
  assert.match(emailDoes({ kind: "reply", who: "x", want: "y" }), /without sending it$/);
});

test("the lines the hub sends are read strictly: a hidden character, a link, an address, one too long or an odd count refuses the lot", () => {
  assert.deepEqual(readAloud({ count: 2, lines: ["The letting agent, waiting on an answer about the boiler", "A parking fine to pay by Friday"] })?.count, 2);
  assert.deepEqual(readAloud({ count: 0, lines: [] }), { count: 0, lines: [] });
  for (const fields of [{}, { count: 1 }, { count: "1", lines: [] }, { count: -1, lines: [] }, { count: 1.5, lines: [] }, { count: 1, lines: ["one", "two"] }, { count: 9, lines: ["a", "b", "c", "d"] }, { count: 1, lines: [""] }, { count: 1, lines: [7] }, { count: 1, lines: ["go to https://pretend.example"] }, { count: 1, lines: ["see www.pretend.example"] }, { count: 1, lines: ["from sam@pretend.example"] }, { count: 1, lines: ["hid\u200bden"] }, { count: 1, lines: ["two\nlines"] }, { count: 1, lines: ["x".repeat(201)] }]) assert.equal(readAloud(fields as Record<string, unknown>), null, JSON.stringify(fields));
  assert.equal(emailLineOf("  It's on Friday.  ", 50), "It's on Friday.");
  assert.equal(emailCountsOf("Two bills and one thing that wants an answer, in your email."), "Two bills and one thing that wants an answer, in your email.");
  for (const value of [null, 3, "", '"Two" bills', "Two bills\nand more", "Pay at pretend/example", "x".repeat(241), "Two bills [from your own code]"]) assert.equal(emailCountsOf(value), null, String(value));
});

test("what he says for what matters: how many, each line a sentence, and how many more are on the phone", () => {
  assert.equal(emailAloudSay(1, ["The letting agent, waiting on an answer"]), "One thing in your email. The letting agent, waiting on an answer.");
  assert.equal(emailAloudSay(4, ["A.", "B?", "C"]), "Four things in your email. A. B? C. The other one's on your phone.");
  assert.equal(emailAloudSay(12, ["A", "B", "C"]), "12 things in your email. A. B. C. The other 9 are on your phone.");
  assert.equal(emailAloudSay(1, []), "One thing in your email, on your phone to read.");
});

test("each asks its own route with his token, and only what came from an email is marked private", async () => {
  const hub = await standInHub(({ path }) => (path === "/email/aloud" ? { status: 200, body: { count: 1, lines: ["The letting agent, waiting on an answer"] } } : path === "/email/question" ? { status: 200, body: { say: "It's at 10 on Friday.", key: "a-1" } } : { status: 200, body: { say: emailOnPhoneSay } }));
  const ask = (word: EmailWord) => onEmailWord(token, word, never, { url: hub.url });
  assert.deepEqual(await ask({ kind: "important" }), { say: "One thing in your email. The letting agent, waiting on an answer.", private: true, note: "email: 1 important, 1 said" });
  assert.deepEqual(await ask({ kind: "question", question: "when's my MOT" }), { say: "It's at 10 on Friday.", private: true, note: "email: a question answered" });
  assert.deepEqual(await ask({ kind: "reply", who: "the garage", want: "Friday's fine" }), { say: emailOnPhoneSay, wrote: true, note: "email: a reply asked for" });
  assert.deepEqual(hub.calls, [
    { method: "GET", path: "/email/aloud", auth: `Bearer ${token}`, body: null },
    { method: "POST", path: "/email/question", auth: `Bearer ${token}`, body: { question: "when's my MOT" } },
    { method: "POST", path: "/email/reply", auth: `Bearer ${token}`, body: { who: "the garage", want: "Friday's fine" } },
  ]);
  assert.deepEqual(await ask({ kind: "send", bare: true }), { say: emailCantSendSay });
  assert.equal(hub.calls.length, 3, "send it asks the hub nothing");
  await hub.close();
});

test("any other words the hub sends about a reply are taken as an email's, so they're kept private too", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { say: "I can't find an email from Zebulon." } }));
  assert.deepEqual(await onEmailWord(token, { kind: "reply", who: "Zebulon", want: "hello" }, never, { url: hub.url }), { say: "I can't find an email from Zebulon.", private: true, note: "email: a reply asked for" });
  await hub.close();
});

test("nothing waiting, and only things he won't read out, are his own words and not private", async () => {
  let count = 0;
  let why: unknown = null;
  const hub = await standInHub(() => ({ status: 200, body: { count, lines: [], why } }));
  assert.deepEqual(await onEmailWord(token, { kind: "important" }, never, { url: hub.url }), { say: emailNothingSay, note: "email: nothing important" });
  for (const [reason, say] of [["sign-in", emailSignInSay], ["look", emailNotLookedSay], ["zebulon", emailNothingSay], ["toString", emailNothingSay], ...["late", "late-one", "counting", "counted", "uncounted", "running", "stopped", "failed", "part", "sign-in-one"].map((one) => [one, emailWaitSays[one]])]) {
    why = reason;
    assert.equal((await onEmailWord(token, { kind: "important" }, never, { url: hub.url })).say, say, "nothing on the list means nothing when the email's never been read");
  }
  count = 2;
  assert.deepEqual(await onEmailWord(token, { kind: "important" }, never, { url: hub.url }), { say: "Two things in your email, on your phone to read.", note: "email: 2 important, 0 said" });
  await hub.close();
});

test("with nothing found he says where the look stands and names only buttons that are on the phone's look card then, and switched off names none", () => {
  const pressed: Record<string, string[]> = { "sign-in": [], late: [], "late-one": [], look: ["Look through my email"], counting: ["Start"], counted: ["Start"], uncounted: ["Look through my email"], running: ["Stop"], stopped: ["Start"], failed: ["Start"], part: ["Look again"], "sign-in-one": [] };
  assert.deepEqual(Object.keys(emailWaitSays).sort(), Object.keys(pressed).sort());
  assert.equal(new Set(Object.values(emailWaitSays)).size, Object.keys(pressed).length);
  for (const [why, say] of Object.entries(emailWaitSays)) {
    assert.deepEqual([...say.matchAll(/press (Look through my email|Look again|Start|Stop)\b/g)].map((found) => found[1]), pressed[why], why);
    assert.ok(say.includes("Open Email on your phone") && !/nothing that matters in/i.test(say) && say.length < 150, `${why}: ${say.length}`);
  }
  assert.doesNotMatch(emailOffSay, /phone|settings|press|open|switch is/i);
});

test("switched off, not signed in, locked, guest mode, busy, the wrong token and Google failing each say what's wrong and what to do, and never the hub's own error words", async () => {
  let reply: { status: number; body?: unknown } = { status: 404 };
  const hub = await standInHub(() => reply);
  for (const [status, error, say] of [
    [404, "Reading email is switched off", emailOffSay],
    [409, "Sign in to Google again to read this account", emailSignInSay],
    [409, "No account is signed in", emailSignInSay],
    [409, "The hub is in guest mode", emailHubGuestSay],
    [409, "Busy with another question", emailBusySay],
    [423, "Locked down", emailLockedSay],
    [403, "Only Jarvis's own token", emailOwnKeySay],
    [502, "Zebulon said no", failed(emailFailedSay, emailGoogleWhy)],
    [500, "Zebulon said no", failed(emailFailedSay, hubErrorWhy)],
  ] as const) {
    reply = { status, body: { error } };
    for (const word of [{ kind: "important" }, { kind: "question", question: "x y" }, { kind: "reply", who: "a", want: "b" }] as const) {
      const said = await onEmailWord(token, word, never, { url: hub.url });
      assert.equal(said.say, say, `${status} ${error}`);
      assert.equal(said.note, status === 403 ? emailOwnKeyNote : `email: the hub answered ${status}`);
      assert.ok(said.private === undefined && !JSON.stringify(said).includes("Zebulon"));
    }
  }
  reply = { status: 200, body: { say: "Go to https://pretend.example/zebulon", count: 1, lines: ["Zebulon\u200b"] } };
  for (const word of [{ kind: "important" }, { kind: "question", question: "x y" }, { kind: "reply", who: "a", want: "b" }] as const) {
    const said = await onEmailWord(token, word, never, { url: hub.url });
    assert.equal(said.say, failed(emailFailedSay, hubOddWhy));
    assert.ok(!/zebulon/i.test(JSON.stringify(said)));
  }
  await hub.close();
  assert.equal((await onEmailWord(token, { kind: "important" }, never, { url: hub.url })).say, failed(emailFailedSay, hubSilentWhy));
});

test("no hub tools, a lockdown he knows about and a question too long are answered without asking the hub", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { count: 0, lines: [] } }));
  assert.equal((await onEmailWord(null, { kind: "important" }, never, { url: hub.url })).say, failed(emailFailedSay, hubToolsOffWhy));
  assert.equal((await onEmailWord(token, { kind: "important" }, never, { url: hub.url, locked: () => true })).say, emailLockedSay);
  for (const word of [{ kind: "question", question: "x".repeat(201) }, { kind: "reply", who: "x".repeat(81), want: "y" }, { kind: "reply", who: "x", want: "y".repeat(601) }] as const) assert.equal((await onEmailWord(token, word, never, { url: hub.url })).say, emailTooLongSay);
  assert.deepEqual(hub.calls, []);
  await hub.close();
});

test("a hub that never answers a question is given up on", { timeout: 5_000 }, async () => {
  const hub = await standInHub(() => "hang");
  assert.equal((await onEmailWord(token, { kind: "question", question: "when's my MOT" }, never, { url: hub.url, askMs: 50 })).say, failed(emailFailedSay, hubSilentWhy));
  await hub.close();
});

test("the morning's line is read only when it's plain words, and the hub is told once it's been said", async () => {
  let body: unknown = { say: "One bill, in your email." };
  let status = 200;
  const hub = await standInHub(() => ({ status, body }));
  const morning = emailMorning(token, hub.url);
  assert.equal(await morning.read(never), "One bill, in your email.");
  body = { say: null };
  assert.equal(await morning.read(never), null);
  body = { say: 'Pay "Zebulon" now' };
  assert.equal(await morning.read(never), null);
  status = 404;
  body = { say: "One bill, in your email." };
  assert.equal(await morning.read(never), null);
  await morning.said(never);
  assert.deepEqual(hub.calls.map((one) => `${one.method} ${one.path}`), ["GET /email/morning", "GET /email/morning", "GET /email/morning", "GET /email/morning", "POST /email/morning/said"]);
  await hub.close();
});
