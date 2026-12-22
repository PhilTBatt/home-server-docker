import { getVersion, light, pushAll, speed, type Capability, type Command } from "./commands.js";
import { verificationFailed } from "./errors.js";
import { createMode, mayNeedDeveloper, needsDeveloper, type ModeView } from "./mode.js";
import { createMqttClient, type MqttClient, type Wire, type WireEvents } from "./mqtt.js";
import type { PrinterSettings } from "./settings.js";
import { createPrinterState, type PrinterView } from "./state.js";
import { certificateChanged, notReached, notThePrinter, notTrustedYet, openPinned, pinUnreadable, repin, tookTooLong, type Approval, type Connect, type Pin } from "./tls.js";

export type LinkPhase = "off" | "shut" | "waiting" | "opening" | "connecting" | "live";
export type Trust = { first: boolean; named: boolean };
export type OpenedWire = { ok: true; wire: Wire; first?: boolean; named?: boolean } | { ok: false; why: string };
export type OpenWire = (events: WireEvents) => Promise<OpenedWire>;
export type LinkLog = { info?: (fields: Record<string, unknown>, message: string) => void; warn?: (fields: Record<string, unknown>, message: string) => void };
export type LinkView = { phase: LinkPhase; live: boolean; problem: string | null; trust: Trust | null; printer: PrinterView | null; mode: ModeView };
export type NotSent = "off" | "shut" | "offline" | "refused" | "may be refused" | "failed" | "unanswered" | "busy" | "nothing to send";
export type Sent = { ok: true; sure: boolean } | { ok: false; why: NotSent; line: string };
export type ReportField = "gcode_state" | "upgrade_state" | "nozzle_temper" | "nozzle_target_temper" | "bed_temper" | "bed_target_temper";
export type LinkOptions = {
  settings: PrinterSettings;
  open: OpenWire;
  now: () => number;
  on: () => boolean;
  shut: () => boolean;
  random?: () => number;
  log?: LinkLog;
  changed?: () => void;
  clientId?: string;
  probeLight?: boolean;
};
export type PrinterLink = {
  tick(): void;
  view(): LinkView;
  send(command: Command, from?: "phone"): Promise<Sent>;
  knowsState(): boolean;
  heard(field: ReportField): boolean;
  probe(capability: "light" | "speed"): Promise<Sent>;
  uploadResult(accepted: boolean): void;
  retryNow(): void;
  tryAgain(): boolean;
  stop(): void;
  counts(): { reports: number; acks: number; ignored: number; pushAlls: number; connects: number };
};

export const mqttUser = "bblp";
export const pushAllEveryMs = 5 * 60_000;
export const quietMs = 60_000;
export const commandMs = 10_000;
export const backoffStartMs = 1_000;
export const backoffMostMs = 60_000;
export const settledMs = 30_000;
export const refusedWaitMs = 5 * 60_000;
export const openingMostMs = 20_000;
export const mostPending = 8;
export const firstSequence = 10_000;
export const mostWhy = 120;
export const verifyWord = "verify";
export const reportFields: readonly ReportField[] = ["gcode_state", "upgrade_state", "nozzle_temper", "nozzle_target_temper", "bed_temper", "bed_target_temper"];
export const neverRefused: readonly string[] = ["pause", "stop"];

export const subscriptionRefused = "the printer refused to send its reports";
export const quietTooLong = "the printer went quiet in the middle of a print";
export const lines: Record<NotSent, string> = {
  off: "The printer is switched off on the hub",
  shut: "The hub is locked, so only your own Pause and Stop are sent to the printer",
  offline: "The hub isn't connected to the printer",
  refused: needsDeveloper,
  "may be refused": mayNeedDeveloper,
  failed: "The printer said it couldn't do that just now",
  unanswered: "The printer didn't answer",
  busy: "The printer is still answering the last few things it was asked",
  "nothing to send": "There's nothing to check that with yet",
};

export function reportTopic(serial: string): string {
  return `device/${serial}/report`;
}

export function requestTopic(serial: string): string {
  return `device/${serial}/request`;
}

export function backoffMs(attempts: number, random: number): number {
  const base = Math.min(backoffMostMs, backoffStartMs * 2 ** Math.min(Math.max(attempts - 1, 0), 20));
  return Math.round(base * (0.5 + 0.5 * Math.min(Math.max(random, 0), 1)));
}

export function openWith(settings: PrinterSettings, pin: Pin, connect?: Connect, approval?: Approval): OpenWire {
  return (events) => openPinned({ host: settings.host(), pin, events, expectName: settings.serial(), mayPin: () => approval?.take() === true, connect });
}

type Waiting = { command: Command; at: number; settle(sent: Sent): void };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function failureOf(reason: unknown, faultShown: boolean): "refused" | "may be refused" | "failed" {
  const words = typeof reason === "string" ? reason.trim().toLowerCase() : "";
  if (faultShown || words.includes(verifyWord)) return "refused";
  return words === "" ? "may be refused" : "failed";
}

function notSent(why: NotSent): Sent {
  return { ok: false, why, line: lines[why] };
}

export function createPrinterLink(options: LinkOptions): PrinterLink {
  const { settings, now } = options;
  const random = options.random ?? Math.random;
  const state = createPrinterState();
  const mode = createMode();
  const report = reportTopic(settings.serial());
  const request = requestTopic(settings.serial());
  const clientId = options.clientId ?? `home-hub-${Math.floor(random() * 0xffffff).toString(16).padStart(6, "0")}`;
  const pending = new Map<string, Waiting>();
  const counts = { reports: 0, acks: 0, ignored: 0, pushAlls: 0, connects: 0 };
  let phase: LinkPhase = "off";
  let problem: string | null = null;
  let trust: Trust | null = null;
  let generation = 0;
  let client: MqttClient | null = null;
  let attempts = 0;
  let retryAt = 0;
  let openedAt = 0;
  let liveSince = 0;
  let lastReportAt = 0;
  let lastPushAllAt: number | null = null;
  let pushOwed = false;
  let sequence = firstSequence;
  let probed = false;
  let verificationSeen: boolean | null = null;
  let ended = false;
  let sinceOpened = new Set<ReportField>();
  let lastFailed: { capability: Capability; at: number } | null = null;

  function changed(): void {
    try {
      options.changed?.();
    } catch {
      return;
    }
  }

  function settle(id: string, sent: Sent): void {
    const waiting = pending.get(id);
    if (waiting === undefined) return;
    pending.delete(id);
    if (sent.ok && sent.sure) mode.commandResult(waiting.command.capability, "ok");
    if (!sent.ok && sent.why === "refused") mode.commandResult(waiting.command.capability, "refused");
    if (!sent.ok && sent.why === "may be refused") mode.commandResult(waiting.command.capability, "unsure", now());
    lastFailed = !sent.ok && (sent.why === "failed" || sent.why === "may be refused") ? { capability: waiting.command.capability, at: now() } : lastFailed;
    waiting.settle(sent);
  }

  function settleAll(why: NotSent): void {
    for (const id of [...pending.keys()]) settle(id, notSent(why));
  }

  function drop(): void {
    generation += 1;
    const old = client;
    client = null;
    old?.stop();
    settleAll("offline");
  }

  function rest(): void {
    if (phase === "off") return;
    drop();
    phase = "off";
    problem = null;
    attempts = 0;
    mode.reset();
    options.log?.info?.({ printer: { event: "off" } }, "printer link");
    changed();
  }

  function lost(why: string, refusal: number | null = null): void {
    drop();
    attempts += 1;
    const slow = refusal === 4 || refusal === 5 || why === certificateChanged || why === pinUnreadable || why === notTrustedYet || why === notThePrinter;
    if (refusal === 4 || refusal === 5) mode.loginRefused();
    phase = "waiting";
    problem = settings.hide(why).slice(0, mostWhy);
    retryAt = now() + (slow ? refusedWaitMs : backoffMs(attempts, random()));
    options.log?.warn?.({ printer: { event: "lost", attempts, slow } }, "printer link");
    changed();
  }

  function publish(command: Command, id: string): boolean {
    return client !== null && client.publish(request, JSON.stringify(command.body(id)));
  }

  function nextSequence(): string {
    sequence = sequence >= 2_000_000_000 ? firstSequence : sequence + 1;
    return String(sequence);
  }

  function pushAllNow(at: number): void {
    if (!publish(pushAll(), nextSequence())) return;
    pushOwed = false;
    lastPushAllAt = at;
    counts.pushAlls += 1;
  }

  function acknowledged(inner: Record<string, unknown>): void {
    const id = typeof inner.sequence_id === "string" || typeof inner.sequence_id === "number" ? String(inner.sequence_id) : "";
    const waiting = pending.get(id);
    if (waiting === undefined || waiting.command.name !== inner.command) {
      counts.ignored += 1;
      return;
    }
    counts.acks += 1;
    const result = typeof inner.result === "string" ? inner.result.toLowerCase() : "";
    if (result.startsWith("fail")) settle(id, notSent(failureOf(inner.reason, verificationSeen === true)));
    else settle(id, { ok: true, sure: result === "success" });
    changed();
  }

  function heard(topic: string, payload: Buffer): void {
    if (topic !== report) {
      counts.ignored += 1;
      return;
    }
    let message: unknown;
    try {
      message = JSON.parse(payload.toString("utf8"));
    } catch {
      counts.ignored += 1;
      return;
    }
    if (!isObject(message)) {
      counts.ignored += 1;
      return;
    }
    const at = now();
    if (isObject(message.print) && message.print.command === "push_status") {
      if (state.take(message, at) !== "report") {
        counts.ignored += 1;
        return;
      }
      counts.reports += 1;
      for (const field of reportFields) if (Object.hasOwn(message.print, field)) sinceOpened.add(field);
      lastReportAt = at;
      mode.watching();
      const refusedNow = state.view(at).errors.some((fault) => fault.code === verificationFailed);
      if (refusedNow && verificationSeen === false && pending.size === 1) settle([...pending.keys()][0], notSent("refused"));
      else if (refusedNow && verificationSeen === false && pending.size === 0 && lastFailed !== null && at - lastFailed.at < commandMs) mode.commandResult(lastFailed.capability, "refused");
      verificationSeen = refusedNow;
      changed();
      return;
    }
    if (isObject(message.info) && message.info.command === "get_version") {
      if (state.take(message, at) === "version") changed();
      return;
    }
    for (const group of ["print", "system", "info", "pushing"] as const) {
      const inner = message[group];
      if (isObject(inner)) return acknowledged(inner);
    }
    counts.ignored += 1;
  }

  function begin(at: number): void {
    drop();
    const mine = generation;
    phase = "opening";
    openedAt = at;
    probed = false;
    verificationSeen = null;
    lastFailed = null;
    sinceOpened = new Set();
    mode.reset();
    const events: WireEvents = {
      data: (chunk) => {
        if (mine === generation) client?.heard(chunk);
      },
      closed: () => {
        if (mine === generation) client?.wireClosed();
      },
    };
    let opening: Promise<OpenedWire>;
    try {
      opening = options.open(events);
    } catch {
      return lost(notReached);
    }
    opening.then(
      (opened) => {
        if (mine !== generation) {
          if (opened.ok) opened.wire.close();
          return;
        }
        if (!opened.ok) return lost(opened.why);
        trust = opened.first === undefined ? null : { first: opened.first, named: opened.named === true };
        const mqtt: MqttClient = createMqttClient({
          wire: opened.wire,
          clientId,
          username: mqttUser,
          password: settings.accessCode(),
          connected: () => {
            if (mine === generation) mqtt.subscribe(report);
          },
          subscribed: (granted) => {
            if (mine !== generation) return;
            if (!granted) return lost(subscriptionRefused);
            const then = now();
            phase = "live";
            problem = null;
            liveSince = then;
            lastReportAt = then;
            pushOwed = true;
            counts.connects += 1;
            publish(getVersion(), nextSequence());
            if (lastPushAllAt === null || then - lastPushAllAt >= pushAllEveryMs) pushAllNow(then);
            options.log?.info?.({ printer: { event: "live" } }, "printer link");
            changed();
          },
          message: (topic, payload) => {
            if (mine === generation) heard(topic, payload);
          },
          closed: (why, refusal) => {
            if (mine === generation) lost(why, refusal);
          },
        });
        client = mqtt;
        phase = "connecting";
        mqtt.start(now());
      },
      () => {
        if (mine === generation) lost(notReached);
      },
    );
  }

  function send(command: Command, from?: "phone"): Promise<Sent> {
    const always = neverRefused.includes(command.name);
    if (ended || !options.on()) return Promise.resolve(notSent("off"));
    if (options.shut() && !(always && from === "phone")) return Promise.resolve(notSent("shut"));
    if (phase !== "live" || client === null) return Promise.resolve(notSent("offline"));
    const standing = mode.of(command.capability);
    if (command.capability !== "watch" && !always && standing.state === "refused") return Promise.resolve({ ok: false, why: "refused", line: standing.why ?? needsDeveloper });
    if (!always && pending.size >= mostPending) return Promise.resolve(notSent("busy"));
    const id = nextSequence();
    if (!publish(command, id)) return Promise.resolve(notSent("offline"));
    return new Promise((resolve) => pending.set(id, { command, at: now(), settle: resolve }));
  }

  function probe(capability: "light" | "speed"): Promise<Sent> {
    const seen = state.view(now());
    if (capability === "light") return seen.light === null ? Promise.resolve(notSent("nothing to send")) : send(light(seen.light === "on"));
    const again = seen.state === "printing" && seen.speed !== null ? speed(seen.speed) : null;
    return again === null || !again.ok ? Promise.resolve(notSent("nothing to send")) : send(again.command);
  }

  const heardField = (field: ReportField) => phase === "live" && sinceOpened.has(field);

  return {
    send,
    probe,
    knowsState: () => heardField("gcode_state"),
    heard: heardField,
    counts: () => ({ ...counts }),
    uploadResult: (accepted) => {
      mode.uploadResult(accepted);
      changed();
    },
    retryNow() {
      if (phase === "waiting") retryAt = now();
    },
    tryAgain() {
      const any = mode.retry();
      if (any) changed();
      return any;
    },
    stop() {
      ended = true;
      rest();
    },
    view() {
      const at = now();
      const seen = state.view(at);
      const printer = seen.reports === 0 ? null : { ...seen, name: seen.name === null ? null : settings.hide(seen.name), file: seen.file === null ? null : settings.hide(seen.file) };
      return { phase, live: phase === "live", problem, trust, printer, mode: mode.view() };
    },
    tick() {
      const at = now();
      for (const [id, waiting] of [...pending]) if (at - waiting.at >= commandMs) settle(id, notSent("unanswered"));
      mode.lapse(at);
      if (ended || !options.on()) return rest();
      if (phase === "off") {
        phase = "waiting";
        retryAt = at;
      }
      if (phase === "waiting" && at >= retryAt) begin(at);
      if ((phase === "opening" || phase === "connecting") && at - openedAt >= openingMostMs) return lost(tookTooLong);
      client?.tick(at);
      if (phase !== "live") return;
      if (at - liveSince >= settledMs) attempts = 0;
      if (pushOwed && (lastPushAllAt === null || at - lastPushAllAt >= pushAllEveryMs)) pushAllNow(at);
      if (state.printing() && at - lastReportAt >= quietMs) return lost(quietTooLong);
      if (options.probeLight !== false && !probed && !options.shut() && mode.of("light").state === "unknown" && state.view(at).light !== null) {
        probed = true;
        void probe("light");
      }
    },
  };
}

export async function trustAgain(pin: Pin, link: PrinterLink, approval?: Approval): Promise<void> {
  await repin(pin);
  approval?.give();
  link.retryNow();
}
