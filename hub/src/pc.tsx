import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./pc/ui/studio.js";
import { openAsked } from "./opened-from-app.js";

const app = document.getElementById("pc-app");
const waiting = document.getElementById("pc-waiting");
openAsked(window, { kept: "pc-unsaved", lesson: "pc-lesson", open: "/api/pc/open" });
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio />, app);
}
