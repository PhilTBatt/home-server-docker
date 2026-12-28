import type { KitReport, KitSetting } from "./kit-types.js";
import { gpioCount } from "./pico-protocol.js";
import type { DialMove, Gadget } from "./gadget-devices.js";
import type { Air, I2cSensor, ImuSetting, Motion, PicoCommand, PicoError, PicoEvent, PicoFault, PicoFrame, PicoState, PinReport } from "./pico-protocol.js";

export type PicoHandlers = {
  onState?: (state: PicoState) => void;
  onFrame?: (frame: PicoFrame, pins: readonly PinReport[]) => void;
  onKit?: (kit: KitReport) => void;
  onEnded?: (error: PicoError | null, stopped: boolean) => void;
  onFault?: (reason: PicoFault, message: string) => void;
};

export type PicoPlace = { worker?: string; files?: string; reportEvery?: number };

export type PicoClient = {
  run(code: string): void;
  stop(): void;
  softReset(): void;
  restart(): void;
  pause(paused: boolean): void;
  send(text: string): void;
  advance(seconds: number): void;
  setInput(gpio: number, level: 0 | 1 | null): void;
  setAdc(channel: number, volts: number): void;
  setImu(imu: ImuSetting | readonly ImuSetting[] | null): void;
  setMotion(motion: Motion, id?: string): void;
  setStrips(gpios: readonly number[]): void;
  setKit(kit: KitSetting): void;
  setSensors(sensors: readonly I2cSensor[]): void;
  setAir(air: Air): void;
  setGadgets(gadgets: readonly Gadget[]): void;
  moveDial(move: DialMove): void;
  setFiles(files: Readonly<Record<string, string>> | null): void;
  setHubReply(reply: number): void;
  askBoard(ask: number): void;
  pins(): readonly PinReport[];
  state(): PicoState;
  close(): void;
};

export const picoFiles = { bootrom: "bootrom-b1.bin", firmware: "micropython-rp2-pico-v1.29.0.bin" };

export function restingPins(): PinReport[] {
  return Array.from({ length: gpioCount }, (_, gpio) => ({ gpio, mode: "in" as const, pull: "none" as const, level: 0 as const, duty: 0, edges: 0, use: "none" as const }));
}

export function mergePins(pins: PinReport[], changed: readonly PinReport[]): void {
  for (const one of changed) if (one.gpio >= 0 && one.gpio < pins.length) pins[one.gpio] = one;
}

async function load(address: string): Promise<ArrayBuffer> {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`The Pico's file ${address} did not load (${answer.status}).`);
  return answer.arrayBuffer();
}

export async function startPico(handlers: PicoHandlers, place: PicoPlace = {}): Promise<PicoClient> {
  const files = place.files ?? "circuits/pico/";
  const [bootrom, firmware] = await Promise.all([load(files + picoFiles.bootrom), load(files + picoFiles.firmware)]);
  const worker = new Worker(place.worker ?? "dist/circuits-pico-worker.js", { type: "module" });
  const pins = restingPins();
  let state: PicoState = "off";
  const send = (command: PicoCommand, transfer: Transferable[] = []): void => worker.postMessage(command, transfer);
  worker.onmessage = (message: MessageEvent<PicoEvent>) => {
    const event = message.data;
    if (event.type === "frame") {
      mergePins(pins, event.pins);
      handlers.onFrame?.(event, pins);
    } else if (event.type === "state") {
      state = event.state;
      if (state === "booting") mergePins(pins, restingPins());
      handlers.onState?.(state);
    } else if (event.type === "kit") handlers.onKit?.(event.kit);
    else if (event.type === "ended") handlers.onEnded?.(event.error, event.stopped);
    else handlers.onFault?.(event.reason, event.message);
  };
  worker.onerror = () => handlers.onFault?.("crash", "The Pico's worker stopped.");
  send({ type: "start", bootrom, firmware, ...(place.reportEvery === undefined ? {} : { reportEvery: place.reportEvery }) }, [bootrom, firmware]);
  return {
    run: (code) => send({ type: "run", code }),
    stop: () => send({ type: "stop" }),
    softReset: () => send({ type: "softReset" }),
    restart: () => send({ type: "restart" }),
    pause: (paused) => send({ type: "pause", paused }),
    send: (text) => send({ type: "send", text }),
    advance: (seconds) => send({ type: "advance", seconds }),
    setInput: (gpio, level) => send({ type: "input", gpio, level }),
    setAdc: (channel, volts) => send({ type: "adc", channel, volts }),
    setImu: (imu) => send({ type: "imu", imu }),
    setMotion: (motion, id) => send({ type: "motion", motion, ...(id === undefined ? {} : { id }) }),
    setStrips: (gpios) => send({ type: "strips", gpios: [...gpios] }),
    setKit: (kit) => send({ type: "kit", kit }),
    setSensors: (sensors) => send({ type: "sensors", sensors: [...sensors] }),
    setAir: (air) => send({ type: "air", air }),
    setGadgets: (gadgets) => send({ type: "gadgets", gadgets: [...gadgets] }),
    moveDial: (move) => send({ type: "dial", move }),
    setFiles: (files) => send({ type: "files", files: files === null ? null : { ...files } }),
    setHubReply: (reply) => send({ type: "hub", reply }),
    askBoard: (ask) => send({ type: "ask", ask }),
    pins: () => pins,
    state: () => state,
    close: () => worker.terminate(),
  };
}
