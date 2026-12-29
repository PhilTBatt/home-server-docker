import assert from "node:assert/strict";
import { test } from "node:test";
import { openHouse } from "./stand-in-house.js";
import { hubsPages } from "./stand-in-pages.js";
import { doorStopIn, haltIn, stopsRobot } from "./stopping.js";

const pages = await hubsPages();

test("a panicky stop is heard with swearing, a reason, a name or a slip of the ears around it", () => {
  for (const said of [
    "Shit stop it", "What the hell stop", "Aah stop it!", "Stop my hand's in it", "Stop the cat's under it", "Stop that's my foot", "Stop what are you doing", "It's stuck stop", "It's trapping her stop", "You're on my foot stop", "The door's closing on him stop",
    "Don't close it stop", "That's enough, stop it", "That'll do stop", "Sam stop the robot", "Could someone stop the door", "Stop chasing the cat", "Stop hitting the wall", "Stop at the stairs", "Turn it off, turn it off!", "Switch the robot off", "Robot off", "Whoa there",
    "Robot, wait!", "No, no, no!", "Wait wait wait", "Don't move", "Don't let it close", "Get it off me", "Pause the robot", "Why won't you stop", "How do I stop it", "Stopstopstop", "Stup it", "Stop the dore",
  ]) assert.ok(haltIn(said), said);
  assert.ok(stopsRobot("Switch the robot off") && doorStopIn("Stop the dore"));
});

test("a stop that's about something else still isn't one", () => {
  for (const said of [
    "Stop the music", "Stop at the shops", "Next stop Fernbridge", "Stop reminding me", "Don't stop", "Please don't stop", "That's my stop", "It's the Fernbridge stop", "She's at the wrong stop", "It's a full stop", "He's about to stop", "That's not going to stop", "I couldn't stop it", "Tell Sam to stop it",
    "Stop the kids film", "Stop the bed timer", "Stop the dog barking", "Stop on the way home", "How do I stop smoking", "How do I stop it raining", "Stop following the football", "Turn it off", "No", "No, no", "Wait", "No no it's fine", "Emergency contacts", "Don't let it go yet, I'm still reading", "This page is crap, get it off my favourites",
  ]) assert.ok(!haltIn(said), said);
});

test("in the room a panicky stop reaches the robot and the door, and stopping the music doesn't", async () => {
  const house = await openHouse({ pages });
  const halts = (asks: { method: string; path: string }[]): string[] => asks.map((ask) => ask.path).filter((path) => path === "/drive/stop" || path === "/door/stop").sort();
  try {
    for (const said of ["Shit stop it", "It's stuck stop", "No, no, no!", "Switch the robot off"]) {
      house.hub.driving = true;
      house.hub.doorMoving = true;
      assert.deepEqual(halts((await house.say(said)).asks), ["/door/stop", "/drive/stop"], said);
      assert.equal(house.hub.doorMoving, false, said);
    }
    for (const said of ["Stop the music.", "Stop reminding me.", "Don't stop."]) assert.deepEqual(halts((await house.say(said)).asks), [], said);
  } finally {
    await house.end();
  }
});
