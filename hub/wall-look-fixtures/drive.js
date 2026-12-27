// @ts-check

/** @param {any} body @param {any} [more] */
const page = (body, more = {}) => ({ kind: "look", id: "drive", title: "Drive mode", under: "What the robot sees and hears", bar: "tabs", at: "2026-12-26T04:00:00.000Z", opens: "drive", guest: false, tabs: [{ id: "drive", name: "Drive", body: { kick: "Drive mode", big: "The drive screen", sub: "Say “enter drive mode”, then hold the button on your controller to drive.", rows: [], state: "ok", tone: "watch", draw: { look: "drive" }, ...body } }], ...more });

export const usual = page({});
export const guests = page({ big: "Put away", sub: "The robot's cameras aren't shown while guests are here.", state: "empty", draw: null }, { under: "Put away with guests here", guest: true });
