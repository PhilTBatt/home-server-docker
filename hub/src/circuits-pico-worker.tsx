import { createPico, type Pico } from "./circuits/pico-engine.js";
import type { PicoCommand, PicoEvent } from "./circuits/pico-protocol.js";

type Scope = { postMessage(message: PicoEvent, transfer: Transferable[]): void; onmessage: ((event: MessageEvent<PicoCommand>) => void) | null };

const scope = self as unknown as Scope;
const nudge = new MessageChannel();
let pico: Pico | null = null;
let queued = false;

function send(event: PicoEvent): void {
  scope.postMessage(event, event.type === "frame" ? event.strips.map((strip) => strip.pixels.buffer) : []);
}

function later(wait: number): void {
  if (queued) return;
  queued = true;
  if (wait <= 0) nudge.port2.postMessage(0);
  else setTimeout(turn, wait);
}

function turn(): void {
  queued = false;
  if (pico === null) return;
  later(pico.turn());
}

nudge.port1.onmessage = turn;

scope.onmessage = (event) => {
  const command = event.data;
  if (command.type === "start") {
    pico = createPico({ bootrom: new Uint8Array(command.bootrom), firmware: new Uint8Array(command.firmware), emit: send, ...(command.reportEvery === undefined ? {} : { reportEvery: command.reportEvery }) });
    pico.boot();
    later(0);
    return;
  }
  if (pico === null) return;
  if (command.type === "run") pico.run(command.code);
  else if (command.type === "stop") pico.stop();
  else if (command.type === "softReset") pico.softReset();
  else if (command.type === "restart") pico.boot();
  else if (command.type === "pause") pico.pause(command.paused);
  else if (command.type === "send") {
    if (typeof command.text === "string") pico.send(command.text);
  }
  else if (command.type === "advance") {
    if (Number.isFinite(command.seconds) && command.seconds > 0) pico.advance(Math.min(1, command.seconds));
  }
  else if (command.type === "input") pico.setInput(command.gpio, command.level);
  else if (command.type === "adc") pico.setAdc(command.channel, command.volts);
  else if (command.type === "imu") pico.setImu(command.imu);
  else if (command.type === "motion") pico.setMotion(command.motion, command.id);
  else if (command.type === "kit") pico.setKit(command.kit);
  else if (command.type === "strips") pico.setStrips(command.gpios);
  else if (command.type === "sensors") pico.setSensors(command.sensors);
  else if (command.type === "air") pico.setAir(command.air);
  else if (command.type === "gadgets") pico.setGadgets(command.gadgets);
  else if (command.type === "dial") pico.moveDial(command.move);
  else if (command.type === "files") pico.setFiles(command.files);
  else if (command.type === "hub") pico.setHubReply(command.reply);
  else if (command.type === "ask") pico.askBoard(command.ask);
};
