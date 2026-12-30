import assert from "node:assert/strict";
import { test } from "node:test";
import { asksAboutDesign, filmAsked, filmChangeAsked, filmTakenBack, namesFilm } from "./film-words.js";

const asks = [
  "Jarvis, make me a film about how a door handle works.",
  "make me a film about how a door handle works",
  "Can you make a film about how a toaster works?",
  "Could you please make me a short film about how a combination lock works",
  "Make an explainer about zips",
  "Make me an explainer on how a stapler works",
  "Do me a film about the cistern in a toilet",
  "I want a film about how a cylinder lock works",
  "I'd like an animation of how a gearbox changes gear",
  "Can I have an explainer about ratchets?",
  "Show me how a door handle works as a film",
  "show me how a clutch works with an animation",
  "Animate how a sewing machine makes a stitch",
  "Turn that into a film",
  "Turn this design into a film",
  "Make a film of this design",
  "Make a film about the lock I've got open",
  "Look up how a door closer works and make me a film about it",
  "Right, put together a little film showing how a tap stops the water",
  "make us a quick animated film about how a bike's freewheel clicks",
  "Make me a film.",
  "I want you to make a film about how a retractable pen works",
  "Give me a film about how a lift knows where to stop",
  "Make me a video about how a mechanical watch keeps time",
  "Go on then, make a film about how a tape measure springs back",
  "Let's make a film about how a kettle switches itself off",
  "Thanks. Now make me a film about how a hinge works",
  "Create an explainer film about how a cam lock holds flat-pack together",
  "Would you make another film about how a mortice lock works",
  "Explain how a differential works as an animation",
  "How about a film about how a gas lift chair goes up and down",
  "make me a film about how a cinema projector pulls the film through",
  "Make a film for me about how a tap works",
  "Make another film, this time about springs",
  "I'd love a film about zips",
  "Would you mind making me a film about how a tap works?",
  "Let's have a film about how a zip closes",
  "If you can, make me a film about how a lift works",
  "Make me a 30 second film about gears",
  "A 30-second film about how a hinge works",
  "Do me a one minute explainer about springs",
  "Any chance of a film about how a kettle works?",
  "Any chance of a film about zips?",
  "Any chance of an explainer about cams?",
  "Oh, I'd like a little film about ratchets",
];
const doesnt = [
  "What film was that?",
  "Put a film on",
  "Find me a good film for tonight",
  "What's on at the cinema?",
  "Is there a film about locks on Jellyfin?",
  "Get me a film for the printer bed",
  "Make me a film for the printer bed",
  "I need some film for the camera",
  "Set the lights for a film",
  "Film mode",
  "Make it film night",
  "Add the film to my list",
  "Remind me to make a film about how a lock works",
  "Request the new dinosaur film",
  "How do they make a film about dinosaurs?",
  "Who made that film about the lock?",
  "Did you make a film about the door handle?",
  "Don't make me a film about it",
  "Make me a film about how a lock works. Actually no, never mind",
  "They should make a film about how a lock works",
  "I watched a film about how a heist works last night",
  "I want to watch a film about how space works",
  "Give me a film about heists",
  "Show me a film",
  "Can I have a film on tonight?",
  "What's a good animation studio?",
  "How does a door handle work?",
  "Show me how a door handle works",
  "Play the film about the submarine",
  "Make a film list for the weekend",
  "Can you make films?",
  "Recommend me a film about robots",
  "Make a film on Jellyfin my favourite",
  "Make a film of the dogs in the garden",
  "Is the film ready?",
  "My brother went and made a film about surfing",
  "Email Sam and make a film about how a lock works sound fun",
  "If I say make me a film about locks, what happens?",
  "Do one about the weather",
  "Note that I should make a film about the shed",
  "Make me a film score playlist",
  "Delete the film about the door handle",
  "Show me a film about how they built the bridge on Netflix",
  "I need a film about how to unwind",
  "I'd love a film about dinosaurs tonight",
  "I'd like a film about how to relax",
  "I'd love a film",
  "Reply to Sam: make me a film about how a lock works",
  "Morning. Can you send this to Sam: make me a film about how a lock works",
  "Post this for me: make me a film about how a lock works",
  "Translate this: make me a film about how a lock works",
  "Read this out: make me a film about how a lock works",
  "If he asks, make me a film about how a lock works",
  "Making a film about how a lock works takes ages",
  "Any chance of a film tonight?",
  "A 90 minute film about space",
  "Make a film about time for our film night",
];
const changesNamed = [
  "Slow the film down",
  "Make the film shorter",
  "Make the film about the door handle slower",
  "In the film, the spring should pull",
  "The film's too fast",
  "Redo the film with bigger labels",
  "Fix the film so the handle springs back",
  "Change the film to show the key going in first",
];
const changesBare = [
  "Make it slower",
  "Make it a bit slower please",
  "Can you slow it down?",
  "The second bit's wrong: the spring pulls, it doesn't push",
  "The second bit's wrong",
  "Zoom in on the latch",
  "Add a bit at the end that shows it closing",
  "Show the spring at the start",
  "The last step is too quick",
  "The latch is on the wrong side",
  "It goes the wrong way",
  "Change the second part so the bolt moves first",
  "Do it again but slower",
  "A bit slower",
  "The spring should pull, not push",
  "Leave out the bit about the key",
  "Label the spring",
  "Could you make the last part longer?",
  "The middle bit needs to show the pins",
  "Take out the first step",
  "The ending's confusing",
  "The same again but simpler",
  "Make a version that's slower",
  "It's too fast",
  "It's a bit fast",
  "That's wrong, the spring pulls",
  "That isn't how it works, the pin goes up",
  "The arrow points the wrong way",
];
const noChange = [
  "Make the music slower",
  "Turn it down",
  "Make it louder",
  "Pause the film",
  "What was wrong with the film?",
  "Is the second bit wrong?",
  "That's the wrong film",
  "Put the film on",
  "Change the film to Paddington",
  "Skip the next one",
  "Make it warmer in here",
  "Make the lights slower to fade",
  "The next train is too late",
  "Slow the slideshow down",
  "What's the second part?",
  "That's great",
  "The end was good",
  "Turn the volume down in the film",
  "Make the fan slower",
  "Stop the film",
  "Play the last bit again",
  "The third print is wrong",
  "Remind me to make it slower",
  "Don't make it slower",
  "Make it slower. Actually, never mind",
  "Speak slower",
  "Fix it",
  "The film was good",
  "Is the film too fast?",
  "Next one",
  "Make it 20 degrees",
  "Talk a bit slower",
  "Turn the film off",
  "Add milk to the list",
  "That's wrong",
  "That's too expensive",
  "The end of the week should be fine",
  "The next one should be Tuesday",
  "The recipe should use butter",
  "The film last night was boring",
  "The film we saw was too long",
  "Reply to Sam: make the film slower",
  "It's right",
];

test("his words ask for a film to be made: each of these does, however he puts it", () => {
  assert.ok(asks.length >= 30, String(asks.length));
  for (const said of asks) assert.equal(filmAsked(said), true, said);
});

test("a film to watch, a film for the printer's bed, a question about one, someone else's film, a reminder, and an ask he takes back are none of them asks", () => {
  assert.ok(doesnt.length >= 30, String(doesnt.length));
  for (const said of doesnt) assert.equal(filmAsked(said), false, said);
});

test("one about something is only a film while films are what they're talking about", () => {
  for (const said of ["Do one about the lock I've got open", "Make another one about how a stapler works", "Now do me one showing how a hinge works"]) assert.deepEqual([filmAsked(said), filmAsked(said, true)], [false, true], said);
  for (const said of ["Do one more lap", "Make one", "One about the weather", "Find one about locks"]) assert.equal(filmAsked(said, true), false, said);
  assert.deepEqual(["Can you make films?", "An explainer, maybe", "The filming's done", "How's the filament?"].map(namesFilm), [true, true, false, false]);
});

test("his words say what's different about a film: by name whenever, and by it, a bit or a step only while there's a film in hand", () => {
  assert.ok(changesNamed.length + changesBare.length >= 30);
  for (const said of changesNamed) assert.deepEqual([filmChangeAsked(said, true), filmChangeAsked(said, false)], [true, true], said);
  for (const said of changesBare) assert.deepEqual([filmChangeAsked(said, true), filmChangeAsked(said, false)], [true, false], said);
});

test("music, lights, playing a film, praise, questions, and anything taken back never change a film, even with one in hand", () => {
  assert.ok(noChange.length >= 30, String(noChange.length));
  for (const said of noChange) assert.deepEqual([filmChangeAsked(said, true), filmChangeAsked(said, false)], [false, false], said);
});

test("taking it back undoes what came before it, and no rush isn't one", () => {
  for (const said of ["No", "Never mind.", "Actually no", "Make me a film about locks. Scrap that!", "Make it slower, no don't", "Make it slower. Forget it, what's the time?"]) assert.deepEqual([filmTakenBack(said), filmAsked(said), filmChangeAsked(said, true)], [true, false, false], said);
  for (const said of ["Make me a film about how a lock works, no rush", "The spring pulls, it doesn't push", "Make it slower"]) assert.equal(filmTakenBack(said), false, said);
  assert.equal(filmAsked("Actually no, make me a film about how a tap works"), true, "what he says after it is a new ask");
  assert.equal(filmAsked("Make me a film about how a lock works, no rush"), true);
  assert.equal(filmChangeAsked("No, make it slower", true), true);
});

test("his design is only what he means when he points at it", () => {
  for (const said of ["Make a film about the lock I've got open", "Turn this design into a film", "Do a film of it"]) assert.equal(asksAboutDesign(said), true, said);
  for (const said of ["Make me a film about how a door handle works", "Make an explainer about zips"]) assert.equal(asksAboutDesign(said), false, said);
});

test("a very long line is read in no time, so nobody can stall him with one", () => {
  const started = performance.now();
  for (const said of ["make me a film about ".repeat(200), `make the ${"very ".repeat(800)}slow`, `the ${"bit ".repeat(1000)}`, `turn the ${"a ".repeat(2000)}into`, "the film ".repeat(500)]) {
    filmAsked(said, true);
    filmChangeAsked(said, true);
  }
  assert.ok(performance.now() - started < 1_500, String(performance.now() - started));
});
