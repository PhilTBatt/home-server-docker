import assert from "node:assert/strict";
import { test } from "node:test";
import { driveOffWords, driveOnWords } from "./drive-words.js";
import type { Goal } from "./drive-himself-think.js";
import { besidesHim, himselfStopIn, himselfWordIn, himselfWords, himselfWordsMost } from "./drive-himself-words.js";
import { isSetPhrase } from "./phrase-ways.js";
import { phrases } from "./phrases.js";

const goalOf = (said: string): Goal | null => himselfWordIn(said)?.goal ?? null;

const asks: Readonly<Record<Goal, readonly string[]>> = {
  look: ["Have a look round.", "have a look around", "Look around.", "Take a look round the room.", "Hey Jarvis, could you have a look round please?", "have a good look round the kitchen", "go and have a nose round", "go for a wander", "explore the room", "drive around the room", "Right. Have a look round.", "have a look round and tell me what you see", "Have a look round. Tell me what you see.", "What can you see down there?", "what's down there?", "look behind you", "look under the sofa", "have a look round by yourself", "Have a look round, would you?"],
  find: ["go and find the door", "find the dog's bed", "Find the door.", "go and look for the ball", "Jarvis, go and look for my shoes.", "see if you can find the remote", "have a look round and find my keys", "can you find the dog's bed?", "find where the dog's bed is", "have a look round for my slippers", "find Rex's bed", "go and find the door and tell me when you're there", "look for the blue chair", "drive to the window"],
  back: ["come back", "Come back here.", "come here", "come back to me", "come all the way back", "come home", "go back to where you started", "go back to the start", "come back now please"],
  forward: ["go forward a bit and tell me what you see", "go forward a little", "Go forward a bit.", "move forward a touch", "go forwards", "forward a bit", "a bit further", "a bit closer", "creep forward a little", "go on ahead a bit", "move closer", "go straight ahead a bit"],
};

test("each way of asking him to have a go is heard as the goal it is, with the words he said and nothing more", () => {
  for (const [goal, said] of Object.entries(asks)) for (const one of said) assert.equal(goalOf(one), goal, one);
  assert.ok(Object.values(asks).flat().length > 40);
  assert.deepEqual(himselfWordIn("Hey Jarvis, could you go and find the dog's bed please?"), { goal: "find", words: "go and find the dog's bed", named: false, thing: "the dog's bed" });
  assert.ok((himselfWordIn(`find the ${"very ".repeat(4)}long wooden toy ${"x".repeat(40)}`)?.words.length ?? 0) <= himselfWordsMost);
  for (const said of himselfWords) assert.notEqual(goalOf(said), null, said);
});

const asSpoken: Readonly<Record<Goal, readonly string[]>> = {
  look: ["um have a look round", "uh can you um have a look round", "have a have a look round", "alright jarvis have a look round", "have a look rounds", "half a look round", "have a look round please mate", "have a look round for us", "have a look round if you want", "have a good old look round", "have a wander", "have a drive round", "go and explore", "go for a spin", "do a lap of the room", "check under the sofa", "what's under the bed", "tell me what's behind the sofa", "have a look and tell me what you see", "turn round and tell me what you see", "have a look round and come back", "have a look round then tell nan what you see", "would you mind having a look round?", "do you fancy a look round?", "how about a look round", "you drive", "drive yourself", "send the robot out", "send him for a look round", "take the robot for a drive", "robot what can you see"],
  find: ["um go and find the door", "go and find the um door", "go an find the door", "go and fine the door", "go and find me the door", "go and find the door and stop", "go and find the door and come back", "see if you can spot the door", "drive into the kitchen", "head over to the window", "go up to the sofa", "a bit closer to the tree", "go forward to the door", "go and find something red", "help me find my keys", "I've lost my keys, can you find them?", "I've lost my slippers. Go and find them.", "see if my slippers are under the sofa", "have a hunt round for my keys", "find my mug of tea", "find the presents", "robot, where's my shoe"],
  back: ["um come back", "alright come back", "come on back", "comeback", "come back here please mate", "come back a minute", "come back this way", "come back slowly", "come back when you're ready", "come back the way you came", "come out from under the sofa", "make your way back", "turn round and come back", "time to come back", "bring the robot back here", "bring it back here", "go back to your dock", "back to where you started", "come back, little robot"],
  forward: ["um go forward a bit", "go um forward a bit", "go for word a bit and tell me what you see", "go foward a bit", "go forward of it and tell me what you see", "go forward a bit mate", "go forward a step", "go forward a few inches", "go forward again", "go forward slightly", "go forward a little way", "go straight on", "go further forward", "keep going forward", "carry on forward a bit", "take a step forward", "go forward a bit what can you see", "Go forward a bit. What can you see?", "go forward a bit and have a look", "go forward a bit so I can see", "move the robot forward a bit", "would you mind going forward a bit", "straight on"],
};

test("he's heard through ums, words said twice or misheard, and what people tack on the end", () => {
  for (const [goal, said] of Object.entries(asSpoken)) for (const one of said) assert.equal(goalOf(one), goal, one);
  for (const [said, thing] of [["I've lost my keys, can you find them?", "my keys"], ["go up to the sofa", "the sofa"], ["go and find something red", "something red"], ["find my mug of tea", "my mug of tea"], ["see if my slippers are under the sofa", "my slippers"], ["go and fine the door", "the door"]] as const) assert.equal(himselfWordIn(said)?.thing, thing, said);
});

test("the same words about something else still aren't his", () => {
  for (const said of ["go ahead", "keep going a bit", "carry on a bit", "a bit more", "closer", "go straight to the news", "go for a walk", "do a circuit", "do a tour of the wall", "check the house alarm", "scan the document", "what's under the bonnet", "what's behind the name", "have a look at the room", "come back later", "move it forward a bit", "send it back", "forward the email", "take a step back", "take a look at the time", "fancy a brew", "do you fancy a look round the shops?", "how about a film", "help me find a film", "I've lost my password, can you find it?", "I can't find the recipe, can you find it?", "I've lost my place, can you find it?", "I've lost my keys", "find your feet", "find the soundtrack to Interstellar", "find the trailer for Dune", "find the browser window", "find the keyboard shortcut", "find the periodic table", "find the dog's vet", "find the class called door", "find a present for mum", "move closer to the deadline", "turn round", "find my iPhone"]) assert.equal(himselfWordIn(said), null, said);
});

test("naming the robot is what makes an ask plain when drive mode is off", () => {
  for (const said of ["have a look round with the robot", "Robot, have a look round.", "robot, go and find the door", "send the robot round the room", "send the robot to find the door", "Tell the robot to come back.", "get the robot to look for the dog's bed", "robot, come back here", "robot, go back", "go forward a little, robot", "can the robot have a look round?", "what can the robot see?", "drive yourself round the room", "robot, go to the door", "drive the robot to the window", "robot, have a look"]) assert.equal(himselfWordIn(said)?.named, true, said);
  for (const said of ["have a look round", "find the door", "come back", "go forward a bit"]) assert.equal(himselfWordIn(said)?.named, false, said);
});

test("ordinary asks are never his to drive for", () => {
  for (const said of ["find the train times", "come back to that", "look round for deals", "look round for the best deal on a monitor", "find me a recipe", "find a good film", "find out when the bins go", "find the cheapest flight", "find my phone", "find the page about the printer", "find the latest patch", "find the email from work", "look for a new laptop", "look for the manual online", "have a look at the print", "have a look", "take a look at my circuit", "did you have a look round", "have a look round?", "when did he come back", "I'm coming back", "come back to it later", "go back", "back", "go ahead", "go on", "carry on", "keep going", "what can you see?", "what's the time", "find the 220 resistor", "go to the next tab", "go to the weather page", "don't have a look round", "how do I find the door", "look up the door", "find the word for door", "turn the light on", "drive mode", "stop", "what's in front of the house", "I had a look round the shops", "look around online", "find the fault in the log", "drive the point home", "go home and find the train times", "find a plumber", "find a bank", "go and find a door", "find the capital of France", "find the user in the database", "look for the kettle I ordered", "find the lights", "find a synonym for happy", "go to the door"]) assert.equal(himselfWordIn(said), null, said);
});

test("a robot that's what something's for, or that's going back to the shop, isn't him being called", () => {
  for (const said of ["find a camera for the robot", "look for a battery for the robot", "find a case for the robot", "find some wheels for my robot", "find a film about a robot", "find a lid to fit on the robot", "find the toy robot in the shop", "take the robot to the shop", "take the robot out", "take the robot off", "send the robot off", "take the robot round the shops", "send the robot to the printer", "get the robot out of the box"]) assert.equal(himselfWordIn(said), null, said);
  for (const said of ["Take the robot back.", "return the robot", "send that robot back"]) assert.deepEqual([himselfWordIn(said)?.goal, himselfWordIn(said)?.named], ["back", false], `${said}: his only while drive mode is on`);
  for (const [said, thing] of [["find the battery for the robot", "the battery for the robot"], ["look for the charger for my robot", "the charger for my robot"]] as const) assert.deepEqual(himselfWordIn(said), { goal: "find", words: said, named: false, thing }, said);
  for (const said of ["Find the door, robot.", "Go forward a little, robot.", "find the door with the robot", "come back, robot"]) assert.equal(himselfWordIn(said)?.named, true, said);
});

test("what isn't in a room is never his to look for, and nor is any old one of something unless he's named", () => {
  for (const said of ["find a headphone stand I can print", "look for a dinosaur to 3D print, please", "search for a printable plant pot", "can you find The Paper Lighthouse and download it?", "find The Paper Lighthouse", "find my order", "find my booking", "find mum's birthday", "find the capital of France", "find a podcast", "find a plumber", "find me a takeaway", "find a takeaway", "track down my parcel", "find my appointment", "find Sam's number", "find Sam's address", "find the recipe", "go and find a ball", "find a chair", "find some shoes", "find my keys and read me the news", "find the biggest planet"]) assert.equal(himselfWordIn(said), null, said);
  for (const said of ["robot, go and find a ball", "robot, find a chair"]) assert.equal(himselfWordIn(said)?.goal, "find", said);
  for (const said of ["robot, find a printable plant pot", "robot, find my parcel"]) assert.equal(himselfWordIn(said), null, said);
});

test("an ask before the last sentence isn't lost: the whole of it goes to Claude, and only talk before it is let by", () => {
  for (const said of ["Turn the lights on. Have a look round.", "Play some music. Find my keys.", "What's the time? Have a look round.", "Dim the lamp. Come back here.", "I'd like the lights off. Robot, have a look round.", "Order some milk. Find the door."]) assert.equal(himselfWordIn(said), null, said);
  for (const said of ["Right. Have a look round.", "The dog's hidden his ball. Go and find the ball.", "I've lost my slippers. Find my slippers.", "Hey Jarvis. Come back here."]) assert.notEqual(himselfWordIn(said), null, said);
});

test("the thing he's looking for is given in Phil's words, and nothing for the other asks", () => {
  for (const [said, thing] of [["find the door", "the door"], ["Go and find the dog's bed please", "the dog's bed"], ["robot, find Rex's bed and tell me when you're there", "rex's bed"], ["find where my slippers are", "my slippers"], ["have a look round for my keys", "my keys"], ["robot, go to the window", "the window"], ["have a look round", null], ["come back", null], ["go forward a bit", null]] as const) assert.equal(himselfWordIn(said)?.thing, thing, said);
});

test("no set phrase he has already is taken, but the one thing they share is what it was", () => {
  const taken = phrases.filter((phrase) => (phrase.matcher as string) !== "himselfWordIn").flatMap((phrase) => phrase.says.filter((said) => himselfWordIn(said) !== null).map((said) => `${phrase.id}: ${said}`));
  assert.deepEqual(taken, []);
});

const stops = [
  "stop", "Stop!", "Stop stop stop!", "stopstop", "Jarvis, stop", "Jarvis stop it", "stop the robot", "stop driving", "stop moving", "stop there", "Can you stop?", "would you please stop", "whoa", "Whoa whoa whoa!", "woah there", "halt", "freeze", "stay there", "stay still", "stay where you are", "keep still", "stand still", "don't move", "Don't!", "do not go any further", "hold it", "hold on", "hold on a second", "hang on", "Hang on a minute.", "wait", "Wait, wait!", "wait a sec", "enough", "that's enough", "that'll do", "that's far enough", "no no", "No, no, no!", "No!", "nope", "careful", "Careful!", "be careful of the dog", "watch out", "watch it", "watch the dog", "watch where you're going", "mind the dog", "Mind the step!", "mind out", "mind your head", "look out", "back off", "back up", "get back", "leave it", "leave the cat alone", "leave him alone", "cancel that", "cancel", "never mind", "forget it", "park it", "park there", "turn it off", "switch yourself off", "switch the robot off", "shut it down", "pack it in", "knock it off", "abort", "brake", "too close", "you're too close to the stairs", "too fast", "slow down", "easy now", "steady", "not that way", "wrong way", "you're going to hit the wall", "you'll fall down the stairs", "it's stuck", "the dog!", "Oh no, the dog.", "stairs!", "end it", "give it a rest", "let me drive", "I'll take over", "don't you dare", "no further", "what the hell, stop", "one sec", "just a minute", "give me a minute", "there's a step there", "the dog's in the way", "you're scaring the cat", "you've hit the wall", "you're on the cable", "let go",
];
const rude = ["for fuck's sake stop", "stop the bloody robot", "fucking stop", "shit", "Shit! The cat!", "bloody hell", "oh for god's sake, wait", "Jesus, mind the dog", "fuck's sake", "stop it you stupid thing"];
const misheard = ["Stopp.", "stahp", "stop it stop it", "Top top top.", "Stock.", "Shop!", "Holt.", "Hault!", "Wo wo wo.", "Woe.", "Weight.", "Hold.", "Drop.", "Stopp it", "Freeze freeze", "Stomp"];

test("while he's going, a stop is a stop in any words, anywhere in what's said, sworn round or misheard", () => {
  for (const said of [...stops, ...rude, ...misheard]) assert.equal(himselfStopIn(said), true, said);
  assert.ok(stops.length + rude.length + misheard.length > 100);
  for (const said of ["What's the time, no stop", "tell me the time and stop", "can you see the ball, wait, mind the dog", "it's lovely but that's enough now", "how are you doing whoa careful"]) assert.equal(himselfStopIn(said), true, said);
});

const warnings = [
  "It's going down the stairs!", "It's on fire!", "It's on fire", "That's not safe", "No more driving", "Turn that off", "Turn it all off", "There's a cat there!", "Not the cat!", "Don't let it near the cat", "Keep it away from the cat", "Stay out of there", "You've hit me", "That's my foot", "I said no", "Get it out of here", "Take a break", "Have a rest", "Let it be", "Turn back", "Pack that in", "That's a bad idea",
  "The dog!", "My toe!", "Oh, the baby!", "Look at the edge!", "Cables!", "He's heading for the stairs", "It's going under the sofa", "That isn't safe", "I can smell smoke", "Get off my foot", "No thanks, that'll be all", "Not like this", "Bloody no", "I said not to",
];
const friendly = ["say hello", "that's funny", "volume up", "watch this", "say hi to Sam", "he's so cute", "look at him go", "this is brilliant", "not bad", "wave hello", "nice driving", "clever robot", "isn't he sweet", "that's amazing", "love it", "no worries", "here he comes", "Oh wow!", "What a clever thing!", "don't forget the milk", "can he see me", "ha ha", "that's the dog's bed"];

test("a warning is a stop however it's put, and a friendly word from someone watching isn't", () => {
  for (const said of warnings) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), true, said);
  for (const said of friendly) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  for (const said of ["Find the dog!", "Go and find the cat!", "Have a look round!", "turn the lights off", "turn that lamp off"]) assert.equal(himselfStopIn(said), false, said);
});

const yelps = [
  "s top", "old on", "wow there", "care full", "a bit fast", "bit close", "gently does it", "just there", "right there", "that's good there", "sit down", "watch the tree", "watch my tea", "watch the candle", "watch Rex", "mind nan", "watch nan's feet", "mine the dog", "mined out", "the tree!", "there's stairs there", "there's glass on the floor", "there's something there", "behind you", "that's a wall", "wrong room", "it's upside down", "it's going to go down the stairs", "it's gone under the sofa", "it's coming right at me", "it's chasing the dog", "the dog's scared", "the dog doesn't like it", "the dog's got it", "he's chewing the wire", "it's hurting the dog", "you ran over my foot", "that hurts", "oi you", "what the hell", "help me!", "grab it", "someone get the dog", "get that thing away from me", "stand back", "back a bit", "go away", "move out the way", "leave me alone", "give me a go", "done", "the floor's wet", "someone's coming in", "the baby's asleep", "I'm not dressed", "can you not", "let's not", "I don't like it", "I don't want you to", "two secs", "gimme a sec", "bear with me", "calm down", "shush", "shut up", "bad robot", "Rex no", "pick it up", "I'll grab it", "it's going to eat the cable", "you've broken it", "it's knocked the lamp over", "you'll wake the baby", "you're near the edge", "you're on the rug", "you're in the way", "it won't fit", "terrible idea", "are you sure about that", "is that safe", "it's tangled up", "it's jammed", "it's caught on the rug", "come away from there", "absolutely not", "I didn't say that", "watch what you're doing", "I don't think that's a good idea",
];
const onlookers = ["bless him", "he's trying his best", "he's quite slow", "smooth", "fair enough", "awesome", "nearly", "warmer", "attaboy", "not long now", "you're nearly there", "he's getting there", "is the dog scared of him", "is it broken", "has it broken anything", "did he just hurt himself", "what's he chasing", "watch this bit", "watch him", "are you lost", "is there someone there", "I love his voice", "can I have a go", "what are you doing", "go forward slowly", "go forward a bit slowly"];

test("a yelp from the sofa stops him in whatever words it comes, and an onlooker's chat or question doesn't", () => {
  for (const said of yelps) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), true, said);
  for (const said of onlookers) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  for (const said of Object.values(asSpoken).flat().filter((one) => !/\b(?:stop|slowly|come out|back out)\b/.test(one))) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  const from = performance.now();
  for (const odd of ["a bit more ", "watch the ", "go forward a bit ", "stop and ", "the dog's got ", "um "]) for (const said of [odd.repeat(400), odd.repeat(16)]) void [himselfStopIn(said), himselfWordIn(said), besidesHim(said)];
  assert.ok(performance.now() - from < 2_000, "long talk never holds a stop up");
});

test("in doubt it's a stop: a word that means nothing he knows, or a sentence with a stop in it", () => {
  for (const said of ["Jarvis!", "Stott", "Hup hup", "Schtum", "what time does the last train stop", "don't stop"]) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), true, said);
  for (const said of driveOffWords) assert.equal(himselfStopIn(said) || /camera/.test(said) || /\b(?:exit|leave)\b/.test(said), true, said);
});

const talk = [
  "What's the time?", "what's the weather like tomorrow", "turn the light on", "turn the lights off", "turn the lights down", "how far have you gone", "what can you see", "carry on", "keep going", "Thanks.", "thank you", "Yes.", "good boy", "nice one", "that's great", "remind me to call mum", "how's the print going", "add milk to the shopping list", "set a timer for ten minutes", "show me the trains", "play some music", "who's at the front", "when's bin day", "is it raining", "did the parcel come", "what's on tonight", "tell me a joke", "how are you getting on", "have a look round", "come back", "come back here", "go forward a bit", "find the door", "louder", "bin day", "train times", "pause the music", "hello", "what was that", "volume up", "put the weather on the wall", "what's on the wall", "is there a door in the kitchen", "keep looking", "of course", "good evening", "over there", "can you see the dog", "is the dog in its bed", "is the door open",
];

test("ordinary talk to him while he drives isn't a stop, and nor is a new ask", () => {
  for (const said of talk) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  for (const said of [...Object.values(asks).flat(), ...himselfWords]) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  for (const said of driveOnWords) assert.equal(himselfStopIn(said, (one) => isSetPhrase(one)), false, said);
  for (const said of ["", "...", " "]) assert.equal(himselfStopIn(said), false);
});

test("what's said beside a stop is kept to be dealt with, and what's only more of the stop isn't", () => {
  for (const [said, rest] of [["Hang on, what time is it?", "what time is it"], ["Whoa! What's the weather like tomorrow?", "What's the weather like tomorrow"], ["Stop the music.", "Stop the music"], ["Stop and turn the lights off.", "turn the lights off"], ["Wait, is it raining?", "is it raining"], ["what time does the last train stop", "what time does the last train stop"], ["Stop!", null], ["Whoa, turn it off!", null], ["Stop, get away from the cat.", null], ["Can you stop?", null], ["No! Mind the dog.", null], ["Wait, come back.", null], ["Leave it, go back.", null]] as const) assert.equal(besidesHim(said), rest, said);
  for (const said of ["Careful, it'll go and find the stairs.", "Mind out, he'll turn round and go forward.", "Hang on, I'll go and open the door.", "Hang on, I'll go and turn the lights on.", "Hold on, let me go and close the door.", "Wait there while I go and open the door.", "Whoa, don't turn the lights off and play music.", "Stop, I didn't ask you to go and find the door."]) assert.equal(besidesHim(said), null, `${said}: he was telling, not asking`);
  for (const [said, rest] of [["Stop, find the cat.", "find the cat"], ["Stop, can you open the door and turn the lights on?", "can you open the door and turn the lights on"], ["Whoa, what's that?", "what's that"]] as const) assert.equal(besidesHim(said), rest, said);
});

test("what's asked right after a stop is kept even with no comma heard, and a turn told to him as he stops isn't a new go", () => {
  for (const [said, rest] of [["stop what time is it", "what time is it"], ["whoa what's that", "what's that"], ["stop stop stop turn the lights on", "turn the lights on"], ["hang on is that the door", "is that the door"], ["no what time is it", "what time is it"], ["wait, volume up", "volume up"], ["stop, can you see my keys", "can you see my keys"]] as const) assert.equal(besidesHim(said), rest, said);
  for (const said of ["stop and turn around", "stop what you're doing", "wait where you are", "stop when you get there", "stop before you hit the wall", "stop, turn left"]) assert.equal(besidesHim(said), null, said);
});
