// @ts-check
import * as morning from "./morning.js";

const slept = morning.full.tabs[2];

export const full = { ...morning.full, id: "overnight", title: "Last night", under: "From 23:12 to 07:10", opens: "slept", tabs: [slept] };
export const empty = { ...full, tabs: [{ ...slept, body: { ...slept.body, sub: "Nothing fell over and nothing needs you.", rows: [], draw: { ...slept.body.draw, beads: [] } } }] };
