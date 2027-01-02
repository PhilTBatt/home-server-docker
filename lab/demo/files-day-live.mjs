import { scoutAt } from "./files-day-home.mjs";
import { minuteMs } from "./files-day-time.mjs";

export function keepDayAlive(put) {
  const look = () => {
    const now = Date.now();
    put("/var/lib/home-hub/scout/scout.json", scoutAt(now));
    put("/var/lib/home-hub/updates.json", { checkedAt: new Date(now - minuteMs).toISOString(), total: 3, security: 0, reboot: false });
  };
  setInterval(look, 5 * minuteMs).unref?.();
}
