import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Sheet } from "./pc/ui/sheet.js";
import { sheets, Studio, type PcSheet } from "./pc/ui/studio.js";
import { AddToProject } from "./projects/add-to-project.js";
import { openAsked } from "./opened-from-app.js";

const project: PcSheet = {
  id: "project",
  name: "Add to a project",
  render: ({ state, onClose }) => (
    <Sheet title="Add to a project" onClose={onClose}>
      <AddToProject thing={state.doc.id === null ? null : { kind: "pc", id: state.doc.id, name: state.doc.name }} />
    </Sheet>
  ),
};

const app = document.getElementById("pc-app");
const waiting = document.getElementById("pc-waiting");
openAsked(window, { kept: "pc-unsaved", lesson: "pc-lesson", open: "/api/pc/open" });
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio sheets={[...sheets, project]} />, app);
}
