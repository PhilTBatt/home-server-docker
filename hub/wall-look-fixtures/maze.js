// @ts-check

const tab = (/** @type {any} */ body) => ({ id: "maze", name: "Play", body: { state: "ok", tone: "pink", big: "Marble maze", rows: [], draw: { kind: "maze" }, ...body } });
const page = (/** @type {any} */ one, guest = false) => ({ kind: "look", id: "maze", title: "Marble maze", under: "Roll it home", bar: "tabs", at: "2026-05-12T19:32:00.000Z", opens: "maze", guest, tabs: [one] });

export const usual = page(tab({ kick: "Best time 0:41.3", sub: "Tilt the Nunchuk, or push its stick, and roll the marble home.", rows: [["Tap Z", "Start, or start again"], ["Z on the other", "Race two marbles"], ["Tap C", "Leave"]] }));
export const guests = page(tab({ kick: "Best time 0:41.3", sub: "The Nunchuk’s off while guests are here. On a laptop, space starts it and the arrow keys roll." }), true);
