import { render } from "preact";
import { arrive } from "./studio/back.js";
import { Studio } from "./explainer/ui/studio.js";

const app = document.getElementById("xp-app");
const waiting = document.getElementById("xp-waiting");
const wanted = new URLSearchParams(window.location.search).get("open");
arrive(window);

async function start(): Promise<void> {
  await Promise.all(["500 20px Sora", "600 20px Sora"].map((font) => document.fonts?.load(font).catch(() => []) ?? null));
  if (app === null) return;
  if (waiting !== null) waiting.hidden = true;
  render(<Studio open={wanted !== null && /^(?:[0-9a-f]{8}|[a-z]{2,12})$/.test(wanted) ? wanted : null} />, app);
}

void start();
