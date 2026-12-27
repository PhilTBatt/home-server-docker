import type { DeviceFile } from "./device-files.js";

export const relayPort = 8443;

export const handheldFile: DeviceFile = {
  name: "home-hub-drive.json",
  onlyAddress: true,
  text: (ask, more) => `${JSON.stringify({ v: 1, id: more.id, hub: more.hub, addresses: [ask.address], port: 443, relayPort, token: more.token, root: more.root }, null, 2)}\n`,
};
