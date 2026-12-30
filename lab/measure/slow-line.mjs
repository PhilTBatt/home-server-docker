import { connect, createServer } from "node:net";

export const lines = {
  good: { eachWayMs: 2, wobbleMs: 2, bytesASecond: 6_000_000, stallEvery: 0, stallMs: 0 },
  bad: { eachWayMs: 40, wobbleMs: 40, bytesASecond: 375_000, stallEvery: 5_000, stallMs: 400 },
};

export async function slowLine(port, { eachWayMs, wobbleMs, bytesASecond, stallEvery, stallMs }) {
  const open = new Set();
  const way = () => ({ free: 0 });
  const shared = { up: way(), down: way() };
  const began = performance.now();
  const stalled = (at) => (stallEvery === 0 ? at : (at - began) % stallEvery < stallMs ? at + stallMs - ((at - began) % stallEvery) : at);
  const pass = (from, to, line) => {
    const going = [];
    let last = 0;
    let timer = null;
    let over = false;
    const send = () => {
      timer = null;
      while (going.length > 0 && going[0].due <= performance.now()) {
        const { piece } = going.shift();
        if (!to.destroyed) to.write(piece);
      }
      if (going.length > 0) timer = setTimeout(send, Math.max(1, going[0].due - performance.now()));
      else if (over && !to.destroyed) to.end();
    };
    from.on("data", (data) => {
      for (let start = 0; start < data.length; start += 1400) {
        const piece = data.subarray(start, start + 1400);
        const now = performance.now();
        line.free = Math.max(line.free, stalled(now)) + (piece.length / bytesASecond) * 1000;
        last = Math.max(last, line.free + eachWayMs + Math.random() * wobbleMs);
        going.push({ piece, due: last });
      }
      if (timer === null) send();
      const ahead = line.free - performance.now();
      if (ahead > 200) {
        from.pause();
        setTimeout(() => from.resume(), ahead - 100);
      }
    });
    from.on("end", () => {
      over = true;
      if (timer === null) send();
    });
    from.on("error", () => to.destroy());
    from.on("close", () => {
      if (!over) to.destroy();
    });
  };
  const server = createServer({ noDelay: true, allowHalfOpen: true }, (near) => {
    const far = connect({ host: "127.0.0.1", port, noDelay: true, allowHalfOpen: true });
    open.add(near).add(far);
    near.on("close", () => open.delete(near));
    far.on("close", () => open.delete(far));
    pass(near, far, shared.up);
    pass(far, near, shared.down);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { port: server.address().port, close: () => (open.forEach((one) => one.destroy()), server.close()) };
}
