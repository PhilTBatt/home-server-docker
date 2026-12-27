import { createSocket } from "node:dgram";
import { privateIPv4 } from "../../config.js";
import { isMac } from "./lg-talk.js";

export const wakePort = 9;
export const wakeRounds = 3;
export const wakeGapMs = 100;

export type WakeSend = (packet: Buffer, port: number, host: string) => Promise<boolean>;

export function wakePacket(mac: string): Buffer {
  const card = Buffer.from(mac.replace(/[:-]/g, ""), "hex");
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array.from({ length: 16 }, () => card)]);
}

export const sendWake: WakeSend = (packet, port, host) =>
  new Promise((resolve) => {
    const socket = createSocket("udp4");
    const done = (sent: boolean) => {
      resolve(sent);
      try {
        socket.close();
      } catch {
        return;
      }
    };
    socket.on("error", () => done(false));
    socket.send(packet, port, host, (error) => done(error === null || error === undefined));
  });

export async function wakeTv(macs: readonly string[], host: string, send: WakeSend = sendWake, gapMs = wakeGapMs): Promise<boolean> {
  if (!privateIPv4(host)) return false;
  const packets = macs.filter(isMac).map(wakePacket);
  let sent = false;
  for (let round = 0; round < wakeRounds && packets.length > 0; round++) {
    if (round > 0) await new Promise((resolve) => setTimeout(resolve, gapMs));
    for (const packet of packets) sent = (await send(packet, wakePort, host)) || sent;
  }
  return sent;
}
