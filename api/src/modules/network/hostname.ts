export const hubHostnameDefault = "your-server";

const hostnamePattern = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function readHubHostname(text: string | undefined): string | null | "bad" {
  const name = (text ?? "").trim().toLowerCase();
  if (name === "") return null;
  return hostnamePattern.test(name) ? name : "bad";
}
