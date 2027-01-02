import { Worker } from "node:worker_threads";
import { pathToFileURL } from "node:url";

export async function startInNode(file) {
  const source = `const { parentPort } = require("node:worker_threads"); globalThis.postMessage = (...a) => parentPort.postMessage(...a); globalThis.self = globalThis; parentPort.on("message", (data) => globalThis.onmessage?.({ data, ports: data.ports ?? [] })); import(${JSON.stringify(pathToFileURL(file).href)}).catch((error) => parentPort.postMessage({ failed: String(error?.stack ?? error) }));`;
  const worker = new Worker(source, { eval: true, env: {} });
  await new Promise((done, refuse) => {
    worker.on("error", refuse);
    worker.on("message", (told) => {
      if (told.failed) refuse(new Error(told.failed));
      if (told.ready) done();
    });
  });
  const ask = (method, path, body, who = "phone") => new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    const parts = [];
    let head = null;
    port1.onmessage = ({ data }) => {
      if (data.head) head = data.head;
      else if (data.piece) parts.push(Buffer.from(data.piece));
      else {
        port1.close();
        const text = Buffer.concat(parts).toString();
        done({ status: head?.status ?? 0, headers: Object.fromEntries(head?.headers ?? []), text, body: /^[[{]/.test(text) ? JSON.parse(text) : text });
      }
    };
    worker.postMessage({ method, path, who, headers: body === undefined ? {} : { "content-type": "application/json" }, body: body === undefined ? null : new TextEncoder().encode(JSON.stringify(body)).buffer, ports: [port2] }, [port2]);
  });
  const seen = () => new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = ({ data }) => (port1.close(), done(data));
    worker.postMessage({ seen: true, ports: [port2] }, [port2]);
  });
  return { ask, seen, stop: () => worker.terminate() };
}
