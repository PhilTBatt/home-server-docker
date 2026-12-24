import { domainToASCII, domainToUnicode } from "node:url";

const hostPattern = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
const generalSecond = new Set(["ac", "co", "com", "edu", "go", "gob", "gouv", "gov", "govt", "ne", "net", "or", "org"]);
const ukSecond = new Set(["ac", "co", "gov", "judiciary", "ltd", "me", "mod", "net", "nhs", "org", "parliament", "plc", "police", "sch"]);
const sharedEndings = new Set(["service.gov.uk", "uk.com", "gb.com", "gb.net", "uk.net", "us.com", "eu.com", "co.com", "github.io", "gitlab.io", "herokuapp.com", "blogspot.com", "wordpress.com", "weebly.com", "wixsite.com", "webflow.io", "web.app", "firebaseapp.com", "appspot.com", "pages.dev", "workers.dev", "netlify.app", "vercel.app", "onrender.com", "azurewebsites.net", "cloudfront.net", "amazonaws.com", "myshopify.com", "duckdns.org", "glitch.me", "repl.co", "square.site", "carrd.co", "notion.site", "r2.dev", "surge.sh", "ngrok.io", "trycloudflare.com"]);

export function plainHost(text: string): string | null {
  if (text.length > 1000 || /[\s/?#@:\\<>[\]%]/.test(text.trim())) return null;
  const host = domainToASCII(text.trim().toLowerCase().replace(/\.$/, "")).toLowerCase();
  return hostPattern.test(host) ? host : null;
}

export function shownHost(host: string): string {
  const shown = domainToUnicode(host);
  return shown === "" ? host : shown;
}

export function orgOf(host: string): string {
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const lastThree = parts.slice(-3).join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (sharedEndings.has(lastThree) || lastTwo === "sch.uk") return parts.slice(-4).join(".");
  if (sharedEndings.has(lastTwo)) return lastThree;
  const [second, last] = parts.slice(-2);
  if (last === "uk" ? ukSecond.has(second) : last.length === 2 && generalSecond.has(second)) return lastThree;
  return lastTwo;
}

export function orgLabel(host: string): string {
  return orgOf(host).split(".")[0];
}

export function sameOrg(a: string, b: string): boolean {
  return orgOf(a) === orgOf(b);
}
