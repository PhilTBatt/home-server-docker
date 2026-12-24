import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./pc/ui/studio.js";

const app = document.getElementById("pc-app");
const waiting = document.getElementById("pc-waiting");
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio />, app);
}
