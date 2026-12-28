import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./gadget/ui/studio.js";

const app = document.getElementById("gt-app");
const waiting = document.getElementById("gt-waiting");
const wanted = new URLSearchParams(window.location.search).get("open");
arrive(window);

async function start(): Promise<void> {
  await Promise.all(["500 20px Sora", "600 20px Sora"].map((font) => document.fonts?.load(font).catch(() => []) ?? null));
  if (app === null) return;
  if (waiting !== null) waiting.hidden = true;
  render(<Studio open={wanted !== null && /^(?:[0-9a-f]{8})$/.test(wanted) ? wanted : null} />, app);
}

void start();
