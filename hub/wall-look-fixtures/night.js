// @ts-check

/** @param {any} body */
const night = (body) => ({ kind: "look", id: "night", title: "Goodnight", under: "Tuesday night", bar: "tabs", at: "2026-05-12T21:24:00.000Z", opens: "night", guest: false, tabs: [{ id: "night", name: "Goodnight", body: { state: "ok", tone: "civic", rows: [], ...body } }] });

export const full = night({ kick: "Tomorrow", big: "Home day", sub: "I’ll wake you at 07:45.", rows: [["First thing", "09:30"], ["Rain", "none"]], draw: { thing: "night", words: "Goodnight", lit: 0.93, growing: true } });
export const crescent = night({ kick: "Tomorrow", big: "Office day", sub: "I’ll wake you at 06:45.", draw: { thing: "night", words: "Goodnight", lit: 0.2, growing: false } });
export const guest = night({ kick: "Goodnight", big: "Sleep well", sub: "", draw: { thing: "night", words: "Goodnight", lit: null, growing: null } });
