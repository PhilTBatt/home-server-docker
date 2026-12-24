import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer, request as httpsRequest } from "node:https";
import type { AddressInfo } from "node:net";
import { makeCertificate } from "../printer/cert.js";
import type { OutsideRequest } from "./outside.js";

export type OutsideAsked = { method: string; url: string; headers: IncomingMessage["headers"]; body: string; serverName: string | false | undefined };
export type OutsideSite = { asked: OutsideAsked[]; connected: string[]; request: OutsideRequest; close(): Promise<void> };

export async function standInSite(name: string, answer: (asked: OutsideAsked, reply: ServerResponse) => void): Promise<OutsideSite> {
  const made = makeCertificate(name);
  const asked: OutsideAsked[] = [];
  const connected: string[] = [];
  const server = createServer({ key: made.key, cert: made.cert }, (incoming, reply) => {
    const chunks: Buffer[] = [];
    incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
    incoming.on("end", () => {
      const one = { method: incoming.method ?? "", url: incoming.url ?? "", headers: incoming.headers, body: Buffer.concat(chunks).toString("utf8"), serverName: (incoming.socket as unknown as { servername?: string | false }).servername };
      asked.push(one);
      answer(one, reply);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const request: OutsideRequest = (options, answered) => {
    options.lookup?.(String(options.hostname), { all: false }, (_problem, address) => connected.push(String(address)));
    return httpsRequest({ ...options, port, ca: made.cert, family: 4, lookup: (_host, asking, found) => (asking.all === true ? found(null, [{ address: "127.0.0.1", family: 4 }]) : found(null, "127.0.0.1", 4)) }, answered);
  };
  return {
    asked,
    connected,
    request,
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
