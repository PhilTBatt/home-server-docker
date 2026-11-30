export type LabSettings = { standin: string };

export const standinName = "lab-standin.invalid";
export const standinPort = 8080;

export function readLabStandin(text: string): string | null {
  const match = /^http:\/\/lab-standin\.invalid(?::([0-9]{1,5}))?\/?$/.exec(text);
  if (match === null) return null;
  const [, portText] = match;
  if (portText === undefined) return `http://${standinName}`;
  const port = Number(portText);
  if (port < 1 || port > 65535 || String(port) !== portText) return null;
  return port === 80 ? `http://${standinName}` : `http://${standinName}:${port}`;
}
