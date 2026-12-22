import { privateIPv4 } from "../../config.js";

export type PlugReading = { on: boolean; watts: number; energyWh: number };
export type Plug = { read(): Promise<PlugReading>; set(on: boolean): Promise<void> };
export type PlugWhy = "not answering" | "password" | "odd reply" | "too big" | "busy";

export class PlugFailed extends Error {
  readonly why: PlugWhy;

  constructor(why: PlugWhy) {
    super(`the plug: ${why}`);
    this.name = "PlugFailed";
    this.why = why;
  }
}

export const plugSettingNames = ["PRINTER_PLUG_HOST"] as const;
export const hidden = "[hidden]";
export const passwordPattern = /^[\x21-\x7e]{1,64}$/;
export const defaultCoolBelow = 45;
export const coolBelowLeast = 30;
export const coolBelowMost = 60;
export const defaultPencePerKwh = 27;
export const penceMost = 500;
export const mostWatts = 4000;
export const mostEnergyWh = 100_000_000;

export const plugForms = {
  PRINTER_PLUG: "PRINTER_PLUG (on needs PRINTER=on too)",
  PRINTER_PLUG_HOST: "PRINTER_PLUG_HOST (the plug's own address on your home network, like 192.168.1.24: an IPv4 address in 10.x, 172.16.x to 172.31.x or 192.168.x)",
  PRINTER_PLUG_PASSWORD: "PRINTER_PLUG_PASSWORD (the password set on the plug's own page, 1 to 64 plain characters with no spaces; leave it out if the plug has none)",
  PRINTER_PLUG_COOL_BELOW: `PRINTER_PLUG_COOL_BELOW (a whole number of degrees Celsius from ${coolBelowLeast} to ${coolBelowMost})`,
  PRINTER_PLUG_PENCE_PER_KWH: `PRINTER_PLUG_PENCE_PER_KWH (what a kWh of electricity costs you in pence, a number over 0 and up to ${penceMost}, like 27 or 24.5)`,
};

export class PlugSettings {
  readonly #host: string;
  readonly #password: string | null;

  constructor(host: string, password: string | null) {
    this.#host = host;
    this.#password = password;
  }

  host(): string {
    return this.#host;
  }

  password(): string | null {
    return this.#password;
  }

  hide(words: string): string {
    let safe = words.replaceAll(this.#host, hidden);
    if (this.#password !== null) safe = safe.replaceAll(this.#password, hidden);
    return safe;
  }

  toJSON(): string {
    return hidden;
  }

  toString(): string {
    return hidden;
  }
}

export type PlugConfig = { settings: PlugSettings | null; waiting: readonly string[]; coolBelow: number; pencePerKwh: number };
export type PlugRead = { plug: PlugConfig; notAllowed: string[] };

export function plugHost(value: string): boolean {
  if (!privateIPv4(value)) return false;
  const last = Number(value.split(".")[3]);
  return last !== 0 && last !== 255;
}

export function readPlugSettings(env: Record<string, string | undefined>): PlugRead {
  const text = (name: string) => (env[name] ?? "").trim();
  const notAllowed: string[] = [];
  const host = text("PRINTER_PLUG_HOST");
  const password = text("PRINTER_PLUG_PASSWORD");
  const cool = text("PRINTER_PLUG_COOL_BELOW");
  const pence = text("PRINTER_PLUG_PENCE_PER_KWH");
  if (host !== "" && !plugHost(host)) notAllowed.push(plugForms.PRINTER_PLUG_HOST);
  if (password !== "" && !passwordPattern.test(password)) notAllowed.push(plugForms.PRINTER_PLUG_PASSWORD);
  let coolBelow = defaultCoolBelow;
  if (cool !== "") {
    if (/^\d{2}$/.test(cool) && Number(cool) >= coolBelowLeast && Number(cool) <= coolBelowMost) coolBelow = Number(cool);
    else notAllowed.push(plugForms.PRINTER_PLUG_COOL_BELOW);
  }
  let pencePerKwh = defaultPencePerKwh;
  if (pence !== "") {
    if (/^\d{1,3}(\.\d{1,2})?$/.test(pence) && Number(pence) > 0 && Number(pence) <= penceMost) pencePerKwh = Number(pence);
    else notAllowed.push(plugForms.PRINTER_PLUG_PENCE_PER_KWH);
  }
  const ready = host !== "" && notAllowed.length === 0;
  return { plug: { settings: ready ? new PlugSettings(host, password === "" ? null : password) : null, waiting: host === "" ? ["PRINTER_PLUG_HOST"] : [], coolBelow, pencePerKwh }, notAllowed };
}
