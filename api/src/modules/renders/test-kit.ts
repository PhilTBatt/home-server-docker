import { once } from "node:events";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { labJpg, labMp4 } from "../lab/blender-files.js";

export type Sent = { kind: string | null; colour: string | null; type: string | undefined; length: number; body: Buffer };
export type StandInBlender = {
  url: string;
  sent: Sent[];
  hungUp: number;
  progress: { busy: boolean; done: number; of: number };
  refuse: { status: number; error: string; log?: string } | null;
  holding: boolean;
  healthy: boolean;
  slow: boolean;
  looks: (() => void)[];
  finish(answer?: { status: number; error: string }): void;
  waiting(): boolean;
  close(): Promise<void>;
};

export async function standInBlender(): Promise<StandInBlender> {
  let held: { response: ServerResponse; kind: string | null } | null = null;
  const reply = (response: ServerResponse, status: number, value: unknown) => void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const draw = (response: ServerResponse, kind: string | null) => void (kind === "turn" ? response.writeHead(200, { "content-type": "video/mp4" }).end(labMp4) : response.writeHead(200, { "content-type": "image/jpeg" }).end(labJpg));
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://blender");
    if (request.method === "GET" && url.pathname === "/health") return reply(response, blender.healthy ? 200 : 503, { ok: blender.healthy });
    if (request.method === "GET" && url.pathname === "/progress") {
      const say = () => reply(response, blender.healthy ? 200 : 503, blender.progress);
      return blender.slow ? void blender.looks.push(say) : say();
    }
    if (request.method !== "POST" || url.pathname !== "/render") return reply(response, 404, { error: "not found" });
    const pieces: Buffer[] = [];
    request.on("data", (piece: Buffer) => void pieces.push(piece));
    request.on("end", () => {
      const kind = url.searchParams.get("kind");
      blender.sent.push({ kind, colour: url.searchParams.get("colour"), type: request.headers["content-type"], length: Number(request.headers["content-length"]), body: Buffer.concat(pieces) });
      if (blender.refuse !== null) return reply(response, blender.refuse.status, { error: blender.refuse.error, log: blender.refuse.log ?? "" });
      if (!blender.holding) return draw(response, kind);
      held = { response, kind };
      response.on("close", () => {
        if (!response.writableEnded) blender.hungUp += 1;
        held = null;
      });
    });
  });
  const blender: StandInBlender = {
    url: "",
    sent: [],
    hungUp: 0,
    progress: { busy: false, done: 0, of: 1 },
    refuse: null,
    holding: false,
    healthy: true,
    slow: false,
    looks: [],
    finish(answer) {
      const now = held;
      held = null;
      if (now === null) throw new Error("nothing is being drawn");
      if (answer === undefined) draw(now.response, now.kind);
      else reply(now.response, answer.status, { error: answer.error, log: "" });
    },
    waiting: () => held !== null,
    async close() {
      server.closeAllConnections();
      server.close();
      await once(server, "close");
    },
  };
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  blender.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return blender;
}

export async function until(is: () => boolean | Promise<boolean>, what: string): Promise<void> {
  for (let n = 0; n < 1000; n += 1) {
    if (await is()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`never happened: ${what}`);
}
