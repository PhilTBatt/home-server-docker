import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRobot } from "../../hub/drive-pretend-robot.js";

const tickMs = 100;
const trips = [
  { ago: 2.2, top: 60, seed: 4, seconds: 46, way: [[40, 420], [60, 1150], [700, 1180], [820, 300], [760, -520], [60, -480], [0, 60]] },
  { ago: 26, top: 80, seed: 9, seconds: 38, way: [[420, 260], [820, 300], [1020, 620], [700, 1180], [40, 1260], [20, 420], [0, 0]] },
  { ago: 74, top: 45, seed: 21, seconds: 58, way: [[-60, 300], [0, 1100], [0, 1700], [-20, 1180], [640, 1160], [860, 420], [900, -380], [-700, -560], [-60, -260]] },
  { ago: 170, top: 30, seed: 33, seconds: 32, way: [[0, 500], [0, 900], [480, 1120], [0, 420], [0, 0]] },
];

const dice = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const between = (value, most) => Math.max(-most, Math.min(most, value));

export const drivesFile = fileURLToPath(new URL("./files-making-drives.json", import.meta.url));

export async function pretendDrives() {
  const [{ createSession }, { createRecorder }] = await Promise.all([import("../../api/dist/modules/drive/session.js"), import("../../api/dist/modules/drive/log.js")]);
  const logs = [];
  trips.forEach((trip, index) => {
    const random = dice(trip.seed);
    let at = 10_000;
    const recorder = createRecorder({ now: () => at, date: () => new Date(0), newId: () => `d${index + 1}a7c30e`, done: (log) => logs.push({ agoMs: Math.round(trip.ago * 3_600_000), ...log }) });
    const session = createSession({ now: () => at, turned: (_on, why) => void (why !== null && recorder.end(why)) });
    session.start("pretend");
    session.set({ ...session.setup(), top: trip.top });
    const robot = createRobot({ boot: `b00700a${index}`, random });
    let sent = 0;
    let goal = 0;
    for (let gone = 0; gone < trip.seconds * 1000 && goal < trip.way.length; gone += tickMs) {
      at += tickMs;
      const here = robot.body.at();
      const [x, y] = trip.way[goal];
      const off = ((Math.atan2(x - here.x, y - here.y) * 180) / Math.PI - here.turn + 540) % 360 - 180;
      const far = Math.hypot(x - here.x, y - here.y);
      if (far < 110) goal += 1;
      const pause = gone % 17_000 > 16_200;
      const drive = pause || Math.abs(off) > 50 ? 0 : Math.round(between(far / 320, 1) * (1 - Math.abs(off) / 70) * 100) / 100;
      const spin = pause ? 0 : Math.round(between(off / 65, 0.8) * 100) / 100;
      session.sticks("phone", "Phone", { v: 1, boot: "9f3a1c2e", n: (sent += 1), kind: "phone", go: !pause, drive, slide: 0, spin, buttons: 0 });
      robot.run(tickMs);
      robot.obey(session.robot("pretend-robot", "Pretend robot", robot.report()));
      session.robotTold("pretend-robot");
      session.tick();
      recorder.tick(session.look(), session.tallies(), 70 + Math.round(random() * 40));
    }
    session.stop();
  });
  return logs;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await writeFile(drivesFile, `${JSON.stringify(await pretendDrives())}\n`);
