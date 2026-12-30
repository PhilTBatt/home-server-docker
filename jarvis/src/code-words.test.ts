import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { requestIn, beforeSignOff, yesOrDone, pagePutUp, longestRingSeconds, ringGotWords, ringMishearings, saysRingStop, mostWallPages, onlyAddressed, pointedWords, backSay, backWords, pageHellos, keepPageWords, openWallPage, pageListEveryMs, pageListRetryMs, pagePrivateSay, pageShownSay, readWallPages, closeWallPage, wallBack, wallPageList, type WallPageWords, projectorCodeWords, projectorPower, clockReply, dateWords, timeLine, timeWords, withTimeLine, codeWordIn, codeWordMs, lastSentenceOf, spokenJourneys, earsStoppedWhy, fillersAfter, fillersBefore, findPhone, foundWords, hubOffNote, phoneFound, phoneFoundIn, londonStamp, neverMindWords, noteTitle, phoneWords, saveVoiceNote, serverCheck, serverWords, spokenChecksMost, spokenDoctor, spokenTrains, spokenTrainsMost, stopMyselfReply, trainTimes, trainWords, voiceNoteText, type DoctorReport, movePage, upLevelWords } from "./code-words.js";
import { ringStopIn } from "./interrupt.js";

const stillOpen = new Set<() => unknown>();

afterEach(async () => {
  const closing = [...stillOpen];
  stillOpen.clear();
  for (const close of closing) await Promise.resolve().then(close).catch(() => {});
});

const token = "h".repeat(40);
const signal = new AbortController().signal;

async function standInHub(answer: (request: IncomingMessage, body: string) => { status: number; body: unknown }) {
  const asked: { method?: string; url?: string; authorization?: string; type?: string; body: string }[] = [];
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece) => (body += String(piece)));
    request.on("end", () => {
      asked.push({ method: request.method, url: request.url, authorization: request.headers.authorization, type: request.headers["content-type"], body });
      const reply = answer(request, body);
      response.writeHead(reply.status, { "content-type": "application/json" });
      response.end(JSON.stringify(reply.body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked };
}

test("note this takes what follows, as said, after any greeting, and its own words in any case", () => {
  assert.deepEqual(codeWordIn("Note this: buy more coffee."), { kind: "note", text: "buy more coffee." });
  assert.deepEqual(codeWordIn("Hey Jarvis, note this, the boiler man comes Tuesday."), { kind: "note", text: "the boiler man comes Tuesday." });
  assert.deepEqual(codeWordIn("jarvis note this down - ring the garage back"), { kind: "note", text: "ring the garage back" });
  assert.deepEqual(codeWordIn("NOTE THIS. Check the backup."), { kind: "note", text: "Check the backup." });
  assert.deepEqual(codeWordIn("Note this."), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Note this \u2014 two things"), { kind: "note", text: "two things" });
  assert.deepEqual(codeWordIn("Note this: the bins go out Thursday.  "), { kind: "note", text: "the bins go out Thursday." });
  assert.deepEqual(codeWordIn("Note this\u2026 buy milk"), { kind: "note", text: "buy milk" });
  assert.deepEqual(codeWordIn("...vis. Note this: buy milk."), { kind: "note", text: "buy milk." }, "a clipped end of Hey Jarvis at the start is passed over");
});

test("find my phone and never mind count only on their own, with a greeting, please or thanks around them", () => {
  for (const said of ["Find my phone.", "find my phone", "Hey Jarvis, find my phone please.", "OK Jarvis, find my phone, thanks!", "Find my phone, Jarvis."]) assert.deepEqual(codeWordIn(said), { kind: "phone" }, said);
  for (const said of ["Thanks Jarvis, that's all.", "That's all, OK.", "Never mind.", "Nevermind", "That's all, thanks.", "That\u2019s all.", "That is all, thank you Jarvis.", "Jarvis, never mind.", "Oh, never mind.", "No, never mind.", "Actually, never mind.", "Never mind then.", "That's all, cheers.", "That's all for now.", "Thanks, that's all."]) assert.deepEqual(codeWordIn(said), { kind: "never mind" }, said);
  for (const said of ["Please find my phone.", "Jarvis, please find my phone.", "...vis. Find my phone."]) assert.deepEqual(codeWordIn(said), { kind: "phone" }, said);
  for (const said of ["That's all?", "Never mind?", "Hey Jarvis, that's all?"]) assert.equal(codeWordIn(said), null, `${said} is a question`);
  assert.deepEqual([phoneWords, neverMindWords], [["find my phone", "help me find my phone", "where's my phone", "where is my phone", "ring my phone", "ping my phone"], ["never mind", "nevermind", "that's all", "that is all"]]);
});

test("find my phone counts when asked politely or in a few other ways, and a question that's only about phones doesn't", () => {
  for (const said of ["Can you please find my phone?", "Can you find my phone?", "Could you find my phone for me?", "Hey Jarvis, would you find my phone, please?", "Will you just find my phone?", "Can u find my phone", "Where's my phone?", "Jarvis, where is my phone?", "Ring my phone.", "Ping my phone please.", "Can you help me find my phone?", "Please, please find my phone"]) assert.deepEqual(codeWordIn(said), { kind: "phone" }, said);
  for (const said of ["Can you find my phone number?", "Where's my phone charger?", "Could you find my phone's settings?", "Is my phone on silent?", "Can you find my phone case online?", "Why does my phone ring at night?", "Where's my phone bill from?", "Can you please never mind?", "Could you never mind."]) assert.equal(codeWordIn(said), null, said);
});

test("note this can be asked politely, and make a note or take a note start one too", () => {
  assert.deepEqual(codeWordIn("Can you note this: buy milk."), { kind: "note", text: "buy milk." });
  assert.deepEqual(codeWordIn("Hey Jarvis, could you please note this down, ring the garage"), { kind: "note", text: "ring the garage" });
  assert.deepEqual(codeWordIn("Please note this."), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Make a note: the bins go out Thursday."), { kind: "note", text: "the bins go out Thursday." });
  assert.deepEqual(codeWordIn("Jarvis, take a note of this - fix the shelf"), { kind: "note", text: "fix the shelf" });
  assert.deepEqual(codeWordIn("Can you make a note of that?"), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Just note this. Two things."), { kind: "note", text: "Two things." });
  assert.deepEqual(codeWordIn("Can you make a note of that for me?"), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Make a note of it."), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Note this down for me: buy milk"), { kind: "note", text: "buy milk" });
  assert.deepEqual(codeWordIn("Take a note for me, the bins go out Thursday."), { kind: "note", text: "the bins go out Thursday." });
  assert.deepEqual(codeWordIn("Note this downstairs light is broken."), { kind: "note", text: "downstairs light is broken." });
  for (const said of ["I said note this.", "Can you make a notebook for me?", "How do I make a note on my phone?", "Did you take a note of that?", "Should I note this down?", "Could you make a note-taking app?", "Note this-time list."]) assert.equal(codeWordIn(said), null, said);
});

test("anything more is a question like any other", () => {
  for (const said of ["Find my phone number.", "Never mind the weather, what's on tonight?", "That's all the downloads?", "What's a good note this time of year?", "I said note this.", "", "Jarvis.", "Find my phone 2."]) assert.equal(codeWordIn(said), null, said);
});

test("a code word also counts as the last sentence of what was said, as Whisper split it", () => {
  assert.deepEqual(codeWordIn("I love this. Find my phone."), { kind: "phone" });
  assert.deepEqual(codeWordIn("I just did say that out loud. This is me speaking out loud. Can you please find my phone?"), { kind: "phone" });
  assert.deepEqual(codeWordIn("I've had an idea. Note this: buy milk."), { kind: "note", text: "buy milk." });
  assert.deepEqual(codeWordIn("Okay then. Make a note of that for me."), { kind: "note", text: "" });
  assert.deepEqual(codeWordIn("Morning! Train times please."), { kind: "trains" });
  assert.deepEqual(codeWordIn("I'm running late\u2026 Is my train on time?"), { kind: "trains" });
  assert.deepEqual(codeWordIn("What's the weather tomorrow? Never mind."), { kind: "never mind" });
  assert.deepEqual(codeWordIn("That's enough for now. Stop listening."), { kind: "stop listening" });
  assert.deepEqual(codeWordIn("Hey Jarvis. Sorry. Find my phone."), { kind: "phone" });
  assert.deepEqual(codeWordIn("Sorry, one sec. Find my phone."), { kind: "phone" });
  assert.deepEqual(codeWordIn("That's enough. Stop listening."), { kind: "stop listening" });
  assert.deepEqual(codeWordIn("Right... Train times."), { kind: "trains" });
});

test("the whole of what was said wins, so a note keeps every sentence after note this", () => {
  assert.deepEqual(codeWordIn("Note this. Buy milk. And eggs."), { kind: "note", text: "Buy milk. And eggs." });
  assert.deepEqual(codeWordIn("Can you note this: the bins go out on Thursday. Don't forget."), { kind: "note", text: "the bins go out on Thursday. Don't forget." });
});

test("only the last sentence is tried, so a code word earlier on, or one inside a longer last sentence, still goes to Claude", () => {
  for (const said of [
    "Find my phone. What's the weather?",
    "I had an idea. Note this. Buy milk.",
    "What happens if I say find my phone?",
    "Earlier you said. Find my phone number?",
    "Is that it? That's all?",
    "Trains. Why are they always late?",
    "I asked. Find my phone and check the trains.",
    "Okay. Where's my phone charger?",
    "Right. Should I stop listening to podcasts?",
    "Wait, find my phone.",
    "Okay so, train times.",
  ]) assert.equal(codeWordIn(said), null, said);
});

test("the last sentence is the text after the last full stop, question mark, exclamation mark or ellipsis followed by a space, ignoring pieces with no letters", () => {
  assert.equal(lastSentenceOf("Find my phone."), null);
  assert.equal(lastSentenceOf("  One. Two.  "), "Two.");
  assert.equal(lastSentenceOf("One? Two! Three\u2026 Four"), "Four");
  assert.equal(lastSentenceOf("One. Two. ..."), "Two.");
  assert.equal(lastSentenceOf("v1.2 is out.Two"), null);
  assert.equal(lastSentenceOf(""), null);
});

test("anything with stop listening in it that ears didn't take as its code word is caught, so Claude never answers it and nothing listens again", () => {
  for (const said of ["Stop listening for a minute.", "You can stop listening.", "Can you stop listening?", "Hey Jarvis, okay, stop listening, I'm going out.", "Could you just stop listening now?"]) assert.deepEqual(codeWordIn(said), { kind: "stop listening" }, said);
  for (const said of ["Should I stop listening to podcasts at night?", "Why won't my dog stop listening to me?", "Don't stop listening.", "I want to stop listening to that band."]) assert.equal(codeWordIn(said), null, `${said} is a question for Claude`);
  assert.deepEqual(stopMyselfReply, { say: "Say just stop listening, and ears will stop.", note: "ears only mutes itself when stop listening is all you say, or mute it on the server with bash host/ears.sh mute" });
  assert.equal(codeWordIn("Stop listing the downloads."), null);
});

test("a voice note says when it was said in London time, that Whisper wrote it, and what was said on one line", () => {
  const at = new Date("2026-07-01T23:30:00Z");
  assert.equal(londonStamp(at), "2026-07-02 00:30");
  assert.equal(londonStamp(new Date("2026-11-22T21:05:00Z")), "2026-11-22 21:05");
  assert.equal(voiceNoteText("buy more\ncoffee  ", at), "# Voice note, 2026-07-02 00:30\n\nSaid to Jarvis, and turned into text by Whisper, so a word may be wrong.\n\n> buy more coffee\n");
});

test("a note goes to the hub's brain inbox with the token, and the reply names the file but never the words", async () => {
  const hub = await standInHub(() => ({ status: 201, body: { saved: "2026-11-22-voice-note.md", waiting: 3 } }));
  const reply = await saveVoiceNote("buy more coffee", token, signal, new Date("2026-11-22T21:05:00Z"), hub.url);
  assert.deepEqual(reply, { say: "Noted.", note: "saved in the brain's inbox as 2026-11-22-voice-note.md" });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.type]), [["POST", "/memory/inbox", `Bearer ${token}`, "application/json"]]);
  assert.deepEqual(JSON.parse(hub.asked[0].body), { title: noteTitle, text: voiceNoteText("buy more coffee", new Date("2026-11-22T21:05:00Z")) });
  assert.equal(noteTitle, "voice note");
});

test("a note that can't be saved says so with why, and an empty one or one with no hub asks nothing", async () => {
  const off = await standInHub(() => ({ status: 404, body: { error: "Note uploads are switched off" } }));
  assert.deepEqual(await saveVoiceNote("x", token, signal, new Date(), off.url), { say: "I couldn't save that note. That's switched off in the hub.", note: "this hub is older than Jarvis and has note uploads switched off, so rebuild it with docker compose up --build --wait api" });
  const refused = await standInHub(() => ({ status: 400, body: { error: "Notes must be\nplain text" } }));
  assert.deepEqual(await saveVoiceNote("x", token, signal, new Date(), refused.url), { say: "I couldn't save that note. The hub gave an error.", note: "the hub said: Notes must be plain text" });
  const odd = await standInHub(() => ({ status: 201, body: { saved: 7 } }));
  assert.deepEqual((await saveVoiceNote("x", token, signal, new Date(), odd.url)).say, "I couldn't save that note. The hub gave an error.");
  const asked = await standInHub(() => ({ status: 201, body: { saved: "x.md" } }));
  assert.deepEqual(await saveVoiceNote("  ", token, signal, new Date(), asked.url), { say: "Say note this, then what to note." });
  assert.deepEqual(await saveVoiceNote("x", null, signal, new Date(), asked.url), { say: "I couldn't save that note. My hub tools are off.", note: hubOffNote });
  assert.equal(asked.asked.length, 0);
  assert.equal(hubOffNote, "notes, finding your phone, train times and the server check go through the hub, so set JARVIS_HUB_TOOLS=on in jarvis/.env and start Jarvis again with bash host/jarvis.sh");
  const gone = await saveVoiceNote("x", token, signal, new Date(), "http://127.0.0.1:1");
  assert.equal(gone.say, "I couldn't save that note. The hub didn't answer.");
  assert.match(gone.note ?? "", /^couldn't reach the hub: /);
});

test("finding the phone asks the hub, and says what came of it", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { sent: true } }));
  assert.deepEqual(await findPhone(token, signal, hub.url), { say: "I've sent your phone a notification.", rang: true });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization]), [["POST", "/phone/find", `Bearer ${token}`]]);
  const off = await standInHub(() => ({ status: 404, body: { error: "Finding the phone is switched off" } }));
  assert.deepEqual(await findPhone(token, signal, off.url), { say: "I couldn't reach your phone. That's switched off in the hub.", note: "finding your phone is off in the hub until it has NTFY_TOPIC in api/.env, so set that and restart the hub" });
  const soon = await standInHub(() => ({ status: 429, body: { error: "It was sent less than 10 seconds ago" } }));
  assert.deepEqual(await findPhone(token, signal, soon.url), { say: "I sent your phone one a moment ago, so I didn't send another." });
  const old = await standInHub(() => ({ status: 404, body: { message: "Route POST:/phone/find not found", error: "Not Found", statusCode: 404 } }));
  assert.deepEqual(await findPhone(token, signal, old.url), { say: "I couldn't reach your phone. The hub gave an error.", note: "the hub said: Not Found" }, "a hub too old for the route isn't taken for one with it switched off");
  assert.deepEqual(await findPhone(null, signal, hub.url), { say: "I couldn't reach your phone. My hub tools are off.", note: hubOffNote });
  assert.equal(hub.asked.length, 1);
});

test("a hub that never answers is given up on after 12 seconds, or as soon as the chat closes", async () => {
  assert.equal(codeWordMs, 12_000);
  const server = createServer(() => {});
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });
  const closing = new AbortController();
  const asking = findPhone(token, closing.signal, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  setTimeout(() => closing.abort(new Error("the chat closed")), 30);
  const reply = await asking;
  assert.deepEqual(reply, { say: "I couldn't reach your phone. The hub didn't answer.", note: "couldn't reach the hub: the chat closed" });
});

test("the reason ears gives when it mutes itself is known word for word, and the filler words are ears's own", () => {
  assert.equal(earsStoppedWhy, "you said stop listening, so ears muted itself. Unmute it on the server with bash host/ears.sh unmute");
  assert.deepEqual([fillersBefore, fillersAfter], ["please|oh|no|actually|thanks|thank you|okay|ok|jarvis", "please|now|jarvis|thanks|thank you|cheers|then|ok|okay|for now|for a bit|for a while"]);
});

test("a saved note's name is shown with only plain file name characters, and a hub that redirects or is too old for note uploads is said plainly", async () => {
  const odd = await standInHub(() => ({ status: 201, body: { saved: "2026-11-22-voice\nnote <x>.md" } }));
  assert.deepEqual((await saveVoiceNote("x", token, signal, new Date(), odd.url)).note, "saved in the brain's inbox as 2026-11-22-voicenotex.md");
  const old = await standInHub(() => ({ status: 404, body: { message: "Route POST:/memory/inbox not found", error: "Not Found", statusCode: 404 } }));
  assert.deepEqual(await saveVoiceNote("x", token, signal, new Date(), old.url), { say: "I couldn't save that note. The hub gave an error.", note: "the hub said: Not Found" });
  const elsewhere = await standInHub(() => ({ status: 201, body: { saved: "elsewhere.md" } }));
  const redirecting = createServer((_request, response) => {
    response.writeHead(307, { location: `${elsewhere.url}/memory/inbox` });
    response.end();
  });
  await new Promise<void>((resolve) => redirecting.listen(0, "127.0.0.1", resolve));
  stillOpen.add(() => new Promise((resolve) => redirecting.close(resolve)));
  const sent = await saveVoiceNote("x", token, signal, new Date(), `http://127.0.0.1:${(redirecting.address() as AddressInfo).port}`);
  assert.equal(sent.say, "I couldn't save that note. The hub didn't answer.");
  assert.equal(elsewhere.asked.length, 0, "the token is never sent on to another address");
});

test("train times count on their own, in a few ways of asking", () => {
  for (const said of ["Train times.", "Hey Jarvis, train times please.", "Trains?", "Next train.", "When's my train?", "When\u2019s the next train, Jarvis?", "Train time"]) assert.deepEqual(codeWordIn(said), { kind: "trains" }, said);
  for (const said of ["Train times to London tomorrow?", "Are the trains running?", "Trains and buses."]) assert.equal(codeWordIn(said), null, said);
  assert.deepEqual(trainWords, ["train times", "train time", "trains", "next train", "next trains", "when's my train", "when is my train", "when's the next train", "when is the next train", "what time's my train", "what time is my train", "what time's the next train", "what time is the next train", "is my train on time", "are my trains on time", "are the trains on time", "how are the trains", "how are the trains looking"]);
});

test("train times count when asked politely or with tell me, check or what's", () => {
  for (const said of ["Can you tell me the train times?", "Could you check the trains, please?", "What are the train times?", "What's the next train?", "What time's my train?", "Is my train on time?", "Are the trains on time, Jarvis?", "Hey Jarvis, how are the trains looking?", "Check my trains.", "Give me the next trains.", "Show me the train times please", "Can you get the train times for me?", "What's my next train?", "Please, the train times."]) assert.deepEqual(codeWordIn(said), { kind: "trains" }, said);
  for (const said of ["What are trains?", "What's a train?", "Can you tell me about trains?", "What's the train like to town?", "Check the trains to the coast tomorrow.", "Is my train ticket valid?", "What time is it?", "Could you check the train times in Japan?"]) assert.equal(codeWordIn(said), null, said);
});

test("the board is said as the next three trains, each on time, expected later, delayed or cancelled, with reasons and the board's messages as a note", () => {
  const board = {
    from: "Alpha",
    to: "Beta",
    departures: [
      { due: "08:14", expected: "On time", platform: "16", cancelled: false, reason: null },
      { due: "08:44", expected: "08:52", platform: null, cancelled: false, reason: "a fault" },
      { due: "09:14", expected: "Cancelled", platform: "2", cancelled: true, reason: "a shortage of staff" },
      { due: "09:44", expected: "Delayed", platform: null, cancelled: false, reason: null },
    ],
    buses: 2,
    messages: ["Disruption between Alpha and Gamma."],
  };
  assert.deepEqual(spokenTrains(board), { say: "Trains from Alpha to Beta: the 08:14 is on time, platform 16; the 08:44 is expected at 08:52; the 09:14 is cancelled.", note: "08:44: a fault; 09:14: a shortage of staff; the board also lists 2 buses; Disruption between Alpha and Gamma." });
  assert.deepEqual(spokenTrains({ ...board, departures: [], buses: 1, messages: ["No trains today."] }), { say: "There are no trains from Alpha to Beta on the board right now, but it lists a bus.", note: "No trains today." });
  assert.equal(spokenTrainsMost, 3);
  assert.deepEqual(spokenTrains({ ...board, departures: [{ ...board.departures[3], platform: "3" }], buses: 0, messages: [] }), { say: "Trains from Alpha to Beta: the 09:44 is delayed, with no time yet, platform 3." });
  assert.deepEqual(spokenTrains({ ...board, departures: [{ due: "10:00", expected: "Starts here", platform: null, cancelled: false, reason: null }], buses: 0, messages: [] }), { say: "Trains from Alpha to Beta: the 10:00 shows Starts here." });
  assert.deepEqual(spokenTrains({ ...board, departures: [{ due: "10:00", expected: "On time", platform: null, cancelled: false, reason: null, bus: true }], buses: 0, messages: [] }), { say: "Trains from Alpha to Beta: the 10:00 is on time, and it's a replacement bus." });
  assert.deepEqual(spokenTrains({ ...board, departures: [], buses: 0, messages: [] }), { say: "There are no trains from Alpha to Beta on the board right now." });
});

const connection = (leaves: string, change: number, arrives: string, more: object = {}) => ({ leaves, expected: "On time", platform: "16", arrives, arrivesExpected: "On time", change, bus: false, ...more });

const journeys = {
  from: "Alpha",
  via: "Gamma",
  to: "Beta",
  walk: 3,
  messages: ["Engineering works near Gamma."],
  journeys: [
    { leaves: "08:33", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "08:42", arrivesExpected: "On time", tight: null, best: connection("08:45", 3, "09:36"), fallback: connection("09:00", 18, "09:52") },
    { leaves: "08:44", expected: "08:47", cancelled: false, bus: true, reason: "a fault", arrives: "08:53", arrivesExpected: "08:57", tight: connection("08:59", 2, "09:50", { platform: null }), best: connection("09:00", 3, "09:52", { arrivesExpected: "09:55" }), fallback: null },
    { leaves: "09:00", expected: "Delayed", cancelled: false, bus: false, reason: "a signal fault", arrives: "09:09", arrivesExpected: "Delayed", tight: null, best: null, fallback: null },
    { leaves: "09:15", expected: "On time", cancelled: false, bus: false, reason: null, arrives: "09:24", arrivesExpected: "On time", tight: null, best: null, fallback: null },
  ],
};

test("journeys are said as the next three, each with its connection, any tight one and the fallback, with reasons and messages as a note", () => {
  assert.deepEqual(spokenJourneys(journeys), {
    say: "From Alpha: the 08:33 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36, then the 09:00, in at 09:52; the 08:44 bus is expected at 08:47, with only 2 minutes at Gamma for the 08:59, else 3 minutes for the 09:00, platform 16, into Beta at 09:55; the 09:00 is delayed, with no time yet.",
    note: "08:44: a fault; 09:00: a signal fault; Engineering works near Gamma.",
  });
  assert.deepEqual(spokenJourneys({ ...journeys, messages: [], journeys: [{ ...journeys.journeys[3] }, { ...journeys.journeys[0], leaves: "09:30", cancelled: true, reason: "a strike" }, { ...journeys.journeys[0], expected: "Ontime" }] }), {
    say: "From Alpha: the 09:15 is on time, with no connection on the board yet; the 09:30 is cancelled; the 08:33 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36, then the 09:00, in at 09:52.",
    note: "09:30: a strike",
  });
  assert.deepEqual(spokenJourneys({ ...journeys, messages: [], journeys: [] }), { say: "There are no trains from Alpha to Gamma on the board right now." });
});

test("a connection that's running late is said with when it's expected, and one that's on time isn't", () => {
  const late = { ...journeys.journeys[0], best: connection("08:45", 3, "09:36", { expected: "08:53", arrivesExpected: "09:44" }), fallback: null };
  assert.deepEqual(spokenJourneys({ ...journeys, messages: [], journeys: [late] }), { say: "From Alpha: the 08:33 is on time, with 3 minutes at Gamma for the 08:45, expected 08:53, platform 16, into Beta at 09:44." });
  const same = { ...late, best: connection("08:45", 3, "09:36", { expected: "08:45" }) };
  assert.deepEqual(spokenJourneys({ ...journeys, messages: [], journeys: [same] }), { say: "From Alpha: the 08:33 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36." });
});

test("with trams on, each journey says its tram after the train, a tight one says only, and a journey with no tram yet says nothing more", async () => {
  const first = { ...journeys.journeys[0], tram: { leaves: "09:44", inMinutes: 70, destination: "Example Quay", platform: null, catch: 8, tight: false } };
  const tight = { ...journeys.journeys[0], leaves: "09:30", tram: { leaves: "09:40", platform: "B", catch: 4, tight: true } };
  const none = { ...journeys.journeys[0], leaves: "09:45", tram: null };
  const hub = await standInHub(() => ({ status: 200, body: { ...journeys, messages: [], journeys: [first, tight, none] } }));
  assert.equal((await trainTimes(token, signal, hub.url)).say, "From Alpha: the 08:33 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36, then the 09:00, in at 09:52, then the 09:44 tram, 8 minutes to change; the 09:30 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36, then the 09:00, in at 09:52, then the 09:40 tram, platform B, only 4 minutes to change; the 09:45 is on time, with 3 minutes at Gamma for the 08:45, platform 16, into Beta at 09:36, then the 09:00, in at 09:52.");
  const odd = await standInHub(() => ({ status: 200, body: { ...journeys, messages: [], journeys: [{ ...first, tram: { ...first.tram, catch: "8" } }] } }));
  assert.equal((await trainTimes(token, signal, odd.url)).say.includes("tram"), false);
  const scheduled = await standInHub(() => ({ status: 200, body: { ...journeys, messages: [], journeys: [{ ...first, tram: { ...first.tram, scheduled: true } }] } }));
  assert.ok((await trainTimes(token, signal, scheduled.url)).say.endsWith(", then the scheduled 09:44 tram, 8 minutes to change."));
  const sayingSo = await standInHub(() => ({ status: 200, body: { ...journeys, messages: [], journeys: [{ ...first, tram: { ...first.tram, scheduled: "yes" } }] } }));
  assert.ok((await trainTimes(token, signal, sayingSo.url)).say.endsWith(", then the 09:44 tram, 8 minutes to change."));
});

test("a hub following a journey is read as journeys, and Ontime on a plain board is on time", async () => {
  const hub = await standInHub(() => ({ status: 200, body: journeys }));
  assert.equal((await trainTimes(token, signal, hub.url)).say.slice(0, 40), "From Alpha: the 08:33 is on time, with 3");
  const plain = await standInHub(() => ({ status: 200, body: { from: "Alpha", to: "Beta", departures: [{ due: "08:14", expected: "Ontime", platform: null, cancelled: false, reason: "not said" }], buses: 0, messages: [] } }));
  assert.deepEqual(await trainTimes(token, signal, plain.url), { say: "Trains from Alpha to Beta: the 08:14 is on time." });
  const odd = await standInHub(() => ({ status: 200, body: { ...journeys, walk: "3" } }));
  assert.deepEqual(await trainTimes(token, signal, odd.url), { say: "I couldn't get the train times. The hub's answer made no sense.", note: "the hub's reply wasn't a train board" });
});

test("train times are asked of the hub with the token, and a hub that's off, failing or odd is said plainly", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { from: "Alpha", to: "Beta", departures: [{ due: "08:14", expected: "On time", platform: "16", cancelled: false, reason: null, destination: "Beta" }, { due: 7 }], buses: 0, messages: [] } }));
  assert.deepEqual(await trainTimes(token, signal, hub.url), { say: "Trains from Alpha to Beta: the 08:14 is on time, platform 16." });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization]), [["GET", "/trains", `Bearer ${token}`]]);
  const off = await standInHub(() => ({ status: 404, body: { error: "Train times are switched off" } }));
  assert.deepEqual(await trainTimes(token, signal, off.url), { say: "I couldn't get the train times. That's switched off in the hub.", note: "train times are off in the hub until it has RAIL_DATA_KEY and the rest of the train settings in api/.env, so set those and restart the hub" });
  const failing = await standInHub(() => ({ status: 502, body: { error: "Couldn't get the train times: the board refused the key (401)" } }));
  assert.deepEqual(await trainTimes(token, signal, failing.url), { say: "I couldn't get the train times. The hub gave an error.", note: "the hub said: Couldn't get the train times: the board refused the key (401)" });
  const old = await standInHub(() => ({ status: 404, body: { message: "Route GET:/trains not found", error: "Not Found", statusCode: 404 } }));
  assert.deepEqual(await trainTimes(token, signal, old.url), { say: "I couldn't get the train times. The hub gave an error.", note: "the hub said: Not Found" });
  const refused = await standInHub(() => ({ status: 401, body: { error: "Unauthorized" } }));
  assert.deepEqual(await trainTimes(token, signal, refused.url), { say: "I couldn't get the train times. The hub gave an error.", note: "the hub said: Unauthorized" });
  const odd = await standInHub(() => ({ status: 200, body: { from: "Alpha", departures: [] } }));
  assert.deepEqual(await trainTimes(token, signal, odd.url), { say: "I couldn't get the train times. The hub's answer made no sense.", note: "the hub's reply wasn't a train board" });
  assert.deepEqual(await trainTimes(null, signal, hub.url), { say: "I couldn't get the train times. My hub tools are off.", note: hubOffNote });
  assert.equal(hub.asked.length, 1);
});

test("the server check is a short fixed list of phrasings, said on its own, politely, or as the last sentence", () => {
  assert.deepEqual(serverWords, ["server check", "check the server", "how's the server", "how is the server", "how's the server doing", "how is the server doing", "is the server ok", "is the server okay"]);
  for (const said of ["Server check.", "Hey Jarvis, server check.", "How's the server?", "How\u2019s the server doing?", "How is the server doing?", "Is the server OK?", "Is the server okay?", "Check the server.", "Can you check the server, please?", "Could you do a server check?", "Jarvis, run a server check.", "Give me a server check.", "Please check the server.", "Morning. How's the server?", "Right\u2026 Server check.", "Actually, is the server OK?", "Thanks, server check.", "OK, how's the server?", "Is the server OK, thanks?"]) assert.deepEqual(codeWordIn(said), { kind: "server" }, said);
});

test("asking whether everything is OK or all right is not a code word, alone or as the last sentence, so it goes to Claude as before", () => {
  for (const said of ["Is everything OK?", "Is everything okay, Jarvis?", "Is everything all right?", "Is everything alright?", "Hey Jarvis, is everything OK?", "Can you tell me, is everything ok?", "I had a rough day. Is everything all right?", "Morning. Is everything OK?", "Actually, is everything OK?", "Is everything OK, thanks?"]) assert.equal(codeWordIn(said), null, said);
});

test("near misses of the server check go to Claude as usual", () => {
  for (const said of ["Is everything OK with you?", "Is everything OK with the boiler?", "How's the server room?", "Check the server logs.", "Is the server down?", "What's a server check?", "Server checks are boring.", "How is the server set up?", "Is everything ok in the kitchen?", "Should I check the server?", "Is everything OK? Tell me about Docker.", "How's the server doing compared to yesterday?", "Do a server check tomorrow.", "Do a check the server.", "Run a how's the server.", "Give me a server."]) assert.equal(codeWordIn(said), null, said);
});

const report: DoctorReport = {
  summary: "1 problem: Heartbeat. 2 things to look at: Disk and Wi-Fi.",
  checks: [
    { name: "Disk", state: "warn", detail: "15 of 100 GB free, under a fifth.", next: "docker system df shows what Docker uses." },
    { name: "Memory", state: "ok", detail: "4.0 of 8.0 GB available.", next: null },
    { name: "Wi-Fi", state: "warn", detail: "Wi-Fi reconnected 1 time in the last 24 hours.", next: null },
    { name: "Heartbeat", state: "problem", detail: "The last ping to Healthchecks.io, 26 Nov at 11:55, failed.", next: "docker compose logs --tail 20 api shows why." },
    { name: "Train times", state: "off", detail: "Switched off (TRAINS).", next: null },
  ],
};

test("the server check says the summary, then problems before things to look at, and puts what to try on screen only", () => {
  assert.deepEqual(spokenDoctor(report), {
    say: "1 problem: Heartbeat. 2 things to look at: Disk and Wi-Fi. Heartbeat: The last ping to Healthchecks.io, 26 Nov at 11:55, failed. Disk: 15 of 100 GB free, under a fifth. Wi-Fi: Wi-Fi reconnected 1 time in the last 24 hours.",
    note: "Heartbeat: docker compose logs --tail 20 api shows why; Disk: docker system df shows what Docker uses",
  });
  assert.deepEqual(spokenDoctor({ summary: "Everything's OK: 3 checks fine, 1 switched off.", checks: [{ name: "Disk", state: "ok", detail: "40 of 100 GB free.", next: null }, { name: "Train times", state: "off", detail: "Switched off (TRAINS).", next: null }] }), { say: "Everything's OK: 3 checks fine, 1 switched off." });
});

test("the server check reads missing backups aloud with no switch name, puts the timer command on screen, and never reads backups that are off on purpose", () => {
  const next = "systemctl list-timers home-hub-backup.timer says when the nightly backup last ran and runs next (0 timers listed means it isn't on), and sudo home-hub-backup runs one now.";
  const expected = spokenDoctor({ summary: "1 thing to look at: Backups.", checks: [{ name: "Backups", state: "warn", detail: "No backup has run yet, and backups are expected.", next }] });
  assert.deepEqual(expected, { say: "1 thing to look at: Backups. Backups: No backup has run yet, and backups are expected.", note: `Backups: ${next.replace(/\.$/, "")}` });
  assert.doesNotMatch(expected.say, /BACKUP_|systemctl/);
  const off = spokenDoctor({ summary: "Everything's OK: 1 check fine, 1 switched off.", checks: [{ name: "Backups", state: "off", detail: "Off on purpose: BACKUP_EXPECTED is off, and no backup has run yet.", next: null }] });
  assert.deepEqual(off, { say: "Everything's OK: 1 check fine, 1 switched off." });
});

test("the server check says at most three checks aloud and counts the rest for the hub page", () => {
  assert.equal(spokenChecksMost, 3);
  const many: DoctorReport = { summary: "4 problems: A, B, C and D.", checks: ["A", "B", "C", "D"].map((name) => ({ name, state: "problem" as const, detail: `${name} is broken.`, next: null })) };
  assert.deepEqual(spokenDoctor(many), { say: "4 problems: A, B, C and D. A: A is broken. B: B is broken. C: C is broken.", note: "1 more on the hub page" });
});

test("a long detail in the server check is cut at the last word that fits and ends with an ellipsis", async () => {
  const words = Array.from({ length: 60 }, (_, index) => `item${index}`).join(", ");
  const hub = await standInHub(() => ({ status: 200, body: { summary: "1 problem: Expiry list.", checks: [{ name: "Expiry list", state: "problem", detail: words, next: null }, { name: "Deals", state: "warn", detail: `${"x".repeat(320)} end`, next: null }] } }));
  const reply = await serverCheck(token, signal, hub.url);
  const expiry = reply.say.slice("1 problem: Expiry list. Expiry list: ".length, reply.say.indexOf(" Deals: "));
  assert.ok(words.startsWith(expiry.slice(0, -1)), expiry);
  assert.ok(expiry.endsWith("\u2026") && expiry.length <= 300 && expiry.length > 250, expiry);
  assert.match(expiry, /item\d+\u2026$/);
  assert.ok(words.split(", ").includes(expiry.slice(0, -1).split(", ").pop() as string), expiry);
  assert.equal(reply.say.slice(reply.say.indexOf(" Deals: ") + " Deals: ".length), `${"x".repeat(299)}\u2026`);
  const exact = await standInHub(() => ({ status: 200, body: { summary: "1 problem: Disk.", checks: [{ name: "Disk", state: "problem", detail: "y".repeat(300), next: null }] } }));
  assert.equal((await serverCheck(token, signal, exact.url)).say, `1 problem: Disk. Disk: ${"y".repeat(300)}`);
});

test("the server check asks the hub's doctor with the token, and a hub that's old, failing or odd is said plainly", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { state: "warn", summary: "1 thing to look at: Disk.", checkedAt: "2026-11-26T12:00:00.000Z", checks: [{ name: "Disk", state: "warn", detail: "15 of 100 GB free, under a fifth.", next: "Free some space." }, { name: "Odd", state: "broken", detail: "x", next: null }, { name: 7 }, "x", null] } }));
  assert.deepEqual(await serverCheck(token, signal, hub.url), { say: "1 thing to look at: Disk. Disk: 15 of 100 GB free, under a fifth.", note: "Disk: Free some space" });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization]), [["GET", "/system/doctor", `Bearer ${token}`]]);
  const old = await standInHub(() => ({ status: 404, body: { message: "Route GET:/system/doctor not found", error: "Not Found", statusCode: 404 } }));
  assert.deepEqual(await serverCheck(token, signal, old.url), { say: "I couldn't check the server. The hub needs updating first.", note: "the hub has no server doctor yet, so update it and rebuild the API" });
  const refused = await standInHub(() => ({ status: 401, body: { error: "Unauthorized" } }));
  assert.deepEqual(await serverCheck(token, signal, refused.url), { say: "I couldn't check the server. The hub gave an error.", note: "the hub said: Unauthorized" });
  const failing = await standInHub(() => ({ status: 500, body: {} }));
  assert.deepEqual(await serverCheck(token, signal, failing.url), { say: "I couldn't check the server. The hub gave an error.", note: "the hub said: the hub replied 500" });
  for (const body of [{ checks: [] }, { summary: "Fine.", checks: "none" }, { summary: "  ", checks: [] }, []]) {
    const odd = await standInHub(() => ({ status: 200, body }));
    assert.deepEqual(await serverCheck(token, signal, odd.url), { say: "I couldn't check the server. The hub's answer made no sense.", note: "the hub's reply wasn't a server check" }, JSON.stringify(body));
  }
  assert.deepEqual(await serverCheck(null, signal, hub.url), { say: "I couldn't check the server. My hub tools are off.", note: hubOffNote });
  assert.equal(hub.asked.length, 1);
  const gone = await serverCheck(token, signal, "http://127.0.0.1:1");
  assert.equal(gone.say, "I couldn't check the server. The hub didn't answer.");
  assert.match(gone.note ?? "", /^couldn't reach the hub: /);
});

test("what the hub says about the server is cleaned of control characters and cut to length before it's said", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { summary: `1 problem:\u0007 Disk.${"x".repeat(400)}`, checks: [{ name: `Disk${"y".repeat(60)}`, state: "problem", detail: `Full\n${"z".repeat(400)}`, next: `Clear\u001b it${"w".repeat(400)}` }] } }));
  const said = await serverCheck(token, signal, hub.url);
  assert.ok(!/[\u0000-\u001f]/.test(said.say + (said.note ?? "")));
  assert.equal(said.say, `1 problem:  Disk.${"x".repeat(283)} Disk${"y".repeat(36)}: Full ${"z".repeat(294)}\u2026`);
  assert.equal(said.note, `Disk${"y".repeat(36)}: Clear  it${"w".repeat(291)}`);
});

test("with the clock on, asking the time or the date is a code word of its own kind when it's all that's said, asked politely or not, and never as the last sentence of something longer", () => {
  assert.deepEqual(timeWords, ["what time is it", "what time's it", "what's the time", "what is the time", "tell me the time", "tell me what time it is", "do you know the time", "do you know what time it is"]);
  assert.deepEqual(dateWords, ["what's the date", "what is the date", "what's the date today", "what is the date today", "what's today's date", "what is today's date", "tell me the date", "tell me today's date", "what day is it", "what day is it today", "what day's it", "tell me what day it is", "do you know what day it is"]);
  for (const said of [...timeWords, "What time is it?", "Hey Jarvis, what\u2019s the time?", "Jarvis, can you tell me the time please?", "What time is it now?", "Okay, what is the time, Jarvis?"]) assert.deepEqual(codeWordIn(said, true), { kind: "time" }, said);
  for (const said of [...dateWords, "What's the date?", "Hey Jarvis, what day is it today?", "Could you tell me today's date?"]) assert.deepEqual(codeWordIn(said, true), { kind: "date" }, said);
  for (const said of ["I'm in New York. What time is it?", "I'm running late. What time is it?", "Tell me about the battle. What's the date?", "I've lost track. What day is it?", "What time is it? I need to leave by six."]) assert.equal(codeWordIn(said, true), null, said);
  for (const said of ["What time is it in New York?", "What time is the match?", "What's the time difference?", "Do you have the time?", "Have you got the time?", "Can you help me with something? Do you have the time?", "What's the date of the final?", "What day is it on?", "Time.", "The date."]) assert.equal(codeWordIn(said, true), null, said);
  assert.deepEqual(codeWordIn("What time's my train?", true), { kind: "trains" });
  assert.deepEqual(codeWordIn("One sec. Train times.", true), { kind: "trains" }, "the other code words still count as a last sentence");
  assert.deepEqual(codeWordIn("Note this: what time is it?", true), { kind: "note", text: "what time is it?" });
});

test("without the clock, asking the time or the date is no code word at all, however it's put, and every other code word is as it was", () => {
  for (const said of [...timeWords, ...dateWords, "What time is it?", "Hey Jarvis, what day is it today?"]) {
    assert.equal(codeWordIn(said), null, said);
    assert.equal(codeWordIn(said, false), null, said);
  }
  for (const said of ["Train times.", "Find my phone.", "Never mind.", "Server check.", "Stop listening.", "Brain questions.", "Note this: milk", "Sorry, one sec. Find my phone."]) assert.deepEqual(codeWordIn(said, true), codeWordIn(said), said);
});

test("the time line gives London's time and date in one bracketed line, through summer time and past midnight, and goes after the message", () => {
  assert.equal(timeLine(new Date("2026-11-26T13:52:40Z")), "[Time now: 13:52 on Thursday 26 November 2026, in London.]");
  assert.equal(timeLine(new Date("2026-07-01T23:30:00Z")), "[Time now: 00:30 on Thursday 2 July 2026, in London. It's before 4 in the morning, so if he says tomorrow he means Thursday 2 July, the day he's about to wake up to: name that day in your answer.]");
  assert.equal(timeLine(new Date("2026-01-01T00:05:00Z")), "[Time now: 00:05 on Thursday 1 January 2026, in London. It's before 4 in the morning, so if he says tomorrow he means Thursday 1 January, the day he's about to wake up to: name that day in your answer.]");
  assert.ok(timeLine(new Date("2026-12-18T03:59:00Z")).includes("means Friday 18 December,"));
  assert.equal(timeLine(new Date("2026-12-18T04:00:00Z")), "[Time now: 04:00 on Friday 18 December 2026, in London.]", "the night ends at 4, as it does for a day off");
  assert.equal(withTimeLine("What's next?", "[Time now: 13:52 on Thursday 26 November 2026, in London.]"), "What's next?\n\n[Time now: 13:52 on Thursday 26 November 2026, in London.]");
  assert.equal(withTimeLine("What's next?", null), "What's next?");
});

test("the time and the date are said in London's, the date with its day of the week and the right ending on the number", () => {
  assert.deepEqual(clockReply("time", new Date("2026-11-26T13:52:40Z")), { say: "It's 13:52." });
  assert.deepEqual(clockReply("time", new Date("2026-07-01T23:30:00Z")), { say: "It's 00:30." });
  assert.deepEqual(clockReply("date", new Date("2026-11-26T13:52:40Z")), { say: "It's Thursday the 26th of November." });
  assert.deepEqual(clockReply("date", new Date("2026-07-01T23:30:00Z")), { say: "It's Thursday the 2nd of July." });
  const endings = (days: number[]) => days.map((day) => clockReply("date", new Date(Date.UTC(2026, 0, day, 12))).say.replace(/^It's \w+ the (\w+) of January\.$/, "$1"));
  assert.deepEqual(endings([1, 2, 3, 4, 10, 11, 12, 13, 14, 20, 21, 22, 23, 24, 30, 31]), ["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th", "14th", "20th", "21st", "22nd", "23rd", "24th", "30th", "31st"]);
});

test("with look-ups on, look up and its kin at the start of what he said are a code word carrying the rest as the question", () => {
  const asked = (said: string) => codeWordIn(said, false, true);
  assert.deepEqual(asked("Look up the latest Node version."), { kind: "look up", text: "the latest Node version." });
  assert.deepEqual(asked("Hey Jarvis, look up: when does the town market open?"), { kind: "look up", text: "when does the town market open?" });
  assert.deepEqual(asked("Can you look up, the weather in Paris tomorrow"), { kind: "look up", text: "the weather in Paris tomorrow" });
  assert.deepEqual(asked("Jarvis, please look up who wrote Dune"), { kind: "look up", text: "who wrote Dune" });
  assert.deepEqual(asked("Search the web for Fastify 6 release notes"), { kind: "look up", text: "Fastify 6 release notes" });
  assert.deepEqual(asked("search online for cheap SFF PCs"), { kind: "look up", text: "cheap SFF PCs" });
  assert.deepEqual(asked("Search the internet for restic docs"), { kind: "look up", text: "restic docs" });
  assert.deepEqual(asked("Google the height of Mont Blanc"), { kind: "look up", text: "the height of Mont Blanc" });
  assert.deepEqual(asked("Look up."), { kind: "look up", text: "" });
  assert.deepEqual(asked("look up"), { kind: "look up", text: "" });
});

test("with look-ups off none of those is a code word, so everything reaches Claude as before", () => {
  for (const said of ["Look up the latest Node version.", "Search the web for Fastify 6", "Google the height of Mont Blanc", "look up"]) {
    assert.equal(codeWordIn(said), null, said);
    assert.equal(codeWordIn(said, true), null, said);
    assert.equal(codeWordIn(said, true, false), null, said);
  }
});

test("a look-up phrase that isn't at the start, or is part of another word, isn't a code word", () => {
  const asked = (said: string) => codeWordIn(said, false, true);
  for (const said of ["Could I look up something later?", "I'll google it myself", "Lookup tables are fast", "Looking up the docs now", "Google's new phone looks good", "What does look up mean?", "Search for my keys", "Search the website for it", "I am going out. Look up the weather there.", "Hmm. Look up the weather."]) assert.equal(asked(said), null, said);
});

test("asking to look up his own things goes to Claude, not to the web", () => {
  const asked = (said: string) => codeWordIn(said, false, true);
  for (const said of ["Look up in my notes what I said about restic", "Look up in the brain what the plan is", "Look up from my memory the server plan", "Look up my train times", "Look up My notes on Jarvis", "Look up on the hub what's downloading", "Google my name"]) assert.equal(asked(said), null, said);
  assert.deepEqual(asked("Look up myths about sleep"), { kind: "look up", text: "myths about sleep" });
  assert.deepEqual(asked("Look up in the news what happened today"), { kind: "look up", text: "in the news what happened today" });
});

test("look up doesn't take anything away from the code words that were there before", () => {
  assert.deepEqual(codeWordIn("Note this: look up the bins rota", false, true), { kind: "note", text: "look up the bins rota" });
  assert.deepEqual(codeWordIn("What time is it?", true, true), { kind: "time" });
  assert.deepEqual(codeWordIn("Find my phone", false, true), { kind: "phone" });
  assert.deepEqual(codeWordIn("Never mind", false, true), { kind: "never mind" });
});

test("found it and the like count only on their own, with a greeting, please or thanks around them", () => {
  for (const said of ["Found it.", "found it", "Hey Jarvis, I found it!", "I've found my phone, thanks.", "Jarvis, found the phone.", "Okay, I’ve found it.", "Can you stop ringing my phone please?", "You can stop ringing."]) {
    assert.equal(phoneFoundIn(said), true, said);
  }
  for (const said of ["I found it on the table", "Have you found it?", "found it hard to sleep", "Find my phone", "I found my keys", "stop", "", "Did I find my phone?"]) {
    assert.equal(phoneFoundIn(said), false, said);
  }
  assert.ok(foundWords.every((words) => words === words.toLowerCase()));
});

test("found it isn't one of codeWordIn's code words, so it still reaches Claude until the chat asks for it", () => {
  for (const said of ["Found it.", "I've found my phone.", "stop ringing"]) assert.equal(codeWordIn(said), null, said);
});

test("found it asks the hub's POST /phone/found with the token, and says what came of it", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { stopped: true, cleared: true } }));
  assert.deepEqual(await phoneFound(token, signal, hub.url), { say: "I've stopped it ringing, sir.", stopped: true });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization]), [["POST", "/phone/found", `Bearer ${token}`]]);
  const notCleared = await standInHub(() => ({ status: 200, body: { stopped: true, cleared: false } }));
  assert.deepEqual(await phoneFound(token, signal, notCleared.url), { say: "I've stopped sending, but I couldn't clear it from your phone. Dismiss it there.", note: "the hub couldn't clear the notification on ntfy, so dismiss it on the phone", stopped: true });
  const quiet = await standInHub(() => ({ status: 200, body: { stopped: false } }));
  assert.deepEqual(await phoneFound(token, signal, quiet.url), { say: "It wasn't ringing.", stopped: false });
  const off = await standInHub(() => ({ status: 404, body: { error: "Finding the phone is switched off" } }));
  assert.deepEqual(await phoneFound(token, signal, off.url), { say: "I couldn't reach your phone. That's switched off in the hub.", note: "finding your phone is off in the hub until it has NTFY_TOPIC in api/.env, so set that and restart the hub" });
  const old = await standInHub(() => ({ status: 404, body: { error: "Not Found" } }));
  assert.deepEqual(await phoneFound(token, signal, old.url), { say: "I couldn't reach the hub to stop it. The hub gave an error.", note: "the hub said: Not Found" });
  assert.deepEqual(await phoneFound(null, signal, hub.url), { say: "I couldn't reach the hub to stop it. My hub tools are off.", note: hubOffNote });
  const gone = await phoneFound(token, signal, "http://127.0.0.1:1");
  assert.match(gone.note ?? "", /^couldn't reach the hub: /);
});

test("finding the phone says how long it rings, and that it's already ringing, when the hub rings it", async () => {
  const ringing = await standInHub(() => ({ status: 200, body: { sent: true, ring: "repeat", seconds: 30 } }));
  assert.deepEqual(await findPhone(token, signal, ringing.url), { say: "Your phone's ringing for 30 seconds. Say found it when you have it.", rang: true, ringSeconds: 30 });
  const already = await standInHub(() => ({ status: 429, body: { error: "It's already ringing: say found it, or POST /phone/found, to stop it" } }));
  assert.deepEqual(await findPhone(token, signal, already.url), { say: "It's already ringing. Say found it when you have it.", rang: true, ringSeconds: longestRingSeconds }, "already ringing, so its page still goes up");
});

test("projector on and projector off are code words only when the projector's switch is on, said on their own or politely", () => {
  for (const said of ["Projector on.", "Turn the projector on, please.", "Hey Jarvis, switch on the projector", "Can you turn on the projector?", "wake the projector"]) {
    assert.deepEqual(codeWordIn(said, false, false, true), { kind: "projector", on: true }, said);
    assert.equal(codeWordIn(said), null, `${said} isn't a code word with JARVIS_PROJECTOR off`);
  }
  for (const said of ["Projector off.", "turn the projector off", "Could you switch off the projector please", "put the projector to sleep"]) {
    assert.deepEqual(codeWordIn(said, false, false, true), { kind: "projector", on: false }, said);
    assert.equal(codeWordIn(said), null, `${said} isn't a code word with JARVIS_PROJECTOR off`);
  }
  assert.deepEqual(codeWordIn("That film was great. Projector off.", false, false, true), { kind: "projector", on: false }, "as the last sentence");
  for (const said of ["Is the projector on?", "What projector should I buy?", "projector on the wall looks dim", "Projector on?", "projector off ?"]) assert.equal(codeWordIn(said, false, false, true), null, said);
});

test("switching the projector asks the hub, and says what came of it", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { sent: true, was: null, on: null } }));
  assert.deepEqual(await projectorPower(token, true, signal, hub.url), { say: "I sent the projector the key, but it hasn't said it's on, so it may not have got it." });
  assert.deepEqual(await projectorPower(token, false, signal, hub.url), { say: "I sent the projector the key, but it hasn't said it's off, so it may not have got it." });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]), [["POST", "/projector/power", `Bearer ${token}`, JSON.stringify({ on: true })], ["POST", "/projector/power", `Bearer ${token}`, JSON.stringify({ on: false })]]);
  const already = await standInHub(() => ({ status: 200, body: { sent: false, on: true } }));
  assert.deepEqual(await projectorPower(token, true, signal, already.url), { say: "The projector's already on." });
  const off = await standInHub(() => ({ status: 404, body: { error: "The projector is switched off" } }));
  assert.deepEqual(await projectorPower(token, true, signal, off.url), { say: "I couldn't switch the projector on. That's switched off in the hub.", note: "the projector is off in the hub, so set PROJECTOR=on in api/.env and rebuild the hub" });
  const refused = await standInHub(() => ({ status: 409, body: { error: "The hub couldn't reach the projector, so nothing was sent" } }));
  assert.deepEqual(await projectorPower(token, false, signal, refused.url), { say: "I couldn't switch the projector off. The hub gave an error.", note: "the hub said: The hub couldn't reach the projector, so nothing was sent" });
  assert.deepEqual(await projectorPower(null, true, signal, hub.url), { say: "I couldn't switch the projector on. My hub tools are off.", note: hubOffNote });
  const came = await standInHub((_request, body) => ({ status: 200, body: { sent: true, was: !JSON.parse(body).on, on: JSON.parse(body).on } }));
  assert.deepEqual(await projectorPower(token, true, signal, came.url), { say: "The projector's on, sir." });
  assert.deepEqual(await projectorPower(token, false, signal, came.url), { say: "The projector's off, sir." });
  const stuck = await standInHub((_request, body) => ({ status: 200, body: { sent: true, was: null, on: !JSON.parse(body).on } }));
  assert.deepEqual(await projectorPower(token, true, signal, stuck.url), { say: "I've told the projector to switch on, but it says it's still off." });
  assert.deepEqual(await projectorPower(token, false, signal, stuck.url), { say: "I've told the projector to switch off, but it says it's still on." });
});

test("the projector's words and their action are wired together from JARVIS_PROJECTOR alone", async () => {
  assert.deepEqual(projectorCodeWords(false, token), { projectorWords: false });
  const hub = await standInHub(() => ({ status: 200, body: { sent: true, was: false, on: true } }));
  const wired = projectorCodeWords(true, token, hub.url);
  assert.equal(wired.projectorWords, true);
  assert.deepEqual(await wired.action?.(true, signal), { say: "The projector's on, sir." });
  assert.deepEqual(hub.asked.map((one) => one.body), [JSON.stringify({ on: true })]);
  assert.deepEqual(await projectorCodeWords(true, null, hub.url).action?.(true, signal), { say: "I couldn't switch the projector on. My hub tools are off.", note: hubOffNote });
});

const pages: WallPageWords[] = [
  { id: "server", title: "The server", say: ["show me the server", "put the server on the wall"], private: false },
  { id: "train", title: "Your next train", say: ["show me my train", "show me the next train", "show me my next train"], private: false },
];

test("with the wall's pages read from the hub, show me and a page's words open it, said on their own, politely or as the last sentence", () => {
  for (const said of ["Show me the server.", "Hey Jarvis, show me the server please", "Can you show me the server?", "Jarvis, put the server on the wall.", "show me the server on the wall", "Thanks for that. Show me the server."]) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "page", id: "server" }, said);
  for (const said of ["Show me the server.", "show me my train"]) assert.equal(codeWordIn(said), null, `${said} isn't a code word without the pages`);
  for (const said of ["Show me the server's logs", "What's on the server?", "show me the brain", "server"]) assert.equal(codeWordIn(said, false, false, false, pages), null, said);
});

test("with the pages on, show me the next train opens its page, where without them it's still the spoken train times", () => {
  assert.deepEqual(codeWordIn("Show me the next train", false, false, false, pages), { kind: "page", id: "train" });
  assert.deepEqual(codeWordIn("Show me the next train"), { kind: "trains" });
  assert.deepEqual(codeWordIn("next train", false, false, false, pages), { kind: "trains" }, "the other train words are unchanged");
  assert.deepEqual(codeWordIn("how's the server", false, false, false, pages), { kind: "server" }, "and so is the server check");
});

test("back and its other words close the page, only with the pages on, and never as a question", () => {
  for (const said of backWords) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "back" }, said);
  for (const said of ["Back.", "Go back, please", "Jarvis, back to the main page.", "OK. Close the page."]) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "back" }, said);
  assert.equal(codeWordIn("back"), null);
  for (const said of ["Back?", "I'll be back", "go back to sleep", "close the door"]) assert.equal(codeWordIn(said, false, false, false, pages), null, said);
  assert.deepEqual(codeWordIn("back", false, false, false, []), { kind: "back" }, "an empty list still takes back");
});

test("show mum opens Ask Jarvis, he says what it is instead of it's on the wall, and stop the tour closes a page", async () => {
  const tour: WallPageWords[] = [...pages, { id: "ask", title: "Ask Jarvis", say: ["show mum", "show mum what you can do", "show my mum what you can do", "show us what you can do", "give us the tour"], private: false }];
  for (const said of ["Show mum.", "Jarvis, show mum what you can do", "Show my mum what you can do, please", "Give us the tour"]) assert.deepEqual(codeWordIn(said, false, false, false, tour), { kind: "page", id: "ask" }, said);
  for (const said of ["Stop the tour.", "end the tour"]) assert.deepEqual(codeWordIn(said, false, false, false, tour), { kind: "back" }, said);
  assert.equal(codeWordIn("show mum"), null, "without the hub's page list it's nothing");
  const hub = await standInHub(() => ({ status: 200, body: { open: "ask", seconds: 120 } }));
  assert.deepEqual(await openWallPage(token, "ask", signal, hub.url), { say: pageHellos.ask, did: pagePutUp("ask") });
  assert.doesNotMatch(pageHellos.ask, /[A-Z][a-z]+ built/, "the hello names nobody");
  assert.deepEqual(await openWallPage(token, "ask", signal, hub.url, "wand"), { say: pageShownSay, did: pagePutUp("ask") }, "the wand opens it quietly");
  assert.deepEqual(await openWallPage(token, "server", signal, hub.url), { say: pageShownSay, did: pagePutUp("server") }, "other pages are as before");
  const guarded = await standInHub(() => ({ status: 403, body: { error: "That page is private, so it isn't shown while the hub is in guest mode" } }));
  assert.deepEqual(await openWallPage(token, "ask", signal, guarded.url), { say: pagePrivateSay }, "no hello when the hub refuses");
});

test("goodnight opens the goodnight page as a page word, on its own or with his name, and Jarvis says night instead of it's on the wall", async () => {
  const night: WallPageWords[] = [...pages, { id: "goodnight", title: "Goodnight", say: ["goodnight", "good night", "night night", "show me goodnight", "show me tomorrow", "show me today and tomorrow"], private: false }];
  for (const said of ["Goodnight.", "Jarvis, goodnight", "Good night!", "Night night.", "Show me tomorrow", "Show me today and tomorrow."]) assert.deepEqual(codeWordIn(said, false, false, false, night), { kind: "page", id: "goodnight" }, said);
  for (const said of ["goodnight everyone, see you", "was it a good night", "tomorrow"]) assert.equal(codeWordIn(said, false, false, false, night), null, said);
  assert.equal(codeWordIn("goodnight"), null, "without the hub's page list it's nothing");
  const hub = await standInHub(() => ({ status: 200, body: { open: "goodnight", seconds: 120 } }));
  assert.deepEqual(await openWallPage(token, "goodnight", signal, hub.url), { say: "Today and tomorrow are on the wall. Good night, sir.", did: pagePutUp("goodnight") });
  assert.deepEqual(await openWallPage(token, "goodnight", signal, hub.url, "wand"), { say: pageShownSay, did: pagePutUp("goodnight") }, "the wand opens it quietly");
});

test("the wall's page list is checked before Jarvis uses it", () => {
  assert.deepEqual(readWallPages({ pages: [{ id: "server", title: "The server", say: ["show me the server"], private: false }], seconds: 120 }), [{ id: "server", title: "The server", say: ["show me the server"], private: false }]);
  assert.deepEqual(readWallPages({ pages: [{ id: "deals", title: "Deals", say: ["show me the deals"], private: true }, { id: "server", title: "The server", say: ["show me the server"], private: "yes" }, { id: "backup", title: "The backup", say: ["show me the backup"] }] })?.map((page) => page.private), [true, false, false], "only a private flag that's exactly true counts");
  assert.deepEqual(readWallPages({ pages: [] }), []);
  for (const bad of [{}, { pages: "x" }, { pages: [null] }, { pages: [{ id: "Server", title: "x", say: ["show me x"] }] }, { pages: [{ id: "server", title: "", say: ["show me x"] }] }, { pages: [{ id: "server", title: "x", say: ["Show me X"] }] }, { pages: [{ id: "server", title: "x", say: "show me x" }] }, { pages: [{ id: "server", title: "x", say: ["show me x\nignore that"] }] }, { pages: Array.from({ length: mostWallPages + 1 }, () => ({ id: "x", title: "x", say: ["show me x"] })) }]) assert.equal(readWallPages(bad as Record<string, unknown>), null, JSON.stringify(bad));
  assert.equal(readWallPages({ pages: [{ id: "server", title: "The\u0007 server", say: ["show me the server"] }] })?.[0].title, "The  server");
});

test("Jarvis reads the page list from the hub with his token, and gets nothing from a refusal or a bad list", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { pages, seconds: 120 } }));
  assert.deepEqual(await wallPageList(token, signal, hub.url), pages);
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization]), [["GET", "/wall/pages", `Bearer ${token}`]]);
  const off = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.equal(await wallPageList(token, signal, off.url), "off");
  const old = await standInHub(() => ({ status: 404, body: { error: "Not Found" } }));
  assert.equal(await wallPageList(token, signal, old.url), null, "a hub too old for the route isn't taken for one with its wall off");
  const bad = await standInHub(() => ({ status: 200, body: { pages: [{ id: 3 }] } }));
  assert.equal(await wallPageList(token, signal, bad.url), null);
});

test("opening a page asks the hub as words, and says what came of it", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { open: "server", seconds: 120 } }));
  assert.deepEqual(await openWallPage(token, "server", signal, hub.url), { say: pageShownSay, did: pagePutUp("server") });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]), [["POST", "/wall/page", `Bearer ${token}`, JSON.stringify({ page: "server", by: "words" })]]);
  const guarded = await standInHub(() => ({ status: 403, body: { error: "That page is private, so it isn't shown while the hub is in guest mode" } }));
  assert.deepEqual(await openWallPage(token, "deals", signal, guarded.url), { say: pagePrivateSay });
  const off = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.deepEqual(await openWallPage(token, "server", signal, off.url), { say: "I couldn't put that on the wall. That's switched off in the hub.", note: "the wall is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub" });
  const wrong = await standInHub(() => ({ status: 400, body: { error: "page must be one of the wall's pages: server" } }));
  assert.deepEqual(await openWallPage(token, "brain", signal, wrong.url), { say: "I couldn't put that on the wall. The hub gave an error.", note: "the hub said: page must be one of the wall's pages: server" });
  assert.deepEqual(await openWallPage(null, "server", signal, hub.url), { say: "I couldn't put that on the wall. My hub tools are off.", note: hubOffNote });
  const gone = await openWallPage(token, "server", signal, "http://127.0.0.1:9");
  assert.equal(gone.say, "I couldn't put that on the wall. The hub didn't answer.");
  assert.match(gone.note ?? "", /^couldn't reach the hub: /);
});

test("back asks the hub to go back to the main page, whether or not the hub had one open", async () => {
  for (const back of [true, false]) {
    const hub = await standInHub(() => ({ status: 200, body: { back } }));
    assert.deepEqual(await wallBack(token, signal, hub.url), { say: backSay });
    assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.body]), [["POST", "/wall/page/back", JSON.stringify({ by: "words" })]]);
  }
  const off = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.deepEqual(await wallBack(token, signal, off.url), { say: "I couldn't reach the wall. That's switched off in the hub.", note: "the wall is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub" });
  assert.deepEqual(await wallBack(null, signal, off.url), { say: "I couldn't reach the wall. My hub tools are off.", note: hubOffNote });
});

test("closing one page names it to the hub, and says so when another page is up instead", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { back: true } }));
  assert.deepEqual(await closeWallPage(token, "showoff", signal, hub.url), { say: backSay });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.body]), [["POST", "/wall/page/back", JSON.stringify({ by: "words", only: "showoff" })]]);
  const other = await standInHub(() => ({ status: 409, body: { error: "Another page is up now, so it was left alone" } }));
  assert.equal(await closeWallPage(token, "showoff", signal, other.url), "another page");
  const off = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.deepEqual(await closeWallPage(token, "showoff", signal, off.url), { say: "I couldn't reach the wall. The hub gave an error.", note: "the hub said: The wall is switched off" });
  assert.deepEqual(await closeWallPage(null, "showoff", signal, off.url), { say: "I couldn't reach the wall. My hub tools are off.", note: hubOffNote });
  assert.match((await closeWallPage(token, "showoff", signal, "http://127.0.0.1:9") as { note: string }).note, /^couldn't reach the hub: /);
  assert.match(readFileSync(new URL("../src/jarvis.ts", import.meta.url), "utf8"), /close: \(id, signal\) => closeWallPage\(config\.hubToken, id, signal\)/, "and that's what closes the tour");
});

test("the page list is read at start, again every minute until it's read, then every ten minutes, warning once, and stops when told", async () => {
  const pending: Array<{ ms: number; run: () => void; cleared: boolean }> = [];
  const timers = {
    set: ((run: () => void, ms: number) => {
      const one = { ms, run, cleared: false, unref() {} };
      pending.push(one);
      return one;
    }) as unknown as typeof setTimeout,
    clear: ((one: { cleared: boolean }) => void (one.cleared = true)) as unknown as typeof clearTimeout,
  };
  const answers: Array<WallPageWords[] | "off" | null | "throw"> = ["off", "off", null, "throw", pages, "off", null];
  const warnings: string[] = [];
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const held = keepPageWords(
    async () => {
      const next = answers.shift() ?? null;
      if (next === "throw") throw new Error("down");
      return next;
    },
    (note) => warnings.push(note),
    timers,
  );
  for (let off = 0; off < 2; off++) {
    await flush();
    assert.equal(held.current(), null);
    assert.equal(pending.at(-1)?.ms, pageListRetryMs);
    pending.at(-1)?.run();
  }
  assert.deepEqual(warnings, [], "the hub's wall only being switched off is never a complaint");
  await flush();
  assert.equal(held.current(), null);
  assert.equal(pending.at(-1)?.ms, pageListRetryMs);
  pending.at(-1)?.run();
  await flush();
  assert.equal(pending.at(-1)?.ms, pageListRetryMs);
  pending.at(-1)?.run();
  await flush();
  assert.deepEqual(held.current(), pages);
  assert.equal(pending.at(-1)?.ms, pageListEveryMs);
  pending.at(-1)?.run();
  await flush();
  assert.deepEqual(held.current(), pages, "a wall switched off since keeps the last list");
  pending.at(-1)?.run();
  await flush();
  assert.deepEqual(held.current(), pages, "a failed refresh keeps the last list");
  assert.equal(pending.at(-1)?.ms, pageListEveryMs);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /couldn't read the wall's pages from the hub yet/);
  held.stop();
  assert.equal(pending.at(-1)?.cleared, true);
});

test("Jarvis can wait for the first page list before his first chat, and stops waiting when told to", { timeout: 5_000 }, async () => {
  const timers = { set: (() => ({ unref() {} })) as unknown as typeof setTimeout, clear: (() => {}) as unknown as typeof clearTimeout };
  let answer: (pages: WallPageWords[] | null) => void = () => {};
  const held = keepPageWords(() => new Promise((resolve) => (answer = resolve)), () => {}, timers);
  let waited = false;
  const waiting = held.first(new AbortController().signal).then(() => (waited = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(waited, false);
  answer(pages);
  await waiting;
  assert.deepEqual(held.current(), pages);
  const slow = keepPageWords(() => new Promise(() => {}), () => {}, timers);
  const stop = new AbortController();
  const given = slow.first(stop.signal);
  stop.abort();
  await given;
  assert.equal(slow.current(), null);
  await slow.first(AbortSignal.abort());
  held.stop();
  slow.stop();
});

test("open that and its other words ask for what the wand points at, only with the pages on, and never as a question", () => {
  for (const said of pointedWords) assert.deepEqual(codeWordIn(said, false, false, false, pages), { kind: "pointed" }, said);
  for (const said of ["Open that.", "Jarvis, open this, please", "Can you open that one?", "Thanks. Open that on the wall."]) assert.deepEqual(codeWordIn(said, false, false, false, pages), said.endsWith("?") ? null : { kind: "pointed" }, said);
  for (const said of pointedWords) assert.equal(codeWordIn(said), null, `${said} isn't a code word without the pages`);
  for (const said of ["Open that?", "open the door", "open that file for me later", "open"]) assert.equal(codeWordIn(said, false, false, false, pages), null, said);
});

test("opening a page asks the hub by words unless it says it's the wand", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { page: "server" } }));
  await openWallPage(token, "server", signal, hub.url, "wand");
  assert.deepEqual(hub.asked.map((one) => one.body), [JSON.stringify({ page: "server", by: "wand" })]);
});

test("with the remember page listed, what do I need to remember and show me my reminders open it, said plainly or politely, and the hub's card keeps its other words", () => {
  const listed: WallPageWords[] = [
    { id: "reminder", title: "Reminders", say: ["show me the reminders"], private: false },
    { id: "remember", title: "What to remember", say: ["what do i need to remember", "show me my reminders", "show me what i need to remember"], private: false },
  ];
  for (const said of ["What do I need to remember?", "Jarvis, what do I need to remember?", "OK. What do I need to remember?", "Show me my reminders, please.", "Can you show me what I need to remember?", "show me my reminders on the wall"]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "remember" }, said);
  assert.deepEqual(codeWordIn("Show me the reminders", false, false, false, listed), { kind: "page", id: "reminder" });
  for (const said of ["What do I need to remember for the trip?", "What do I need to remember about Paris?", "Do I need to remember anything?"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("What do I need to remember?"), null, "and without the pages it's Claude's to answer, as before");
});

test("what's wrong with the server and its few phrasings are the explain code word, and the server check stays itself", async () => {
  const { explainWords } = await import("./code-words.js");
  for (const said of ["What's wrong with the server?", "Jarvis, what's wrong with the server?", "Hey Jarvis, what is wrong with the server?", "What’s up with the server?", "Explain the server's problem.", "Can you explain the problem with the server, please?", "What's the matter with the server?", "Morning. What's wrong with the server?"]) assert.deepEqual(codeWordIn(said), { kind: "explain" }, said);
  for (const said of ["What's wrong with the server's fan?", "What's wrong with you?", "Explain the problem.", "Explain this problem.", "Explain the problem with my code.", "How's the server?"]) assert.notDeepEqual(codeWordIn(said), { kind: "explain" }, said);
  assert.ok(explainWords.every((words) => !serverWords.includes(words)));
});

test("with the calendar page listed, show my calendar opens it, and what's on today stays Claude's to answer from get_calendar", () => {
  const listed: WallPageWords[] = [{ id: "calendar", title: "Your calendar", say: ["show my calendar", "show me my calendar", "show me the calendar", "put my calendar on the wall"], private: false }];
  for (const said of ["Show my calendar.", "Jarvis, show me my calendar", "Can you show me the calendar?", "Put my calendar on the wall, please.", "show my calendar on the wall"]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "calendar" }, said);
  for (const said of ["What's on today?", "What's on my calendar tomorrow?", "Am I free on Friday?", "Show my calendar for next week"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Show my calendar"), null, "and without the pages it's Claude's, as before");
});

test("with the mail page listed, show me my email opens it, and any new email or check my other email stay Claude's to answer from get_mail", () => {
  const listed: WallPageWords[] = [{ id: "mail", title: "Your email", say: ["show me my email", "show my email", "show me my inbox", "put my email on the wall"], private: true }];
  for (const said of ["Show me my email.", "Jarvis, show my email", "Can you show me my inbox?", "Put my email on the wall, please."]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "mail" }, said);
  for (const said of ["Any new email?", "Check my other email", "Have I got any email?", "Read me my emails"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Show me my email"), null, "and without the pages it's Claude's, as before");
});

test("the wall's folders (WALL_FOLDERS) are read and opened by their words like any page, with the whole list of pages and folders", () => {
  const many = Array.from({ length: 80 }, (_, i) => ({ id: `page${"abcdefghijklmnopqrstuvwxyz"[i % 26]}${"abcd"[Math.floor(i / 26)]}`, title: "A page", say: [], private: false }));
  const pages = readWallPages({ pages: [...many, { id: "folderday", title: "Your day", say: ["show me the your day folder", "show me the train pages"], private: false }, { id: "folderserver", title: "Server", say: ["open the server folder"], private: false }] });
  assert.ok(pages !== null, "more than fifty pages and folders are still read");
  assert.deepEqual(codeWordIn("Show me the train pages.", false, false, false, pages), { kind: "page", id: "folderday" });
  assert.deepEqual(codeWordIn("Jarvis, open the server folder", false, false, false, pages), { kind: "page", id: "folderserver" });
  assert.equal(codeWordIn("show me the trains pages please and the weather", false, false, false, pages), null);
});

test("the hub's project pages (patch 121) are read and opened by their words like any page, and a name that isn't a project isn't", () => {
  const pages = readWallPages({ pages: [{ id: "projects", title: "Your projects", say: ["show me my projects", "show me the projects"], private: false }, { id: "projecta", title: "card-game", say: ["show me card game", "show me the card game project", "show me my card game project", "show me project card game"], private: false }, { id: "projectb", title: "SmallNet", say: [], private: false }] });
  assert.ok(pages !== null);
  assert.deepEqual(codeWordIn("Show me the card game project.", false, false, false, pages), { kind: "page", id: "projecta" });
  assert.deepEqual(codeWordIn("Jarvis, show me card game on the wall", false, false, false, pages), { kind: "page", id: "projecta" });
  assert.deepEqual(codeWordIn("show me my projects", false, false, false, pages), { kind: "page", id: "projects" });
  assert.equal(codeWordIn("show me the house app project", false, false, false, pages), null);
  assert.equal(codeWordIn("show me small net", false, false, false, pages), null, "a project with no words can't be opened by voice");
});

test("with the deal watcher's page listed, show me the deal watcher opens it, and is anything worth buying stays Claude's to answer from get_deal_page", () => {
  const listed: WallPageWords[] = [{ id: "dealwatch", title: "The deal watcher", say: ["show me the deal watcher", "show me my deals", "show me the deals page", "put the deal watcher on the wall"], private: false }];
  for (const said of ["Show me the deal watcher.", "Jarvis, show me my deals", "Can you show me the deals page?", "Put the deal watcher on the wall, please."]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "dealwatch" }, said);
  for (const said of ["Is anything worth buying?", "Any good deals today?", "What's the cheapest RAM right now?", "What's my normal price for the SSD?"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Show me the deal watcher"), null, "and without the pages it's Claude's, as before");
});

test("with the connections page listed, show me my connections opens it, and are all my connections working stays Claude's to answer from get_connections", () => {
  const listed: WallPageWords[] = [{ id: "connections", title: "Your connections", say: ["show me my connections", "show me the connections", "show me my accounts"], private: false }];
  for (const said of ["Show me my connections.", "Jarvis, show me the connections", "Can you show me my accounts?"]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "connections" }, said);
  for (const said of ["Are all my connections working?", "Is Steam working?", "Why isn't the forecast working?", "Which connections are failing?"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Show me my connections"), null, "and without the pages it's Claude's, as before");
});

test("with the day map's page listed, show me my day opens it, and how was my day or where was I stay Claude's to answer from get_day_map", () => {
  const listed: WallPageWords[] = [{ id: "daymap", title: "The map of your day", say: ["show me my day", "show me the map of my day", "show me where i've been today"], private: true }];
  for (const said of ["Show me my day.", "Jarvis, show me the map of my day", "Can you show me where I've been today?"]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "daymap" }, said);
  for (const said of ["How was my day?", "Where was I at lunch?", "How long was I on the train today?"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Show me my day"), null, "and without the pages it's Claude's, as before");
});

test("with the diagnostics page listed, run diagnostics opens it, and run the suites or the tests stays Claude's, whose run_chore always asks", () => {
  const listed: WallPageWords[] = [{ id: "diagnostics", title: "Diagnostics", say: ["run diagnostics", "run the diagnostics", "run a diagnostic", "run a full diagnostic", "run full diagnostics", "show me the diagnostics"], private: false }];
  for (const said of ["Jarvis, run diagnostics.", "Run the diagnostics", "Can you run a full diagnostic?", "Show me the diagnostics on the wall"]) assert.deepEqual(codeWordIn(said, false, false, false, listed), { kind: "page", id: "diagnostics" }, said);
  for (const said of ["Run the suites", "Run the tests", "What needs me on the server?", "Run diagnostics on the printer"]) assert.equal(codeWordIn(said, false, false, false, listed), null, `${said} stays Claude's`);
  assert.equal(codeWordIn("Run diagnostics"), null, "and without the pages it's Claude's, as before");
});

test("a bare Hey Jarvis, however Whisper writes it, is only being addressed; anything with a request after it, or an okay, isn't", () => {
  for (const said of ["Hey, Jarvis.", "Hey Jarvis", "Jarvis.", "Hey.", "Hi Jarvis!", "  hey jarvis ?"]) assert.equal(onlyAddressed(said), true, said);
  for (const said of ["Hey Jarvis, what's the time?", "Okay.", "OK", "Alright.", "", "   ", "Oh my god.", "Jarvis stop", "Hey there"]) assert.equal(onlyAddressed(said), false, said);
});

test("the wider ways of saying stop the phone count as found it: each stop word with each ring word or the ring, stop with the phone, after got it or you can, and as the last sentence", () => {
  for (const verb of ["stop", "cancel", "end", "turn off", "switch off", "shut up", "silence", "mute", "kill"]) {
    for (const thing of ["ringing", "pinging", "beeping", "buzzing", "finding", "ringing my phone", "pinging the phone", "finding my phone", "pinging it", "ringing me", "pinging me", "pinging on my phone", "pinging in my phone", "ping in my phone", "ping on the phone", "ringing on my phone", "the ring", "the ringing", "the ping", "the pinging", "the beeping", "the buzzing", "my phone ringing", "the phone beeping"]) assert.equal(phoneFoundIn(`${verb} ${thing}`), true, `${verb} ${thing}`);
  }
  for (const said of ["the phone", "my phone", "that phone"]) assert.equal(phoneFoundIn(`stop ${said}`), true, said);
  for (const said of ["Can you stop pinging my phone now?", "Hey Jarvis, cancel the ringing please.", "Got it, you can stop ringing.", "Found it, stop the phone.", "I've found my phone so you can stop pinging it.", "I've got it. Stop the ringing.", "Okay. End the ring.", "Stop it beeping", "Make my phone stop buzzing.", "Turn the ringing off", "Switch the ringer off.", "You could stop finding my phone now, thanks.", "Stop it ringing, I've found it.", "Stop pinging my phone, I found it", "Stop the ringing, I've got my phone.", "Cancel the ringing, found it", "Never mind, I found it.", "Nevermind, I've found my phone", "No, never mind, found it.", "Stop pinging on my phone.", "Stop ping in my phone", "Stop pinging me", "Stop ringing me.", "Stop the ping", "Kill the ringing", "Silence the ringer", "Mute the ringing."]) assert.equal(phoneFoundIn(said), true, said);
  for (const said of ["Stop.", "Stop it.", "Shut up.", "Got it.", "Stop the music", "Stop the music ringing out", "I found it interesting", "Found it interesting.", "Stop my phone from updating", "Stop my phone updating", "Stop the phone call", "Stop peeing my phone", "Stop bringing my phone", "Don't stop ringing my phone", "Why did you stop ringing?", "Stop ringing my mum", "Stop the ringing in my ears", "Turn off the lights", "Turn off my phone's wifi", "End the call", "Cancel my phone contract", "Stop listening", "Stop the slideshow", "Stop the tour", "Stop finding my keys", "The phone stopped ringing. What's the time?", "Turn off my phone", "Cancel my phone", "End the phone", "Switch off the phone.", "Shut up my phone", "Shut the phone up!", "Turn the phone off", "Switch my phone off", "Silence my phone", "Mute my phone", "Kill my phone", "You can stop now.", "Okay, I've got it, you can stop now.", "Stop, I've found it", "Never mind", "Never mind the phone", "Never mind, I found it interesting", "Stop pinging my mum, I've found it", "Stop peeing on my phone", "Stop ping", "Stop pinging on", "Stop singing on my phone", "Stop charging my phone", "Stop tracking my phone", "Stop calling my phone", "Stop being my phone", "Stop ringing them", "Play something, I've found it", "I found it. Stop the music"]) assert.equal(phoneFoundIn(said), false, said);
});

test("only while a ring is going: got it and its kin, stop with any -ing word before my phone, and stop with a word Whisper writes for pinging or ringing", () => {
  for (const said of ["Can you stop peeing my phone now?", "Stop pinning my phone", "Stop pinking the phone.", "Stop bringing my phone", "Stop wringing that phone", "stop peeing", "Stop wringing.", "Cancel bringing it", "Turn off pinching", "Shut up singing my phone", "Got it.", "I've got it, thanks.", "I got it", "I have it now", "Make it stop!", "Turn it off.", "Switch it off please", "Found it, stop peeing my phone.", "Right there. Got it.", "You can stop now.", "You can stop.", "Okay, I've got it, you can stop now.", "I've found it, you can stop it now", "You may stop that", "You can turn it off now", "Stop, I've found it.", "Stop it, I've got my phone", "Turn it off, found it", "Turn off my phone", "Cancel my phone", "End the phone.", "Switch off that phone", "Shut up my phone", "Shut the phone up!", "Turn the phone off", "Turn my phone off.", "Switch the phone off", "Switch my phone off please", "Silence my phone", "Mute my phone.", "Kill the phone", "Got it, you can silence my phone"]) assert.equal(saysRingStop(said), true, said);
  for (const said of ["Turn off my phone", "Turn the phone off", "Silence my phone", "You can stop now.", "Stop, I've found it."]) assert.equal(ringStopIn(said) && !phoneFoundIn(said), true, `${said} only counts while a ring is going`);
  for (const said of ["Stop the music", "Stop my phone from updating", "Stop listening", "Stop the slideshow", "Stop the tour", "Got it wrong", "Got it working yet?", "I found it interesting", "Stop peeing on my phone", "Stop bringing my phone into it", "Stop bringing my keys", "Stop being silly", "Turn it up", "Make it stop raining", "What have I got? It.", "You can stop the music now", "You can stop listening", "You can go now", "You can", "Turn my phone up", "Turn the phone on", "Turn the phone off tonight", "Turn off my phone's wifi", "Switch my phone to silent", "Silence the room", "Mute the telly", "Kill the lights", "Play music, I've found it", "I've found it interesting", "Never mind"]) assert.equal(saysRingStop(said), false, said);
  for (const said of ["Stop.", "Shut up", "Okay, stop it.", "That's enough", "Got it.", "Stop peeing my phone"]) assert.equal(ringStopIn(said), true, said);
  for (const said of ["Stop the music", "Stop listening", "Stop my phone from updating"]) assert.equal(ringStopIn(said), false, said);
  assert.ok(ringMishearings.every((word) => /^[a-z]+ing$/.test(word)) && ringGotWords.every((words) => words === words.toLowerCase()));
  assert.ok(!ringMishearings.some((word) => ["ringing", "pinging", "listening", "talking", "playing", "reading"].includes(word)));
});

test("stop finding my phone and the other ways to say stop the ring count as found it, so the ring stops without the exact words", () => {
  for (const said of ["Stop finding my phone.", "Stop the ringing", "Jarvis, stop my phone ringing", "make it stop ringing", "Stop the phone."]) assert.equal(phoneFoundIn(said), true, said);
  for (const said of ["Stop.", "Stop the music", "Is my phone ringing?"]) assert.equal(phoneFoundIn(said), false, said);
});

test("up a level is a code word only when page moves are on, with the usual words round it, and never as a question", () => {
  const on = (said: string) => codeWordIn(said, true, true, true, pages, true, true, true);
  for (const words of upLevelWords) {
    assert.deepEqual(on(words), { kind: "page move", move: "up" }, words);
    assert.deepEqual(on(`Hey Jarvis, ${words} please.`), { kind: "page move", move: "up" }, words);
    assert.notDeepEqual(codeWordIn(words, true, true, true, pages, true, true), { kind: "page move", move: "up" }, `${words} with moves off`);
    assert.equal(codeWordIn(words, true, true, true, null, true, true, true), null, "with no pages listed there's no wall to move");
  }
  assert.equal(on("Up a level?"), null);
  for (const other of ["turn it up", "up", "level up", "go up", "back", "what level are we on"]) assert.notDeepEqual(on(other), { kind: "page move", move: "up" }, other);
  assert.deepEqual(on("back"), { kind: "back" }, "back is still back");
  assert.deepEqual([on("next page"), on("show me the previous page"), on("skip this page")], [{ kind: "show control", what: "next", page: true }, { kind: "show control", what: "back", page: true }, { kind: "show control", what: "next", page: true }], "with moves on, the slideshow's words that name a page are marked");
  assert.deepEqual([on("next"), on("skip"), on("skip it"), on("previous"), on("go back one"), on("pause")], [{ kind: "show control", what: "next" }, { kind: "show control", what: "next" }, { kind: "show control", what: "next" }, { kind: "show control", what: "back" }, { kind: "show control", what: "back" }, { kind: "show control", what: "pause" }], "a bare next or skip isn't, so it stays the slideshow's alone");
  assert.deepEqual(codeWordIn("next page", true, true, true, pages, true, true), { kind: "show control", what: "next" }, "and with moves off nothing is marked: exactly as before");
});

test("a move asks the hub's one route and says the page's title, or plainly why not", async () => {
  const hub = await standInHub(() => ({ status: 200, body: { move: "next", phrase: "show-next", open: "weather", seconds: 120, title: "The weather" } }));
  assert.deepEqual(await movePage(token, "next", signal, hub.url), { say: "The weather." });
  assert.deepEqual(hub.asked.map((one) => [one.method, one.url, one.authorization, one.body]), [["POST", "/wall/page/move", `Bearer ${token}`, JSON.stringify({ move: "next", by: "words" })]]);
  const bare = await standInHub(() => ({ status: 200, body: { move: "up", open: "pages" } }));
  assert.deepEqual([await movePage(token, "up", signal, bare.url), await movePage(token, "previous", signal, bare.url)], [{ say: "Up a level." }, { say: "Done." }]);
  const long = await standInHub(() => ({ status: 200, body: { title: "x".repeat(61) } }));
  assert.deepEqual(await movePage(token, "up", signal, long.url), { say: "Up a level." }, "a title too long to be one isn't said");
  const ended = await standInHub(() => ({ status: 200, body: { ended: true } }));
  assert.deepEqual(await movePage(token, "next", signal, ended.url), { say: "That was the last one, back to the main page." });
  const strange = await standInHub(() => ({ status: 200, body: { title: "The\u0007 weather\u0000" } }));
  assert.deepEqual(await movePage(token, "next", signal, strange.url), { say: "The  weather ." }, "control characters in a title are never said");
  const none = await standInHub(() => ({ status: 409, body: { error: "Nothing is open on the wall, so there's nothing to go up from" } }));
  assert.deepEqual(await movePage(token, "up", signal, none.url), { say: "There's nothing on the wall to go up from." });
  const top = await standInHub(() => ({ status: 409, body: { error: "That's the top" } }));
  assert.deepEqual([await movePage(token, "up", signal, top.url), await movePage(token, "next", signal, top.url)], [{ say: "That's as far up as it goes." }, { say: "There's nothing beside this one." }]);
  const guarded = await standInHub(() => ({ status: 403, body: { error: "That page is private" } }));
  assert.deepEqual(await movePage(token, "up", signal, guarded.url), { say: pagePrivateSay });
  const off = await standInHub(() => ({ status: 404, body: { error: "The trackpad is switched off: it needs WALL_TOKEN in api/.env" } }));
  assert.deepEqual(await movePage(token, "up", signal, off.url), { say: "I couldn't move the wall. That's switched off in the hub.", note: "moving the wall's pages is off in the hub: it needs WALL_TOKEN in api/.env, or the hub is older than Jarvis and needs rebuilding" });
  const wallOff = await standInHub(() => ({ status: 404, body: { error: "The wall is switched off" } }));
  assert.deepEqual(await movePage(token, "up", signal, wallOff.url), { say: "I couldn't move the wall. That's switched off in the hub.", note: "the wall is off in the hub until it has WALL_TOKEN in api/.env, so set that and restart the hub" });
  assert.deepEqual(await movePage(null, "up", signal, hub.url), { say: "I couldn't move the wall. My hub tools are off.", note: hubOffNote });
  const gone = await movePage(token, "up", signal, "http://127.0.0.1:9");
  assert.match(gone.note ?? "", /^couldn't reach the hub: /);
});

test("that's all after a real request sends the request, as a code word or to Claude, and after only thanks it still ends it", () => {
  for (const said of ["Set a timer for ten minutes. That's all.", "Set a timer for ten minutes. That is all, thanks.", "Hey Jarvis, set a timer. That'll do.", "I like it. That's all for now.", "Yes, the blue one. That's all.", "Yeah, do it. That'll do."]) {
    assert.equal(codeWordIn(said), null, said);
    assert.notEqual(beforeSignOff(said), null, said);
  }
  assert.equal(beforeSignOff("Set a timer for ten minutes. That's all."), "Set a timer for ten minutes.");
  assert.deepEqual(codeWordIn("Find my phone. That's all."), { kind: "phone" });
  assert.deepEqual(codeWordIn("What time is it? That's all.", true), { kind: "time" }, "the time still counts, since it's all he asked");
  for (const said of ["Thanks Jarvis. That's all.", "Great. That's all.", "That's perfect, thank you. That's all.", "Okay, got it. That's all.", "All done, thanks. That's all.", "Done. That's all.", "Yeah, lovely. That's all.", "Yes, thank you. That's all.", "Yeah. That'll do.", "Yep. That's all.", "No. That's all.", "Nothing else. That's all.", "Never mind. That's all.", "Hey Jarvis. That's all."]) {
    if (!said.includes("That'll do")) assert.deepEqual(codeWordIn(said), { kind: "never mind" }, said);
    assert.equal(beforeSignOff(said), null, said);
  }
  assert.deepEqual(codeWordIn("Set a timer for ten minutes. Never mind."), { kind: "never mind" }, "never mind still takes it back");
  for (const said of ["That's all.", "Set a timer. That's all?", "Set a timer."]) assert.equal(beforeSignOff(said), null, said);
  assert.equal(beforeSignOff("Got it. That's all.", (before) => before === "Got it."), "Got it.", "unless it answers something");
  for (const said of ["Yes.", "Yeah, lovely.", "Oh yep", "All done."]) assert.equal(yesOrDone(said), true, said);
  for (const said of ["No, thanks.", "Lovely.", "Yesterday.", "Got it."]) assert.equal(yesOrDone(said), false, said);
});

test("no guest mode means there isn't one, and no, guest mode is somebody changing his mind", () => {
  for (const said of ["No guest mode.", "No quiet mode, please.", "Oh no drive mode.", "No film night.", "No lockdown, thanks.", "No more gaming mode."]) assert.match(requestIn(said), /^(?:oh )?no /, said);
  assert.equal(requestIn("No, guest mode."), "guest mode");
  assert.equal(requestIn("No turn the lights off."), "turn the lights off");
});

test("a page list asked for while another is on its way: the newer one stays whichever lands last, and only one timer is left going", async () => {
  const flush = () => new Promise((resolve) => setImmediate(resolve));
  const newer = pages.slice(1);
  for (const [first, second, kept] of [
    [pages, newer, newer],
    [pages, null, pages],
  ] as const) {
    for (const order of [[0, 1], [1, 0]]) {
      const answers: Array<(pages: WallPageWords[] | null) => void> = [];
      const set: number[] = [];
      const timers = { set: ((_run: () => void, ms: number) => (set.push(ms), { unref() {} })) as unknown as typeof setTimeout, clear: (() => {}) as unknown as typeof clearTimeout };
      const held = keepPageWords(() => new Promise((resolve) => answers.push(resolve)), () => {}, timers);
      held.refresh();
      for (const one of order) {
        answers[one]?.(one === 0 ? [...first] : second === null ? null : [...second]);
        await flush();
      }
      assert.deepEqual(held.current(), kept, `${second === null ? "a newer one that failed" : "a newer one"}, landing ${order.join(" then ")}`);
      assert.equal(set.length, 1, "one timer");
      held.stop();
    }
  }
});
