import { render } from "preact";
import { arrive } from "./circuits/ui/back.js";
import { askedToOpen, openAsked } from "./opened-from-app.js";
import { dropSecondTaps } from "../second-tap.js";
import { AddToProject } from "./projects/add-to-project.js";
import { placeAt } from "./studio/place.js";
import { Studio, tabIds } from "./circuits/ui/studio.js";

const app = document.getElementById("cs-app");
const waiting = document.getElementById("cs-waiting");
dropSecondTaps(document);
const start = placeAt(tabIds, location);
const wanted = askedToOpen(location.search);
openAsked(window, { kept: "cs-unsaved", lesson: "cs-lesson", open: "/api/circuits/open" });
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio start={start} open={wanted} project={(doc) => <AddToProject thing={doc.id === null ? null : { kind: "circuit", id: doc.id, name: doc.name }} />} />, app);
}
