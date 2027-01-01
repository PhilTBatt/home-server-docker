import { render } from "preact";
import { arrive } from "./studio/back.js";
import { placeAt } from "./studio/place.js";
import { tabIds } from "./forge/ui/door.js";
import { Sheet } from "./forge/ui/sheet.js";
import { sheets, Studio, type FgSheet } from "./forge/ui/studio.js";
import { AddToProject } from "./projects/add-to-project.js";

const project: FgSheet = {
  id: "project",
  name: "Add to a project",
  place: "real",
  render: ({ state, onClose }) => (
    <Sheet title="Add to a project" onClose={onClose}>
      <AddToProject thing={state.doc.id === null ? null : { kind: "design", id: state.doc.id, name: state.doc.name }} />
    </Sheet>
  ),
};

const app = document.getElementById("fg-app");
const waiting = document.getElementById("fg-waiting");
const wanted = new URLSearchParams(window.location.search).get("open");
const start = placeAt(tabIds, window.location);
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio start={start} open={wanted !== null && /^[0-9a-f]{8}$/.test(wanted) ? wanted : null} sheets={[...sheets, project]} />, app);
}
