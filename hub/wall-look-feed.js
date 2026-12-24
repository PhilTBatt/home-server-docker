// @ts-check
import { isLookHome, isLookPage } from "./wall-look.js";

/** @typedef {import("./wall-look-pen.js").LookPage} LookPage */
/** @typedef {import("./wall-look.js").LookHome} LookHome */
/** @typedef {{ page: LookPage | null, tab: string | null, askedAt: number, gotAt: number, failedAt: number | null, asking: boolean }} KeptPage */

export const homeEveryMs = 30_000;
export const pageEveryMs = 30_000;
export const askAgainMs = 5_000;
export const keptAnswerMs = 90_000;
/** @type {Record<string, number>} */
export const quickPages = { bench: 1_500, printer: 4_000, music: 10_000, train: 15_000 };

/** @param {string} id @param {string | null} tab @returns {string} */
export function lookAddress(id, tab) {
  return `/api/wall/look/${id}${tab === null ? "" : `?tab=${tab}`}`;
}

/**
 * @param {LookPage | null} was
 * @param {LookPage} got
 * @returns {LookPage}
 */
export function joined(was, got) {
  if (was === null || was.id !== got.id || was.guest !== got.guest) return got;
  return { ...got, tabs: got.tabs.map((tab) => (tab.body === null ? { ...tab, body: was.tabs.find((one) => one.id === tab.id)?.body ?? null } : tab)) };
}

/** @param {(address: string) => Promise<{ status: number, body: unknown }>} ask @param {() => number} now @param {() => void} heard */
export function createLookFeed(ask, now, heard) {
  /** @type {{ value: LookHome | null, askedAt: number, gotAt: number, asking: boolean }} */
  const home = { value: null, askedAt: -Infinity, gotAt: -Infinity, asking: false };
  /** @type {KeptPage | null} */
  let open = null;
  let round = 0;

  const askHome = async () => {
    home.asking = true;
    home.askedAt = now();
    const started = round;
    try {
      const got = await ask(lookAddress("home", null));
      if (started !== round) return;
      if (got.status === 200 && isLookHome(got.body)) {
        home.value = { ...got.body, home: joined(home.value?.home ?? null, got.body.home) };
        home.gotAt = now();
      }
    } catch {
      return;
    } finally {
      home.asking = false;
      heard();
    }
  };

  /** @param {KeptPage} one @param {string} id @param {string | null} tab */
  const askPage = async (one, id, tab) => {
    one.asking = true;
    one.askedAt = now();
    one.tab = tab;
    try {
      const got = await ask(lookAddress(id, tab));
      if (one !== open) return;
      if (got.status !== 200 || !isLookPage(got.body) || got.body.id !== id) throw new Error("not a page");
      one.page = joined(one.page, got.body);
      one.gotAt = now();
      one.failedAt = null;
    } catch {
      one.failedAt ??= now();
    } finally {
      one.asking = false;
      if (one === open) heard();
    }
  };

  /** @type {string | null} */
  let openId = null;

  return {
    /** @param {{ id: string | null, tab: string | null, home: boolean }} want */
    follow(want) {
      const at = now();
      if (want.home && !home.asking && at - home.askedAt >= (at - home.gotAt < homeEveryMs * 2 || home.value === null ? (home.value === null ? askAgainMs : homeEveryMs) : askAgainMs)) void askHome();
      if (want.id === null) {
        open = null;
        openId = null;
        return;
      }
      if (open === null || openId !== want.id) {
        open = { page: null, tab: null, askedAt: -Infinity, gotAt: -Infinity, failedAt: null, asking: false };
        openId = want.id;
      }
      if (open.asking) return;
      const missing = want.tab !== null && open.page !== null && open.page.tabs.some((tab) => tab.id === want.tab && tab.body === null) && open.tab !== want.tab;
      const every = open.failedAt !== null ? askAgainMs : (quickPages[want.id] ?? pageEveryMs);
      if (missing || at - open.askedAt >= every) void askPage(open, want.id, want.tab);
    },
    again() {
      home.askedAt = -Infinity;
      if (open !== null) open.askedAt = -Infinity;
    },
    forget() {
      round++;
      home.value = null;
      home.askedAt = home.gotAt = -Infinity;
      open = null;
      openId = null;
    },
    home: () => (home.value !== null && now() - home.gotAt < keptAnswerMs ? home.value : null),
    homeAsked: () => home.gotAt > -Infinity || (home.askedAt > -Infinity && !home.asking),
    /** @param {string} id @returns {{ page: LookPage | null, failed: boolean }} */
    page: (id) => {
      if (open === null || openId !== id) return { page: null, failed: false };
      const live = open.page !== null && now() - open.gotAt < keptAnswerMs;
      return { page: live ? open.page : null, failed: !live && open.failedAt !== null };
    },
  };
}
