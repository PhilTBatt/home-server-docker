import { render } from "preact";
import { dropSecondTaps } from "../second-tap.js";
import { arriveBench } from "./benchcam/back.js";
import { BenchPage } from "./benchcam/ui/bench-page.js";

const app = document.getElementById("bc-app");
const waiting = document.getElementById("bc-waiting");
arriveBench(window);
dropSecondTaps(document);
if (app !== null) {
  if (waiting !== null) waiting.hidden = true;
  render(<BenchPage />, app);
}
