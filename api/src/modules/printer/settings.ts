import { privateIPv4 } from "../../config.js";

export const settingNames = ["PRINTER_HOST", "PRINTER_SERIAL", "PRINTER_ACCESS_CODE"] as const;
export type SettingName = (typeof settingNames)[number];

export const serialPattern = /^[0-9A-Z]{12,20}$/;
export const accessCodePattern = /^[0-9A-Za-z]{8}$/;
export const hidden = "[hidden]";

export const forms: Record<SettingName, string> = {
  PRINTER_HOST: "PRINTER_HOST (the printer's own address on your home network, like 192.168.1.23: an IPv4 address in 10.x, 172.16.x to 172.31.x or 192.168.x)",
  PRINTER_SERIAL: "PRINTER_SERIAL (the serial number on the printer's screen: 12 to 20 capital letters and numbers)",
  PRINTER_ACCESS_CODE: "PRINTER_ACCESS_CODE (the LAN access code on the printer's screen: 8 letters and numbers)",
};

export class PrinterSettings {
  readonly #host: string;
  readonly #serial: string;
  readonly #accessCode: string;

  constructor(host: string, serial: string, accessCode: string) {
    this.#host = host;
    this.#serial = serial;
    this.#accessCode = accessCode;
  }

  host(): string {
    return this.#host;
  }

  serial(): string {
    return this.#serial;
  }

  accessCode(): string {
    return this.#accessCode;
  }

  hide(words: string): string {
    let safe = words;
    for (const secret of [this.#accessCode, this.#serial, this.#host]) safe = safe.replaceAll(secret, hidden);
    return safe;
  }

  toJSON(): string {
    return hidden;
  }

  toString(): string {
    return hidden;
  }
}

export type SettingsRead = { settings: PrinterSettings | null; missing: SettingName[]; notAllowed: string[] };

export function printerHost(value: string): boolean {
  if (!privateIPv4(value)) return false;
  const last = Number(value.split(".")[3]);
  return last !== 0 && last !== 255;
}

export function readPrinterSettings(env: Record<string, string | undefined>): SettingsRead {
  const values = Object.fromEntries(settingNames.map((name) => [name, (env[name] ?? "").trim()])) as Record<SettingName, string>;
  const missing = settingNames.filter((name) => values[name] === "");
  const notAllowed: string[] = [];
  if (values.PRINTER_HOST !== "" && !printerHost(values.PRINTER_HOST)) notAllowed.push(forms.PRINTER_HOST);
  if (values.PRINTER_SERIAL !== "" && !serialPattern.test(values.PRINTER_SERIAL)) notAllowed.push(forms.PRINTER_SERIAL);
  if (values.PRINTER_ACCESS_CODE !== "" && !accessCodePattern.test(values.PRINTER_ACCESS_CODE)) notAllowed.push(forms.PRINTER_ACCESS_CODE);
  if (missing.length > 0 || notAllowed.length > 0) return { settings: null, missing, notAllowed };
  return { settings: new PrinterSettings(values.PRINTER_HOST, values.PRINTER_SERIAL, values.PRINTER_ACCESS_CODE), missing, notAllowed };
}
