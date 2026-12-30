// @ts-check
import { build } from "esbuild";
import { bench, files } from "./circuits-pico-bench.js";

/** @param {string} name */
async function api(name) {
  const built = await build({ entryPoints: [new URL(`../api/src/modules/gadgets/${name}`, import.meta.url).pathname], bundle: true, format: "esm", platform: "node", packages: "external", write: false, logLevel: "silent" });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

const { secretsText, setupText } = await api("pico-setup.ts");
export const { manifestOf, programTexts } = await api("pico.ts");

export const noWifi = 3;
export const wrongPassword = 5;
export const shutOut = 6;
export const hubSilent = 1;
export const password = "a password never shown";
const more = { server: "your-server", token: "example-board-token", root: "ZXhhbXBsZS1yb290", since: 0 };
export const controller = { id: "controller-1", name: "Sofa controller", kind: "controller", parts: ["screen"] };
export const pad = { id: "shortcuts-1", name: "Desk pad", kind: "shortcuts", parts: ["keypad", "oled"] };
/** @param {{ parts: string[] }} gadget @param {Record<string, string>} [asked] */
export const setupFor = (gadget, asked = { wifiName: "HOME-NET", wifiPassword: password, address: "192.0.2.10" }, given = more) => setupText(secretsText(asked, given), manifestOf(gadget.parts), programTexts, gadget);

/** @param {string} text @returns {Record<string, string>} */
export function leaves(text) {
  return Object.fromEntries([...text.matchAll(/^ {4}("(?:[^"\\]|\\.)*"): ("(?:[^"\\]|\\.)*"),$/gm)].map(([, name, body]) => [JSON.parse(name), JSON.parse(body)]));
}

/** @param {string} text @param {{ reply?: number, stale?: object }} [how] */
export function started(text, how = {}) {
  const left = leaves(text);
  const slot = Object.fromEntries(Object.entries(left).filter(([name]) => name.startsWith("a/") && name !== "a/gadget_main.py").map(([name, body]) => [name.slice(2), body]));
  const top = JSON.stringify({ ...(how.stale === undefined ? {} : { "mine.json": JSON.stringify(how.stale) }), ...(left["mine.json"] === undefined ? {} : { "mine.json": left["mine.json"] }), slot: left.slot });
  const flash = `import builtins
import io
import json
TOP = json.loads(${JSON.stringify(top)})
class Writes(io.StringIO):
    def __exit__(self, *more):
        TOP["mine.json"] = self.getvalue()
        print("kept", TOP["mine.json"])
def opened(name, mode="r"):
    if mode == "w" and name == "mine.json":
        return Writes()
    if mode != "r" or name not in TOP:
        raise OSError(2)
    return io.StringIO(TOP[name])
builtins.open = opened
`;
  const run = bench(`${flash}${left["a/gadget_main.py"]}`, { "hub_controller.py": files.boardSim["hub_controller.py"], ...slot, "secrets.py": left["secrets.py"] });
  run.reply(how.reply ?? 0);
  for (const gpio of [2, 18, 16, 20, 3, 15, 17, 19, 21]) run.input(gpio, 1);
  const screen = () => (run.lines().filter((line) => line.startsWith("screen: ")).at(-1) ?? "").slice(8);
  return { ...run, screen, shows: (/** @type {string} */ words, /** @type {number} */ most) => run.until(() => screen() === words, most) };
}

export const noName = 'Controller | No Wi-Fi | called | "HOME-NET" | Wrong name? On the | Gadgets page, tap | Set it up again. | Right name? It\'s | off, far or 5 GHz.';
export const badPassword = 'Controller | Wrong | password for | "HOME-NET" | On the Gadgets | page, tap Set it up | again and type it | afresh.';
export const cantJoin = 'Controller | Can\'t join | "HOME-NET" | It won\'t let me in. | Check its password, | come closer, or | restart the router.';
export const cantFind = 'Controller | Can\'t find | your Wi-Fi | "HOME-NET" | Is it on, and near | enough? I\'ll join | by myself when it\'s | back.';
export const onIt = "Controller | On the Wi-Fi | Looking for the | hub.";
export const noHub = "Controller | Can't find | the hub | The Wi-Fi's fine. | Is the server on? | I keep looking.";

export const words = `import screen_says
class Wlan:
    def __init__(self, on):
        self.on = on
    def isconnected(self):
        return self.on
class Link:
    net = 0
    def __init__(self, state, said, why, names, on):
        self.state = state
        self.words = said
        self.why = why
        self.names = names
        self.wlan = Wlan(on)
    def standing(self):
        return self.state
    def said(self):
        return self.words
    def nets(self):
        return tuple((name, "secret") for name in self.names)
import gadget_link
LONG = "A very long home network name 32"
tall = 0
wide = True
for names in ((LONG,), (LONG, LONG), ("x",), ("x", LONG)):
    for state, said in gadget_link.WORDS.items():
        for one in (0, -1, -2, -3):
            for two in (0, -1, -2, -3):
                for new in (False, True):
                    for on in (False, True):
                        rows = screen_says.trouble(Link(state, said, [one, two], names, on), new)
                        tall = max(tall, 28 + sum(row[0] for row in rows))
                        wide = wide and all(len(row[1]) <= (13 if row[2] == 3 else 19) for row in rows)
print("tall", tall, "wide", wide)
def say(why, new=False, names=("HOME-NET", "Phone")):
    print("|".join(row[1] for row in screen_says.trouble(Link("no-wifi", "", why, names, False), new) if row[1]))
say([-2, 0])
say([-2, -2])
say([-2, -2], True)
say([-2, -3])
say([-3, -2])
say([-2, 0], True, ("HOME-NET ",))
`;
