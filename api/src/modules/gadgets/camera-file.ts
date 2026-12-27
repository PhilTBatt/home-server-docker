import type { DeviceFile } from "./device-files.js";

function pem(root: string): string {
  return `-----BEGIN CERTIFICATE-----\n${(root.match(/.{1,64}/g) ?? []).join("\n")}\n-----END CERTIFICATE-----\n`;
}

export const cameraFile: DeviceFile = {
  name: "camera_key.h",
  text: (ask, more) => {
    const lines = Object.entries({ WIFI_NAME: ask.wifiName, WIFI_PASSWORD: ask.wifiPassword, HUB: more.hub, SERVER: more.server, ADDRESS: ask.address, CAMERA: more.id, TOKEN: more.token, ROOT: pem(more.root) });
    return `#pragma once\n\n${lines.map(([name, value]) => `static const char ${name}[] = ${JSON.stringify(value)};`).join("\n")}\n`;
  },
};
