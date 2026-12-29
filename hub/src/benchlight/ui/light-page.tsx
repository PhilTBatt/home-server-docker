import { useEffect, useState } from "preact/hooks";
import { useBack } from "../../studio/back.js";
import { CameraSide } from "./camera-side.js";
import { LightSide } from "./light-side.js";
import { TopBar } from "./top-bar.js";

export type Role = "camera" | "light" | null;

export function roleIn(hash: string): Role {
  return hash === "#light" ? "light" : hash === "#camera" ? "camera" : null;
}

export function Choice({ onPick }: { onPick: (role: Role) => void }) {
  return (
    <div class="bc-page">
      <TopBar says="" />
      <section class="bc-panel" aria-label="Which one is this?">
        <div class="bc-card">
          <h2 class="bc-big">Light up the exact hole on your breadboard</h2>
          <p class="bc-plain">Open this page on two things: your phone, and whatever makes the light. A laptop screen is enough to try it. Lighting a real board needs a projector shining down on it.</p>
          <button type="button" class="bc-main bl-pick" onClick={() => onPick("camera")}>
            <span>This is the camera</span>
            <span class="bl-under">Your phone</span>
          </button>
          <button type="button" class="bc-button bl-pick" onClick={() => onPick("light")}>
            <span>This is the light</span>
            <span class="bl-under">A laptop screen, or a projector</span>
          </button>
          <p class="bc-small">No picture leaves the phone.</p>
        </div>
      </section>
    </div>
  );
}

export function LightPage() {
  const [role, setRole] = useState<Role>(() => roleIn(location.hash));
  useEffect(() => {
    const read = () => setRole(roleIn(location.hash));
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const leave = () => {
    history.replaceState(history.state, "", location.pathname);
    setRole(null);
  };
  useBack(role !== null, leave);
  if (role === "camera") return <CameraSide onLeave={leave} />;
  return role === "light" ? <LightSide onLeave={leave} /> : <Choice onPick={setRole} />;
}
