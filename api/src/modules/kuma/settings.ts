import { readAdguardUrl } from "../network/settings.js";

export type KumaSettings = { on: boolean; url: string; slug: string };

export const defaultKumaUrl = "http://kuma:3001";
export const mostSlugLength = 64;

export function readKumaUrl(text: string): string | null {
  return readAdguardUrl(text);
}

export function validKumaSlug(text: string): boolean {
  return text.length >= 1 && text.length <= mostSlugLength && /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(text);
}

export function kumaSlug(text: string): string | null {
  return validKumaSlug(text) ? text.toLowerCase() : null;
}
