import type { Tv } from "../projector/tvs.js";
import { projectorTvId } from "../projector/tvs.js";
import type { ScreenProfile, ScreenSettings } from "./settings.js";

export type PictureScreen = ScreenProfile;
export type Pairable = { status(): { paired: boolean } };
export type ScreenView = ScreenProfile & { name: string; fit: "corners" | "letterbox"; screenCm: { width: number; height: number }; smallTextMm: number; paired: boolean | null; wallLink: string };
export type ScreensPage = { screens: ScreenView[]; stage: { width: number; height: number }; tvBrowsers: string };

export const stageWidth = 1280;
export const stageHeight = 720;
export const smallTextPx = 14;
export const tvBrowsers = "A 4K Google TV's browser or Fully Kiosk usually lays the page out at 1920x1080 CSS pixels with a device pixel ratio of 2, and some WebViews at 960x540: the wall's 1280x720 stage is scaled to whichever it reports, so text stays the same share of the screen.";

const diagonal = Math.hypot(16, 9);

export function screenSize(inches: number): { width: number; height: number } {
  const cm = inches * 2.54;
  return { width: Math.round((cm * 16) / diagonal), height: Math.round((cm * 9) / diagonal) };
}

export function smallTextMm(inches: number): number {
  const heightMm = (inches * 25.4 * 9) / diagonal;
  return Math.round(((heightMm * smallTextPx) / stageHeight) * 10) / 10;
}

export function pictureScreens(settings: ScreenSettings | undefined): PictureScreen[] | undefined {
  return settings === undefined ? undefined : settings.list.map(({ id, kind, inches, calm }) => ({ id, kind, inches, calm }));
}

export function screenLink(url: string, id: string, ids: readonly string[] | undefined): string {
  if (ids === undefined || !ids.includes(id)) return url;
  return `${url}?screen=${encodeURIComponent(id)}`;
}

export function pairedFrom(projector: Pairable | undefined, tvs: readonly { id: string; remote: Pairable }[] | undefined): (id: string) => boolean | null {
  return (id) => (id === projectorTvId ? projector : tvs?.find((tv) => tv.id === id)?.remote)?.status().paired ?? null;
}

export function screensPage(settings: ScreenSettings, tvs: readonly Tv[], paired: (id: string) => boolean | null): ScreensPage {
  return {
    screens: settings.list.map((one) => ({
      ...one,
      name: one.id === projectorTvId ? projectorTvId : (tvs.find((tv) => tv.id === one.id)?.name ?? one.id),
      fit: one.kind === "projector" ? "corners" : "letterbox",
      screenCm: screenSize(one.inches),
      smallTextMm: smallTextMm(one.inches),
      paired: paired(one.id),
      wallLink: screenLink(settings.wall, one.id, settings.list.map((profile) => profile.id)),
    })),
    stage: { width: stageWidth, height: stageHeight },
    tvBrowsers,
  };
}
