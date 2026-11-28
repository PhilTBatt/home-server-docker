export type NetworkSettings = {
  adguard: boolean;
  adguardUrl: string;
  adguardUser: string;
  adguardPassword: string;
  tailscale: boolean;
  tailscaleClientId: string;
  tailscaleClientSecret: string;
};

export const defaultAdguardUrl = "http://adguard:3000";

export function readAdguardUrl(text: string): string | null {
  if (!/^https?:\/\/[\x21-\x7E]{1,200}$/.test(text) || /[?#@\\]/.test(text)) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.hostname === "" || url.username !== "" || url.password !== "") return null;
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
}

export function validAdguardUser(text: string): boolean {
  return /^[\x21-\x39\x3B-\x7E]{1,100}$/.test(text);
}

export function validAdguardPassword(text: string): boolean {
  return text.length <= 200 && !/[\u0000-\u001f\u007f-\u009f]/.test(text);
}

export function validTailscaleCredential(text: string): boolean {
  return /^[\x21-\x7E]{1,200}$/.test(text);
}

export function networkOn(settings: NetworkSettings): boolean {
  return settings.adguard || settings.tailscale;
}
