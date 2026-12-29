// @ts-check

/** @type {any} */
export const places = {
  kind: "places", guest: false,
  places: [
    { id: "home", name: "Home", tone: "soft", bad: false, pages: [{ id: "home", name: "Home" }], tiles: [{ id: "music", name: "Now playing", place: "play", says: ["Now playing", "Small Machines"], bad: false }, { id: "server", name: "The server", place: "server", says: ["1 not well"], bad: true }], also: [] },
    { id: "day", name: "Your day", tone: "next", bad: false, pages: [{ id: "daymap", name: "Your day" }, { id: "sky", name: "Night sky" }], tiles: [{ id: "daymap", name: "Your day", place: "day", says: ["Lunch"], bad: false }, { id: "sky", name: "Night sky", place: "day", says: ["A name much too long for a tile that size", "Orion"], bad: false }, { id: "server", name: "The server", place: "server", says: [], bad: false }], also: [{ id: "overnight", name: "While you slept", on: "sky" }] },
    { id: "play", name: "Watch and play", tone: "pink", bad: false, pages: [{ id: "music", name: "Now playing" }], tiles: [], also: [] },
    { id: "server", name: "Server", tone: "civic", bad: true, pages: [{ id: "server", name: "The server" }], tiles: [], also: [] },
    { id: "settings", name: "Settings", tone: "stone", bad: false, pages: [{ id: "settings", name: "Settings" }], tiles: [], also: [] },
  ],
  mail: { count: 12, bad: true, rows: [], more: 0, says: { lights: "", music: "", timer: "Not on" } },
};
