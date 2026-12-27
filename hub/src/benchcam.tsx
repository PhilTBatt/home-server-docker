import { render } from "preact";
import { arriveBench } from "./benchcam/back.js";
import { BenchPage } from "./benchcam/ui/bench-page.js";

const app = document.getElementById("bc-app");
const waiting = document.getElementById("bc-waiting");
arriveBench(window);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<BenchPage />, app);
}
