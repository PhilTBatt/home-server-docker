// @ts-check

const tile = (/** @type {string} */ id, /** @type {string[]} */ says, bad = false) => ({ id, name: id, place: "home", says, bad });

export const lookPlaces = {
  kind: "places",
  guest: false,
  places: [
    { id: "day", tiles: [tile("calendar", ["Busy", "The next seven days"]), tile("weather", ["7\u00b0, drizzle", "Outside"])] },
    { id: "travel", tiles: [tile("train", ["08:31", "Next train"])] },
    { id: "house", tiles: [tile("myroom", ["20\u00b0", "Your room"])] },
    { id: "server", tiles: [tile("server", ["1 stopped", "The server"], true)] },
  ],
  mail: { says: { lights: "40%" } },
};

const body = { state: "ok", tone: "next", rows: [], draw: { thing: "calendar" } };

export const lookHome = {
  kind: "home",
  home: {
    opens: "train",
    guest: false,
    tabs: [
      { id: "next", name: "Stand-up", body: { ...body, kick: "Next, 09:30", big: "In 42 min", sub: "Two more after it.", rows: [["Ends", "09:45"]] } },
      { id: "outside", name: "Outside", body: { ...body, kick: "Outside", big: "7\u00b0, drizzle", sub: "Dry by noon.", draw: { thing: "outside", wet: 0.4 } } },
      { id: "train", name: "Train", body: { ...body, kick: "Next train", big: "08:31", sub: "On time, platform 2." } },
      { id: "print", name: "Print", body: { ...body, state: "failed", kick: "The print", big: "Can't tell", sub: "The printer didn't answer." } },
      { id: "server", name: "Server", body: { ...body, tone: "bad", kick: "The server", big: "Jellyfin's stopped", sub: "The other 17 are fine." } },
    ],
  },
  notes: [
    { tone: "bad", what: "Jellyfin's stopped", since: "Since 03:12", tab: "server" },
    { tone: "next", what: "Bins go out tonight", since: "The black one", tab: "bins" },
    { tone: "next", what: "The lab open day", since: "Tomorrow", tab: "countdown" },
  ],
};
