import { bodyOf, emptyBody, pageOf } from "../parts.js";
import type { LookReader } from "../types.js";

export const drivePageId = "drive";
export const drivePageTitle = "Drive mode";

export function driveLook(): LookReader {
  return async ({ guest, now }) => {
    const body = guest
      ? emptyBody({ kick: drivePageTitle, big: "Put away", sub: "The robot's cameras aren't shown while guests are here.", tone: "watch" })
      : bodyOf({ kick: drivePageTitle, big: "The drive screen", sub: "Say “enter drive mode”, then hold the button on your controller to drive.", tone: "watch", draw: { look: drivePageId } });
    return pageOf({ id: drivePageId, title: drivePageTitle, under: guest ? "Put away with guests here" : "What the robot sees and hears", now, guest, tabs: [{ id: drivePageId, name: "Drive", body }] });
  };
}
