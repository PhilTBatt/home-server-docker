import { sessionCookie, type LoginSessions } from "./sessions.js";

export const testPhoneValue = "test-phone-0123456789abcdef0123456789abcdef";
export const testPhoneKey = "test-phone-key";
export const testPhone = { [sessionCookie]: testPhoneValue };
export const testPhoneCookie = `${sessionCookie}=${testPhoneValue}`;
export const sessionsOn = { LOGIN_SESSIONS: "on" };

export function testSessions(): LoginSessions {
  const key = (cookie: string | undefined) => (cookie === testPhoneValue ? testPhoneKey : null);
  return {
    create: async () => testPhoneValue,
    keyOf: async (cookie) => key(cookie),
    check: async (cookie) => (key(cookie) === null ? null : { key: testPhoneKey, renew: false }),
    live: async (cookie) => key(cookie) !== null,
    list: async () => [],
    remove: async () => ({ result: "unknown", key: null }),
    removeKey: async () => false,
    removeOthers: async () => 0,
  };
}
