import tls from "node:tls";

export const linkMostBytes = 256 * 1024;
export const linkTooMuch = "the projector sent more than a session ever needs, so the link was cut";

type Socket = { on(event: "data", listener: (chunk: Buffer) => void): unknown; destroy(error?: Error): unknown };
type TlsModule = { connect: (...args: never[]) => unknown };

export type LinkBytes = { bytes: number; cut: boolean };

export function capped<T extends Socket>(socket: T, most: number, seen: LinkBytes = { bytes: 0, cut: false }, onCut: () => void = () => undefined): T {
  const cut = () => {
    socket.destroy(new Error(linkTooMuch));
    if (seen.cut) return;
    seen.cut = true;
    onCut();
  };
  if (seen.bytes > most) {
    cut();
    return socket;
  }
  socket.on("data", (chunk) => {
    seen.bytes += chunk.length;
    if (seen.bytes > most) cut();
  });
  return socket;
}

export function capTlsConnect(most: number, module: TlsModule = tls as unknown as TlsModule, onCut: () => void = () => undefined): () => void {
  const connect = module.connect as (...args: unknown[]) => Socket;
  const seen: LinkBytes = { bytes: 0, cut: false };
  module.connect = ((...args: unknown[]) => capped(connect(...args), most, seen, onCut)) as TlsModule["connect"];
  return () => {
    module.connect = connect as TlsModule["connect"];
  };
}
