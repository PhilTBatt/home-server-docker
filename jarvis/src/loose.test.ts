import assert from "node:assert/strict";
import { test } from "node:test";
import { asks } from "./loose-asks.js";
import { capturedIn } from "./loose-captures.js";
import { createLoosely, harmless, mayLoosen, strictPhrases } from "./loose.js";
import type { Moment } from "./loose-type.js";
import { clausesOf, coreOf, numbersIn, plainVerbs, tidied } from "./loose-words.js";
import { idsOf, phraseWays } from "./phrase-ways.js";
import { hubsPages } from "./stand-in-pages.js";

const pages = await hubsPages();
const loosely = createLoosely({ pages: () => pages, ids: idsOf });
const waiting = /^(?:page-mode-|morning-|reminder-|walk-(?!start|lesson)|bench-|alarm-(?:yes|no)|work-|found-phone|stop-ring|quiz-stop|email-|im-back|awake|whats-new-more|conversation-end|not-now|again-in)/;
const live = (_: string, id: string): boolean => !waiting.test(id);
const now: Moment = { fits: live, live, last: null, chains: () => true };
const took = (said: string, moment: Partial<Moment> = {}): string | null => loosely(said, { ...now, ...moment })?.phrase ?? null;

test("with driving himself switched off, his words for it don't get in the way of anything else", () => {
  const off = createLoosely({ pages: () => pages, ids: (said) => idsOf(said, ["JARVIS_DRIVES"]) });
  for (const [said, phrase] of [["Come back here, turn the lights off.", "turn the lights off"], ["Come back, lights off please.", "turn the lights off"], ["Come back, let's have a look at the trains.", "train times"]] as const) assert.equal(off(said, now)?.phrase, phrase, said);
});

test("what he says is taken as the set phrase it means, however it's dressed up", () => {
  const ways: Record<string, string> = {
    "Right, um, can you stick the bloody lights on please mate?": "turn the lights on",
    "It's too dark in here, get the desk lamp on would you.": "turn the desk lamp on",
    "I want the lights at, er, thirty percent.": "set the lights to 30 percent",
    "Lights on, no, off.": "turn the lights off",
    "Knock the music on the head, will you? Pause the music.": "pause the music",
    "This song's rubbish, skip it.": "skip the song",
    "Any chance you could tell me when the next train goes?": "train times",
    "Oh for crying out loud, where's my phone?": "where's my phone",
    "I'm off to bed.": "bedtime mode",
    "Shut your gob.": "stop talking",
    "Whack the weather up on the wall while I get dressed.": "show me the weather",
    "Put the telly in the bedroom on.": "turn the bedroom tv on",
    "Flip the calendar to the month.": "show me the month",
    "Put the weather up for this evening.": "show me tonight's weather",
    "Not the wifi one, the switches, show me those.": "show me the switches",
    "Gimme my commute numbers.": "show me my commute",
    "What have I got on Monday?": "what's on monday",
    "Bung milk on the shopping list.": "add milk to the shopping list",
    "We're out of bread, add bread to the shopping list.": "add bread to the shopping list",
    "Before I forget, make a note that the boiler code is on the fridge.": "Note this: the boiler code is on the fridge",
    "Whenever you read out scone, say it like skon.": "scone is pronounced skon",
  };
  for (const [said, phrase] of Object.entries(ways)) assert.equal(took(said), phrase, said);
});

test("two asks in one sentence are done one after the other, and the second can point at the first", () => {
  assert.deepEqual(loosely("Right, lights off and stick the bedroom telly on.", now)?.parts, ["turn the lights off", "turn the bedroom tv on"]);
  assert.deepEqual(loosely("Lights on, and make them warm.", now)?.parts, ["turn the lights on", "make the lights warm"]);
  assert.deepEqual(loosely("Turn the lights off and the bedroom telly.", now)?.parts, ["turn the lights off", "turn the bedroom tv off"]);
  assert.deepEqual(loosely("Turn the desk lamp on and show me the trains.", now)?.parts, ["turn the desk lamp on", "show me the trains"], "a page he names stays that page");
  assert.equal(loosely("Turn the lights off and start the robot.", now), null, "one he can't place sends the whole thing to Claude");
  assert.equal(loosely("Turn the lights off and clear the shopping list.", now), null, "nothing strict is ever done as part of a longer sentence");
});

test("don't, questions, times, other people and the telly are left alone", () => {
  for (const said of [
    "Don't turn the lights on.",
    "Do not pause the music.",
    "Did you turn the lights off?",
    "Why are the lights on?",
    "Turn the lights off at ten.",
    "Turn the lights off at ten, no, eleven.",
    "After the film's over, knock the lamps off.",
    "When the print's done, turn the lights off.",
    "Sam, stick milk on the shopping list, it's on the fridge.",
    "Leave quiet mode on for now.",
    "Put some music on.",
    "As soon as it goes dark, put the lights on.",
    "Sam, turn the lights off when you come up.",
    "And then he turned the lights off, she said.",
    "I like it when the lights are off.",
    "He shouted, louder, I can't hear you.",
    "The traffic lights were on red.",
    "I'll be going from Fernbridge, what trains are there?",
  ]) assert.equal(took(said), null, said);
});

test("what deletes, spends, unlocks, restarts, prints, drives or goes to somebody is never made out of looser words", () => {
  const strict = [...phraseWays.never, ...strictPhrases];
  for (const id of ["list-remove", "list-clear", "print-remove", "build-off", "reminder-cancel", "guest-on", "lockdown", "drive-on", "routine", "forget-page", "review-bin", "keep-page", "email-send", "design-new", "stop-listening"]) assert.ok(strict.includes(id) && !mayLoosen(id), id);
  assert.deepEqual(asks.filter((ask) => !mayLoosen(ask.id === "projector" ? "projector-on" : ask.id)).map((ask) => ask.id), [], "an ask that could never be used");
  for (const said of ["Get rid of the milk on the shopping list.", "Wipe the shopping list, would you?", "Can you put us in guest mode?", "Get drive mode going.", "Lock the whole place down.", "Bin that page.", "Can you keep this page?", "Send that email off then.", "Run film night.", "Stop bloody listening."]) assert.equal(took(said), null, said);
  for (const said of ["Clear the, um, the shopping list.", "Take the milk, no, the bread off the shopping list."]) {
    const phrase = took(said);
    assert.ok(phrase === null || idsOf(phrase).join() === idsOf(said).join(), `${said}: ${phrase}: only the ums go, and only when it was that phrase already`);
  }
});

test("the ums, the swearing and the start he gave up on stay out of what gets written down, and his own words stay in", () => {
  assert.equal(tidied("Take, um, take milk off the shopping list."), "Take milk off the shopping list.");
  assert.equal(tidied("Turn the bed, uh, the bedroom TV on."), "Turn the bedroom TV on.");
  assert.equal(tidied("Add carrots, no, not carrots, cabbage to the shopping list."), "Add cabbage to the shopping list.");
  assert.equal(tidied("Note this, the bloody boiler's gone, thanks", "ums"), "Note this, the bloody boiler's gone, thanks");
  assert.equal(took("Design me a, um, a cable clip."), "Design me a cable clip.");
  for (const said of ["make it 5 mm taller", "Make it 5 mm taller."]) assert.equal(took(said), null, "millimetres aren't somebody thinking");
  assert.deepEqual(capturedIn("I need a hook for the hallway, bung it on the print list.", () => true)[0], { id: "print-add", phrase: "add a hook for the hallway to the print list" });
  for (const said of ["Tell me what's on the shopping list.", "Leave that on the build list.", "I already put bin day on the build list.", "What's next on the build list?", "Shopping list, clear it."]) assert.deepEqual(capturedIn(said, () => true).filter((one) => one.id.endsWith("-add")), [], said);
});

test("words are cleaned the same way for everything", () => {
  assert.equal(coreOf("Er, d'you wanna, like, turn the telly off, ta mate?"), "can you turn the tv off");
  assert.equal(coreOf("turn turn the lights on"), "turn the lights on");
  assert.equal(numbersIn("twenty five percent and one hundred"), "25 percent and 100");
  assert.equal(plainVerbs("whack the lights on"), "put the lights on");
  assert.deepEqual(clausesOf("Turn the, um, the lights on. I can't see.").clauses.map((one) => one.words), ["turn the lights on", "i can not see"]);
  assert.ok(harmless({ words: "i can not see a thing", raw: "I can't see a thing", alone: false, later: false }));
  assert.ok(!harmless({ words: "when the film is over", raw: "when the film's over", alone: false, later: false }));
});

test("an exact set phrase goes straight past, and no page list is no trouble", () => {
  for (const said of ["Turn the lights on.", "train times", "Show me the weather."]) assert.equal(loosely(said, now), null, said);
  const none = createLoosely({ pages: () => null, ids: idsOf });
  assert.equal(none("Stick the bloody weather up on the wall.", now), null);
  assert.equal(none("Stick the bloody lights on.", now)?.phrase, "turn the lights on");
});

test("something taken back, put off or cut down in the same breath isn't done", () => {
  for (const said of ["Turn the lights off, no wait don't.", "Turn the lights off, scratch that.", "Bedtime mode, no don't.", "Add milk to the shopping list, no.", "Turn the lights off, only joking.", "I've fed the dogs, no I haven't."]) assert.equal(took(said), "never mind", said);
  for (const said of [
    "Turn the lights off but not yet.", "Turn the lights off in a bit.", "Projector off in a minute.", "I'm off to bed in a bit.", "Find my phone, no wait, I've got it.", "Add milk to the shopping list, actually we've got some.",
    "Turn the lights off, just the lamps.", "Turn the lights off, the ceiling one.", "Turn the lights off, one of them.", "Turn the lights off, or dim them.",
    "Lights up by twenty percent.", "Brighten the lights by ten.", "Turn the lights on at 7.", "Lights on for 20.", "Turn the music up ten percent.",
    "No gaming mode.", "No quiet mode.", "Music up.", "What time am I getting up?", "Next week.", "We've got guests.", "Show me my health.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Turn the lights off, stop."), "stop");
  for (const said of ["Turn off bedtime.", "No more gaming mode.", "Gaming mode off."]) assert.equal(took(said), "normal mode", said);
  assert.equal(took("When's my train, Sam's off in a bit?"), took("When's my train?") ?? "when's my train", "somebody else's in a bit is nothing to do with it");
});

test("what goes on a list is what he said to put on it", () => {
  const add = (said: string) => capturedIn(said, () => true).filter((one) => one.id === "list-add").map((one) => one.phrase);
  for (const said of ["No need to add milk to the shopping list.", "Dont add milk to the shopping list.", "Swap milk for oat milk on the shopping list.", "Write milk down on the shopping list.", "Every time I go I forget the one thing that was on the list.", "Add milk to the shopping list, I mean oat milk."]) assert.deepEqual(add(said), [], said);
  assert.equal(took("Add, um, milk and, er, bread to the shopping list."), "Add, milk and bread to the shopping list.");
  assert.deepEqual(add("Milk needs adding to the shopping list."), ["add Milk to the shopping list"]);
});

test("nothing else he asked for in the same breath is quietly dropped", () => {
  for (const said of [
    "Turn off the lights, the music and the telly.", "Turn the lights off, heating on.", "Next song, lights off, good night.", "Everything off, good night.", "Pause the music, milk on the list, lights off.", "Goodnight, leave the lamp on.",
    "Show me the weather, actually the trains.", "Turn the lights off, tell Sam tea's ready.",
  ]) assert.equal(took(said), null, said);
  assert.deepEqual(loosely("Lights off, and add milk to the shopping list.", now)?.parts, ["turn the lights off", "add milk to the shopping list"]);
  assert.equal(took("Lights off. Turn the lights off."), "turn the lights off", "the same thing twice is one thing");
  assert.equal(took("That one's dull, next song."), "next song", "a remark isn't an ask");
  assert.equal(took("Right, headphones on, coding mode."), "coding mode");
  assert.equal(took("I'm not going in tomorrow, I'm working from home."), "i'm not going in tomorrow", "a set phrase next to a remark is still that set phrase");
  assert.equal(took("Not today, I'm working from home."), null, "a short answer in a longer line isn't one");
  assert.equal(took("Sam will be here in a bit, turn the lights off."), "turn the lights off");
});

test("leaving it alone, talking about it and saying it's done aren't asking for it", () => {
  for (const said of [
    "Turn the lights off, actually leave them.", "Turn the lights off, leave them for now.", "Turn the lights off, hang on a sec.", "Turn the lights off, he goes.", "Turn the lights off, I said to Sam.",
    "Thanks for skipping that song.", "Thanks for dimming the lights.", "I've dimmed the lights.", "I've paused the music.", "Thanks for adding milk to the list.", "The window's open.", "The train's here.", "Print this page.", "Leave the music on.", "Put a film on.",
    "There's no milk on the shopping list.", "Sam wants milk on the shopping list.", "Add milk to the shopping list and Sam.", "Print list in a minute.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Turn the lights on, no the lamp."), "turn the lamp on");
  assert.equal(took("Next, no, previous song."), "previous song", "a whole set phrase after the no is taken as it stands");
  const reminded = (_: string, id: string): boolean => live("", id) || id === "reminder-cancel";
  assert.equal(took("Nah, forget it.", { live: reminded }), null, "never made out of looser words while a reminder's waiting to be cancelled");
  assert.equal(took("Can you say Priya's name as pree-ya?"), "Priya is pronounced pree-ya");
});

test("what goes in a note, a list or a look-up is every word he said", () => {
  assert.equal(took("Um, note this: Sam's number is 0 7 7 9 9 1 1."), "Note this: Sam's number is 0 7 7 9 9 1 1");
  assert.equal(took("Note this: get the drill, um, the bits and the screws."), "Note this: get the drill, the bits and the screws.");
  assert.equal(took("Add a loaf, um, a pint of milk and some eggs to the shopping list."), "Add a loaf, a pint of milk and some eggs to the shopping list.");
  for (const said of [
    "Look up Duran Duran.", "Add bloody mary mix to the shopping list.", "Add bye bye baby lotion to the shopping list.", "Note this: I'd like, you know, a red one.",
    "Can of beans, milk, eggs, on the shopping list.", "Got bread, milk and eggs, need cheese on the shopping list.", "Stick cheese on the list, we need ham as well.",
    "Forget the bread, milk and eggs on the shopping list.", "Sam bought bread, add milk to the shopping list.", "Print the hook on the print list.", "Maybe add wine to the shopping list.", "Add screws to the DIY list, milk to the shopping list.",
  ]) assert.ok([null, said].includes(took(said)), said);
  let looked = 0;
  capturedIn(Array.from({ length: 30 }, (_, at) => `item ${at}`).join(", ").concat(" on the shopping list"), () => (looked++, true));
  assert.equal(looked, 0, "a very long one isn't worked through a piece at a time");
});

test("taken back with a reason, on a condition, unsure or only asked about, he doesn't do it", () => {
  for (const said of [
    "Projector off, no don't, I'm watching it.", "Lights off, don't, I'm still up.", "Pause the music, no, I like this one.", "I've fed the dogs, no, I haven't.", "Lights off, sorry, I'm still reading.", "Lights off, hang on, let me find my phone.",
    "Turn the lights off, provided nobody's in there.", "Turn the lights off as I leave.", "Turn the lights off, assuming Sam's asleep.",
    "Maybe I've fed the dogs.", "I've probably fed the dogs.", "Can I work from home tomorrow?", "Shall I go to work tomorrow?", "I'm working from home tomorrow, so no trains.",
    "You turn the lights off, I'll get the door.", "mum, pause the music", "Have a good night.", "I'm getting the train.", "Stop pausing the music.", "We need all of that.", "Turn my camera off.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Turn the lights off, no don't."), "never mind");
});

test("how a light is isn't an ask, and too bright means dimmer", () => {
  for (const said of ["The desk lamp's on.", "The ceiling light's off again.", "The desk lamp's warm.", "The ceiling light's a bit bright.", "Bedtime mode's still on.", "The printer light's still on."]) assert.equal(took(said), null, said);
  assert.equal(took("The lamp's on, turn it off."), "turn the lamp off");
  assert.equal(took("That lamp's too bright."), "dim the lamp");
  assert.equal(took("That lamp's too bright, turn it off."), "turn the lamp off");
  assert.equal(took("The lamp's too dim."), "brighten the lamp");
  assert.equal(took("Morning, lights on."), "lights on");
});

test("a room, a light he can't tell or a second ask said as a remark sends all of it to Claude", () => {
  for (const said of [
    "Lights off, bathroom.", "Lights off, cellar.", "Turn the lights off in there.", "Turn the lights off, Sam's room.", "Lights off, not that one.", "Lights off, two of them.", "Lights off, I like the lamp on.", "Turn the lights off at the back.", "Desk lamp on, all the others off.",
    "I'm off to bed, my alarm needs setting for six.", "Lights off, the projector wants turning off as well.", "Lights off, the heating needs turning down too.", "Bedtime mode, my alarm's wrong, it needs to be eight.", "Lights off, kettle on now.", "Quieter, the music's too loud.",
    "Printer light off, printer off.", "Turn the lights off and turn it down.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Pause the music, only the kitchen."), null);
});

test("a thing with no way of its own takes the one next to it, and never the opposite", () => {
  for (const said of ["Desk lamp and music on, lights off.", "Strip on, lights and projector off."]) assert.equal(took(said), null, said);
  assert.deepEqual(loosely("Ceiling light and desk lamp on, strip off.", now)?.parts, ["turn the ceiling light on", "turn the desk lamp on", "turn the strip off"]);
  assert.deepEqual(loosely("Desk lamp off, desk lamp on.", now)?.parts, ["turn the desk lamp off", "turn the desk lamp on"]);
  assert.deepEqual(loosely("Show me the weather, then the calendar.", now)?.parts, ["Show me the weather", "show my calendar"]);
  assert.deepEqual(loosely("Show me the weather, then the calendar, then the trains.", now)?.parts, ["Show me the weather", "show my calendar", "show me the trains"], "after a page, the trains are the page, not read out");
});

test("a light that's on somewhere else, somebody else's phone and a thing he can't switch aren't his", () => {
  for (const said of [
    "The light's on in the loft, turn it off.", "The bathroom light's on, turn it off.", "The lights are on downstairs, can you turn them off?", "Sam's light's on, turn it off.", "Mum's lost her phone, can you ring it?", "Sam's phone's missing, ring it.",
    "The hob's on, turn it off, and the lights.", "The match is on, put it on the projector.", "Put Jarvis on the TV in the spare room.", "You've turned the lights off again.", "Nice one with the lights.", "The strip's too blue.", "I've fed one of the dogs.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("The bedroom telly's on, turn it off."), "turn the bedroom tv off");
});

test("next week isn't this week, the usual time isn't now, and two times aren't one", () => {
  for (const said of ["Show me next week.", "Show me next week's weather.", "Show me next month.", "Gaming mode at the usual time.", "Gaming mode in", "Lights off in", "Gaming mode until nine. Make it ten.", "I'm working from home tomorrow. No, Thursday."]) assert.equal(took(said), null, said);
  assert.equal(took("And turn the lights off then.", { last: { phrase: "bedtime at eleven", undoable: false } }), null);
  for (const said of ["And Thursday.", "Thursday's."]) assert.equal(took(said, { last: { phrase: "i'm working from home tomorrow", undoable: false } }), null, said);
  for (const said of ["On Friday.", "At bedtime.", "What time?", "The last one.", "That I'm working from home tomorrow."]) assert.equal(took(said, { talking: true }), null, `${said}: an answer to what Claude just said`);
});

test("what he says first isn't dropped for what he asks second", () => {
  for (const said of ["I've got tomorrow off, gaming mode.", "I'm working from home today and tomorrow, coding mode.", "We need milk, and turn the lights on."]) assert.equal(took(said), null, said);
  const asking = (_: string, id: string): boolean => live("", id) || id === "alarm-yes";
  for (const said of ["Yes, and turn the lights off.", "Yes, bedtime mode."]) assert.equal(took(said, { live: asking }), null, said);
  assert.equal(took("Yes, bedtime mode."), "bedtime mode", "nothing being asked, a yes is only a yes");
  assert.equal(took("Find my phone. Oh, it's in my hand."), "never mind");
});

test("somebody else's sentence never goes on a list, and half a note isn't one", () => {
  for (const said of [
    "Sam wants crisps, put them on the shopping list.", "There's no bread, add it to the list.", "The bread's finished, put some more on the list.", "Should bread be on the list?", "Make sure bread's on the list.", "Print list, add a hook for Sam, and one for me.", "Sam's put milk on the shopping list.",
    "Write it down before I forget.", "Jot it down for me.", "Leave a note for Sam.", "Put a note in my diary, dentist at three.", "Stick a note on the wall, dinner at six.", "Note this, I've fed the dogs.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Bread and milk, can you put them on the list?"), "add Bread and milk to my list");
});

test("a bit is a bit from where it is now", () => {
  const at = (phrase: string): Partial<Moment> => ({ last: { phrase, undoable: false } });
  assert.equal(took("Dim the lights a bit more.", at("set the lights to 10 percent")), "set the lights to 5 percent");
  assert.equal(took("Lights up a bit.", at("set the lights to 10 percent")), "set the lights to 30 percent");
  assert.equal(took("Turn the desk lamp down a bit.", at("set the desk lamp to 20 percent")), "set the desk lamp to 10 percent");
  assert.equal(took("Turn the desk lamp down a bit.", at("set the lights to 20 percent")), "dim the desk lamp", "another light's level isn't this one's");
});

test("an unsure answer about his alarm isn't a yes, and a day isn't a page while he's being asked", () => {
  const asking = (_: string, id: string): boolean => live("", id) || id === "alarm-yes";
  const asked: Partial<Moment> = { live: asking, fits: asking, last: { phrase: "turn off my alarm", undoable: false } };
  for (const said of ["Tomorrow? I'm not sure.", "Tomorrow, maybe.", "Tomorrow? I've got work.", "Yeah, I'm in tomorrow.", "Wednesday's, please.", "Wednesday, yeah.", "Tomorrow, yeah?"]) assert.equal(took(said, asked), null, said);
});

test("music up isn't the music page, going to bed soon isn't bedtime, and what time's it set for isn't what time is it", () => {
  for (const said of [
    "Music up a bit, please.", "Put the music back up.", "Can we have the music up a bit?", "Give us some music.", "Start this song again.",
    "Right, last one, then I'm going to bed.", "Last song, then I'm off to bed.", "I need to go to bed, I'm shattered.", "Shall we go to bed?",
    "What time's it set for?", "What time are we going?", "What time is it there?", "What day is it there?", "What date are we going?", "Move it to Friday.",
    "What time is it, and how long have I got?", "When does the print finish, and what's after it?",
    "Lights on, I want to see the weather.", "Lights on, I could do with some music as well.", "Lights off, please, and we're out of milk.", "Lights off, and we need milk.", "Lights off, I'm not in tomorrow.", "Gaming mode, I've got two hours.",
  ]) assert.equal(took(said), null, said);
  assert.equal(took("Bring up the football, I want to see who we've got next."), "show me the football", "why he wants it isn't another ask");
});
