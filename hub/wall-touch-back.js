// @ts-check

/** @typedef {import("./wall-touch.js").Sent} Sent */

/** @param {string | null} open @returns {string} */
export function backWords(open) {
  return open === null ? "" : open === "drive" ? "Leave drive mode" : "Back";
}

/** @param {string} screen @returns {Sent} */
export function backPage(screen) {
  return { path: "/api/controls/do", body: { screen, press: null, back: true } };
}

/** @param {string} open @param {string} screen @returns {Sent} */
export function backRequest(open, screen) {
  return open === "drive" ? { path: "/api/drive/stop", body: {} } : backPage(screen);
}
