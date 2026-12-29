// @ts-check
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const here = new URL(".", import.meta.url).pathname;
const folder = new URL("./circuits/boards/", import.meta.url);

/**
 * @param {string} entry
 * @returns {Promise<any>}
 */
async function bundled(entry) {
  const built = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: here });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

export const engine = await bundled("./src/circuits/pico-engine.ts");
export const files = await bundled("./src/circuits/board-files.ts");
export const quickSteps = (await bundled("./src/circuits/pico-quick.ts")).quickSteps;
const bootrom = readFileSync(new URL("./circuits/pico/bootrom-b1.bin", import.meta.url));
const firmware = readFileSync(new URL("./circuits/pico/micropython-rp2-pico-v1.29.0.bin", import.meta.url));

/** @param {string} name */
export const onDisk = (name) => readFileSync(new URL(name, folder), "utf8");

/**
 * @param {string} code
 * @param {Record<string, string>} more
 */
export function bench(code, more) {
  /** @type {any[]} */
  const heard = [];
  const pico = engine.createPico({ bootrom, firmware, emit: (/** @type {any} */ event) => heard.push(event), reportEvery: 16 });
  pico.boot();
  while (pico.state() !== "ready") pico.advance(0.005);
  heard.length = 0;
  const state = { text: "", ended: false, error: /** @type {string | null} */ (null), faults: /** @type {string[]} */ ([]), led: /** @type {number[]} */ ([]), light: 0, took: 0 };
  let taken = 0;
  let level = 0;
  const drain = () => {
    for (; taken < heard.length; taken += 1) {
      const event = heard[taken];
      if (event.type === "frame") {
        state.text += event.text;
        for (const pin of event.pins) {
          if (pin.gpio === 13) state.light = pin.duty ?? 0;
          if (pin.gpio === 25 && pin.level !== level) {
            level = pin.level;
            state.led.push(event.time);
          }
        }
      } else if (event.type === "fault") state.faults.push(event.reason);
      else if (event.type === "ended") {
        state.ended = true;
        if (event.error !== null) state.error = `${event.error.message}\n${event.error.trace}`;
      }
    }
  };
  const sim = files.boardSim;
  pico.setFiles({ "secrets.py": sim["secrets.py"], "network.py": sim["network.py"], "socket.py": sim["socket.py"], "ssl.py": sim["ssl.py"], "ntptime.py": sim["ntptime.py"], "gadget_link.py": files.boardShared["gadget_link.py"], ...more });
  pico.setHubReply(0);
  pico.run(code);
  return {
    state,
    /** @param {() => boolean} done @param {number} most */
    until(done, most) {
      for (let gone = 0; gone < most && !done(); gone += 0.05) {
        pico.advance(0.05);
        state.took += 0.05;
        drain();
      }
      return done();
    },
    /** @param {boolean} gone */
    drop: (gone) => pico.setHubReply(gone ? 3 : 0),
    /** @param {number} reply */
    reply: (reply) => pico.setHubReply(reply),
    /** @param {number} gpio @param {0 | 1} level */
    input: (gpio, level) => pico.setInput(gpio, level),
    lines: () => state.text.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("would post") && !line.startsWith("hub said")),
    posts: () => files.hubPosts(state.text.replace(/\r/g, "")),
  };
}

export const ramDisk = `import os
class Ram:
    def __init__(self, blocks):
        self.blocks = blocks
        self.data = bytearray(512 * blocks)
        self.left = -1
        self.writes = 0
    def readblocks(self, block, buf, off=0):
        at = block * 512 + off
        buf[:] = self.data[at:at + len(buf)]
    def writeblocks(self, block, buf, off=0):
        if self.left == 0:
            raise OSError(5)
        if self.left > 0:
            self.left -= 1
        self.writes += 1
        at = block * 512 + off
        self.data[at:at + len(buf)] = buf
    def ioctl(self, op, arg):
        if op == 4:
            return self.blocks
        if op == 5:
            return 512
        if op == 6:
            return 0
ram = Ram(72)
os.VfsLfs2.mkfs(ram)
def mount():
    os.mount(os.VfsLfs2(ram), "/")
    os.chdir("/")
mount()
`;
