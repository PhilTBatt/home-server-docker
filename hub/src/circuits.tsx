import { render } from "preact";
import { arrive } from "./circuits/ui/back.js";
import { openAsked } from "./opened-from-app.js";
import { Studio } from "./circuits/ui/studio.js";

const app = document.getElementById("cs-app");
const waiting = document.getElementById("cs-waiting");
openAsked(window, { kept: "cs-unsaved", lesson: "cs-lesson", open: "/api/circuits/open" });
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio />, app);
}
