import { render } from "preact";
import { arrive } from "./studio/back.js";
import { placeAt } from "./studio/place.js";
import { AddToProject } from "./projects/add-to-project.js";
import { Studio, tabIds } from "./robots/ui/studio.js";

const app = document.getElementById("rb-app");
const waiting = document.getElementById("rb-waiting");
const start = placeAt(tabIds, location);
const open = new URLSearchParams(location.search).get("open");
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio open={open} start={start} project={(doc) => <AddToProject thing={doc.id === null ? null : { kind: "robot", id: doc.id, name: doc.name }} />} />, app);
}
