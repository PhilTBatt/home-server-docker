import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { cameraPort } from "./camera.js";
import { cameraPin } from "./camera-link.js";
import { getVersion, pushAll } from "./commands.js";
import { ftpsPort } from "./ftps.js";
import { mqttUser, reportTopic, requestTopic } from "./link.js";
import { createMqttClient, type Wire, type WireEvents } from "./mqtt.js";
import type { PrinterSettings } from "./settings.js";
import { readPrinterSettings } from "./settings.js";
import { pinFileName, printerDir } from "./setup.js";
import { createPin, mqttPort, openPinned, type Opened, type Pin } from "./tls.js";

export const listenMinutes = { usual: 30, most: 240 } as const;
export const mostListened = 20_000;
export const listenUse = "Say how many minutes to listen for, a whole number from 1 to 240, or nothing for 30";
export const notOn = "The hub isn't talking to a printer: PRINTER must be on, with its three settings there, and this isn't for the lab or a trial";

const shownWords = new Set(["command", "gcode_state", "print_type", "result", "reason", "tray_type", "tray_color", "cols", "nozzle_type", "nozzle_diameter", "wifi_signal", "sw_ver", "hw_ver", "product_name", "mode", "node", "led_mode", "led_node", "ipcam_record", "timelapse", "resolution", "status", "lifecycle", "spd_lvl", "bed_type", "tray_info_idx"]);
const hiddenKeys = new Set(["ip", "mask", "mac", "dns", "gateway", "ssid", "sn", "net"]);
const plainWords = /^[A-Za-z0-9 #%+.,:_()-]{0,60}$/;
const address = /\b(?:10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3}\b/g;

function said(key: string, within: string, value: string): string {
  if (value === "") return "";
  if (/^0+$/.test(value) && value.length > 4) return `<${value.length} zeros>`;
  if (/^-?\d{1,4}(\.\d{1,3})?$/.test(value)) return value;
  if (key === "sequence_id" && /^\d{1,10}$/.test(value)) return value;
  const shown = shownWords.has(key) || ((key === "name" || key === "project_name") && within === "module");
  return shown && plainWords.test(value) ? value : `<${value.length} characters>`;
}

export function blanked(value: unknown, key = "", within = "", depth = 0): unknown {
  if (depth > 12) return "<too deep>";
  if (hiddenKeys.has(key.toLowerCase())) return "<hidden>";
  if (Array.isArray(value)) return value.slice(0, 64).map((one) => blanked(one, key, key, depth + 1));
  if (typeof value === "object" && value !== null) return Object.fromEntries(Object.entries(value).map(([name, one]) => [/^[A-Za-z0-9_]{1,40}$/.test(name) ? name : "<name>", blanked(one, name, within === "module" ? within : key, depth + 1)]));
  if (typeof value === "number" && key.endsWith("_id") && Math.abs(value) > 99_999) return "<a long number>";
  return typeof value === "string" ? said(key, within, value) : value;
}

export function lineOf(settings: PrinterSettings, seconds: number, payload: Buffer): string {
  let read: unknown;
  try {
    read = JSON.parse(payload.toString("utf8"));
  } catch {
    return JSON.stringify({ at: seconds, unread: payload.length });
  }
  return settings.hide(JSON.stringify({ at: seconds, said: blanked(read) })).replace(address, "<address>");
}

export type ListenOptions = { settings: PrinterSettings; pin: Pin; minutes: number; write: (line: string) => void; tell: (line: string) => void; open?: (port: number, events: WireEvents) => Promise<Opened>; now?: () => number; every?: (run: () => void) => () => void };

export async function listen(options: ListenOptions): Promise<number> {
  const { settings, write, tell } = options;
  const now = options.now ?? (() => Date.now());
  const pin = cameraPin(options.pin);
  const open = options.open ?? ((port, events) => openPinned({ host: settings.host(), port, pin, events, expectName: settings.serial() }));
  const every = options.every ?? ((run) => {
    const timer = setInterval(run, 1_000);
    return () => clearInterval(timer);
  });
  const ports: Record<string, string> = {};
  for (const [name, port] of [["camera", cameraPort], ["files", ftpsPort]] as const) {
    const there = await open(port, { data: () => undefined, closed: () => undefined });
    ports[name] = there.ok ? "same certificate" : there.why;
    if (there.ok) there.wire.close();
  }
  write(JSON.stringify({ at: 0, certificates: ports }));
  const started = now();
  let lines = 0;
  return new Promise((resolve) => {
    let over = false;
    let stopClock = () => {};
    const finish = (code: number, why: string) => {
      if (over) return;
      over = true;
      stopClock();
      tell(why);
      resolve(code);
    };
    let heard: WireEvents = { data: () => undefined, closed: () => undefined };
    void open(mqttPort, { data: (chunk) => heard.data(chunk), closed: () => heard.closed() }).then((there) => {
      if (!there.ok) return finish(1, `Couldn't listen: ${there.why}`);
      write(JSON.stringify({ at: 0, named: there.named }));
      const wire: Wire = there.wire;
      const client = createMqttClient({
        wire,
        clientId: `hub-listen-${Math.floor(now() / 1000) % 100_000}`,
        username: mqttUser,
        password: settings.accessCode(),
        connected: () => void client.subscribe(reportTopic(settings.serial())),
        subscribed(granted) {
          if (!granted) return client.stop();
          for (const [at, one] of [getVersion(), pushAll()].entries()) client.publish(requestTopic(settings.serial()), JSON.stringify(one.body(String(2_000_000_101 + at))));
          tell(`Listening for ${options.minutes} minutes. It never tells the printer to do anything. Ctrl+C stops it early, and what it has heard is kept.`);
        },
        message(_topic, payload) {
          lines += 1;
          if (lines <= mostListened) write(lineOf(settings, Math.round((now() - started) / 1000), payload));
          else client.stop();
        },
        closed: (why) => finish(over || lines > 0 ? 0 : 1, `Stopped after ${lines} messages: ${settings.hide(why)}`),
      });
      heard = { data: (chunk) => client.heard(chunk), closed: () => client.wireClosed() };
      client.start(now());
      stopClock = every(() => {
        client.tick(now());
        if (now() - started >= options.minutes * 60_000) client.stop();
      });
    });
  });
}

export function minutesOf(asked: string | undefined): number | null {
  if (asked === undefined) return listenMinutes.usual;
  const minutes = /^\d{1,3}$/.test(asked) ? Number(asked) : 0;
  return minutes >= 1 && minutes <= listenMinutes.most ? minutes : null;
}

export function listenSettings(env: Record<string, string | undefined>): PrinterSettings | null {
  return env.PRINTER === "on" && env.LAB !== "on" && env.TRIAL !== "on" ? readPrinterSettings(env).settings : null;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const minutes = minutesOf(process.argv[2]);
  const settings = listenSettings(process.env);
  const tell = (line: string) => void process.stderr.write(`${line}\n`);
  if (minutes === null || settings === null) {
    tell(minutes === null ? listenUse : notOn);
    process.exitCode = 1;
  } else {
    process.exitCode = await listen({ settings, pin: createPin(join(printerDir(), pinFileName)), minutes, tell, write: (line) => void process.stdout.write(`${line}\n`) });
  }
}
