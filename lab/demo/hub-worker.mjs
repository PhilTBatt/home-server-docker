import "./node/globals.mjs";

const tell = (text, share) => postMessage({ progress: text, share });
const { startHub, seen } = await import("./hub.mjs");
try {
  const hub = await startHub({ tell });
  self.demoHub = { ...hub, seen };
  self.onmessage = async ({ data, ports }) => {
    if (data.seen) return ports[0].postMessage(seen());
    const [port] = ports;
    if (data.wall !== undefined) return port.postMessage(await hub.show(data.wall));
    if (data.words !== undefined) return port.postMessage(await hub.say(data.words));
    const leave = hub.ask({ method: data.method, path: data.path, headers: data.headers, body: data.body === null ? null : new Uint8Array(data.body), who: data.who }, (told) => {
      if (told.piece === undefined) port.postMessage(told);
      else {
        const piece = told.piece.slice().buffer.slice(0, told.piece.length);
        port.postMessage({ piece }, [piece]);
      }
    });
    port.onmessage = leave;
  };
  postMessage({ ready: true });
} catch (error) {
  postMessage({ failed: String(error?.stack ?? error) });
}
