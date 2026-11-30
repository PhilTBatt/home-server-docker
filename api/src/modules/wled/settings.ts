import { privateIPv4 } from "../../config.js";

export type WledSettings = { url: string };

export function readWledUrl(text: string): string | null {
  const match = /^http:\/\/([0-9.]{7,15})(?::([0-9]{1,5}))?\/?$/.exec(text);
  if (match === null) return null;
  const [, host, portText] = match;
  if (!privateIPv4(host)) return null;
  const last = Number(host.split(".")[3]);
  if (last === 0 || last === 255) return null;
  if (portText === undefined) return `http://${host}`;
  const port = Number(portText);
  if (port < 1 || port > 65535 || String(port) !== portText) return null;
  return port === 80 ? `http://${host}` : `http://${host}:${port}`;
}
