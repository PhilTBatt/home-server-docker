export const calendarScope = "https://www.googleapis.com/auth/calendar.readonly";
export const gmailScope = "https://www.googleapis.com/auth/gmail.metadata";
export const gmailModifyScope = "https://www.googleapis.com/auth/gmail.modify";
export const oldGmailScope = "https://www.googleapis.com/auth/gmail.readonly";
export const youtubeScope = "https://www.googleapis.com/auth/youtube.readonly";
export const googleRedirectUri = "http://127.0.0.1:8411/";
export const googleAccountIds = ["a", "b"] as const;

export type GoogleAccountId = (typeof googleAccountIds)[number];
export type GoogleSettings = { on: true; clientId: string; clientSecret: string; scopes: string[]; calendar: boolean; gmail: boolean; youtube: boolean; reader?: boolean };

const clientIdPattern = /^[0-9]{6,30}-[a-z0-9]{8,64}\.apps\.googleusercontent\.com$/;
const clientSecretPattern = /^[A-Za-z0-9_-]{10,100}$/;

export function validGoogleClientId(text: string): boolean {
  return clientIdPattern.test(text);
}

export function validGoogleClientSecret(text: string): boolean {
  return clientSecretPattern.test(text);
}

export function isGoogleAccountId(value: unknown): value is GoogleAccountId {
  return typeof value === "string" && (googleAccountIds as readonly string[]).includes(value);
}

export function googleScopesFor(calendar: boolean, gmail = false, youtube = false, reader = false): string[] {
  return [...(calendar ? [calendarScope] : []), ...(gmail ? [reader ? gmailModifyScope : gmailScope] : []), ...(youtube ? [youtubeScope] : [])];
}

export function hasScope(scopes: readonly string[], scope: string): boolean {
  return scopes.includes(scope) || (scope === gmailScope && scopes.includes(gmailModifyScope));
}
