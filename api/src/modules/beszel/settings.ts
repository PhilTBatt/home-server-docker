import { readAdguardUrl } from "../network/settings.js";

export type BeszelSettings = { on: boolean; url: string; user: string; password: string; system: string; live?: true };

export const defaultBeszelUrl = "http://beszel:8090";

export function readBeszelUrl(text: string): string | null {
  return readAdguardUrl(text);
}

export function validBeszelUser(text: string): boolean {
  return text.length >= 3 && text.length <= 200 && /^[\x21-\x3F\x41-\x7E]+@[\x21-\x3F\x41-\x7E]+$/.test(text);
}

export function validBeszelPassword(text: string): boolean {
  return text.length >= 1 && text.length <= 200 && !/[\u0000-\u001f\u007f-\u009f]/.test(text);
}

export function validBeszelSystem(text: string): boolean {
  return text.length >= 1 && text.length <= 80 && !/[\u0000-\u001f\u007f-\u009f]/.test(text);
}
