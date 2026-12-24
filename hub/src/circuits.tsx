import { render } from "preact";
import { arrive } from "./circuits/ui/back.js";
import { Studio } from "./circuits/ui/studio.js";

const app = document.getElementById("cs-app");
const waiting = document.getElementById("cs-waiting");
arrive(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<Studio />, app);
}
