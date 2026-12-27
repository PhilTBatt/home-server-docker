import { ACESFilmicToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from "three";
import { createRobot3d, eyeAt, type Pose } from "./robot3d.js";
import { createRoom3d } from "./room3d.js";

export type Eye = "robot" | "room";
export type View = { picture(eye: Eye, pose: Pose & { gone: number }, wide: number, quality: number, words: string): Promise<ArrayBuffer>; lost(): boolean; free(): void };

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const restEveryMs = 12;
const firstFew = 8;
const smoothMostMs = 45;

export async function createView(rest: () => Promise<void>): Promise<View> {
  let canvas = new OffscreenCanvas(640, 480);
  let gone = false;
  const begin = (antialias: boolean): WebGLRenderer => {
    const mine = canvas;
    const made = new WebGLRenderer({ canvas: mine as unknown as HTMLCanvasElement, antialias, alpha: false, powerPreference: "high-performance" });
    mine.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      if (mine === canvas) gone = true;
    });
    made.toneMapping = ACESFilmicToneMapping;
    made.toneMappingExposure = 0.92;
    made.setClearColor("#000000");
    return made;
  };
  const end = (old: WebGLRenderer): void => {
    old.dispose();
    old.forceContextLoss();
  };
  let renderer = begin(true);
  let smooth = true;
  let drawn = 0;
  let cost = 0;
  let restedAt = performance.now();
  const room = await createRoom3d(Math.min(8, renderer.capabilities.getMaxAnisotropy()), () => {
    if (performance.now() - restedAt < restEveryMs) return null;
    return rest().then(() => {
      restedAt = performance.now();
    });
  });
  const robot = createRobot3d();
  const world = new Scene();
  world.add(room.group);
  world.add(robot.group);

  const low = new PerspectiveCamera(70, 4 / 3, 0.008, 12);
  low.rotation.order = "YXZ";
  const corner = new PerspectiveCamera(61, 4 / 3, 0.05, 12);
  corner.position.set(1.6, 2.18, 1.2);
  corner.lookAt(new Vector3(-0.1, 0.04, -0.66));
  const paper = new OffscreenCanvas(640, 480);
  let drawnAt = performance.now();

  const plainer = (): void => {
    smooth = false;
    const old = renderer;
    canvas = new OffscreenCanvas(canvas.width, canvas.height);
    renderer = begin(false);
    renderer.setSize(canvas.width, canvas.height, false);
    end(old);
  };
  const timed = async (since: number, picture: Promise<Blob>): Promise<ArrayBuffer> => {
    const made = await (await picture).arrayBuffer();
    drawn += 1;
    if (drawn > firstFew) cost += (performance.now() - since) / firstFew;
    if (drawn === firstFew * 2) {
      if (smooth && cost > smoothMostMs) plainer();
      drawn = firstFew;
      cost = 0;
    }
    return made;
  };
  const size = (wide: number): number => {
    const high = Math.round((wide * 3) / 4);
    if (canvas.width !== wide || canvas.height !== high) renderer.setSize(wide, high, false);
    return high;
  };

  return {
    lost: () => gone,
    async picture(eye, pose, wide, quality, words) {
      const now = performance.now();
      const high = size(wide);
      robot.pose(pose, Math.min(200, now - drawnAt), room.light);
      drawnAt = now;
      robot.group.visible = eye === "room";
      if (eye === "robot") {
        const turn = radians(pose.turn);
        const shake = pose.gone / 1000;
        const ahead = eyeAt.ahead;
        const up = pose.tipped ? 0.085 : eyeAt.up + 0.007 + Math.sin(shake * 61) * 0.0007;
        const side = pose.tipped ? 0.05 : 0;
        low.position.set(pose.x / 1000 + Math.sin(turn) * ahead + Math.cos(turn) * side, up, -pose.y / 1000 - Math.cos(turn) * ahead + Math.sin(turn) * side);
        low.rotation.y = -turn;
        low.rotation.x = radians(-3 - pose.nod * 0.6 + Math.sin(shake * 47) * 0.22 + Math.sin(shake * 23) * 0.18);
        low.rotation.z = pose.tipped ? radians(-88) : radians(Math.sin(shake * 37) * 0.25);
      }
      renderer.render(world, eye === "robot" ? low : corner);
      if (words === "") return timed(now, canvas.convertToBlob({ type: "image/jpeg", quality }));
      if (paper.width !== wide || paper.height !== high) Object.assign(paper, { width: wide, height: high });
      const pen = paper.getContext("2d") as OffscreenCanvasRenderingContext2D;
      pen.drawImage(canvas, 0, 0);
      const tall = Math.round(high * 0.09);
      pen.fillStyle = "rgba(8,12,19,0.78)";
      pen.fillRect(0, high - tall, wide, tall);
      pen.fillStyle = "#e4ecf5";
      pen.font = `600 ${Math.round(tall * 0.5)}px system-ui, sans-serif`;
      pen.textAlign = "center";
      pen.textBaseline = "middle";
      pen.fillText(words, wide / 2, high - tall / 2, wide - 20);
      return timed(now, paper.convertToBlob({ type: "image/jpeg", quality }));
    },
    free() {
      room.free();
      robot.free();
      end(renderer);
    },
  };
}
