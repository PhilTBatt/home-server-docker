import { frameHeader, loginBytes, readLogin } from "./camera.js";
import { acceptedReply, cameraPicture, cancelledError, fullReport, printScript, refusedReply, unreadableFileError, verificationHms, versionModules, type ScriptKind } from "./fixtures.js";
import { createFramer, encodePacket, packetTypes, publishPacket, readText, type Packet, type Wire, type WireEvents } from "./mqtt.js";

export type StandInMode = "cloud" | "lan" | "developer";
export type StandInOptions = { serial: string; accessCode: string; mode?: StandInMode; pad?: number; chunk?: number; defer?: (run: () => void) => void };
export type StandInSocket = { on(event: "data", listener: (chunk: Buffer) => void): unknown; on(event: "close", listener: () => void): unknown; on(event: "error", listener: (error: Error) => void): unknown; write(bytes: Buffer): unknown; destroy(): unknown };
export type StandInSeen = { connects: number; refusedLogins: number; subscribers: number; pushAlls: number; commands: string[]; refused: string[]; cameraLogins: number; cameraRefused: number; cameraFrames: number };
export type StandIn = {
  connect(events: WireEvents): Wire;
  attach(socket: StandInSocket): void;
  mode(): StandInMode;
  setMode(mode: StandInMode): void;
  say(print: Record<string, unknown>): void;
  raw(message: Record<string, unknown> | string, topic?: string): void;
  startPrint(name: string, kind?: ScriptKind, layers?: number): void;
  step(): boolean;
  put(file: string): void;
  drop(file: string): boolean;
  holds(file: string): boolean;
  dropAll(): void;
  mute(on: boolean): void;
  seen(): StandInSeen;
  report(): Record<string, unknown>;
  camera(events: WireEvents): Wire;
  cameraFrame(bytes?: Uint8Array): number;
  cameraWatchers(): number;
  setVideo(on: boolean): void;
  dropCamera(): void;
};

export const standInUser = "bblp";
export const speedMagnitudes: Record<string, number> = { "1": 50, "2": 100, "3": 124, "4": 166 };

type Watcher = { events: WireEvents; login: Buffer; has: number; signedIn: boolean; open: boolean };
type Line = { out(bytes: Buffer): void; end(): void; framer: ReturnType<typeof createFramer>; signedIn: boolean; subscribed: boolean; open: boolean };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function allowed(mode: StandInMode, command: string): boolean {
  if (command === "pushall" || command === "get_version") return true;
  if (command === "ledctrl") return mode !== "lan";
  return mode === "developer";
}

export function createStandIn(options: StandInOptions): StandIn {
  const defer = options.defer ?? ((run: () => void) => queueMicrotask(run));
  const reportTopic = `device/${options.serial}/report`;
  const requestTopic = `device/${options.serial}/request`;
  const lines = new Set<Line>();
  const files = new Set<string>();
  const seen: StandInSeen = { connects: 0, refusedLogins: 0, subscribers: 0, pushAlls: 0, commands: [], refused: [], cameraLogins: 0, cameraRefused: 0, cameraFrames: 0 };
  const watchers = new Set<Watcher>();
  let video = true;
  let pictures = 0;
  let mode: StandInMode = options.mode ?? "cloud";
  let print = structuredClone(fullReport);
  let script: Record<string, unknown>[] = [];
  let muted = false;

  function send(line: Line, topic: string, message: Record<string, unknown>): void {
    if (line.open && line.subscribed) line.out(publishPacket(topic, Buffer.from(JSON.stringify(message), "utf8")));
  }

  function say(partial: Record<string, unknown>): void {
    Object.assign(print, structuredClone(partial));
    if (muted) return;
    for (const line of lines) send(line, reportTopic, { print: { ...partial, command: "push_status", msg: 1, sequence_id: "0" } });
  }

  function refuse(line: Line, group: string, inner: Record<string, unknown>): void {
    seen.refused.push(String(inner.command));
    send(line, reportTopic, { [group]: { ...inner, ...refusedReply } });
    const hms = Array.isArray(print.hms) ? print.hms.filter((entry) => !(isObject(entry) && entry.attr === verificationHms.attr && entry.code === verificationHms.code)) : [];
    say({ hms: [...hms, verificationHms] });
  }

  function act(command: string, inner: Record<string, unknown>): void {
    if (command === "ledctrl") return say({ lights_report: [{ node: "chamber_light", mode: inner.led_mode === "on" ? "on" : "off" }] });
    if (command === "pause" && print.gcode_state === "RUNNING") return say({ gcode_state: "PAUSE", stg_cur: 16 });
    if (command === "resume" && print.gcode_state === "PAUSE") return say({ gcode_state: "RUNNING", stg_cur: 0 });
    if (command === "stop" && (print.gcode_state === "RUNNING" || print.gcode_state === "PAUSE" || print.gcode_state === "PREPARE")) {
      script = [];
      return say({ gcode_state: "FAILED", print_error: cancelledError, nozzle_target_temper: 0, bed_target_temper: 0 });
    }
    if (command === "print_speed" && typeof inner.param === "string" && Object.hasOwn(speedMagnitudes, inner.param)) return say({ spd_lvl: Number(inner.param), spd_mag: speedMagnitudes[inner.param] });
    if (command === "project_file") {
      const file = typeof inner.url === "string" && inner.url.startsWith("ftp:///") ? inner.url.slice(7) : "";
      if (!files.has(file)) return say({ gcode_state: "FAILED", print_error: unreadableFileError });
      script = printScript("finish", typeof inner.subtask_name === "string" ? inner.subtask_name : "print");
      step();
    }
  }

  function asked(line: Line, payload: Buffer): void {
    let message: unknown;
    try {
      message = JSON.parse(payload.toString("utf8"));
    } catch {
      return;
    }
    if (!isObject(message)) return;
    for (const group of ["pushing", "info", "system", "print"]) {
      const inner = message[group];
      if (!isObject(inner) || typeof inner.command !== "string") continue;
      const command = inner.command;
      seen.commands.push(command);
      if (muted) return;
      if (command === "pushall") {
        seen.pushAlls += 1;
        const padding = options.pad === undefined ? {} : { padding: "x".repeat(options.pad) };
        return send(line, reportTopic, { print: { ...print, ...padding, command: "push_status", msg: 0, sequence_id: inner.sequence_id } });
      }
      if (command === "get_version") return send(line, reportTopic, { info: { command, sequence_id: inner.sequence_id, module: versionModules } });
      if (!allowed(mode, command)) return refuse(line, group, inner);
      send(line, reportTopic, { [group]: { ...inner, ...acceptedReply } });
      return act(command, inner);
    }
  }

  function hello(line: Line, packet: Packet): void {
    const name = readText(packet.body, 0);
    const level = name === null ? -1 : packet.body[name.next];
    const flags = name === null ? 0 : packet.body[name.next + 1];
    if (name === null || name.words !== "MQTT" || level !== 4) {
      line.out(encodePacket(packetTypes.connack, 0, Buffer.from([0, 1])));
      return line.end();
    }
    const client = readText(packet.body, name.next + 4);
    const user = client !== null && (flags & 0x80) !== 0 ? readText(packet.body, client.next) : null;
    const password = user !== null && (flags & 0x40) !== 0 ? readText(packet.body, user.next) : null;
    if (user === null || password === null || user.words !== standInUser || password.words !== options.accessCode) {
      seen.refusedLogins += 1;
      line.out(encodePacket(packetTypes.connack, 0, Buffer.from([0, 5])));
      return line.end();
    }
    line.signedIn = true;
    seen.connects += 1;
    line.out(encodePacket(packetTypes.connack, 0, Buffer.from([0, 0])));
  }

  function take(line: Line, packet: Packet): void {
    if (!line.signedIn) return packet.type === packetTypes.connect ? hello(line, packet) : line.end();
    if (packet.type === packetTypes.subscribe) {
      const topic = readText(packet.body, 2);
      const granted = topic !== null && topic.words === reportTopic;
      if (granted && !line.subscribed) seen.subscribers += 1;
      line.subscribed = line.subscribed || granted;
      return line.out(encodePacket(packetTypes.suback, 0, Buffer.concat([packet.body.subarray(0, 2), Buffer.from([granted ? 0 : 0x80])])));
    }
    if (packet.type === packetTypes.pingreq) return muted ? undefined : line.out(encodePacket(packetTypes.pingresp, 0));
    if (packet.type === packetTypes.disconnect) return line.end();
    if (packet.type === packetTypes.publish) {
      const topic = readText(packet.body, 0);
      if (topic !== null && topic.words === requestTopic && (packet.flags & 6) === 0) asked(line, packet.body.subarray(topic.next));
      return;
    }
    line.end();
  }

  function heard(line: Line, chunk: Uint8Array): void {
    if (!line.open) return;
    const framed = line.framer.push(chunk);
    for (const packet of framed.packets) if (line.open) take(line, packet);
    if (framed.problem !== null) line.end();
  }

  function step(): boolean {
    const next = script.shift();
    if (next === undefined) return false;
    say(next);
    return script.length > 0;
  }

  function hangUp(watcher: Watcher): void {
    if (!watcher.open) return;
    watcher.open = false;
    watchers.delete(watcher);
    defer(() => watcher.events.closed());
  }

  function dropAll(): void {
    for (const line of [...lines]) line.end();
  }

  return {
    mode: () => mode,
    seen: () => ({ ...seen, commands: [...seen.commands], refused: [...seen.refused] }),
    report: () => structuredClone(print),
    say,
    step,
    dropAll,
    raw(message, topic = reportTopic) {
      const payload = Buffer.from(typeof message === "string" ? message : JSON.stringify(message), "utf8");
      for (const line of lines) if (line.open && line.subscribed) line.out(publishPacket(topic, payload));
    },
    cameraWatchers: () => [...watchers].filter((watcher) => watcher.signedIn).length,
    setVideo(on) {
      video = on;
    },
    dropCamera() {
      for (const watcher of [...watchers]) hangUp(watcher);
    },
    cameraFrame(bytes) {
      if (!video) return 0;
      if (![...watchers].some((watcher) => watcher.open && watcher.signedIn)) return 0;
      const picture = bytes ?? cameraPicture(pictures++);
      const framed = Buffer.concat([frameHeader(picture.length), picture]);
      let sent = 0;
      for (const watcher of [...watchers]) {
        if (!watcher.open || !watcher.signedIn) continue;
        sent += 1;
        seen.cameraFrames += 1;
        defer(() => {
          if (!watcher.open) return;
          if (options.chunk === undefined) watcher.events.data(framed);
          else for (let at = 0; at < framed.length && watcher.open; at += options.chunk) watcher.events.data(framed.subarray(at, at + options.chunk));
        });
      }
      return sent;
    },
    camera(events) {
      const watcher: Watcher = { events, login: Buffer.alloc(loginBytes), has: 0, signedIn: false, open: true };
      watchers.add(watcher);
      return {
        write(bytes) {
          if (!watcher.open || bytes.length === 0) return;
          if (watcher.signedIn) return hangUp(watcher);
          const take = Math.min(loginBytes - watcher.has, bytes.length);
          watcher.login.set(bytes.subarray(0, take), watcher.has);
          watcher.has += take;
          if (take < bytes.length) return hangUp(watcher);
          if (watcher.has < loginBytes) return;
          const login = readLogin(watcher.login);
          if (login === null || login.user !== standInUser || login.accessCode !== options.accessCode) {
            seen.cameraRefused += 1;
            return hangUp(watcher);
          }
          watcher.signedIn = true;
          seen.cameraLogins += 1;
        },
        close() {
          if (!watcher.open) return;
          watcher.open = false;
          watchers.delete(watcher);
          defer(() => events.closed());
        },
      };
    },
    put: (file) => void files.add(file),
    drop: (file) => files.delete(file),
    holds: (file) => files.has(file),
    mute(on) {
      muted = on;
    },
    setMode(next) {
      mode = next;
      print = { ...print, hms: [] };
      dropAll();
    },
    startPrint(name, kind = "finish", layers = 5) {
      script = printScript(kind, name, layers);
      step();
    },
    connect(events) {
      const queue: Buffer[] = [];
      let draining = false;
      const drain = () => {
        draining = false;
        while (queue.length > 0) {
          const bytes = queue.shift()!;
          if (options.chunk === undefined) events.data(bytes);
          else for (let at = 0; at < bytes.length; at += options.chunk) events.data(bytes.subarray(at, at + options.chunk));
        }
        if (!line.open && !told) {
          told = true;
          events.closed();
        }
      };
      const later = () => {
        if (draining) return;
        draining = true;
        defer(drain);
      };
      let told = false;
      const line: Line = {
        framer: createFramer(),
        signedIn: false,
        subscribed: false,
        open: true,
        out: (bytes) => {
          if (!line.open) return;
          queue.push(bytes);
          later();
        },
        end: () => {
          if (!line.open) return;
          line.open = false;
          lines.delete(line);
          later();
        },
      };
      lines.add(line);
      return {
        write: (bytes) => heard(line, bytes),
        close: () => {
          if (!line.open) return;
          line.open = false;
          lines.delete(line);
          told = true;
          queue.length = 0;
          defer(() => events.closed());
        },
      };
    },
    attach(socket) {
      const line: Line = {
        framer: createFramer(),
        signedIn: false,
        subscribed: false,
        open: true,
        out: (bytes) => {
          if (line.open) socket.write(bytes);
        },
        end: () => {
          if (!line.open) return;
          line.open = false;
          lines.delete(line);
          socket.destroy();
        },
      };
      lines.add(line);
      socket.on("data", (chunk) => heard(line, chunk));
      socket.on("error", () => line.end());
      socket.on("close", () => {
        line.open = false;
        lines.delete(line);
      });
    },
  };
}

export type StandInFtps = { run(args: readonly string[], input: string): Promise<{ code: number | null; timedOut: boolean; tooMuch: boolean }>; calls: { args: string[]; input: string }[]; answer: number | null };

export function standInFtps(standIn: StandIn, accessCode: string, user: string = standInUser): StandInFtps {
  const side: StandInFtps = {
    calls: [],
    answer: null,
    async run(args, input) {
      side.calls.push({ args: [...args], input });
      const ran = (code: number) => ({ code, timedOut: false, tooMuch: false });
      if (side.answer !== null) return ran(side.answer);
      const said = (key: string) => new RegExp(`^${key} = "([^"]*)"$`, "m").exec(input)?.[1] ?? null;
      const url = said("url");
      if (url === null || !/^ftps:\/\/[0-9.]+:990\//.test(url) || !/^ssl-reqd$/m.test(input) || !/^pinnedpubkey = "sha256\/\/[A-Za-z0-9+\/]{43}="$/m.test(input)) return ran(2);
      if (said("user") !== `${user}:${accessCode}` || standIn.mode() !== "developer") return ran(67);
      const quote = said("quote");
      if (quote !== null) return ran(quote.startsWith("DELE ") && standIn.drop(quote.slice(5)) ? 0 : 21);
      const name = url.slice(url.indexOf("/", 7) + 1);
      if (name === "" || name.includes("/") || said("upload-file") === null) return ran(3);
      standIn.put(name);
      return ran(0);
    },
  };
  return side;
}
