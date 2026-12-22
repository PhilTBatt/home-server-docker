import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import type { StopWhy } from "./machine.js";

export const faultWords: Record<StopWhy, string> = {
  doorway: "the doorway wasn't clear",
  asked: "it was told to stop",
  lockdown: "the hub was locked down",
  sensor: "the doorway sensor stopped answering while the door was closing",
  opener: "the opener stopped answering",
  slow: "closing took too long",
  lease: "the opener went back to open by itself while the door was closing",
  restart: "the hub restarted while the door was closing",
  shutdown: "the hub was shutting down while the door was closing",
  file: "the hub couldn't save the door's state",
};

export function faultNote(why: StopWhy): Notification {
  return {
    title: "The door stopped with a fault",
    message: `The door stopped because ${faultWords[why]}. It has been told to open and won't close again until you clear the fault on the My room page. Check the doorway and the dogs first.`,
    tags: "door",
    priority: 5,
    urgent: true,
    unbatched: true,
    click: appLinks.room,
  };
}
