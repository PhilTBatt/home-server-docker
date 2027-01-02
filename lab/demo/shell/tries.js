// @ts-check

/**
 * @typedef {{ id: string, title: string, line: string, frame: "phone" | "tv", path: string, wall?: string, ask?: readonly string[] }} Try
 * @typedef {{ id: string, name: string, tone: string, tries: readonly Try[] }} Group
 */

/** @type {readonly Group[]} */
export const groups = [
  {
    id: "make",
    name: "Make something",
    tone: "#ff9e4a",
    tries: [
      { id: "circuit", title: "Run code on a circuit", line: "Tap Build, then play, and the traffic light runs its program on a simulated Pico chip. Tap Code to read it, or 3D to see it lit.", frame: "phone", path: "/circuits.html" },
      { id: "gadget", title: "Design a gadget", line: "Tap Build and the shortcut pad opens. Turn it round, pull it open, or add a part and the case grows to fit.", frame: "phone", path: "/gadget.html" },
      { id: "print", title: "Queue a 3D print", line: "Type a name in the box under To print and tap Add. Tick it once it's made.", frame: "phone", path: "/#workshop/print", wall: "printer" },
    ],
  },
  {
    id: "play",
    name: "Play with something",
    tone: "#ff8fc2",
    tries: [
      { id: "drive", title: "Drive a robot", line: "Tap Drive the pretend robot, then use the sticks on the screen. On a keyboard, hold Space and steer with W, A, S and D.", frame: "phone", path: "/drive.html" },
      { id: "walk", title: "Teach a robot to walk", line: "Tap Try it, then Play, and Pip walks. Then open Evolve and tap Evolve here: it learns by trying, right in your browser.", frame: "phone", path: "/robots.html" },
      { id: "film", title: "See inside a lock", line: "The film is real 3D, drawn as it plays. Stop it whenever you like and drag to look round the back.", frame: "phone", path: "/explainer.html?open=lock" },
    ],
  },
  {
    id: "tv",
    name: "Look at the TV",
    tone: "#a48bff",
    tries: [
      { id: "send", title: "Send a page to the TV", line: "Scroll down and open Send to the wall, pick a page, then tap the button under the list. It comes up on the TV.", frame: "phone", path: "/#wall/wand" },
      { id: "city", title: "The server as a city", line: "Every building is a program running on the server. Click round the rest, or use the arrow keys.", frame: "tv", path: "/wall.html", wall: "server" },
      { id: "sky", title: "Tonight's sky", line: "The stars, planets and moon, worked out for a made-up town. Pick The moon along the bottom for a closer look.", frame: "tv", path: "/wall.html", wall: "sky" },
    ],
  },
  {
    id: "house",
    name: "Run the house",
    tone: "#6fb7ff",
    tries: [
      { id: "ask", title: "Ask Jarvis something", line: "He's the hub's voice assistant. Tap one of these, or type your own.", frame: "phone", path: "/#jarvis/say", ask: ["What's the weather doing?", "Show me the night sky", "Turn the desk lamp on"] },
      { id: "light", title: "Switch a lamp on", line: "Turn the desk lamp on and pick a colour. The room on the TV changes with it.", frame: "phone", path: "/#room/lights", wall: "myroom" },
      { id: "train", title: "Follow a train home", line: "A made-up train, drawn stop by stop. Pick Departures on the left for the station's board.", frame: "tv", path: "/wall.html", wall: "train" },
    ],
  },
];

export const tries = groups.flatMap((group) => group.tries.map((one) => ({ ...one, group: group.id, tone: group.tone })));
