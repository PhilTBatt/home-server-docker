import { privateIPv4 } from "../../config.js";
import { unseenCharacters } from "../../unseen.js";
import { bootFile, hubName, type Manifest } from "./pico.js";

export const setupName = "gadget-setup.py";
export const firstFiles = ["gadget_link.py", "gadget_main.py", "gadget_update.py"] as const;
export const firstSlot = "a";
export type SetupAsk = { wifiName: string; wifiPassword: string; address: string; otherWifiName?: string; otherWifiPassword?: string };

function plain(value: unknown, least: number, most: number): string | null {
  if (typeof value !== "string" || value.length < least || Buffer.byteLength(value, "utf8") > most) return null;
  return value.replace(unseenCharacters, "") === value ? value : null;
}

export function readSetupAsk(body: unknown, onlyAddress = false): SetupAsk | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const ask = body as Record<string, unknown>;
  const names = Object.keys(ask).sort().join(",");
  if (onlyAddress) return names === "address" && typeof ask.address === "string" && privateIPv4(ask.address) ? { wifiName: "", wifiPassword: "", address: ask.address } : null;
  const two = names === "address,otherWifiName,otherWifiPassword,wifiName,wifiPassword";
  if (!two && names !== "address,wifiName,wifiPassword") return null;
  const wifiName = plain(ask.wifiName, 1, 32);
  const wifiPassword = plain(ask.wifiPassword, 0, 63);
  if (wifiName === null || wifiPassword === null || typeof ask.address !== "string" || !privateIPv4(ask.address)) return null;
  if (!two) return { wifiName, wifiPassword, address: ask.address };
  const otherWifiName = plain(ask.otherWifiName, 1, 32);
  const otherWifiPassword = plain(ask.otherWifiPassword, 0, 63);
  if (otherWifiName === null || otherWifiPassword === null) return null;
  return { wifiName, wifiPassword, address: ask.address, otherWifiName, otherWifiPassword };
}

export function secretsText(ask: SetupAsk, more: { server: string; token: string; root: string; since: number }): string {
  const other: [string, string][] = ask.otherWifiName === undefined ? [] : [["OTHER_WIFI_NAME", ask.otherWifiName], ["OTHER_WIFI_PASSWORD", ask.otherWifiPassword ?? ""]];
  const lines: [string, string | number][] = [["WIFI_NAME", ask.wifiName], ["WIFI_PASSWORD", ask.wifiPassword], ...other, ["HUB", hubName], ["SERVER", more.server], ["ADDRESS", ask.address], ["TOKEN", more.token], ["ROOT", more.root], ["SINCE", more.since]];
  return `${lines.map(([name, value]) => `${name} = ${JSON.stringify(value)}`).join("\n")}\nGADGET = True\n`;
}

export function setupText(secrets: string, manifest: Manifest, texts: Readonly<Record<string, string>>): string {
  const files: Record<string, string> = { "secrets.py": secrets, [bootFile.as]: texts[bootFile.name] ?? "" };
  const first = manifest.files.filter((file) => (firstFiles as readonly string[]).includes(file.as));
  for (const file of first) files[`${firstSlot}/${file.as}`] = texts[file.name] ?? "";
  files.slot = JSON.stringify({ use: firstSlot, state: "good", version: first.length === manifest.files.length ? manifest.version : "" });
  const body = Object.entries(files).map(([name, text]) => `    ${JSON.stringify(name)}: ${JSON.stringify(text)},`).join("\n");
  return `import machine\nimport os\n\nFILES = {\n${body}\n}\n\ndog = machine.WDT(timeout=8000)\nfor name in ("a", "b"):\n    try:\n        os.mkdir(name)\n    except OSError:\n        pass\n    for old in os.listdir(name):\n        dog.feed()\n        os.remove(name + "/" + old)\nfor name in FILES:\n    dog.feed()\n    with open(name, "w") as file:\n        file.write(FILES[name])\n    print("wrote", name)\nprint("Set up. Restarting.")\nmachine.reset()\n`;
}
